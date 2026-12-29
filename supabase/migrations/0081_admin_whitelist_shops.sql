-- ============================================================
-- 0081_admin_whitelist_shops.sql
-- Admin VIP Whitelist / Unwhitelist Support:
-- 1. Add is_whitelisted, whitelisted_at, whitelisted_reason to public.shops.
-- 2. Lock all whitelist columns in prevent_billing_column_tampering() so only
--    service-role / Platform Admins can modify them.
-- 3. Update is_org_pro_active() & is_org_business_active() to honor is_whitelisted.
-- ============================================================

ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS is_whitelisted BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS whitelisted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS whitelisted_reason TEXT;

CREATE OR REPLACE FUNCTION public.is_org_pro_active(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.shops s
    WHERE s.org_id = p_org_id
      AND s.is_primary = TRUE
      AND (
        s.is_whitelisted = TRUE
        OR public.is_shop_pro_active(
          s.subscription_status,
          s.trial_ends_at,
          s.current_period_end,
          s.grace_expires_at,
          s.paystack_subscription_code
        )
      )
  );
$$;

CREATE OR REPLACE FUNCTION public.is_org_business_active(p_org_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.shops s
    WHERE s.org_id = p_org_id
      AND s.is_primary = TRUE
      AND (
        s.is_whitelisted = TRUE
        OR public.is_shop_pro_active(
          s.subscription_status,
          s.trial_ends_at,
          s.current_period_end,
          s.grace_expires_at,
          s.paystack_subscription_code
        )
      )
      AND LOWER(COALESCE(s.subscription_plan, '')) LIKE 'business%'
  );
$$;

CREATE OR REPLACE FUNCTION public.prevent_billing_column_tampering()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_org_has_active_billing BOOLEAN := FALSE;
BEGIN
  IF auth.uid() IS NOT NULL AND (
    NEW.subscription_status IS DISTINCT FROM OLD.subscription_status OR
    NEW.subscription_plan IS DISTINCT FROM OLD.subscription_plan OR
    NEW.paystack_customer_code IS DISTINCT FROM OLD.paystack_customer_code OR
    NEW.paystack_subscription_code IS DISTINCT FROM OLD.paystack_subscription_code OR
    NEW.current_period_end IS DISTINCT FROM OLD.current_period_end OR
    NEW.grace_expires_at IS DISTINCT FROM OLD.grace_expires_at OR
    NEW.last_billing_reminder_sent_at IS DISTINCT FROM OLD.last_billing_reminder_sent_at OR
    NEW.trial_ends_at IS DISTINCT FROM OLD.trial_ends_at OR
    NEW.trial_used_at IS DISTINCT FROM OLD.trial_used_at OR
    NEW.paystack_authorization_code IS DISTINCT FROM OLD.paystack_authorization_code OR
    NEW.trial_plan_code IS DISTINCT FROM OLD.trial_plan_code OR
    NEW.paystack_environment IS DISTINCT FROM OLD.paystack_environment OR
    NEW.subscription_paused_at IS DISTINCT FROM OLD.subscription_paused_at OR
    NEW.subscription_pause_ends_at IS DISTINCT FROM OLD.subscription_pause_ends_at OR
    NEW.subscription_pause_months IS DISTINCT FROM OLD.subscription_pause_months OR
    NEW.subscription_pause_reason IS DISTINCT FROM OLD.subscription_pause_reason OR
    NEW.catalogue_photos_purge_warning_sent_at IS DISTINCT FROM OLD.catalogue_photos_purge_warning_sent_at OR
    NEW.catalogue_photos_purged_at IS DISTINCT FROM OLD.catalogue_photos_purged_at OR
    NEW.trial_verification_reference IS DISTINCT FROM OLD.trial_verification_reference OR
    NEW.trial_refund_status IS DISTINCT FROM OLD.trial_refund_status OR
    NEW.trial_subscription_scheduled_at IS DISTINCT FROM OLD.trial_subscription_scheduled_at OR
    NEW.status_transition_started_at IS DISTINCT FROM OLD.status_transition_started_at OR
    NEW.trial_canceled_at IS DISTINCT FROM OLD.trial_canceled_at OR
    NEW.is_primary IS DISTINCT FROM OLD.is_primary OR
    NEW.is_whitelisted IS DISTINCT FROM OLD.is_whitelisted OR
    NEW.whitelisted_at IS DISTINCT FROM OLD.whitelisted_at OR
    NEW.whitelisted_reason IS DISTINCT FROM OLD.whitelisted_reason
  ) THEN
    RAISE EXCEPTION 'Cannot modify billing, subscription, whitelist, or primary-branch status directly';
  END IF;

  IF auth.uid() IS NOT NULL AND NEW.business_mode IS DISTINCT FROM OLD.business_mode THEN
    SELECT EXISTS (
      SELECT 1
      FROM public.shops s
      WHERE s.org_id = OLD.org_id
        AND s.subscription_status IN ('active', 'trialing', 'past_due', 'paused', 'converting', 'resuming')
    ) INTO v_org_has_active_billing;

    IF v_org_has_active_billing THEN
      RAISE EXCEPTION 'Cannot change business_mode while a subscription or trial is active';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

NOTIFY pgrst, 'reload schema';

