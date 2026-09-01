-- Variant system (Shopify-like).
-- Adapts the existing product_variants table and adds normalized option tables.

-- Products flag: product uses variants
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS has_variants BOOLEAN NOT NULL DEFAULT false;

-- Extend the existing product_variants table (adapted, not duplicated)
ALTER TABLE public.product_variants
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS barcode TEXT,
  ADD COLUMN IF NOT EXISTS cost NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS image_url TEXT,
  ADD COLUMN IF NOT EXISTS weight NUMERIC(10,3),
  ADD COLUMN IF NOT EXISTS length NUMERIC(10,3),
  ADD COLUMN IF NOT EXISTS width NUMERIC(10,3),
  ADD COLUMN IF NOT EXISTS height NUMERIC(10,3),
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS position INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS product_variants_product_id_idx ON public.product_variants (product_id);
CREATE INDEX IF NOT EXISTS products_has_variants_idx ON public.products (has_variants);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_variants_stock_non_negative') THEN
    ALTER TABLE public.product_variants
      ADD CONSTRAINT product_variants_stock_non_negative CHECK (stock IS NULL OR stock >= 0);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'product_variants_price_non_negative') THEN
    ALTER TABLE public.product_variants
      ADD CONSTRAINT product_variants_price_non_negative CHECK (price IS NULL OR price >= 0);
  END IF;
END $$;

-- Normalized option tables
CREATE TABLE IF NOT EXISTS public.product_options (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (product_id, name)
);

CREATE TABLE IF NOT EXISTS public.product_option_values (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  option_id UUID NOT NULL REFERENCES public.product_options(id) ON DELETE CASCADE,
  value TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (option_id, value)
);

CREATE TABLE IF NOT EXISTS public.variant_option_values (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id UUID NOT NULL REFERENCES public.product_variants(id) ON DELETE CASCADE,
  option_value_id UUID NOT NULL REFERENCES public.product_option_values(id) ON DELETE CASCADE,
  UNIQUE (variant_id, option_value_id)
);

CREATE INDEX IF NOT EXISTS product_options_product_id_idx ON public.product_options (product_id);
CREATE INDEX IF NOT EXISTS product_option_values_option_id_idx ON public.product_option_values (option_id);
CREATE INDEX IF NOT EXISTS variant_option_values_variant_id_idx ON public.variant_option_values (variant_id);
CREATE INDEX IF NOT EXISTS variant_option_values_option_value_id_idx ON public.variant_option_values (option_value_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_options TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_option_values TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.variant_option_values TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_options TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_option_values TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.variant_option_values TO anon;
GRANT ALL ON public.product_options TO service_role;
GRANT ALL ON public.product_option_values TO service_role;
GRANT ALL ON public.variant_option_values TO service_role;

ALTER TABLE public.product_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_option_values ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.variant_option_values ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Product options are viewable by everyone" ON public.product_options FOR SELECT USING (true);
CREATE POLICY "Product options are manageable by authenticated users" ON public.product_options FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Product option values are viewable by everyone" ON public.product_option_values FOR SELECT USING (true);
CREATE POLICY "Product option values are manageable by authenticated users" ON public.product_option_values FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE POLICY "Variant option values are viewable by everyone" ON public.variant_option_values FOR SELECT USING (true);
CREATE POLICY "Variant option values are manageable by authenticated users" ON public.variant_option_values FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE OR REPLACE TRIGGER product_options_set_updated_at
BEFORE UPDATE ON public.product_options
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();