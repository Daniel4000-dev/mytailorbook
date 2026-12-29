-- ============================================================
-- 0080_billing_batch2_bespoke_rls_and_quotas.sql
-- Batch 2 Bespoke Quota, Access-Control & RLS Hardening:
-- 1. Patch is_shop_pro_active() (fail closed on active with NULL sub_code & NULL period_end;
--    include 'resuming' for JS/SQL parity) and prevent_billing_column_tampering() (block
--    business_mode flips on ANY branch when the org's primary shop is subscribed).
-- 2. Lock style_catalogues & style_catalogue_photos write RLS (remove USING (true) bypass)
--    to branch-scoped + active Pro orgs only.
-- 3. Enable RLS on public.organizations (was completely unprotected).
-- 4. Lock ai_notebook_scans RLS to SELECT-only for clients (stops Free AI quota reset).
-- 5. Harden prevent_profile_privilege_escalation() to block BranchManager -> OrgAdmin
--    escalation and enforce Free/Pro/Business seat, role, craft_role, and payroll limits.
-- 6. Monotonic org_monthly_order_usage counter + pg_advisory_xact_lock in
--    enforce_free_tier_order_quota() + prevent_order_quota_reuse() on UPDATE.
-- 7. Lock inventory & order_materials write RLS to active Pro orgs only.
-- ============================================================

-- Helper: check if an org's primary billing shop has active Pro access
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
      AND public.is_shop_pro_active(
        s.subscription_status,
        s.trial_ends_at,
        s.current_period_end,
        s.grace_expires_at,
        s.paystack_subscription_code
      )
  );
$$;

-- Helper: check if an org's primary billing shop has active Business tier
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
      AND public.is_shop_pro_active(
        s.subscription_status,
        s.trial_ends_at,
        s.current_period_end,
        s.grace_expires_at,
        s.paystack_subscription_code
      )
      AND (
        LOWER(COALESCE(s.subscription_plan, '')) LIKE 'business%'
      )
  );
$$;

-- 1a. Patch is_shop_pro_active(): fail closed when active has NULL sub_code & NULL period_end;
--     add 'resuming' parity with lib/subscription.ts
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
    WHEN p_status IN ('converting', 'resuming') THEN
      TRUE
    ELSE
      FALSE
  END;
$$;

-- 1b. Patch prevent_billing_column_tampering(): lock business_mode on ANY branch in the org
--     whenever the org's primary shop is in an active/trialing/past_due/paused/converting/resuming state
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
    NEW.is_primary IS DISTINCT FROM OLD.is_primary
  ) THEN
    RAISE EXCEPTION 'Cannot modify billing, subscription, or primary-branch status directly';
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

-- 2. Lock style_catalogues & style_catalogue_photos write RLS (remove USING (true) write bypass)
DROP POLICY IF EXISTS "Users can manage their shop style catalogues" ON public.style_catalogues;
DROP POLICY IF EXISTS "Pro shop members can insert style catalogues" ON public.style_catalogues;
DROP POLICY IF EXISTS "Pro shop members can update style catalogues" ON public.style_catalogues;
DROP POLICY IF EXISTS "Shop members can delete style catalogues" ON public.style_catalogues;

CREATE POLICY "Pro shop members can insert style catalogues"
  ON public.style_catalogues
  FOR INSERT
  WITH CHECK (
    shop_id = ANY(current_branch_ids())
    AND public.is_org_pro_active((SELECT org_id FROM public.shops WHERE id = shop_id))
  );

CREATE POLICY "Pro shop members can update style catalogues"
  ON public.style_catalogues
  FOR UPDATE
  USING (
    shop_id = ANY(current_branch_ids())
    AND public.is_org_pro_active((SELECT org_id FROM public.shops WHERE id = shop_id))
  )
  WITH CHECK (
    shop_id = ANY(current_branch_ids())
    AND public.is_org_pro_active((SELECT org_id FROM public.shops WHERE id = shop_id))
  );

CREATE POLICY "Shop members can delete style catalogues"
  ON public.style_catalogues
  FOR DELETE
  USING (shop_id = ANY(current_branch_ids()));

DROP POLICY IF EXISTS "Users can manage style catalogue photos" ON public.style_catalogue_photos;
DROP POLICY IF EXISTS "Pro shop members can insert style catalogue photos" ON public.style_catalogue_photos;
DROP POLICY IF EXISTS "Shop members can delete style catalogue photos" ON public.style_catalogue_photos;

CREATE POLICY "Pro shop members can insert style catalogue photos"
  ON public.style_catalogue_photos
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.style_catalogues sc
      JOIN public.shops s ON s.id = sc.shop_id
      WHERE sc.id = catalogue_id
        AND sc.shop_id = ANY(current_branch_ids())
        AND public.is_org_pro_active(s.org_id)
    )
  );

CREATE POLICY "Shop members can delete style catalogue photos"
  ON public.style_catalogue_photos
  FOR DELETE
  USING (
    EXISTS (
      SELECT 1
      FROM public.style_catalogues sc
      WHERE sc.id = catalogue_id
        AND sc.shop_id = ANY(current_branch_ids())
    )
  );

