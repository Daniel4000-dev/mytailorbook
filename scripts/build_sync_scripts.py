"""Generates the three reviewed SQL sync scripts. Run: python3 scripts/build_sync_scripts.py"""

SLUGS = r"""
-- ---- Entity slugs (migration 0067) ----
ALTER TABLE orders ADD COLUMN IF NOT EXISTS slug text;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS slug text;
ALTER TABLE style_catalogues ADD COLUMN IF NOT EXISTS slug text;

CREATE OR REPLACE FUNCTION public.slugify_text(input text, max_len int DEFAULT 32)
RETURNS text LANGUAGE sql IMMUTABLE AS $f$
  SELECT trim(both '-' FROM left(regexp_replace(lower(coalesce(input, '')), '[^a-z0-9]+', '-', 'g'), max_len));
$f$;

-- The free-tier photo cap trigger fires on every orders UPDATE; pause it for the backfill only.
ALTER TABLE orders DISABLE TRIGGER trg_enforce_free_tier_photo_cap;

UPDATE orders SET slug = CASE
  WHEN btrim(coalesce(customer_name, '') || ' ' || coalesce(style_name, order_details, '')) <> ''
  THEN public.slugify_text(coalesce(customer_name, '') || '-' || coalesce(style_name, order_details, ''), 36) || '-' || left(replace(id::text, '-', ''), 6)
  ELSE 'order-' || left(replace(id::text, '-', ''), 6) END
WHERE slug IS NULL;

ALTER TABLE orders ENABLE TRIGGER trg_enforce_free_tier_photo_cap;

UPDATE customers SET slug = CASE
  WHEN btrim(coalesce(full_name, '')) <> ''
  THEN public.slugify_text(full_name, 28) || '-' || left(replace(id::text, '-', ''), 6)
  ELSE 'client-' || left(replace(id::text, '-', ''), 6) END
WHERE slug IS NULL;

UPDATE style_catalogues SET slug = CASE
  WHEN btrim(coalesce(title, '')) <> ''
  THEN public.slugify_text(title, 32) || '-' || left(replace(id::text, '-', ''), 6)
  ELSE 'lookbook-' || left(replace(id::text, '-', ''), 6) END
WHERE slug IS NULL;

CREATE OR REPLACE FUNCTION public.set_order_slug() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE base text;
BEGIN
  IF NEW.slug IS NULL OR btrim(NEW.slug) = '' THEN
    base := public.slugify_text(coalesce(NEW.customer_name, '') || '-' || coalesce(NEW.style_name, NEW.order_details, ''), 36);
    IF base = '' THEN base := 'order'; END IF;
    NEW.slug := base || '-' || left(replace(NEW.id::text, '-', ''), 6);
  END IF;
  RETURN NEW;
END; $f$;
DROP TRIGGER IF EXISTS trg_orders_set_slug ON orders;
CREATE TRIGGER trg_orders_set_slug BEFORE INSERT OR UPDATE OF customer_name, style_name, order_details ON orders
FOR EACH ROW EXECUTE FUNCTION public.set_order_slug();

CREATE OR REPLACE FUNCTION public.set_customer_slug() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE base text;
BEGIN
  IF NEW.slug IS NULL OR btrim(NEW.slug) = '' THEN
    base := public.slugify_text(coalesce(NEW.full_name, ''), 28);
    IF base = '' THEN base := 'client'; END IF;
    NEW.slug := base || '-' || left(replace(NEW.id::text, '-', ''), 6);
  END IF;
  RETURN NEW;
END; $f$;
DROP TRIGGER IF EXISTS trg_customers_set_slug ON customers;
CREATE TRIGGER trg_customers_set_slug BEFORE INSERT OR UPDATE OF full_name ON customers
FOR EACH ROW EXECUTE FUNCTION public.set_customer_slug();

CREATE OR REPLACE FUNCTION public.set_catalogue_slug() RETURNS trigger LANGUAGE plpgsql AS $f$
DECLARE base text;
BEGIN
  IF NEW.slug IS NULL OR btrim(NEW.slug) = '' THEN
    base := public.slugify_text(coalesce(NEW.title, ''), 32);
    IF base = '' THEN base := 'lookbook'; END IF;
    NEW.slug := base || '-' || left(replace(NEW.id::text, '-', ''), 6);
  END IF;
  RETURN NEW;
END; $f$;
DROP TRIGGER IF EXISTS trg_style_catalogues_set_slug ON style_catalogues;
CREATE TRIGGER trg_style_catalogues_set_slug BEFORE INSERT OR UPDATE OF title ON style_catalogues
FOR EACH ROW EXECUTE FUNCTION public.set_catalogue_slug();

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_slug ON orders(slug);
CREATE UNIQUE INDEX IF NOT EXISTS idx_customers_slug ON customers(slug);
CREATE UNIQUE INDEX IF NOT EXISTS idx_style_catalogues_slug ON style_catalogues(slug);
"""

