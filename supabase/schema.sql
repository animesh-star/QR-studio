-- Run this in Supabase SQL Editor (safe to re-run)

create table if not exists public.links (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  target_url text not null,
  scans integer not null default 0,
  is_active boolean not null default true,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint slug_format check (slug ~ '^[a-zA-Z0-9_-]{3,32}$'),
  constraint target_url_protocol check (target_url ~ '^https?://')
);

alter table public.links
  add column if not exists is_active boolean not null default true;

create index if not exists links_slug_idx on public.links (slug);

alter table public.links enable row level security;

-- Only owners can query their own links via the public client API;
-- server routes (/r/[slug] and /api/links) use service_role and never expose user_id
drop policy if exists "Public read links" on public.links;
drop policy if exists "Authenticated users read own links" on public.links;
create policy "Authenticated users read own links"
  on public.links for select
  using (auth.uid() = user_id);

-- Authenticated users can manage their own links (server routes use service_role)
drop policy if exists "Authenticated users insert own links" on public.links;
create policy "Authenticated users insert own links"
  on public.links for insert
  with check (auth.uid() = user_id);

drop policy if exists "Authenticated users update own links" on public.links;
create policy "Authenticated users update own links"
  on public.links for update
  using (auth.uid() = user_id);

-- Restrict authenticated owners to updating only target_url (protects server-controlled is_active/scans/user_id)
revoke update on public.links from authenticated;
grant update (target_url) on public.links to authenticated;

drop policy if exists "Authenticated users delete own links" on public.links;
create policy "Authenticated users delete own links"
  on public.links for delete
  using (auth.uid() = user_id);

-- Atomic scan counter function (restricted to service_role only)
create or replace function public.increment_link_scans(link_slug text)
returns void
language sql
security definer
set search_path = public
as $$
  update public.links
  set scans = scans + 1
  where slug = link_slug;
$$;

revoke all on function public.increment_link_scans(text) from public, anon, authenticated;
grant execute on function public.increment_link_scans(text) to service_role;

-- Storage bucket for uploaded QR images & videos (50 MB max)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'qr-images',
  'qr-images',
  true,
  52428800,
  array['image/png', 'image/jpeg', 'image/webp', 'video/mp4', 'video/webm', 'video/quicktime']
)
on conflict (id) do update
set file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Public read qr-images" on storage.objects;
create policy "Public read qr-images"
  on storage.objects for select
  using (bucket_id = 'qr-images');

-- Billing & Pay-per-download credits (1 free trial, then ₹10 normal / ₹20 meme)
create table if not exists public.user_billing (
  user_id uuid primary key references auth.users(id) on delete cascade,
  free_downloads_used integer not null default 0,
  download_credits integer not null default 0,
  meme_credits integer not null default 0,
  updated_at timestamptz not null default now(),
  constraint free_downloads_non_neg check (free_downloads_used >= 0),
  constraint credits_non_neg check (download_credits >= 0),
  constraint meme_credits_non_neg check (meme_credits >= 0)
);

alter table public.user_billing
  add column if not exists meme_credits integer not null default 0;

alter table public.user_billing enable row level security;

drop policy if exists "Users read own billing" on public.user_billing;
create policy "Users read own billing"
  on public.user_billing for select
  using (auth.uid() = user_id);

-- Razorpay payment orders (retained for tax/refund defense; user_id nulled on account deletion)
create table if not exists public.payment_orders (
  order_id text primary key,
  user_id uuid references auth.users(id) on delete set null,
  pack_id text not null,
  credits integer not null,
  amount_paise integer not null,
  status text not null default 'created',
  payment_id text,
  created_at timestamptz not null default now(),
  constraint payment_status_valid check (status in ('created', 'paid', 'refund_pending', 'refunded'))
);

alter table public.payment_orders
  alter column user_id drop not null;

-- One-way SHA-256 email hashes to prevent free-trial reset abuse after account deletion
create table if not exists public.trial_claims (
  email_hash text primary key,
  claimed_at timestamptz not null default now()
);

alter table public.trial_claims enable row level security;

