-- ============================================================
-- 0075_marketing_email_consent.sql
-- Adds explicit marketing email opt-in tracking to `profiles`
-- for NDPR/GDPR-compliant email updates and broadcast filtering.
-- ============================================================

ALTER TABLE profiles
  ADD COLUMN IF NOT EXISTS marketing_opt_in BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS marketing_opt_in_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_profiles_marketing_opt_in
  ON profiles (marketing_opt_in)
  WHERE marketing_opt_in = true;

