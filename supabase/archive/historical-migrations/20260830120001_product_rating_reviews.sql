-- Manual rating / reviews / sold count for each product
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS rating numeric(2, 1) NOT NULL DEFAULT 5.0;
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS reviews integer NOT NULL DEFAULT 0;