CIRCLE_MEMBERS = r"""
-- ---- circle_members (migration 0068) ----
CREATE TABLE IF NOT EXISTS circle_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  buddy_shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'sabbatical', 'dormant')),
  sabbatical_reason TEXT,
  sabbatical_started_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(shop_id, buddy_shop_id)
);
CREATE INDEX IF NOT EXISTS idx_circle_members_shop ON circle_members(shop_id);
CREATE INDEX IF NOT EXISTS idx_circle_members_buddy ON circle_members(buddy_shop_id);
ALTER TABLE circle_members ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view circle members for their shop" ON circle_members;
CREATE POLICY "Users can view circle members for their shop" ON circle_members FOR SELECT
  USING (shop_id = ANY(current_branch_ids()) OR buddy_shop_id = ANY(current_branch_ids()));
DROP POLICY IF EXISTS "Users can manage circle members for their shop" ON circle_members;
CREATE POLICY "Users can manage circle members for their shop" ON circle_members FOR ALL
  USING (shop_id = ANY(current_branch_ids()));
INSERT INTO circle_members (shop_id, buddy_shop_id, status)
SELECT id, buddy_shop_id, 'active' FROM shops WHERE buddy_shop_id IS NOT NULL
ON CONFLICT (shop_id, buddy_shop_id) DO NOTHING;
"""

PAUSE_AND_GUARD = r"""
-- ---- Subscription pause + catalogue retention (migration 0070) ----
ALTER TABLE shops
  ADD COLUMN IF NOT EXISTS subscription_paused_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS subscription_pause_ends_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS subscription_pause_months INT CHECK (subscription_pause_months BETWEEN 1 AND 3),
  ADD COLUMN IF NOT EXISTS subscription_pause_reason TEXT,
  ADD COLUMN IF NOT EXISTS catalogue_photos_purge_warning_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS catalogue_photos_purged_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_shops_paused_status_lookup ON shops (subscription_status, subscription_pause_ends_at) WHERE subscription_status = 'paused';
CREATE INDEX IF NOT EXISTS idx_shops_photo_purge_lookup ON shops (subscription_status, catalogue_photos_purge_warning_sent_at)
  WHERE subscription_status = 'free' AND catalogue_photos_purge_warning_sent_at IS NOT NULL;

-- Union of every status either database allows (superset: no existing row can violate it).
ALTER TABLE shops DROP CONSTRAINT IF EXISTS shops_subscription_status_check;
ALTER TABLE shops ADD CONSTRAINT shops_subscription_status_check CHECK (subscription_status IN
  ('free', 'trialing', 'converting', 'conversion_failed', 'active', 'past_due', 'canceled', 'paused'));

-- Unified billing guard (0046 + 0070 columns).
CREATE OR REPLACE FUNCTION prevent_billing_column_tampering()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER AS $f$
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
    NEW.catalogue_photos_purged_at IS DISTINCT FROM OLD.catalogue_photos_purged_at
  ) THEN
    RAISE EXCEPTION 'Cannot modify billing, subscription, or pause status directly';
  END IF;
  RETURN NEW;
END; $f$;
"""

WALLET = r"""
-- ---- Columns the app code uses that staging never received ----
ALTER TABLE customers ADD COLUMN IF NOT EXISTS wallet_balance numeric DEFAULT 0;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS measurements_history jsonb DEFAULT '[]'::jsonb;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS measurements_updated_at timestamptz;
ALTER TABLE size_charts ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE finished_goods ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
"""

