-- ============================================================
-- 0082_rls_block_deactivated_staff.sql
-- Hardens `current_org_id()` and `current_branch_ids()` so that
-- deactivating a staff member (`profiles.active = false`) cuts off
-- all Postgres RLS read/write access to customers, orders, payments,
-- and shop data immediately — even before their JWT expires.
-- ============================================================

create or replace function current_org_id()
returns uuid
language sql
security definer
stable
as $$
  select org_id
  from profiles
  where id = auth.uid()
    and coalesce(active, true) = true
$$;

create or replace function current_branch_ids()
returns uuid[]
language sql
security definer
stable
as $$
  select case
    when not exists (
      select 1 from profiles
      where id = auth.uid()
        and coalesce(active, true) = true
    ) then '{}'::uuid[]
    when (select role from profiles where id = auth.uid()) = 'OrgAdmin'
      then coalesce(
        (select array_agg(id) from shops where org_id = (select org_id from profiles where id = auth.uid())),
        '{}'::uuid[]
      )
    else coalesce(
      (
        select array_agg(distinct branch_id) from (
          select shop_id as branch_id from profiles where id = auth.uid()
          union
          select branch_id from profile_branch_access where profile_id = auth.uid()
        ) granted
      ),
      '{}'::uuid[]
    )
  end
$$;
