-- ============================================================
-- 0077_deleted_accounts_log.sql
-- Permanent, privacy-safe log of self-deleted shop & staff accounts
-- so Admin telemetry survives `shops` and `auth.users` cascade deletes.
-- ============================================================

create table if not exists deleted_accounts_log (
  id uuid primary key default gen_random_uuid(),
  account_type text not null check (account_type in ('shop', 'staff')),
  shop_id text,
  org_id text,
  shop_name text,
  owner_name text,
  subscription_status text,
  subscription_plan text,
  orders_count integer not null default 0,
  customers_count integer not null default 0,
  staff_count integer not null default 0,
  streak_current integer not null default 0,
  streak_best integer not null default 0,
  xp integer not null default 0,
  shop_created_at timestamptz,
  deleted_at timestamptz not null default now()
);

create index if not exists idx_deleted_accounts_log_deleted_at
  on deleted_accounts_log (deleted_at desc);

alter table deleted_accounts_log enable row level security;