-- Atomic credit increment/decrement (restricted to service_role only)
create or replace function public.add_user_credits(
  target_user_id uuid,
  normal_delta integer,
  meme_delta integer
)
returns table (download_credits integer, meme_credits integer)
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_billing (user_id)
  values (target_user_id)
  on conflict (user_id) do nothing;

  return query
  update public.user_billing
  set
    download_credits = greatest(0, public.user_billing.download_credits + normal_delta),
    meme_credits = greatest(0, public.user_billing.meme_credits + meme_delta),
    updated_at = now()
  where public.user_billing.user_id = target_user_id
  returning public.user_billing.download_credits, public.user_billing.meme_credits;
end;
$$;

revoke all on function public.add_user_credits(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.add_user_credits(uuid, integer, integer) to service_role;

-- Atomic download authorization & debit (1 free trial, then sufficient normal or meme credit)
create or replace function public.consume_download_credit(
  target_user_id uuid,
  target_kind text,
  target_email_hash text
)
returns table (
  allowed boolean,
  source text,
  free_remaining integer,
  normal_credits integer,
  meme_credits integer
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_claim_exists boolean := false;
  v_free_used integer;
  v_normal integer;
  v_meme integer;
begin
  insert into public.user_billing (user_id)
  values (target_user_id)
  on conflict (user_id) do nothing;

  select ub.free_downloads_used, ub.download_credits, ub.meme_credits
  into v_free_used, v_normal, v_meme
  from public.user_billing ub
  where ub.user_id = target_user_id
  for update;

  if target_email_hash is not null then
    select exists(
      select 1 from public.trial_claims tc where tc.email_hash = target_email_hash
    ) into v_claim_exists;
  end if;

  if not v_claim_exists and v_free_used < 1 then
    update public.user_billing
    set free_downloads_used = free_downloads_used + 1, updated_at = now()
    where user_id = target_user_id and free_downloads_used < 1;

    if found then
      if target_email_hash is not null then
        insert into public.trial_claims (email_hash)
        values (target_email_hash)
        on conflict (email_hash) do nothing;
      end if;
      return query select true, 'free_trial'::text, 0, v_normal, v_meme;
      return;
    end if;
  end if;

  if target_kind = 'meme' then
    update public.user_billing ub
    set meme_credits = ub.meme_credits - 1, updated_at = now()
    where ub.user_id = target_user_id and ub.meme_credits >= 1
    returning ub.download_credits, ub.meme_credits into v_normal, v_meme;

    if found then
      return query select true, 'meme_credit'::text, 0, v_normal, v_meme;
      return;
    end if;
  else
    update public.user_billing ub
    set download_credits = ub.download_credits - 1, updated_at = now()
    where ub.user_id = target_user_id and ub.download_credits >= 1
    returning ub.download_credits, ub.meme_credits into v_normal, v_meme;

    if found then
      return query select true, 'normal_credit'::text, 0, v_normal, v_meme;
      return;
    end if;
  end if;

  return query select false, 'payment_required'::text, 0, v_normal, v_meme;
end;
$$;

revoke all on function public.consume_download_credit(uuid, text, text) from public, anon, authenticated;
grant execute on function public.consume_download_credit(uuid, text, text) to service_role;

-- Atomic paid order transition + credit grant (prevents double-crediting & partial failures)
create or replace function public.process_paid_order(
  p_order_id text,
  p_user_id uuid,
  p_pack_id text,
  p_credits integer,
  p_amount_paise integer,
  p_payment_id text
)
returns table (applied boolean, normal_credits integer, meme_credits integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing_status text;
  v_normal integer := 0;
  v_meme integer := 0;
  v_normal_delta integer := 0;
  v_meme_delta integer := 0;
begin
  insert into public.payment_orders (order_id, user_id, pack_id, credits, amount_paise, status, payment_id)
  values (p_order_id, p_user_id, p_pack_id, p_credits, p_amount_paise, 'created', p_payment_id)
  on conflict (order_id) do nothing;

  select po.status into v_existing_status
  from public.payment_orders po
  where po.order_id = p_order_id
  for update;

  if v_existing_status = 'created' then
    update public.payment_orders
    set status = 'paid',
        payment_id = coalesce(p_payment_id, payment_id),
        user_id = coalesce(user_id, p_user_id)
    where order_id = p_order_id and status = 'created';

    if p_pack_id = 'meme' then
      v_meme_delta := p_credits;
    else
      v_normal_delta := p_credits;
    end if;

    select ac.download_credits, ac.meme_credits
    into v_normal, v_meme
    from public.add_user_credits(p_user_id, v_normal_delta, v_meme_delta) ac;

    return query select true, v_normal, v_meme;
    return;
  end if;

  select coalesce(ub.download_credits, 0), coalesce(ub.meme_credits, 0)
  into v_normal, v_meme
  from public.user_billing ub
  where ub.user_id = p_user_id;

  return query select false, v_normal, v_meme;
end;
$$;

revoke all on function public.process_paid_order(text, uuid, text, integer, integer, text) from public, anon, authenticated;
grant execute on function public.process_paid_order(text, uuid, text, integer, integer, text) to service_role;

-- Atomic refund / pending-refund / failed-refund handler
create or replace function public.process_refund_order(
  p_order_id text,
  p_payment_id text,
  p_action text -- 'pending' | 'finalize' | 'failed'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_order record;
  v_normal integer := 0;
  v_meme integer := 0;
  v_had_unused boolean := false;
begin
  if p_order_id is not null then
    select * into v_order from public.payment_orders where order_id = p_order_id for update;
  end if;
  if v_order is null and p_payment_id is not null then
    select * into v_order from public.payment_orders where payment_id = p_payment_id for update;
  end if;

  if v_order is null then
    if p_action = 'finalize' and p_order_id is not null then
      insert into public.payment_orders (order_id, user_id, pack_id, credits, amount_paise, status, payment_id)
      values (p_order_id, null, 'normal', 0, 0, 'refunded', p_payment_id)
      on conflict (order_id) do update set status = 'refunded';
    end if;
    return;
  end if;

  if p_action = 'pending' then
    if v_order.status = 'paid' then
      update public.payment_orders set status = 'refund_pending' where order_id = v_order.order_id;
    end if;
    return;
  end if;

  if p_action = 'failed' then
    if v_order.status = 'refund_pending' then
      update public.payment_orders set status = 'paid' where order_id = v_order.order_id;
    end if;
    return;
  end if;

  if p_action = 'finalize' then
    if v_order.status = 'refunded' then
      return;
    end if;

    if v_order.status = 'created' then
      update public.payment_orders set status = 'refunded' where order_id = v_order.order_id;
      return;
    end if;

    -- v_order.status in ('paid', 'refund_pending')
    update public.payment_orders set status = 'refunded' where order_id = v_order.order_id;

    if v_order.user_id is not null then
      select coalesce(ub.download_credits, 0), coalesce(ub.meme_credits, 0)
      into v_normal, v_meme
      from public.user_billing ub
      where ub.user_id = v_order.user_id
      for update;

      if v_order.pack_id = 'meme' then
        v_had_unused := v_meme >= v_order.credits;
        perform public.add_user_credits(v_order.user_id, 0, -v_order.credits);
      else
        v_had_unused := v_normal >= v_order.credits;
        perform public.add_user_credits(v_order.user_id, -v_order.credits, 0);
      end if;

      if not v_had_unused then
        update public.links set is_active = false where user_id = v_order.user_id;
      end if;
    end if;
  end if;
end;
$$;

revoke all on function public.process_refund_order(text, text, text) from public, anon, authenticated;
grant execute on function public.process_refund_order(text, text, text) to service_role;

alter table public.payment_orders
  drop constraint if exists payment_status_valid;
alter table public.payment_orders
  add constraint payment_status_valid check (status in ('created', 'paid', 'refund_pending', 'refunded'));

alter table public.payment_orders enable row level security;

drop policy if exists "Users read own payment orders" on public.payment_orders;
create policy "Users read own payment orders"
  on public.payment_orders for select
  using (auth.uid() = user_id);

-- History of downloaded QR codes per user account
create table if not exists public.downloaded_qrs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  target_url text not null,
  kind text not null check (kind in ('normal', 'meme')),
  format text not null check (format in ('png', 'svg')),
  dot_style text not null default 'rounded',
  fg_color text not null default '#111827',
  bg_color text not null default '#ffffff',
  meme_template text,
  meme_headline text,
  created_at timestamptz not null default now()
);

create index if not exists downloaded_qrs_user_idx on public.downloaded_qrs (user_id, created_at desc);

alter table public.downloaded_qrs enable row level security;

drop policy if exists "Users read own downloaded_qrs" on public.downloaded_qrs;
create policy "Users read own downloaded_qrs"
  on public.downloaded_qrs for select
  using (auth.uid() = user_id);

-- User profile & age verification (no DOB/phone/Aadhaar stored)
create table if not exists public.user_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text,
  avatar_url text,
  auth_provider text,
  signup_source text,
  country text,
  is_adult boolean not null default false,
  age_verified_at timestamptz not null default now(),
  terms_accepted_at timestamptz,
  last_seen_at timestamptz not null default now()
);

alter table public.user_profiles
  add column if not exists email text,
  add column if not exists full_name text,
  add column if not exists avatar_url text,
  add column if not exists auth_provider text,
  add column if not exists signup_source text,
  add column if not exists country text,
  add column if not exists terms_accepted_at timestamptz,
  add column if not exists last_seen_at timestamptz not null default now();

alter table public.user_profiles
  alter column is_adult set default false;

alter table public.user_profiles enable row level security;

drop policy if exists "Users read own profile" on public.user_profiles;
create policy "Users read own profile"
  on public.user_profiles for select
  using (auth.uid() = user_id);

-- Auto-populate user_profiles whenever a new user signs up (Google, GitHub, Email)
create or replace function public.handle_new_user_profile()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_profiles (
    user_id,
    email,
    full_name,
    avatar_url,
    auth_provider,
    is_adult,
    last_seen_at
  )
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', new.raw_user_meta_data->>'user_name'),
    new.raw_user_meta_data->>'avatar_url',
    coalesce(new.raw_app_meta_data->>'provider', 'email'),
    false,
    now()
  )
  on conflict (user_id) do update
  set
    email = coalesce(excluded.email, public.user_profiles.email),
    full_name = coalesce(excluded.full_name, public.user_profiles.full_name),
    avatar_url = coalesce(excluded.avatar_url, public.user_profiles.avatar_url),
    auth_provider = coalesce(excluded.auth_provider, public.user_profiles.auth_provider),
    last_seen_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute function public.handle_new_user_profile();

-- Backfill all existing auth.users into user_profiles
insert into public.user_profiles (
  user_id,
  email,
  full_name,
  avatar_url,
  auth_provider,
  is_adult,
  last_seen_at
)
select
  u.id,
  u.email,
  coalesce(u.raw_user_meta_data->>'full_name', u.raw_user_meta_data->>'name', u.raw_user_meta_data->>'user_name'),
  u.raw_user_meta_data->>'avatar_url',
  coalesce(u.raw_app_meta_data->>'provider', 'email'),
  false,
  coalesce(u.last_sign_in_at, u.created_at, now())
from auth.users u
on conflict (user_id) do update
set
  email = coalesce(excluded.email, public.user_profiles.email),
  full_name = coalesce(excluded.full_name, public.user_profiles.full_name),
  avatar_url = coalesce(excluded.avatar_url, public.user_profiles.avatar_url),
  auth_provider = coalesce(excluded.auth_provider, public.user_profiles.auth_provider);

-- Customer feedback & reviews submitted after payment
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  order_id text,
  pack_id text,
  rating integer not null check (rating between 1 and 5),
  comment text not null check (char_length(comment) between 1 and 1000),
  reviewer_name text,
  created_at timestamptz not null default now()
);

create index if not exists reviews_user_id_idx on public.reviews (user_id, created_at desc);

alter table public.reviews enable row level security;

drop policy if exists "Users read own reviews" on public.reviews;
create policy "Users read own reviews"
  on public.reviews for select
  using (auth.uid() = user_id);