PROD_ONLY_SHOPS = r"""
-- ---- shops columns (0046, 0058, 0060, 0061, 0062, 0072) ----
ALTER TABLE shops ADD COLUMN IF NOT EXISTS paystack_environment text CHECK (paystack_environment IN ('test', 'live'));
ALTER TABLE shops ADD COLUMN IF NOT EXISTS rtw_sourcing_method text CHECK (rtw_sourcing_method IN ('in-house', 'wholesale', 'both'));
ALTER TABLE shops ADD COLUMN IF NOT EXISTS work_days JSONB DEFAULT '[1,2,3,4,5,6]';
ALTER TABLE shops ADD COLUMN IF NOT EXISTS vacation_mode BOOLEAN DEFAULT false;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS xp INT DEFAULT 0;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS daily_quests JSONB DEFAULT '{}';
ALTER TABLE shops ADD COLUMN IF NOT EXISTS gems INT DEFAULT 0;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS streak_freezes INT DEFAULT 0;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS referral_code TEXT UNIQUE;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS referred_by_shop_id UUID REFERENCES shops(id) ON DELETE SET NULL;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS referral_reward_claimed BOOLEAN DEFAULT false;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS buddy_shop_id UUID REFERENCES shops(id) ON DELETE SET NULL;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS buddy_streak_count INT DEFAULT 0;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS buddy_last_active_at TIMESTAMPTZ;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS rest_days_used_this_week INT DEFAULT 0;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS last_rest_day_date DATE;
ALTER TABLE shops ADD COLUMN IF NOT EXISTS directory_discoverable BOOLEAN NOT NULL DEFAULT true;

UPDATE shops SET referral_code = 'STITCH-' || UPPER(SUBSTRING(MD5(id::text || clock_timestamp()::text) FROM 1 FOR 6))
WHERE referral_code IS NULL;

-- Existing prod subscribers were billed live; the app now filters billing queries by this column.
UPDATE shops SET paystack_environment = 'live'
WHERE paystack_environment IS NULL AND (paystack_customer_code IS NOT NULL OR paystack_subscription_code IS NOT NULL);

CREATE INDEX IF NOT EXISTS idx_shops_xp_leaderboard ON shops(xp DESC);

-- ---- xp_ledger (0062) ----
CREATE TABLE IF NOT EXISTS xp_ledger (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  amount INT NOT NULL,
  action_type TEXT NOT NULL,
  order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
  description TEXT,
  fingerprint TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_xp_ledger_shop_date ON xp_ledger(shop_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_xp_ledger_fingerprint ON xp_ledger(fingerprint) WHERE fingerprint IS NOT NULL;
ALTER TABLE xp_ledger ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view their shop's xp ledger" ON xp_ledger;
CREATE POLICY "Users can view their shop's xp ledger" ON xp_ledger FOR SELECT USING (shop_id = ANY(current_branch_ids()));

-- ---- circle_requests (0072) ----
CREATE TABLE IF NOT EXISTS circle_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  receiver_shop_id UUID NOT NULL REFERENCES shops(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined', 'cancelled')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(sender_shop_id, receiver_shop_id)
);
CREATE INDEX IF NOT EXISTS idx_circle_requests_receiver ON circle_requests(receiver_shop_id, status);
CREATE INDEX IF NOT EXISTS idx_circle_requests_sender ON circle_requests(sender_shop_id, status);
ALTER TABLE circle_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view circle requests for their shop" ON circle_requests;
CREATE POLICY "Users can view circle requests for their shop" ON circle_requests FOR SELECT
  USING (sender_shop_id = ANY(current_branch_ids()) OR receiver_shop_id = ANY(current_branch_ids()));
DROP POLICY IF EXISTS "Users can insert circle requests from their shop" ON circle_requests;
CREATE POLICY "Users can insert circle requests from their shop" ON circle_requests FOR INSERT
  WITH CHECK (sender_shop_id = ANY(current_branch_ids()));
DROP POLICY IF EXISTS "Users can update circle requests involving their shop" ON circle_requests;
CREATE POLICY "Users can update circle requests involving their shop" ON circle_requests FOR UPDATE
  USING (sender_shop_id = ANY(current_branch_ids()) OR receiver_shop_id = ANY(current_branch_ids()));

-- ---- metadata JSONB (0069) ----
ALTER TABLE orders ADD COLUMN IF NOT EXISTS metadata jsonb DEFAULT '{}'::jsonb;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS metadata jsonb DEFAULT '{}'::jsonb;
ALTER TABLE finished_goods ADD COLUMN IF NOT EXISTS metadata jsonb DEFAULT '{}'::jsonb;
CREATE INDEX IF NOT EXISTS idx_orders_metadata ON orders USING gin (metadata);
CREATE INDEX IF NOT EXISTS idx_customers_metadata ON customers USING gin (metadata);

-- ---- inventory / order_materials (0071); constraints are NOT VALID so existing rows never block them ----
ALTER TABLE inventory ADD COLUMN IF NOT EXISTS is_consignment BOOLEAN DEFAULT false;
ALTER TABLE inventory ADD COLUMN IF NOT EXISTS consignor_name TEXT;
ALTER TABLE inventory ADD COLUMN IF NOT EXISTS consignor_cut_percent NUMERIC;
ALTER TABLE inventory ALTER COLUMN unit SET DEFAULT 'yards';
ALTER TABLE order_materials ALTER COLUMN quantity SET DEFAULT 1;
CREATE INDEX IF NOT EXISTS idx_inventory_shop ON inventory (shop_id);
CREATE INDEX IF NOT EXISTS idx_inventory_item_name ON inventory (shop_id, item_name);
CREATE INDEX IF NOT EXISTS idx_order_materials_order ON order_materials (order_id);
CREATE INDEX IF NOT EXISTS idx_order_materials_inventory ON order_materials (inventory_item_id);
CREATE INDEX IF NOT EXISTS idx_order_materials_shop ON order_materials (shop_id);
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_quantity_check') THEN
    ALTER TABLE inventory ADD CONSTRAINT inventory_quantity_check CHECK (quantity >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'inventory_low_stock_threshold_check') THEN
    ALTER TABLE inventory ADD CONSTRAINT inventory_low_stock_threshold_check CHECK (low_stock_threshold IS NULL OR low_stock_threshold >= 0) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'order_materials_quantity_check') THEN
    ALTER TABLE order_materials ADD CONSTRAINT order_materials_quantity_check CHECK (quantity > 0) NOT VALID;
  END IF;
END $$;

-- ---- payroll defaults (existing rows untouched) ----
ALTER TABLE profiles ALTER COLUMN payroll_type SET DEFAULT 'none';
ALTER TABLE profiles ALTER COLUMN payroll_amount SET DEFAULT 0;
"""

