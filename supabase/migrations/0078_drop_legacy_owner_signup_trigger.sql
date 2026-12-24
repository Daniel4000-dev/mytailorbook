-- ============================================================
-- 0078_drop_legacy_owner_signup_trigger.sql
-- Removes the obsolete 0004_signup_trigger (`on_auth_user_created` /
-- `handle_new_owner_signup`). Shop & profile creation now happens
-- exclusively in `completeOnboarding` with role='OrgAdmin'.
-- Leaving the old trigger active caused any auth user created with
-- `shop_name` in user_metadata (such as staff invites) to attempt
-- inserting role='Owner', violating `profiles_role_check` (23514).
-- ============================================================

drop trigger if exists on_auth_user_created on auth.users;
drop function if exists handle_new_owner_signup();

