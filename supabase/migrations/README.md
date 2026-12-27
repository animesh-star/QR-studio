# Database Migrations

Schema changes are tracked sequentially in `supabase/migrations/`:

- `0001_initial_schema.sql` — Baseline schema (`links`, `user_billing`, `payment_orders`, `trial_claims`, `increment_link_scans`, `add_user_credits`, and `qr-images` storage bucket + RLS policies).

## Applying a Migration
Run the migration file in **Supabase Dashboard → SQL Editor** (or via `supabase db push` if using the Supabase CLI). All statements use `if not exists` / `drop policy if exists` so they are repeatable without dropping existing user data.

## Rollback Guidance
- New columns or functions should be added in a new numbered file (`0002_...sql`).
- Never drop tables or columns with user data without taking a Supabase database backup first.
