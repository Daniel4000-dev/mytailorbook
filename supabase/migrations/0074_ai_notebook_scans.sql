-- Migration 0074: AI Notebook Scans (Client Migration & Searchable Archive)

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'notebook-scans',
  'notebook-scans',
  false,
  10485760,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif']
)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.ai_notebook_scans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  shop_id uuid NOT NULL REFERENCES public.shops(id) ON DELETE CASCADE,
  org_id uuid REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  notebook_label text,
  page_number text,
  image_storage_path text NOT NULL,
  provider text NOT NULL DEFAULT 'gemini',
  model text NOT NULL DEFAULT 'gemini-2.5-flash',
  status text NOT NULL DEFAULT 'extracted' CHECK (status IN ('extracted', 'imported', 'failed')),
  extracted_names text[] NOT NULL DEFAULT '{}'::text[],
  raw_extracted_json jsonb NOT NULL DEFAULT '{}'::jsonb,
  final_imported_json jsonb,
  clients_detected_count integer NOT NULL DEFAULT 0,
  clients_imported_count integer NOT NULL DEFAULT 0,
  imported_customer_ids uuid[] NOT NULL DEFAULT '{}'::uuid[],
  token_usage jsonb,
  latency_ms integer,
  error_message text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ai_notebook_scans_shop_created
  ON public.ai_notebook_scans (shop_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_notebook_scans_org_created
  ON public.ai_notebook_scans (org_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_notebook_scans_status
  ON public.ai_notebook_scans (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ai_notebook_scans_provider
  ON public.ai_notebook_scans (provider, model);

CREATE INDEX IF NOT EXISTS idx_ai_notebook_scans_extracted_names_gin
  ON public.ai_notebook_scans USING GIN (extracted_names);

CREATE INDEX IF NOT EXISTS idx_ai_notebook_scans_customer_ids_gin
  ON public.ai_notebook_scans USING GIN (imported_customer_ids);

ALTER TABLE public.ai_notebook_scans ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Shop members can view own notebook scans" ON public.ai_notebook_scans;
DROP POLICY IF EXISTS "Shop members can insert own notebook scans" ON public.ai_notebook_scans;
DROP POLICY IF EXISTS "Shop members can update own notebook scans" ON public.ai_notebook_scans;
DROP POLICY IF EXISTS "Shop members can manage own notebook scans" ON public.ai_notebook_scans;

CREATE POLICY "Shop members can view own notebook scans"
  ON public.ai_notebook_scans
  FOR SELECT
  USING (shop_id = ANY(current_branch_ids()));

CREATE POLICY "Shop members can manage own notebook scans"
  ON public.ai_notebook_scans
  FOR ALL
  USING (shop_id = ANY(current_branch_ids()))
  WITH CHECK (shop_id = ANY(current_branch_ids()));
