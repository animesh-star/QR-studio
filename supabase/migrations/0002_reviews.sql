-- 0002_reviews.sql: Customer feedback & reviews table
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
