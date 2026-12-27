-- Add optional photo URL to workshop inventory materials
ALTER TABLE public.inventory
  ADD COLUMN IF NOT EXISTS image_url TEXT;

