-- Support up to 4 images inside the product description
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS description_images JSONB NOT NULL DEFAULT '[]';