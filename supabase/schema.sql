-- Run this in Supabase SQL Editor (safe to re-run)

create table if not exists public.links (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  target_url text not null,
  scans integer not null default 0,
  user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint slug_format check (slug ~ '^[a-zA-Z0-9_-]{3,32}$'),
  constraint target_url_protocol check (target_url ~ '^https?://')
);

create index if not exists links_slug_idx on public.links (slug);

alter table public.links enable row level security;

-- Public read access for resolving short links
drop policy if exists "Public read links" on public.links;
create policy "Public read links"
  on public.links for select
  using (true);

-- Authenticated users can manage their own links (server routes use service_role)
drop policy if exists "Authenticated users insert own links" on public.links;
create policy "Authenticated users insert own links"
  on public.links for insert
  with check (auth.uid() = user_id);

drop policy if exists "Authenticated users update own links" on public.links;
create policy "Authenticated users update own links"
  on public.links for update
  using (auth.uid() = user_id);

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
