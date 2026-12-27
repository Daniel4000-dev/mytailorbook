-- ============================================================
-- 0073_billing_integrity_and_trial_scheduling.sql
-- 1. Restores 'converting' and 'conversion_failed' dropped by 0070,
--    and adds 'resuming' for atomic pause-resume concurrency safety.
-- 2. Adds trial_verification_reference, trial_refund_status, and
--    trial_subscription_scheduled_at for halfway-failure recovery.
-- 3. Restores paystack_environment in prevent_billing_column_tampering().
-- 4. Enforces trial expiry, grace expiry, and paused paid-through access
--    in DB-level order-quota and photo-cap triggers.
-- ============================================================

-- 1. Add recovery & refund tracking columns
ALTER TABLE shops
  ADD COLUMN IF NOT EXISTS trial_verification_reference TEXT,
  ADD COLUMN IF NOT EXISTS trial_refund_status TEXT
    CHECK (trial_refund_status IN ('pending', 'processing', 'processed', 'failed')),
  ADD COLUMN IF NOT EXISTS trial_subscription_scheduled_at TIMESTAMPTZ;

-- 2. Restore complete subscription_status CHECK constraint
ALTER TABLE shops DROP CONSTRAINT IF EXISTS shops_subscription_status_check;
ALTER TABLE shops ADD CONSTRAINT shops_subscription_status_check
  CHECK (subscription_status IN (
    'free',
    'trialing',
    'converting',
    'conversion_failed',
    'active',
    'past_due',
    'canceled',
    'paused',
    'resuming'
  ));

-- 3. Restore paystack_environment and protect new billing columns in tampering guard
CREATE OR REPLACE FUNCTION prevent_billing_column_tampering()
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
    NEW.trial_subscription_scheduled_at IS DISTINCT FROM OLD.trial_subscription_scheduled_at
  ) THEN
    RAISE EXCEPTION 'Cannot modify billing, subscription, or pause status directly';
  END IF;
  RETURN NEW;
END;
$$;

-- 4. Helper function for DB-level Pro access enforcement (respects trial expiry,
--    grace window, and remaining paid period on paused/canceled subscriptions)
CREATE OR REPLACE FUNCTION is_shop_pro_active(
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
      (p_grace_expires_at IS NULL OR p_grace_expires_at > NOW())
    WHEN p_status = 'paused' THEN
      (p_current_period_end IS NOT NULL AND p_current_period_end > NOW())
    WHEN p_status = 'converting' THEN
      TRUE
    ELSE
      FALSE
  END;
$$;

-- 5. Update DB-level order quota trigger to enforce trial/grace/paid-through windows
CREATE OR REPLACE FUNCTION enforce_free_tier_order_quota()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  target_org_id UUID;
  is_premium BOOLEAN;
  order_count INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT org_id INTO target_org_id FROM shops WHERE id = NEW.shop_id;

  SELECT is_shop_pro_active(
    subscription_status,
    trial_ends_at,
    current_period_end,
    grace_expires_at,
    paystack_subscription_code
  ) INTO is_premium
  FROM shops
  WHERE org_id = target_org_id AND is_primary = TRUE;

  IF COALESCE(is_premium, FALSE) THEN
    RETURN NEW;
  END IF;

  SELECT COUNT(*) INTO order_count
  FROM orders
  WHERE shop_id IN (SELECT id FROM shops WHERE org_id = target_org_id)
    AND created_at >= date_trunc('month', NOW());

  IF order_count >= 15 THEN
    RAISE EXCEPTION 'Free plan limit reached: 15 orders this month. Upgrade to keep creating orders.';
  END IF;

  RETURN NEW;
END;
$$;

-- 6. Update DB-level photo cap trigger to enforce trial/grace/paid-through windows
CREATE OR REPLACE FUNCTION enforce_free_tier_photo_cap()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  target_org_id UUID;
  is_premium BOOLEAN;
  progress_photo_limit CONSTANT INTEGER := 5;
  inspiration_photo_limit CONSTANT INTEGER := 3;
  progress_count INTEGER;
  inspiration_count INTEGER;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT org_id INTO target_org_id FROM shops WHERE id = NEW.shop_id;

  SELECT is_shop_pro_active(
    subscription_status,
    trial_ends_at,
    current_period_end,
    grace_expires_at,
    paystack_subscription_code
  ) INTO is_premium
  FROM shops
  WHERE org_id = target_org_id AND is_primary = TRUE;

  IF COALESCE(is_premium, FALSE) THEN
    RETURN NEW;
  END IF;

  progress_count := jsonb_array_length(COALESCE(NEW.images, '[]'::jsonb));
  inspiration_count := COALESCE(array_length(NEW.inspiration_images, 1), 0);

  IF progress_count > progress_photo_limit THEN
    RAISE EXCEPTION 'Free plan limit reached: % progress photos per order. Upgrade to add more.', progress_photo_limit;
  END IF;

  IF inspiration_count > inspiration_photo_limit THEN
    RAISE EXCEPTION 'Free plan limit reached: % inspiration photos per order. Upgrade to add more.', inspiration_photo_limit;
  END IF;

  RETURN NEW;
END;
$$;
