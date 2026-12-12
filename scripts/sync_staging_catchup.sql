-- STAGING ONLY (atmtzcimmdzfzkixiiyl): add what production-driven work left out of staging
-- Review before running. Additive and idempotent: no DROP TABLE / DROP COLUMN, no data deleted.
-- Runs in ONE transaction: if anything fails, everything rolls back.
BEGIN;

-- ---- Columns the app code uses that staging never received ----
ALTER TABLE customers ADD COLUMN IF NOT EXISTS wallet_balance numeric DEFAULT 0;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS measurements_history jsonb DEFAULT '[]'::jsonb;
ALTER TABLE customers ADD COLUMN IF NOT EXISTS measurements_updated_at timestamptz;
ALTER TABLE size_charts ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();
ALTER TABLE finished_goods ADD COLUMN IF NOT EXISTS updated_at timestamptz NOT NULL DEFAULT now();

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

NOTIFY pgrst, 'reload schema';
COMMIT;