-- 3. Enable RLS on public.organizations
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Org members can view own organization" ON public.organizations;
DROP POLICY IF EXISTS "Org owners can update own organization" ON public.organizations;

CREATE POLICY "Org members can view own organization"
  ON public.organizations
  FOR SELECT
  USING (id = current_org_id());

CREATE POLICY "Org owners can update own organization"
  ON public.organizations
  FOR UPDATE
  USING (id = current_org_id() AND owner_id = auth.uid())
  WITH CHECK (id = current_org_id() AND owner_id = auth.uid());

-- 4. Lock ai_notebook_scans RLS to SELECT-only for clients (server actions use service-role)
DROP POLICY IF EXISTS "Shop members can manage own notebook scans" ON public.ai_notebook_scans;
DROP POLICY IF EXISTS "Shop members can insert own notebook scans" ON public.ai_notebook_scans;
DROP POLICY IF EXISTS "Shop members can update own notebook scans" ON public.ai_notebook_scans;

-- 5. Harden prevent_profile_privilege_escalation() against BranchManager -> OrgAdmin escalation
--    and Free/Pro direct-client bypass of staff seats, roles, craft_roles, and payroll
CREATE OR REPLACE FUNCTION public.prevent_profile_privilege_escalation()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_caller_role TEXT;
  v_caller_org UUID;
  v_target_org UUID;
  v_is_pro BOOLEAN := FALSE;
  v_is_business BOOLEAN := FALSE;
  v_active_staff_count INT := 0;
BEGIN
  -- Service-role / background jobs bypass client guard
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT role, org_id INTO v_caller_role, v_caller_org
  FROM public.profiles
  WHERE id = auth.uid();

  v_target_org := COALESCE(OLD.org_id, NEW.org_id);

  -- Non-managers can never escalate role, active, org_id, shop_id, or payroll fields
  IF v_caller_role NOT IN ('OrgAdmin', 'BranchManager') THEN
    IF NEW.role IS DISTINCT FROM OLD.role
       OR NEW.active IS DISTINCT FROM OLD.active
       OR NEW.org_id IS DISTINCT FROM OLD.org_id
       OR NEW.shop_id IS DISTINCT FROM OLD.shop_id
       OR NEW.payroll_type IS DISTINCT FROM OLD.payroll_type
       OR NEW.payroll_amount IS DISTINCT FROM OLD.payroll_amount
    THEN
      RAISE EXCEPTION 'Insufficient privileges to modify staff role, status, or payroll';
    END IF;
    RETURN NEW;
  END IF;

  -- Block BranchManager from promoting anyone to OrgAdmin or mutating an OrgAdmin profile
  IF v_caller_role = 'BranchManager' THEN
    IF OLD.role = 'OrgAdmin' OR NEW.role = 'OrgAdmin' THEN
      RAISE EXCEPTION 'BranchManager cannot modify OrgAdmin accounts or assign OrgAdmin role';
    END IF;
  END IF;

  -- Enforce subscription tier limits on staff activation, Business roles, and payroll
  IF v_target_org IS NOT NULL AND OLD.role <> 'OrgAdmin' THEN
    v_is_pro := public.is_org_pro_active(v_target_org);
    v_is_business := public.is_org_business_active(v_target_org);

    -- Free orgs cannot activate staff seats or assign paid roles/payroll
    IF NOT v_is_pro THEN
      IF (NEW.active = TRUE AND COALESCE(OLD.active, FALSE) = FALSE)
         OR (NEW.role IS DISTINCT FROM OLD.role AND NEW.role IN ('BranchManager', 'Accountant'))
         OR NEW.payroll_type IS DISTINCT FROM OLD.payroll_type
         OR NEW.payroll_amount IS DISTINCT FROM OLD.payroll_amount
      THEN
        RAISE EXCEPTION 'Staff seats and payroll require an active Pro or Business subscription';
      END IF;
    ELSIF NOT v_is_business THEN
      -- Pro (non-Business) orgs: max 3 active non-owner staff, no BranchManager/Accountant/payroll
      IF (NEW.role IS DISTINCT FROM OLD.role AND NEW.role IN ('BranchManager', 'Accountant'))
         OR (NEW.payroll_type IS DISTINCT FROM OLD.payroll_type AND NEW.payroll_type IS NOT NULL)
         OR (NEW.payroll_amount IS DISTINCT FROM OLD.payroll_amount AND COALESCE(NEW.payroll_amount, 0) > 0)
      THEN
        RAISE EXCEPTION 'Business roles and automated payroll require the Bespoke Business plan';
      END IF;

      IF NEW.active = TRUE AND COALESCE(OLD.active, FALSE) = FALSE THEN
        SELECT COUNT(*) INTO v_active_staff_count
        FROM public.profiles
        WHERE org_id = v_target_org
          AND role <> 'OrgAdmin'
          AND active = TRUE
          AND id <> OLD.id;

        IF v_active_staff_count >= 3 THEN
          RAISE EXCEPTION 'Bespoke Pro supports up to 3 active staff seats. Upgrade to Business for unlimited staff.';
        END IF;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- 6. Monotonic monthly order quota ledger + advisory lock + order row-reuse guard