POLICIES = r"""
-- ---- Branch-scoped policies for tables created before branches existed ----
DROP POLICY IF EXISTS "Users can access their shop's inventory" ON inventory;
DROP POLICY IF EXISTS "Users can view their shop's inventory" ON inventory;
DROP POLICY IF EXISTS "Users can manage their shop's inventory" ON inventory;
CREATE POLICY "Users can view their shop's inventory" ON inventory FOR SELECT USING (shop_id = ANY(current_branch_ids()));
CREATE POLICY "Users can manage their shop's inventory" ON inventory FOR ALL USING (shop_id = ANY(current_branch_ids()));

DROP POLICY IF EXISTS "Users can access their shop's order materials" ON order_materials;
DROP POLICY IF EXISTS "Users can view their shop's order materials" ON order_materials;
DROP POLICY IF EXISTS "Users can manage their shop's order materials" ON order_materials;
CREATE POLICY "Users can view their shop's order materials" ON order_materials FOR SELECT USING (shop_id = ANY(current_branch_ids()));
CREATE POLICY "Users can manage their shop's order materials" ON order_materials FOR ALL USING (shop_id = ANY(current_branch_ids()));

DROP POLICY IF EXISTS "Users can manage their shop finished goods" ON finished_goods;
DROP POLICY IF EXISTS "Users can view their shop's finished goods" ON finished_goods;
DROP POLICY IF EXISTS "Users can manage their shop's finished goods" ON finished_goods;
CREATE POLICY "Users can view their shop's finished goods" ON finished_goods FOR SELECT USING (shop_id = ANY(current_branch_ids()));
CREATE POLICY "Users can manage their shop's finished goods" ON finished_goods FOR ALL USING (shop_id = ANY(current_branch_ids()));

DROP POLICY IF EXISTS "Users can manage their shop size charts" ON size_charts;
DROP POLICY IF EXISTS "Users can view their shop's size charts" ON size_charts;
DROP POLICY IF EXISTS "Users can insert their shop's size charts" ON size_charts;
DROP POLICY IF EXISTS "Users can delete their shop's size charts" ON size_charts;
CREATE POLICY "Users can view their shop's size charts" ON size_charts FOR SELECT USING (shop_id = ANY(current_branch_ids()));
CREATE POLICY "Users can insert their shop's size charts" ON size_charts FOR INSERT WITH CHECK (shop_id = ANY(current_branch_ids()));
CREATE POLICY "Users can delete their shop's size charts" ON size_charts FOR DELETE USING (shop_id = ANY(current_branch_ids()));
"""

