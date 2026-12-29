-- ============================================================
-- 0079_billing_p0_hardening.sql
-- P0 Billing & Revenue Protection Hardening:
-- 1. Add status_transition_started_at (watchdog for stuck converting/resuming)
--    and trial_canceled_at (prevents cron 0b from re-scheduling canceled trials).
-- 2. Enforce at most one primary billing shop per org (partial unique index).
-- 3. Lock is_primary and business_mode (during paid/trial/grace/paused states)
--    in prevent_billing_column_tampering().
-- 4. Fail closed on past_due with NULL grace_expires_at in is_shop_pro_active().
-- 5. Create privacy-safe persistent trial_history table (SHA-256 email &
--    Paystack card signature hashes) to stop delete-and-resignup trial farming.
-- ============================================================

-- 1. Transition watchdog & trial cancellation tracking columns
ALTER TABLE public.shops
  ADD COLUMN IF NOT EXISTS status_transition_started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS trial_canceled_at TIMESTAMPTZ;

-- 2. Guarantee at most one is_primary = true shop per org
WITH ranked_primaries AS (
  SELECT id,
         ROW_NUMBER() OVER (PARTITION BY org_id ORDER BY created_at ASC, id ASC) AS rn
  FROM public.shops
  WHERE is_primary = TRUE
)
UPDATE public.shops
SET is_primary = FALSE
WHERE id IN (SELECT id FROM ranked_primaries WHERE rn > 1);

CREATE UNIQUE INDEX IF NOT EXISTS idx_shops_one_primary_per_org
  ON public.shops (org_id)
  WHERE is_primary = TRUE;

-- 3. Harden prevent_billing_column_tampering(): also lock is_primary,
--    status_transition_started_at, trial_canceled_at, and business_mode while subscribed
CREATE OR REPLACE FUNCTION public.prevent_billing_column_tampering()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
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
    NEW.is_primary IS DISTINCT FROM OLD.is_primary
  ) THEN
    RAISE EXCEPTION 'Cannot modify billing, subscription, or primary-branch status directly';
  END IF;

  IF auth.uid() IS NOT NULL
     AND NEW.business_mode IS DISTINCT FROM OLD.business_mode
     AND OLD.subscription_status IN ('active', 'trialing', 'past_due', 'paused', 'converting', 'resuming')
  THEN
    RAISE EXCEPTION 'Cannot change business_mode while a subscription or trial is active';
  END IF;

  RETURN NEW;
END;
$$;

-- 4. Fail closed when past_due has NULL grace_expires_at
CREATE OR REPLACE FUNCTION public.is_shop_pro_active(
  p_status TEXT,
  p_trial_ends_at TIMESTAMPTZ,
  p_current_period_end TIMESTAMPTZ,
  p_grace_expires_at TIMESTAMPTZ,
  p_sub_code TEXT
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT CASE
    WHEN p_status = 'active' THEN
      (p_sub_code IS NOT NULL OR p_current_period_end IS NULL OR p_current_period_end > NOW())
    WHEN p_status = 'trialing' THEN
      (p_trial_ends_at IS NOT NULL AND p_trial_ends_at > NOW())
    WHEN p_status = 'past_due' THEN
      (p_grace_expires_at IS NOT NULL AND p_grace_expires_at > NOW())
    WHEN p_status = 'paused' THEN
      (p_current_period_end IS NOT NULL AND p_current_period_end > NOW())
    WHEN p_status = 'converting' THEN
      TRUE
    ELSE
      FALSE
  END;
$$;

-- 5. Persistent privacy-safe trial_history table (service-role only, survives shop/account deletion)
CREATE TABLE IF NOT EXISTS public.trial_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email_hash TEXT,
  card_signature_hash TEXT,
  shop_id TEXT,
  org_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_trial_history_email_hash
  ON public.trial_history (email_hash)
  WHERE email_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_trial_history_card_sig_hash
  ON public.trial_history (card_signature_hash)
  WHERE card_signature_hash IS NOT NULL;

ALTER TABLE public.trial_history ENABLE ROW LEVEL SECURITY;