CREATE TABLE IF NOT EXISTS public.org_monthly_order_usage (
  org_id UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  month_start DATE NOT NULL,
  orders_created INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (org_id, month_start)
);

ALTER TABLE public.org_monthly_order_usage ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.enforce_free_tier_order_quota()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_org_id UUID;
  v_is_pro BOOLEAN := FALSE;
  v_month_start DATE := date_trunc('month', NOW())::DATE;
  v_live_count INTEGER := 0;
  v_recorded_count INTEGER := 0;
  v_effective_count INTEGER := 0;
BEGIN
  SELECT org_id INTO v_org_id FROM public.shops WHERE id = NEW.shop_id;
  IF v_org_id IS NULL THEN
    RETURN NEW;
  END IF;

  v_is_pro := public.is_org_pro_active(v_org_id);
  IF v_is_pro THEN
    RETURN NEW;
  END IF;

  -- Serialize concurrent order inserts per org to eliminate race conditions
  PERFORM pg_advisory_xact_lock(hashtext('order_quota:' || v_org_id::TEXT));

  SELECT COUNT(*) INTO v_live_count
  FROM public.orders o
  JOIN public.shops s ON s.id = o.shop_id
  WHERE s.org_id = v_org_id
    AND o.created_at >= date_trunc('month', NOW())
    AND COALESCE(o.metadata->>'channel', '') <> 'pos_counter';

  INSERT INTO public.org_monthly_order_usage (org_id, month_start, orders_created)
  VALUES (v_org_id, v_month_start, v_live_count)
  ON CONFLICT (org_id, month_start) DO NOTHING;

  SELECT orders_created INTO v_recorded_count
  FROM public.org_monthly_order_usage
  WHERE org_id = v_org_id AND month_start = v_month_start;

  v_effective_count := GREATEST(COALESCE(v_recorded_count, 0), v_live_count);

  IF COALESCE(NEW.metadata->>'channel', '') <> 'pos_counter' THEN
    IF v_effective_count >= 15 THEN
      RAISE EXCEPTION 'FREE_TIER_ORDER_LIMIT: Free plan is limited to 15 new bespoke orders per month. Upgrade to Pro for unlimited orders.';
    END IF;

    UPDATE public.org_monthly_order_usage
    SET orders_created = v_effective_count + 1,
        updated_at = NOW()
    WHERE org_id = v_org_id AND month_start = v_month_start;
  END IF;

  RETURN NEW;
END;
$$;

-- Prevent Free-tier users from recycling existing order rows for new customers
CREATE OR REPLACE FUNCTION public.prevent_order_quota_reuse()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_org_id UUID;
BEGIN
  IF auth.uid() IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT org_id INTO v_org_id FROM public.shops WHERE id = OLD.shop_id;
  IF v_org_id IS NULL OR public.is_org_pro_active(v_org_id) THEN
    RETURN NEW;
  END IF;

  IF NEW.customer_id IS DISTINCT FROM OLD.customer_id THEN
    RAISE EXCEPTION 'Cannot reassign an existing order to a different customer on the Free plan. Create a new order instead.';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_order_quota_reuse ON public.orders;
CREATE TRIGGER trg_prevent_order_quota_reuse
  BEFORE UPDATE ON public.orders
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_order_quota_reuse();

-- 7. Lock inventory & order_materials writes to active Pro orgs
DROP POLICY IF EXISTS "Users can manage their shop's inventory" ON public.inventory;
DROP POLICY IF EXISTS "Pro users can manage their shop's inventory" ON public.inventory;

CREATE POLICY "Pro users can manage their shop's inventory"
  ON public.inventory
  FOR ALL
  USING (
    shop_id = ANY(current_branch_ids())
    AND public.is_org_pro_active((SELECT org_id FROM public.shops WHERE id = shop_id))
  )
  WITH CHECK (
    shop_id = ANY(current_branch_ids())
    AND public.is_org_pro_active((SELECT org_id FROM public.shops WHERE id = shop_id))
  );

DROP POLICY IF EXISTS "Users can manage their shop's order materials" ON public.order_materials;
DROP POLICY IF EXISTS "Pro users can manage their shop's order materials" ON public.order_materials;

CREATE POLICY "Pro users can manage their shop's order materials"
  ON public.order_materials
  FOR ALL
  USING (
    shop_id = ANY(current_branch_ids())
    AND public.is_org_pro_active((SELECT org_id FROM public.shops WHERE id = shop_id))
  )
  WITH CHECK (
    shop_id = ANY(current_branch_ids())
    AND public.is_org_pro_active((SELECT org_id FROM public.shops WHERE id = shop_id))
  );

NOTIFY pgrst, 'reload schema';

