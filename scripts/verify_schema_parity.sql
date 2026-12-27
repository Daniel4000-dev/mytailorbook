-- ==============================================================================
-- POST-SYNC SCHEMA VERIFICATION SCRIPT
-- ==============================================================================
-- Run this query in the Supabase SQL Editor on STAGING, then on PRODUCTION.
-- It returns a single structured JSON object checking counts, critical objects,
-- data backfill completion, and security policy rules.
-- ==============================================================================

SELECT jsonb_pretty(
  jsonb_build_object(
    '1_summary_counts', jsonb_build_object(
      'total_tables', (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND c.relkind = 'r'),
      'total_columns', (SELECT count(*) FROM information_schema.columns WHERE table_schema = 'public'),
      'total_indexes', (SELECT count(*) FROM pg_indexes WHERE schemaname = 'public'),
      'total_constraints', (SELECT count(*) FROM pg_constraint WHERE connamespace = 'public'::regnamespace),
      'total_rls_policies', (SELECT count(*) FROM pg_policies WHERE schemaname = 'public'),
      'total_triggers', (SELECT count(*) FROM information_schema.triggers WHERE trigger_schema = 'public')
    ),
    '2_critical_tables_present', jsonb_build_object(
      'circle_requests', (to_regclass('public.circle_requests') IS NOT NULL),
      'circle_members', (to_regclass('public.circle_members') IS NOT NULL),
      'xp_ledger', (to_regclass('public.xp_ledger') IS NOT NULL),
      'inventory', (to_regclass('public.inventory') IS NOT NULL),
      'order_materials', (to_regclass('public.order_materials') IS NOT NULL),
      'finished_goods', (to_regclass('public.finished_goods') IS NOT NULL),
      'size_charts', (to_regclass('public.size_charts') IS NOT NULL),
      'pos_sales', (to_regclass('public.pos_sales') IS NOT NULL)
    ),
    '3_critical_columns_present', jsonb_build_object(
      'customers_wallet_balance', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='customers' AND column_name='wallet_balance'),
      'customers_measurements_history', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='customers' AND column_name='measurements_history'),
      'customers_slug', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='customers' AND column_name='slug'),
      'customers_metadata', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='customers' AND column_name='metadata'),
      'orders_slug', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='orders' AND column_name='slug'),
      'orders_metadata', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='orders' AND column_name='metadata'),
      'style_catalogues_slug', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='style_catalogues' AND column_name='slug'),
      'inventory_is_consignment', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='inventory' AND column_name='is_consignment'),
      'shops_paystack_environment', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='shops' AND column_name='paystack_environment'),
      'shops_referral_code', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='shops' AND column_name='referral_code'),
      'shops_subscription_pause_months', EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema='public' AND table_name='shops' AND column_name='subscription_pause_months')
    ),
    '4_data_backfill_integrity', jsonb_build_object(
      'orders_missing_slug', (SELECT count(*) FROM orders WHERE slug IS NULL OR btrim(slug) = ''),
      'customers_missing_slug', (SELECT count(*) FROM customers WHERE slug IS NULL OR btrim(slug) = ''),
      'style_catalogues_missing_slug', (SELECT count(*) FROM style_catalogues WHERE slug IS NULL OR btrim(slug) = ''),
      'shops_missing_slug', (SELECT count(*) FROM shops WHERE slug IS NULL OR btrim(slug) = ''),
      'shops_missing_referral_code', (SELECT count(*) FROM shops WHERE referral_code IS NULL OR btrim(referral_code) = '')
    ),
    '5_security_and_constraints', jsonb_build_object(
      'subscription_status_check_definition', (
        SELECT pg_get_constraintdef(oid) 
        FROM pg_constraint 
        WHERE conrelid = 'shops'::regclass AND conname = 'shops_subscription_status_check'
      ),
      'finance_rls_lockdown_active', EXISTS (
        SELECT 1 FROM pg_policies 
        WHERE schemaname='public' AND tablename='expenses' AND policyname LIKE '%expenses%' AND qual LIKE '%Accountant%'
      )
    )
  )
) AS verification_report;