FINANCE = r"""
-- ---- Finance lockdown (migration 0059): only OrgAdmin / BranchManager / Accountant ----
DROP POLICY IF EXISTS "Users can view their shop's expenses" ON expenses;
CREATE POLICY "Users can view their shop's expenses" ON expenses FOR SELECT USING (
  shop_id = ANY(current_branch_ids()) AND EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['OrgAdmin','BranchManager','Accountant'])));
DROP POLICY IF EXISTS "Users can insert their shop's expenses" ON expenses;
CREATE POLICY "Users can insert their shop's expenses" ON expenses FOR INSERT WITH CHECK (
  shop_id = ANY(current_branch_ids()) AND EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['OrgAdmin','BranchManager','Accountant'])));
DROP POLICY IF EXISTS "Users can update their shop's expenses" ON expenses;
CREATE POLICY "Users can update their shop's expenses" ON expenses FOR UPDATE USING (
  shop_id = ANY(current_branch_ids()) AND EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['OrgAdmin','BranchManager','Accountant'])));
DROP POLICY IF EXISTS "Users can delete their shop's expenses" ON expenses;
CREATE POLICY "Users can delete their shop's expenses" ON expenses FOR DELETE USING (
  shop_id = ANY(current_branch_ids()) AND EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['OrgAdmin','BranchManager','Accountant'])));

DROP POLICY IF EXISTS "Users can update payments for their shops" ON payments;
CREATE POLICY "Users can update payments for their shops" ON payments FOR UPDATE USING (
  shop_id = ANY(current_branch_ids()) AND EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['OrgAdmin','BranchManager','Accountant'])));
DROP POLICY IF EXISTS "Users can delete payments for their shops" ON payments;
CREATE POLICY "Users can delete payments for their shops" ON payments FOR DELETE USING (
  shop_id = ANY(current_branch_ids()) AND EXISTS (SELECT 1 FROM profiles WHERE profiles.id = auth.uid() AND profiles.role = ANY (ARRAY['OrgAdmin','BranchManager','Accountant'])));
"""

def wrap(title, body):
    return f"-- {title}\n-- Review before running. Additive and idempotent: no DROP TABLE / DROP COLUMN, no data deleted.\n-- Runs in ONE transaction: if anything fails, everything rolls back.\nBEGIN;\n{body}\nNOTIFY pgrst, 'reload schema';\nCOMMIT;\n"

open('scripts/sync_staging_catchup.sql', 'w').write(wrap(
    'STAGING ONLY (atmtzcimmdzfzkixiiyl): add what production-driven work left out of staging',
    WALLET + PAUSE_AND_GUARD + CIRCLE_MEMBERS + SLUGS))
open('scripts/sync_prod_step1_schema.sql', 'w').write(wrap(
    'PRODUCTION ONLY (dbbzgdklhxshgqhwrxoq) STEP 1: schema parity with staging (additive)',
    PROD_ONLY_SHOPS + PAUSE_AND_GUARD + CIRCLE_MEMBERS + SLUGS))
open('scripts/sync_prod_step2_policies.sql', 'w').write(wrap(
    'PRODUCTION ONLY STEP 2: RLS parity with staging (run after step 1 and after testing)',
    POLICIES + FINANCE))

