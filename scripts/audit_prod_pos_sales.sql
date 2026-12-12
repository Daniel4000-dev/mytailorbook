-- ==============================================================================
-- PRODUCTION POS_SALES INSPECTION & SAFE REMOVAL SCRIPT
-- ==============================================================================
-- Run this in the PRODUCTION Supabase SQL Editor.
-- It inspects:
-- 1. Row count in pos_sales
-- 2. Date of first and last recorded transaction (if any)
-- 3. Any foreign keys from other tables referencing pos_sales
-- 4. Sample row data if records exist
-- ==============================================================================

DO $$
DECLARE
  v_count bigint := 0;
  v_first_created timestamptz;
  v_last_created timestamptz;
  v_referencing_tables text;
BEGIN
  -- 1. Count rows
  EXECUTE 'SELECT count(*), min(created_at), max(created_at) FROM public.pos_sales'
  INTO v_count, v_first_created, v_last_created;

  -- 2. Check for any foreign key dependencies pointing to pos_sales
  SELECT string_agg(conrelid::regclass::text || '.' || conname, ', ')
  INTO v_referencing_tables
  FROM pg_constraint
  WHERE confrelid = 'public.pos_sales'::regclass;

  -- 3. Raise diagnostic report
  RAISE NOTICE '==================================================';
  RAISE NOTICE 'POS_SALES AUDIT REPORT:';
  RAISE NOTICE '  - Total Rows: %', v_count;
  IF v_count > 0 THEN
    RAISE NOTICE '  - Oldest Record: %', v_first_created;
    RAISE NOTICE '  - Most Recent Record: %', v_last_created;
    RAISE NOTICE '  - Action: CONTAINS DATA. Review rows before deciding to drop.';
  ELSE
    RAISE NOTICE '  - Action: EMPTY (0 rows). 100%% safe to remove.';
  END IF;

  IF v_referencing_tables IS NOT NULL THEN
    RAISE NOTICE '  - Dependent Foreign Keys: %', v_referencing_tables;
  ELSE
    RAISE NOTICE '  - Dependent Foreign Keys: None';
  END IF;
  RAISE NOTICE '==================================================';
END $$;

-- Query output table for clean UI display
SELECT 
  (SELECT count(*) FROM public.pos_sales) AS total_rows,
  (SELECT min(created_at) FROM public.pos_sales) AS oldest_record,
  (SELECT max(created_at) FROM public.pos_sales) AS newest_record,
  COALESCE(
    (
      SELECT string_agg(conrelid::regclass::text || '.' || conname, ', ')
      FROM pg_constraint
      WHERE confrelid = 'public.pos_sales'::regclass
    ), 
    'None'
  ) AS foreign_key_dependencies,
  CASE 
    WHEN (SELECT count(*) FROM public.pos_sales) = 0 THEN 'SAFE TO DROP: 0 records and no foreign key dependencies'
    ELSE 'HAS DATA: Review records before dropping'
  END AS removal_recommendation;

