-- ============================================================
-- FLOR LEVE - MIGRATIONS CONSOLIDADAS
-- Execute este arquivo no SQL Editor do Supabase
-- ============================================================

-- 1. Base: profiles, addresses, set_updated_at function
-- Arquivo: 20260827191905_7af17c12-425e-49da-b088-95a1982a68e6.sql

CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  first_name TEXT NOT NULL DEFAULT '',
  last_name TEXT NOT NULL DEFAULT '',
  email TEXT,
  phone TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can view own profile" ON public.profiles FOR SELECT TO authenticated USING (auth.uid() = id);
CREATE POLICY "Users can insert own profile" ON public.profiles FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);
CREATE POLICY "Users can update own profile" ON public.profiles FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

CREATE TABLE IF NOT EXISTS public.addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT 'Casa',
  recipient TEXT NOT NULL DEFAULT '',
  zip_code TEXT NOT NULL DEFAULT '',
  street TEXT NOT NULL DEFAULT '',
  number TEXT NOT NULL DEFAULT '',
  complement TEXT,
  district TEXT NOT NULL DEFAULT '',
  city TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT '',
  is_default BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.addresses TO authenticated;
GRANT ALL ON public.addresses TO service_role;
ALTER TABLE public.addresses ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users can manage own addresses" ON public.addresses FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER profiles_set_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
CREATE TRIGGER addresses_set_updated_at BEFORE UPDATE ON public.addresses FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, first_name, last_name, email)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'first_name', split_part(COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', ''), ' ', 1), ''),
    COALESCE(NEW.raw_user_meta_data->>'last_name', NULLIF(substring(COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', '') from position(' ' in COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'name', '')) + 1), ''), ''),
    NEW.email
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2. REVOKE function
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- 3. handle_updated_at function (needed for later tables)
CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END $$;

-- 4. Catalog base: categories, products, product_images, product_variants
-- Arquivo: 20260828120000_catalog_base.sql

CREATE TABLE IF NOT EXISTS public.categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT DEFAULT '',
  image_path TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  sku TEXT,
  short_description TEXT DEFAULT '',
  description TEXT DEFAULT '',
  price NUMERIC(12,2) NOT NULL DEFAULT 0,
  compare_at_price NUMERIC(12,2),
  cost_price NUMERIC(12,2),
  category_id UUID REFERENCES public.categories(id) ON DELETE SET NULL,
  stock INTEGER NOT NULL DEFAULT 0,
  low_stock_threshold INTEGER NOT NULL DEFAULT 5,
  track_inventory BOOLEAN NOT NULL DEFAULT true,
  allow_backorder BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'draft', 'inactive')),
  is_featured BOOLEAN NOT NULL DEFAULT false,
  is_offer BOOLEAN NOT NULL DEFAULT false,
  is_new BOOLEAN NOT NULL DEFAULT false,
  is_best_seller BOOLEAN NOT NULL DEFAULT false,
  installments INTEGER,
  seo_title TEXT,
  seo_description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.product_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL,
  is_primary BOOLEAN NOT NULL DEFAULT false,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.product_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sku TEXT,
  price NUMERIC(12,2),
  compare_at_price NUMERIC(12,2),
  stock INTEGER DEFAULT 0,
  option_values JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.categories TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.products TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_images TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.product_variants TO authenticated;
GRANT ALL ON public.categories TO service_role;
GRANT ALL ON public.products TO service_role;
GRANT ALL ON public.product_images TO service_role;
GRANT ALL ON public.product_variants TO service_role;

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Categories are viewable by everyone" ON public.categories;
CREATE POLICY "Categories are viewable by everyone" ON public.categories FOR SELECT USING (true);
DROP POLICY IF EXISTS "Categories are manageable by authenticated users" ON public.categories;
CREATE POLICY "Categories are manageable by authenticated users" ON public.categories FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Products are viewable by everyone" ON public.products;
CREATE POLICY "Products are viewable by everyone" ON public.products FOR SELECT USING (true);
DROP POLICY IF EXISTS "Products are manageable by authenticated users" ON public.products;
CREATE POLICY "Products are manageable by authenticated users" ON public.products FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Product images are viewable by everyone" ON public.product_images;
CREATE POLICY "Product images are viewable by everyone" ON public.product_images FOR SELECT USING (true);
DROP POLICY IF EXISTS "Product images are manageable by authenticated users" ON public.product_images;
CREATE POLICY "Product images are manageable by authenticated users" ON public.product_images FOR ALL TO authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Product variants are viewable by everyone" ON public.product_variants;
CREATE POLICY "Product variants are viewable by everyone" ON public.product_variants FOR SELECT USING (true);
DROP POLICY IF EXISTS "Product variants are manageable by authenticated users" ON public.product_variants;
CREATE POLICY "Product variants are manageable by authenticated users" ON public.product_variants FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE OR REPLACE TRIGGER categories_set_updated_at
BEFORE UPDATE ON public.categories
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE TRIGGER products_set_updated_at
BEFORE UPDATE ON public.products
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE TRIGGER product_images_set_updated_at
BEFORE UPDATE ON public.product_images
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE TRIGGER product_variants_set_updated_at
BEFORE UPDATE ON public.product_variants
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Product description images
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS description_images JSONB NOT NULL DEFAULT '[]';

-- 6. Product rating/reviews columns
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS rating numeric(2, 1) NOT NULL DEFAULT 5.0;
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS reviews integer NOT NULL DEFAULT 0;

-- 7. Kaiross integration: collections, reviews, banners, settings
-- Arquivo: 20260830100000_kaiross_integration.sql

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS checkout_url TEXT,
  ADD COLUMN IF NOT EXISTS sold_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS free_shipping BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS video_url TEXT,
  ADD COLUMN IF NOT EXISTS is_available BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS public.collections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT DEFAULT '',
  image_path TEXT,
  active BOOLEAN NOT NULL DEFAULT true,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.collections TO authenticated;
GRANT ALL ON public.collections TO service_role;
ALTER TABLE public.collections ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Collections are viewable by everyone" ON public.collections;
CREATE POLICY "Collections are viewable by everyone" ON public.collections FOR SELECT USING (true);
DROP POLICY IF EXISTS "Collections are manageable by authenticated users" ON public.collections;
CREATE POLICY "Collections are manageable by authenticated users" ON public.collections FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE OR REPLACE TRIGGER collections_set_updated_at
BEFORE UPDATE ON public.collections
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.collection_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  collection_id UUID NOT NULL REFERENCES public.collections(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(collection_id, product_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.collection_products TO authenticated;
GRANT ALL ON public.collection_products TO service_role;
ALTER TABLE public.collection_products ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Collection products are viewable by everyone" ON public.collection_products;
CREATE POLICY "Collection products are viewable by everyone" ON public.collection_products FOR SELECT USING (true);
DROP POLICY IF EXISTS "Collection products are manageable by authenticated users" ON public.collection_products;
CREATE POLICY "Collection products are manageable by authenticated users" ON public.collection_products FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE TABLE IF NOT EXISTS public.reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL DEFAULT '',
  rating INTEGER NOT NULL DEFAULT 5 CHECK (rating >= 1 AND rating <= 5),
  comment TEXT DEFAULT '',
  photos JSONB DEFAULT '[]',
  verified BOOLEAN NOT NULL DEFAULT false,
  active BOOLEAN NOT NULL DEFAULT true,
  likes INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.reviews TO authenticated;
GRANT ALL ON public.reviews TO service_role;
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Reviews are viewable by everyone" ON public.reviews;
CREATE POLICY "Reviews are viewable by everyone" ON public.reviews FOR SELECT USING (true);
DROP POLICY IF EXISTS "Reviews are manageable by authenticated users" ON public.reviews;
CREATE POLICY "Reviews are manageable by authenticated users" ON public.reviews FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE OR REPLACE TRIGGER reviews_set_updated_at
BEFORE UPDATE ON public.reviews
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.banners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  desktop_image TEXT,
  mobile_image TEXT,
  title TEXT,
  subtitle TEXT,
  link TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.banners TO authenticated;
GRANT ALL ON public.banners TO service_role;
ALTER TABLE public.banners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Banners are viewable by everyone" ON public.banners;
CREATE POLICY "Banners are viewable by everyone" ON public.banners FOR SELECT USING (true);
DROP POLICY IF EXISTS "Banners are manageable by authenticated users" ON public.banners;
CREATE POLICY "Banners are manageable by authenticated users" ON public.banners FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE OR REPLACE TRIGGER banners_set_updated_at
BEFORE UPDATE ON public.banners
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE IF NOT EXISTS public.settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  logo TEXT,
  favicon TEXT,
  store_name TEXT DEFAULT 'Flor Leve',
  whatsapp TEXT,
  email TEXT,
  instagram TEXT,
  tiktok TEXT,
  facebook TEXT,
  about_text TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.settings TO authenticated;
GRANT ALL ON public.settings TO service_role;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Settings are viewable by everyone" ON public.settings;
CREATE POLICY "Settings are viewable by everyone" ON public.settings FOR SELECT USING (true);
DROP POLICY IF EXISTS "Settings are manageable by authenticated users" ON public.settings;
CREATE POLICY "Settings are manageable by authenticated users" ON public.settings FOR ALL TO authenticated USING (true) WITH CHECK (true);

CREATE OR REPLACE TRIGGER settings_set_updated_at
BEFORE UPDATE ON public.settings
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 8. Variant system
-- Arquivo: 20260831_variant_system.sql

ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS has_variants BOOLEAN NOT NULL DEFAULT false;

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

-- 9. Store reviews
-- Arquivo: 20260901100000_store_reviews.sql

CREATE TABLE IF NOT EXISTS public.store_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name TEXT NOT NULL CHECK (char_length(trim(customer_name)) BETWEEN 2 AND 60),
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment TEXT NOT NULL CHECK (char_length(trim(comment)) BETWEEN 10 AND 600),
  email TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  featured BOOLEAN NOT NULL DEFAULT false,
  source TEXT NOT NULL DEFAULT 'customer' CHECK (source IN ('customer', 'admin', 'demo')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.store_reviews TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_reviews TO authenticated;
GRANT ALL ON public.store_reviews TO service_role;

ALTER TABLE public.store_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Published store reviews are viewable by everyone" ON public.store_reviews;
CREATE POLICY "Published store reviews are viewable by everyone"
  ON public.store_reviews FOR SELECT
  USING (status = 'approved');

DROP POLICY IF EXISTS "Store reviews are manageable by the admin" ON public.store_reviews;
CREATE POLICY "Store reviews are manageable by the admin"
  ON public.store_reviews FOR SELECT TO authenticated
  USING ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Customers can submit pending store reviews" ON public.store_reviews;
CREATE POLICY "Customers can submit pending store reviews"
  ON public.store_reviews FOR INSERT TO anon, authenticated
  WITH CHECK (status = 'pending' AND featured = false AND source = 'customer');

DROP POLICY IF EXISTS "Admin can update store reviews" ON public.store_reviews;
CREATE POLICY "Admin can update store reviews"
  ON public.store_reviews FOR UPDATE TO authenticated
  USING ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com')
  WITH CHECK ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Admin can delete store reviews" ON public.store_reviews;
CREATE POLICY "Admin can delete store reviews"
  ON public.store_reviews FOR DELETE TO authenticated
  USING ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');

CREATE OR REPLACE FUNCTION public.set_store_review_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS store_reviews_set_updated_at ON public.store_reviews;
CREATE TRIGGER store_reviews_set_updated_at
BEFORE UPDATE ON public.store_reviews
FOR EACH ROW EXECUTE FUNCTION public.set_store_review_updated_at();

-- 10. Orders and Order Items
-- Arquivo: 20250101_create_orders.sql

CREATE TABLE IF NOT EXISTS public.customers (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  cpf text,
  phone text,
  full_name text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

CREATE TABLE IF NOT EXISTS public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  customer_id uuid references public.customers(id) on delete set null,
  email text not null,
  cpf text,
  phone text,
  full_name text,
  shipping_address jsonb not null,
  subtotal numeric(12,2) not null,
  discount numeric(12,2) not null default 0,
  shipping_cost numeric(12,2) not null default 0,
  total numeric(12,2) not null,
  payment_method text not null,
  payment_status text not null default 'pending',
  fulfillment_status text not null default 'pending',
  mercado_pago_payment_id text,
  mercado_pago_preference_id text,
  mercado_pago_status text,
  mercado_pago_status_detail text,
  idempotency_key text not null unique,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  paid_at timestamptz,
  shipped_at timestamptz,
  delivered_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null,
  variant_id uuid,
  product_name text not null,
  variant_name text,
  sku text,
  quantity int not null default 1,
  unit_price numeric(12,2) not null,
  total_price numeric(12,2) not null,
  created_at timestamptz default now()
);

CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON public.orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_payment_status ON public.orders(payment_status);
CREATE INDEX IF NOT EXISTS idx_orders_fulfillment_status ON public.orders(fulfillment_status);
CREATE INDEX IF NOT EXISTS idx_orders_mercado_pago_payment_id ON public.orders(mercado_pago_payment_id);
CREATE INDEX IF NOT EXISTS idx_orders_idempotency_key ON public.orders(idempotency_key);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON public.order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_product_id ON public.order_items(product_id);

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Customers can view own data" ON public.customers
  FOR SELECT USING (auth.uid() = id);
CREATE POLICY "Customers can insert own data" ON public.customers
  FOR INSERT WITH CHECK (auth.uid() = id);
CREATE POLICY "Customers can update own data" ON public.customers
  FOR UPDATE USING (auth.uid() = id);

CREATE POLICY "Users can view own orders" ON public.orders
  FOR SELECT USING (
    auth.uid() = customer_id
    or email = (select email from auth.users where id = auth.uid())
  );

CREATE POLICY "Admins can view all orders" ON public.orders
  FOR SELECT USING (
    (select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com'
  );

CREATE POLICY "Users can view own order items" ON public.order_items
  FOR SELECT USING (
    exists (
      select 1 from public.orders o
      where o.id = order_items.order_id
      and (o.customer_id = auth.uid() or o.email = (select email from auth.users where id = auth.uid()))
    )
  );

CREATE POLICY "Admins can view all order items" ON public.order_items
  FOR SELECT USING (
    (select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com'
  );

CREATE OR REPLACE FUNCTION public.generate_order_number()
RETURNS text LANGUAGE sql AS $$
  select 'FL' || to_char(now(), 'YYYYMMDD') || '-' || lpad(floor(random() * 10000)::text, 4, '0');
$$;

CREATE OR REPLACE FUNCTION public.set_order_number()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF new.order_number IS NULL THEN
    new.order_number = public.generate_order_number();
  END IF;
  RETURN new;
END $$;

CREATE TRIGGER trigger_set_order_number
  BEFORE INSERT ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.set_order_number();

CREATE OR REPLACE FUNCTION public.decrement_variant_stock(variant_id uuid, qty int)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE public.product_variants
  SET stock = greatest(stock - qty, 0)
  WHERE id = variant_id;
END $$;

CREATE OR REPLACE FUNCTION public.decrement_product_stock(product_id uuid, qty int)
RETURNS void LANGUAGE plpgsql AS $$
BEGIN
  UPDATE public.products
  SET stock = greatest(stock - qty, 0)
  WHERE id = product_id;
END $$;

-- 11. Repair store settings (safe re-run)
-- Arquivo: 20260901090000_repair_store_settings.sql

ALTER TABLE public.settings
  ADD COLUMN IF NOT EXISTS logo TEXT,
  ADD COLUMN IF NOT EXISTS favicon TEXT,
  ADD COLUMN IF NOT EXISTS store_name TEXT DEFAULT 'Flor Leve',
  ADD COLUMN IF NOT EXISTS whatsapp TEXT,
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS instagram TEXT,
  ADD COLUMN IF NOT EXISTS tiktok TEXT,
  ADD COLUMN IF NOT EXISTS facebook TEXT,
  ADD COLUMN IF NOT EXISTS about_text TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

GRANT SELECT ON public.settings TO anon;

-- 12. Admin customer access
CREATE POLICY "Admins can view all customers"
  ON public.customers FOR SELECT TO authenticated
  USING ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

-- 13. Realtime orders
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'orders'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.orders;
  END IF;
END $$;

-- 14. Orders completion
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS pix_discount numeric(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tracking_code text,
  ADD COLUMN IF NOT EXISTS tracking_carrier text,
  ADD COLUMN IF NOT EXISTS stock_decremented boolean NOT NULL DEFAULT false;

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS original_price numeric(12,2),
  ADD COLUMN IF NOT EXISTS line_total numeric(12,2),
  ADD COLUMN IF NOT EXISTS variant_options jsonb,
  ADD COLUMN IF NOT EXISTS product_image text;

UPDATE public.order_items
SET original_price = coalesce(original_price, unit_price),
    line_total = coalesce(line_total, total_price)
WHERE original_price IS NULL OR line_total IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS orders_mercado_pago_payment_id_unique
  ON public.orders (mercado_pago_payment_id)
  WHERE mercado_pago_payment_id IS NOT NULL;

DROP POLICY IF EXISTS "Users can view own orders" ON public.orders;
DROP POLICY IF EXISTS "Admins can view all orders" ON public.orders;
DROP POLICY IF EXISTS "Admins can update all orders" ON public.orders;
CREATE POLICY "Users can view own orders" ON public.orders
  FOR SELECT TO authenticated
  USING (customer_id = (select auth.uid()));
CREATE POLICY "Admins can view all orders" ON public.orders
  FOR SELECT TO authenticated
  USING ((select email from auth.users where id = (select auth.uid())) = 'florleveoficial@gmail.com');
CREATE POLICY "Admins can update all orders" ON public.orders
  FOR UPDATE TO authenticated
  USING ((select email from auth.users where id = (select auth.uid())) = 'florleveoficial@gmail.com')
  WITH CHECK ((select email from auth.users where id = (select auth.uid())) = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Users can view own order items" ON public.order_items;
DROP POLICY IF EXISTS "Admins can view all order items" ON public.order_items;
CREATE POLICY "Users can view own order items" ON public.order_items
  FOR SELECT TO authenticated
  USING (exists (
    select 1 from public.orders o
    where o.id = order_items.order_id
      and o.customer_id = (select auth.uid())
  ));
CREATE POLICY "Admins can view all order items" ON public.order_items
  FOR SELECT TO authenticated
  USING ((select email from auth.users where id = (select auth.uid())) = 'florleveoficial@gmail.com');

CREATE OR REPLACE FUNCTION public.claim_guest_orders()
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  claimed integer;
BEGIN
  UPDATE public.orders
  SET customer_id = auth.uid()
  WHERE customer_id IS NULL
    AND lower(trim(email)) = lower(trim(auth.jwt() ->> 'email'));
  GET DIAGNOSTICS claimed = ROW_COUNT;
  RETURN claimed;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_guest_orders() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.claim_guest_orders() TO authenticated;

-- 15. Order stock idempotency (safe re-run)
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS stock_decremented boolean NOT NULL DEFAULT false;

-- 16. Fix orders RLS
DROP POLICY IF EXISTS "Admins can view all orders" ON public.orders;
DROP POLICY IF EXISTS "Admins can update all orders" ON public.orders;
CREATE POLICY "Admins can view all orders" ON public.orders
  FOR SELECT TO authenticated
  USING (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');
CREATE POLICY "Admins can update all orders" ON public.orders
  FOR UPDATE TO authenticated
  USING (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  WITH CHECK (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Admins can view all order items" ON public.order_items;
CREATE POLICY "Admins can view all order items" ON public.order_items
  FOR SELECT TO authenticated
  USING (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Admins can view all customers" ON public.customers;
CREATE POLICY "Admins can view all customers" ON public.customers
  FOR SELECT TO authenticated
  USING (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

-- 17. Order detail history
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS internal_note text;

CREATE TABLE IF NOT EXISTS public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  event_type text not null,
  status text,
  description text not null,
  created_at timestamptz not null default now()
);

CREATE INDEX IF NOT EXISTS idx_order_status_history_order
  ON public.order_status_history(order_id, created_at desc);

ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can view order history" ON public.order_status_history;
CREATE POLICY "Admins can view order history" ON public.order_status_history
  FOR SELECT TO authenticated
  USING (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

CREATE OR REPLACE FUNCTION public.record_order_status_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF tg_op = 'INSERT' THEN
    INSERT INTO public.order_status_history (order_id, event_type, status, description)
    VALUES (new.id, 'created', new.fulfillment_status, 'Pedido criado');
  ELSIF old.payment_status IS DISTINCT FROM new.payment_status THEN
    INSERT INTO public.order_status_history (order_id, event_type, status, description)
    VALUES (new.id, 'payment', new.payment_status, 'Pagamento ' || new.payment_status);
  ELSIF old.fulfillment_status IS DISTINCT FROM new.fulfillment_status THEN
    INSERT INTO public.order_status_history (order_id, event_type, status, description)
    VALUES (new.id, 'fulfillment', new.fulfillment_status, 'Pedido ' || new.fulfillment_status);
  END IF;
  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS record_order_status_history ON public.orders;
CREATE TRIGGER record_order_status_history
  AFTER INSERT OR UPDATE OF payment_status, fulfillment_status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.record_order_status_history();

-- 18. Verified product reviews
ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS order_id uuid REFERENCES public.orders(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS customer_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS variant_id uuid REFERENCES public.product_variants(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS reviews_verified_order_product_variant
  ON public.reviews(order_id, product_id, coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid))
  WHERE order_id IS NOT NULL AND customer_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.submit_verified_product_review(
  p_order_id uuid,
  p_product_id uuid,
  p_variant_id uuid,
  p_customer_name text,
  p_rating integer,
  p_comment text
)
RETURNS public.reviews
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result public.reviews;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Usuário não autenticado'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.orders WHERE id = p_order_id AND customer_id = auth.uid()) THEN
    RAISE EXCEPTION 'Pedido não pertence ao usuário';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.order_items WHERE order_id = p_order_id AND product_id = p_product_id AND (p_variant_id IS NULL OR variant_id = p_variant_id)) THEN
    RAISE EXCEPTION 'Produto não pertence ao pedido';
  END IF;
  INSERT INTO public.reviews (product_id, customer_name, rating, comment, active, order_id, customer_id, variant_id)
  VALUES (p_product_id, nullif(trim(p_customer_name), ''), greatest(1, least(5, p_rating)), nullif(trim(p_comment), ''), false, p_order_id, auth.uid(), p_variant_id)
  RETURNING * INTO result;
  RETURN result;
EXCEPTION WHEN unique_violation THEN
  RAISE EXCEPTION 'Este produto já foi avaliado neste pedido';
END;
$$;

REVOKE ALL ON FUNCTION public.submit_verified_product_review(uuid, uuid, uuid, text, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.submit_verified_product_review(uuid, uuid, uuid, text, integer, text) TO authenticated;

ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can view own product reviews" ON public.reviews;
CREATE POLICY "Users can view own product reviews" ON public.reviews
  FOR SELECT TO authenticated USING (customer_id = auth.uid());

-- 19. Customer order history RLS
DROP POLICY IF EXISTS "Customers can view own order history" ON public.order_status_history;
CREATE POLICY "Customers can view own order history" ON public.order_status_history
  FOR SELECT TO authenticated
  USING (exists (
    SELECT 1 FROM public.orders
    WHERE orders.id = order_status_history.order_id
      AND orders.customer_id = auth.uid()
  ));

-- 20. Card payment metadata
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_method_id text,
  ADD COLUMN IF NOT EXISTS card_last_four text,
  ADD COLUMN IF NOT EXISTS card_installments integer;

-- 21. Boleto payment metadata
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS boleto_barcode text,
  ADD COLUMN IF NOT EXISTS boleto_url text,
  ADD COLUMN IF NOT EXISTS boleto_expiration timestamptz;

-- 22. Order margin financials
ALTER TABLE public.settings
  ADD COLUMN IF NOT EXISTS payment_fee_credit_one_time NUMERIC(6,3) NOT NULL DEFAULT 4.980,
  ADD COLUMN IF NOT EXISTS payment_fee_credit_installments NUMERIC(6,3) NOT NULL DEFAULT 5.310,
  ADD COLUMN IF NOT EXISTS payment_fee_debit NUMERIC(6,3) NOT NULL DEFAULT 1.990,
  ADD COLUMN IF NOT EXISTS payment_fee_pix NUMERIC(6,3) NOT NULL DEFAULT 0.000,
  ADD COLUMN IF NOT EXISTS payment_fee_boleto NUMERIC(6,3) NOT NULL DEFAULT 0.000;

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS supplier_cost_unit_snapshot NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS supplier_cost_total_snapshot NUMERIC(12,2);

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS payment_fee_rate_snapshot NUMERIC(6,3),
  ADD COLUMN IF NOT EXISTS payment_fee_amount_snapshot NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS payment_fee_label_snapshot TEXT,
  ADD COLUMN IF NOT EXISTS shipping_cost_actual NUMERIC(12,2);

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'settings_payment_fee_rates_non_negative'
  ) THEN
    ALTER TABLE public.settings
      ADD CONSTRAINT settings_payment_fee_rates_non_negative CHECK (
        payment_fee_credit_one_time >= 0 AND
        payment_fee_credit_installments >= 0 AND
        payment_fee_debit >= 0 AND
        payment_fee_pix >= 0 AND
        payment_fee_boleto >= 0
      );
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_shipping_cost_actual_non_negative'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_shipping_cost_actual_non_negative
      CHECK (shipping_cost_actual IS NULL OR shipping_cost_actual >= 0);
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'order_items_supplier_cost_snapshot_non_negative'
  ) THEN
    ALTER TABLE public.order_items
      ADD CONSTRAINT order_items_supplier_cost_snapshot_non_negative CHECK (
        (supplier_cost_unit_snapshot IS NULL OR supplier_cost_unit_snapshot >= 0) AND
        (supplier_cost_total_snapshot IS NULL OR supplier_cost_total_snapshot >= 0)
      );
  END IF;
END $$;

-- 23. Checkout sessions UTM
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS utm_source TEXT,
  ADD COLUMN IF NOT EXISTS utm_medium TEXT,
  ADD COLUMN IF NOT EXISTS utm_campaign TEXT,
  ADD COLUMN IF NOT EXISTS utm_content TEXT,
  ADD COLUMN IF NOT EXISTS utm_term TEXT;

CREATE TABLE IF NOT EXISTS public.checkout_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  customer_email TEXT,
  customer_phone TEXT,
  cart_items JSONB NOT NULL DEFAULT '[]'::jsonb,
  cart_total NUMERIC(12,2) NOT NULL DEFAULT 0,
  checkout_step TEXT NOT NULL DEFAULT 'identification',
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'abandoned', 'converted')),
  converted_order_id UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  utm_source TEXT,
  utm_medium TEXT,
  utm_campaign TEXT,
  utm_content TEXT,
  utm_term TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_checkout_sessions_user_id ON public.checkout_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_checkout_sessions_status_updated ON public.checkout_sessions(status, updated_at);
CREATE INDEX IF NOT EXISTS idx_orders_utm_source ON public.orders(utm_source);

ALTER TABLE public.checkout_sessions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view own checkout sessions" ON public.checkout_sessions;
CREATE POLICY "Users can view own checkout sessions" ON public.checkout_sessions
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can create own checkout sessions" ON public.checkout_sessions;
CREATE POLICY "Users can create own checkout sessions" ON public.checkout_sessions
  FOR INSERT WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own checkout sessions" ON public.checkout_sessions;
CREATE POLICY "Users can update own checkout sessions" ON public.checkout_sessions
  FOR UPDATE USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Admins can view checkout sessions" ON public.checkout_sessions;
CREATE POLICY "Admins can view checkout sessions" ON public.checkout_sessions
  FOR SELECT USING ((SELECT email FROM auth.users WHERE id = auth.uid()) = 'florleveoficial@gmail.com');

DROP TRIGGER IF EXISTS set_checkout_sessions_updated_at ON public.checkout_sessions;
CREATE TRIGGER set_checkout_sessions_updated_at
  BEFORE UPDATE ON public.checkout_sessions
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

DO $$ BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.checkout_sessions;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 24. Product reviews public flow
ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS featured BOOLEAN NOT NULL DEFAULT false;

UPDATE public.reviews
SET status = CASE WHEN active THEN 'approved' ELSE 'pending' END
WHERE status = 'pending';

ALTER TABLE public.reviews
  DROP CONSTRAINT IF EXISTS reviews_status_check;

ALTER TABLE public.reviews
  ADD CONSTRAINT reviews_status_check CHECK (status IN ('pending', 'approved', 'rejected'));

CREATE INDEX IF NOT EXISTS reviews_product_status_created_at
  ON public.reviews(product_id, status, created_at DESC);

DROP POLICY IF EXISTS "Reviews are viewable by everyone" ON public.reviews;
DROP POLICY IF EXISTS "Reviews are manageable by authenticated users" ON public.reviews;
DROP POLICY IF EXISTS "Users can view own product reviews" ON public.reviews;
DROP POLICY IF EXISTS "Published product reviews are viewable by everyone" ON public.reviews;
DROP POLICY IF EXISTS "Customers can submit pending product reviews" ON public.reviews;
DROP POLICY IF EXISTS "Admins can manage product reviews" ON public.reviews;

CREATE POLICY "Published product reviews are viewable by everyone"
  ON public.reviews FOR SELECT
  USING (status = 'approved' AND active = true);

CREATE POLICY "Customers can submit pending product reviews"
  ON public.reviews FOR INSERT TO anon, authenticated
  WITH CHECK (status = 'pending' AND active = false AND verified = false AND featured = false);

CREATE POLICY "Admins can manage product reviews"
  ON public.reviews FOR ALL TO authenticated
  USING ((SELECT email FROM auth.users WHERE id = auth.uid()) = 'florleveoficial@gmail.com')
  WITH CHECK ((SELECT email FROM auth.users WHERE id = auth.uid()) = 'florleveoficial@gmail.com');

INSERT INTO storage.buckets (id, name, public)
VALUES ('review-images', 'review-images', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Review images are publicly readable" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can upload review images" ON storage.objects;

CREATE POLICY "Review images are publicly readable"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'review-images');

CREATE POLICY "Anyone can upload review images"
  ON storage.objects FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id = 'review-images');

-- 25. Preserve product reviews on product delete
ALTER TABLE public.reviews
  ALTER COLUMN product_id DROP NOT NULL;

ALTER TABLE public.reviews
  DROP CONSTRAINT IF EXISTS reviews_product_id_fkey;

ALTER TABLE public.reviews
  ADD CONSTRAINT reviews_product_id_fkey
  FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE SET NULL;

-- 26. Fix product reviews permissions
GRANT SELECT ON public.reviews TO anon, authenticated;
GRANT INSERT ON public.reviews TO anon, authenticated;
GRANT UPDATE, DELETE ON public.reviews TO authenticated;

DROP POLICY IF EXISTS "Admins can manage product reviews" ON public.reviews;
CREATE POLICY "Admins can manage product reviews"
  ON public.reviews FOR ALL TO authenticated
  USING (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  WITH CHECK (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Customers can submit pending product reviews" ON public.reviews;
CREATE POLICY "Customers can submit pending product reviews"
  ON public.reviews FOR INSERT TO anon, authenticated
  WITH CHECK (
    status = 'pending'
    AND active = false
    AND verified = false
    AND featured = false
    AND customer_id IS NULL
    AND order_id IS NULL
  );

DROP POLICY IF EXISTS "Anyone can upload review images" ON storage.objects;
CREATE POLICY "Anyone can upload review images"
  ON storage.objects FOR INSERT TO anon, authenticated
  WITH CHECK (
    bucket_id = 'review-images'
    AND lower(coalesce(metadata ->> 'mimetype', '')) LIKE 'image/%'
    AND name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|gif|webp)$'
    AND coalesce((metadata ->> 'size')::bigint, 0) <= 5242880
  );

-- 27. Live support chat
CREATE TABLE IF NOT EXISTS public.chat_agents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  email text not null unique,
  display_name text not null,
  approval_status text not null default 'pending' check (approval_status in ('pending', 'approved', 'blocked')),
  is_online boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

CREATE UNIQUE INDEX IF NOT EXISTS chat_agents_user_id_key ON public.chat_agents(user_id) WHERE user_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.chat_conversations (
  id uuid primary key default gen_random_uuid(),
  customer_user_id uuid not null references auth.users(id) on delete cascade,
  customer_name text not null,
  customer_phone text not null,
  status text not null default 'waiting' check (status in ('waiting', 'active', 'closed')),
  assigned_agent_id uuid references public.chat_agents(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

CREATE TABLE IF NOT EXISTS public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  sender_type text not null check (sender_type in ('customer', 'agent')),
  sender_id uuid references auth.users(id) on delete set null,
  message text not null check (char_length(trim(message)) between 1 and 4000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

CREATE INDEX IF NOT EXISTS chat_conversations_customer_idx ON public.chat_conversations(customer_user_id, updated_at desc);
CREATE INDEX IF NOT EXISTS chat_conversations_inbox_idx ON public.chat_conversations(status, last_message_at desc);
CREATE INDEX IF NOT EXISTS chat_messages_conversation_idx ON public.chat_messages(conversation_id, created_at);

CREATE OR REPLACE FUNCTION public.chat_set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  new.updated_at = now();
  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS chat_agents_set_updated_at ON public.chat_agents;
CREATE TRIGGER chat_agents_set_updated_at
BEFORE UPDATE ON public.chat_agents
FOR EACH ROW EXECUTE FUNCTION public.chat_set_updated_at();

DROP TRIGGER IF EXISTS chat_conversations_set_updated_at ON public.chat_conversations;
CREATE TRIGGER chat_conversations_set_updated_at
BEFORE UPDATE ON public.chat_conversations
FOR EACH ROW EXECUTE FUNCTION public.chat_set_updated_at();

CREATE OR REPLACE FUNCTION public.is_chat_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT lower(trim(coalesce(auth.jwt() ->> 'email', ''))) = 'florleveoficial@gmail.com';
$$;

CREATE OR REPLACE FUNCTION public.is_approved_chat_agent()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT exists (
    SELECT 1
    FROM public.chat_agents
    WHERE approval_status = 'approved'
      AND (user_id = auth.uid() OR lower(trim(email)) = lower(trim(coalesce(auth.jwt() ->> 'email', ''))))
  );
$$;

ALTER TABLE public.chat_agents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS chat_agents_admin_all ON public.chat_agents;
CREATE POLICY chat_agents_admin_all ON public.chat_agents
FOR ALL TO authenticated
USING (public.is_chat_admin())
WITH CHECK (public.is_chat_admin());

DROP POLICY IF EXISTS chat_agents_own_read ON public.chat_agents;
CREATE POLICY chat_agents_own_read ON public.chat_agents
FOR SELECT TO authenticated
USING (user_id = auth.uid() OR lower(trim(email)) = lower(trim(coalesce(auth.jwt() ->> 'email', ''))));

DROP POLICY IF EXISTS chat_conversations_customer_read ON public.chat_conversations;
CREATE POLICY chat_conversations_customer_read ON public.chat_conversations
FOR SELECT TO authenticated
USING (customer_user_id = auth.uid());

DROP POLICY IF EXISTS chat_conversations_staff_read ON public.chat_conversations;
CREATE POLICY chat_conversations_staff_read ON public.chat_conversations
FOR SELECT TO authenticated
USING (public.is_chat_admin() OR public.is_approved_chat_agent());

DROP POLICY IF EXISTS chat_messages_customer_read ON public.chat_messages;
CREATE POLICY chat_messages_customer_read ON public.chat_messages
FOR SELECT TO authenticated
USING (exists (
  SELECT 1 FROM public.chat_conversations c
  WHERE c.id = conversation_id AND c.customer_user_id = auth.uid()
));

DROP POLICY IF EXISTS chat_messages_staff_read ON public.chat_messages;
CREATE POLICY chat_messages_staff_read ON public.chat_messages
FOR SELECT TO authenticated
USING (public.is_chat_admin() OR public.is_approved_chat_agent());

CREATE OR REPLACE FUNCTION public.create_chat_conversation(p_name text, p_phone text, p_message text default null)
RETURNS public.chat_conversations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  conversation public.chat_conversations;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication required'; END IF;
  IF char_length(trim(coalesce(p_name, ''))) NOT BETWEEN 2 AND 120 THEN RAISE EXCEPTION 'invalid customer name'; END IF;
  IF char_length(trim(coalesce(p_phone, ''))) NOT BETWEEN 8 AND 30 THEN RAISE EXCEPTION 'invalid customer phone'; END IF;

  INSERT INTO public.chat_conversations (customer_user_id, customer_name, customer_phone)
  VALUES (auth.uid(), trim(p_name), trim(p_phone))
  RETURNING * INTO conversation;

  IF nullif(trim(coalesce(p_message, '')), '') IS NOT NULL THEN
    INSERT INTO public.chat_messages (conversation_id, sender_type, sender_id, message)
    VALUES (conversation.id, 'customer', auth.uid(), left(trim(p_message), 4000));
    UPDATE public.chat_conversations SET last_message_at = now() WHERE id = conversation.id RETURNING * INTO conversation;
  END IF;
  RETURN conversation;
END;
$$;

CREATE OR REPLACE FUNCTION public.send_chat_message(p_conversation_id uuid, p_message text)
RETURNS public.chat_messages
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  conversation public.chat_conversations;
  sender public.chat_messages;
  sender_kind text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'authentication required'; END IF;
  IF char_length(trim(coalesce(p_message, ''))) NOT BETWEEN 1 AND 4000 THEN RAISE EXCEPTION 'invalid message'; END IF;
  SELECT * INTO conversation FROM public.chat_conversations WHERE id = p_conversation_id FOR UPDATE;
  IF conversation.id IS NULL OR conversation.status = 'closed' THEN RAISE EXCEPTION 'conversation unavailable'; END IF;

  IF conversation.customer_user_id = auth.uid() THEN
    sender_kind := 'customer';
  ELSIF public.is_chat_admin() OR (public.is_approved_chat_agent() AND exists (
    SELECT 1 FROM public.chat_agents a
    WHERE a.approval_status = 'approved'
      AND a.id = conversation.assigned_agent_id
      AND (a.user_id = auth.uid() OR lower(trim(a.email)) = lower(trim(coalesce(auth.jwt() ->> 'email', ''))))
  )) THEN
    sender_kind := 'agent';
  ELSE
    RAISE EXCEPTION 'not authorized';
  END IF;

  INSERT INTO public.chat_messages (conversation_id, sender_type, sender_id, message)
  VALUES (conversation.id, sender_kind, auth.uid(), trim(p_message))
  RETURNING * INTO sender;
  UPDATE public.chat_conversations SET last_message_at = now(), updated_at = now() WHERE id = conversation.id;
  RETURN sender;
END;
$$;

CREATE OR REPLACE FUNCTION public.claim_chat_conversation(p_conversation_id uuid)
RETURNS public.chat_conversations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  agent public.chat_agents;
  conversation public.chat_conversations;
BEGIN
  IF auth.uid() IS NULL OR NOT (public.is_chat_admin() OR public.is_approved_chat_agent()) THEN RAISE EXCEPTION 'not authorized'; END IF;
  SELECT * INTO agent FROM public.chat_agents
  WHERE approval_status = 'approved'
    AND (user_id = auth.uid() OR lower(trim(email)) = lower(trim(coalesce(auth.jwt() ->> 'email', ''))))
  ORDER BY created_at LIMIT 1;
  IF agent.id IS NULL AND public.is_chat_admin() THEN
    INSERT INTO public.chat_agents (user_id, email, display_name, approval_status)
    VALUES (auth.uid(), lower(trim(coalesce(auth.jwt() ->> 'email', ''))), 'Admin Flor Leve', 'approved')
    ON CONFLICT (email) DO UPDATE SET user_id = EXCLUDED.user_id, approval_status = 'approved'
    RETURNING * INTO agent;
  END IF;
  UPDATE public.chat_conversations
  SET assigned_agent_id = agent.id, status = 'active', updated_at = now()
  WHERE id = p_conversation_id AND assigned_agent_id IS NULL AND status = 'waiting'
  RETURNING * INTO conversation;
  IF conversation.id IS NULL THEN RAISE EXCEPTION 'conversation already assigned or closed'; END IF;
  IF agent.user_id IS NULL THEN UPDATE public.chat_agents SET user_id = auth.uid() WHERE id = agent.id; END IF;
  RETURN conversation;
END;
$$;

CREATE OR REPLACE FUNCTION public.close_chat_conversation(p_conversation_id uuid)
RETURNS public.chat_conversations
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE conversation public.chat_conversations;
BEGIN
  UPDATE public.chat_conversations c
  SET status = 'closed', updated_at = now()
  WHERE c.id = p_conversation_id
    AND (public.is_chat_admin() OR c.customer_user_id = auth.uid() OR exists (
      SELECT 1 FROM public.chat_agents a
      WHERE a.id = c.assigned_agent_id AND a.approval_status = 'approved' AND (a.user_id = auth.uid() OR lower(trim(a.email)) = lower(trim(coalesce(auth.jwt() ->> 'email', ''))))
    ))
  RETURNING * INTO conversation;
  IF conversation.id IS NULL THEN RAISE EXCEPTION 'not authorized'; END IF;
  RETURN conversation;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_chat_agent_online(p_online boolean)
RETURNS public.chat_agents
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE agent public.chat_agents;
BEGIN
  UPDATE public.chat_agents a
  SET is_online = p_online, user_id = coalesce(a.user_id, auth.uid()), updated_at = now()
  WHERE approval_status = 'approved'
    AND (a.user_id = auth.uid() OR lower(trim(a.email)) = lower(trim(coalesce(auth.jwt() ->> 'email', ''))))
  RETURNING * INTO agent;
  IF agent.id IS NULL THEN RAISE EXCEPTION 'not an approved chat agent'; END IF;
  RETURN agent;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_chat_availability()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT exists (SELECT 1 FROM public.chat_agents WHERE approval_status = 'approved' AND is_online);
$$;

REVOKE ALL ON FUNCTION public.is_chat_admin() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.is_approved_chat_agent() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.create_chat_conversation(text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.send_chat_message(uuid, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.claim_chat_conversation(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.close_chat_conversation(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_chat_agent_online(boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.create_chat_conversation(text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.send_chat_message(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.claim_chat_conversation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.close_chat_conversation(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_chat_agent_online(boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_chat_availability() TO anon, authenticated;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_conversations;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$
BEGIN
  ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- 28. Live support chat grants
GRANT SELECT ON TABLE public.chat_conversations TO authenticated;
GRANT SELECT ON TABLE public.chat_messages TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.chat_agents TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_chat_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_approved_chat_agent() TO authenticated;

-- 29. Live support chat helper grants
GRANT EXECUTE ON FUNCTION public.is_chat_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.is_approved_chat_agent() TO authenticated;

-- 30. Order bumps
CREATE TABLE IF NOT EXISTS public.order_bumps (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete restrict,
  title text not null,
  headline text not null default '',
  description text not null default '',
  custom_image text,
  discount_type text not null default 'percentage' check (discount_type in ('percentage', 'fixed', 'custom')),
  discount_value numeric(12,2) not null default 0 check (discount_value >= 0),
  sale_price numeric(12,2) not null check (sale_price >= 0),
  button_text text not null default 'APROVEITAR OFERTA',
  badge_text text,
  show_discount boolean not null default true,
  position integer not null default 1 check (position > 0),
  active boolean not null default false,
  payment_methods text[] not null default array['pix']::text[],
  audience_type text not null default 'all' check (audience_type in ('all', 'products', 'categories', 'minimum_cart_value')),
  minimum_cart_value numeric(12,2) not null default 0 check (minimum_cart_value >= 0),
  hide_if_in_cart boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

CREATE TABLE IF NOT EXISTS public.order_bump_products (
  id uuid primary key default gen_random_uuid(),
  order_bump_id uuid not null references public.order_bumps(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  UNIQUE (order_bump_id, product_id)
);

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS source text not null default 'regular',
  ADD COLUMN IF NOT EXISTS order_bump_id uuid references public.order_bumps(id) on delete set null;

CREATE INDEX IF NOT EXISTS idx_order_bumps_active_position ON public.order_bumps(active, position);
CREATE INDEX IF NOT EXISTS idx_order_bumps_product_id ON public.order_bumps(product_id);
CREATE INDEX IF NOT EXISTS idx_order_bump_products_product_id ON public.order_bump_products(product_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order_bump_id ON public.order_items(order_bump_id);

ALTER TABLE public.order_bumps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_bump_products ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public can view active order bumps" ON public.order_bumps;
CREATE POLICY "Public can view active order bumps" ON public.order_bumps
  FOR SELECT USING (active = true);

DROP POLICY IF EXISTS "Admins can manage order bumps" ON public.order_bumps;
CREATE POLICY "Admins can manage order bumps" ON public.order_bumps
  FOR ALL USING ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  WITH CHECK ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Public can view order bump conditions" ON public.order_bump_products;
CREATE POLICY "Public can view order bump conditions" ON public.order_bump_products
  FOR SELECT USING (
    exists (SELECT 1 FROM public.order_bumps b WHERE b.id = order_bump_id AND b.active = true)
  );

DROP POLICY IF EXISTS "Admins can manage order bump conditions" ON public.order_bump_products;
CREATE POLICY "Admins can manage order bump conditions" ON public.order_bump_products
  FOR ALL USING ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  WITH CHECK ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

CREATE OR REPLACE FUNCTION public.set_order_bump_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  new.updated_at = now();
  RETURN new;
END $$;

DROP TRIGGER IF EXISTS set_order_bumps_updated_at ON public.order_bumps;
CREATE TRIGGER set_order_bumps_updated_at
  BEFORE UPDATE ON public.order_bumps
  FOR EACH ROW EXECUTE FUNCTION public.set_order_bump_updated_at();

-- 31. Order fulfillment dropshipping
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS supplier_status text not null default 'to_buy'
    CHECK (supplier_status IN ('to_buy', 'purchased', 'supplier_shipped', 'delivered', 'cancelled')),
  ADD COLUMN IF NOT EXISTS supplier_order_id text,
  ADD COLUMN IF NOT EXISTS tracking_url text,
  ADD COLUMN IF NOT EXISTS supplier_cost numeric(12,2);

CREATE INDEX IF NOT EXISTS idx_orders_supplier_status ON public.orders(supplier_status);

-- 32. Dropshipping core
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS supplier_payment_status text not null default 'pending'
    CHECK (supplier_payment_status IN ('pending', 'paid', 'refunded', 'cancelled')),
  ADD COLUMN IF NOT EXISTS supplier_created_at timestamptz;

CREATE TABLE IF NOT EXISTS public.suppliers (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  type text not null default 'custom'
    CHECK (type IN ('aliexpress', 'cjdropshipping', 'national', 'custom')),
  status text not null default 'disconnected'
    CHECK (status IN ('connected', 'disconnected', 'error')),
  store_url text,
  last_sync_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

INSERT INTO public.suppliers (slug, name, type, status)
VALUES ('aliexpress', 'AliExpress', 'aliexpress', 'disconnected')
ON CONFLICT (slug) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.supplier_products (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products(id) on delete set null,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  supplier_product_id text not null,
  supplier_url text,
  last_cost numeric(12,2),
  last_sync_at timestamptz,
  sync_status text not null default 'pending'
    CHECK (sync_status IN ('pending', 'ok', 'error')),
  sync_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  UNIQUE (supplier_id, supplier_product_id)
);

CREATE INDEX IF NOT EXISTS idx_supplier_products_product ON public.supplier_products(product_id);

CREATE TABLE IF NOT EXISTS public.price_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  min_cost numeric(12,2) not null default 0,
  max_cost numeric(12,2),
  multiplier numeric(8,4) not null default 2,
  rounding text not null default 'none'
    CHECK (rounding IN ('none', 'to_90', 'to_99')),
  min_price numeric(12,2),
  min_margin_percent numeric(8,4),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

CREATE TABLE IF NOT EXISTS public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'mercado_pago',
  event_id text not null,
  event_type text,
  order_id uuid references public.orders(id) on delete set null,
  payment_id text,
  status text not null default 'received'
    CHECK (status IN ('received', 'processed', 'ignored', 'error')),
  error text,
  payload jsonb,
  created_at timestamptz not null default now(),
  UNIQUE (provider, event_id)
);

CREATE INDEX IF NOT EXISTS idx_webhook_events_order ON public.webhook_events(order_id);

CREATE TABLE IF NOT EXISTS public.tracking_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  code text,
  carrier text,
  url text,
  status text not null default 'registered',
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

CREATE INDEX IF NOT EXISTS idx_tracking_events_order ON public.tracking_events(order_id, occurred_at desc);

CREATE TABLE IF NOT EXISTS public.sync_logs (
  id uuid primary key default gen_random_uuid(),
  kind text not null
    CHECK (kind IN ('import', 'sync', 'supplier_order', 'supplier_payment', 'tracking', 'price', 'webhook', 'other')),
  action text not null,
  entity text,
  entity_id text,
  success boolean not null default true,
  message text,
  error text,
  created_at timestamptz not null default now()
);

CREATE INDEX IF NOT EXISTS idx_sync_logs_kind_created ON public.sync_logs(kind, created_at desc);

ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.supplier_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.webhook_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracking_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can manage suppliers" ON public.suppliers;
CREATE POLICY "Admins can manage suppliers" ON public.suppliers
  FOR ALL TO authenticated
  USING (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  WITH CHECK (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Admins can manage supplier products" ON public.supplier_products;
CREATE POLICY "Admins can manage supplier products" ON public.supplier_products
  FOR ALL TO authenticated
  USING (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  WITH CHECK (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Admins can manage price rules" ON public.price_rules;
CREATE POLICY "Admins can manage price rules" ON public.price_rules
  FOR ALL TO authenticated
  USING (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  WITH CHECK (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Admins can view webhook events" ON public.webhook_events;
CREATE POLICY "Admins can view webhook events" ON public.webhook_events
  FOR SELECT TO authenticated
  USING (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Admins can view tracking events" ON public.tracking_events;
CREATE POLICY "Admins can view tracking events" ON public.tracking_events
  FOR SELECT TO authenticated
  USING (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Admins can view sync logs" ON public.sync_logs;
CREATE POLICY "Admins can view sync logs" ON public.sync_logs
  FOR SELECT TO authenticated
  USING (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

-- 33. Dropshipping admin write
DROP POLICY IF EXISTS "Admins can insert sync logs" ON public.sync_logs;
CREATE POLICY "Admins can insert sync logs" ON public.sync_logs
  FOR INSERT TO authenticated
  WITH CHECK (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Admins can insert tracking events" ON public.tracking_events;
CREATE POLICY "Admins can insert tracking events" ON public.tracking_events
  FOR INSERT TO authenticated
  WITH CHECK (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

CREATE OR REPLACE FUNCTION public.record_order_status_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF tg_op = 'INSERT' THEN
    INSERT INTO public.order_status_history (order_id, event_type, status, description)
    VALUES (new.id, 'created', new.fulfillment_status, 'Pedido criado');
  ELSIF old.payment_status IS DISTINCT FROM new.payment_status THEN
    INSERT INTO public.order_status_history (order_id, event_type, status, description)
    VALUES (new.id, 'payment', new.payment_status, 'Pagamento ' || new.payment_status);
  ELSIF old.fulfillment_status IS DISTINCT FROM new.fulfillment_status THEN
    INSERT INTO public.order_status_history (order_id, event_type, status, description)
    VALUES (new.id, 'fulfillment', new.fulfillment_status, 'Pedido ' || new.fulfillment_status);
  ELSIF old.supplier_status IS DISTINCT FROM new.supplier_status THEN
    INSERT INTO public.order_status_history (order_id, event_type, status, description)
    VALUES (new.id, 'supplier', new.supplier_status, 'Fornecedor ' || new.supplier_status);
  ELSIF old.supplier_payment_status IS DISTINCT FROM new.supplier_payment_status THEN
    INSERT INTO public.order_status_history (order_id, event_type, status, description)
    VALUES (new.id, 'supplier_payment', new.supplier_payment_status, 'Pagamento fornecedor ' || new.supplier_payment_status);
  END IF;
  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS record_order_status_history ON public.orders;
CREATE TRIGGER record_order_status_history
  AFTER INSERT OR UPDATE OF payment_status, fulfillment_status, supplier_status, supplier_payment_status ON public.orders
  FOR EACH ROW EXECUTE FUNCTION public.record_order_status_history();

-- 34. Supplier payment audit
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS supplier_paid_at timestamptz,
  ADD COLUMN IF NOT EXISTS supplier_paid_by uuid REFERENCES auth.users(id) ON DELETE SET NULL;

-- 35. Fix order bumps admin RLS
DROP POLICY IF EXISTS "Admins can manage order bumps" ON public.order_bumps;
CREATE POLICY "Admins can manage order bumps" ON public.order_bumps
  FOR ALL TO authenticated
  USING (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  WITH CHECK (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Admins can manage order bump conditions" ON public.order_bump_products;
CREATE POLICY "Admins can manage order bump conditions" ON public.order_bump_products
  FOR ALL TO authenticated
  USING (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  WITH CHECK (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

-- 36. Fix checkout sessions admin RLS
DROP POLICY IF EXISTS "Admins can view checkout sessions" ON public.checkout_sessions;
CREATE POLICY "Admins can view checkout sessions" ON public.checkout_sessions
  FOR SELECT TO authenticated
  USING (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

-- 37. Review import
ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS source text not null default 'customer'
    CHECK (source IN ('customer', 'aliexpress', 'shopee')),
  ADD COLUMN IF NOT EXISTS source_url text,
  ADD COLUMN IF NOT EXISTS source_product_id text,
  ADD COLUMN IF NOT EXISTS source_review_id text,
  ADD COLUMN IF NOT EXISTS source_created_at timestamptz,
  ADD COLUMN IF NOT EXISTS country text,
  ADD COLUMN IF NOT EXISTS language text,
  ADD COLUMN IF NOT EXISTS is_imported boolean not null default false,
  ADD COLUMN IF NOT EXISTS has_media boolean not null default false,
  ADD COLUMN IF NOT EXISTS dedup_hash text;

CREATE UNIQUE INDEX IF NOT EXISTS reviews_source_identity_unique
  ON public.reviews (source, source_product_id, source_review_id)
  WHERE source_review_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS reviews_dedup_hash_unique
  ON public.reviews (dedup_hash)
  WHERE dedup_hash IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_reviews_product_status ON public.reviews (product_id, status);
CREATE INDEX IF NOT EXISTS idx_reviews_source_product ON public.reviews (source, source_product_id);

DROP POLICY IF EXISTS "Customers can submit pending product reviews" ON public.reviews;
CREATE POLICY "Customers can submit pending product reviews" ON public.reviews
  FOR INSERT TO anon, authenticated
  WITH CHECK (
    status = 'pending'
    AND active = false
    AND verified = false
    AND featured = false
    AND customer_id IS NULL
    AND order_id IS NULL
    AND (source IS NULL OR source = 'customer')
    AND coalesce(is_imported, false) = false
  );

CREATE TABLE IF NOT EXISTS public.product_review_sources (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  marketplace text not null CHECK (marketplace IN ('aliexpress', 'shopee')),
  source_product_id text not null,
  source_url text not null,
  auto_sync_enabled boolean not null default false,
  sync_interval_hours integer,
  last_import_at timestamptz,
  last_sync_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  UNIQUE (product_id, marketplace, source_product_id)
);

CREATE INDEX IF NOT EXISTS idx_product_review_sources_product ON public.product_review_sources (product_id);

CREATE TABLE IF NOT EXISTS public.review_import_jobs (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  marketplace text not null CHECK (marketplace IN ('aliexpress', 'shopee')),
  source_url text not null,
  status text not null default 'pending'
    CHECK (status IN ('pending', 'processing', 'completed', 'failed')),
  requested_limit integer not null default 50,
  found_count integer not null default 0,
  imported_count integer not null default 0,
  duplicate_count integer not null default 0,
  ignored_count integer not null default 0,
  error_message text,
  requested_by uuid,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

CREATE INDEX IF NOT EXISTS idx_review_import_jobs_product_status ON public.review_import_jobs (product_id, status);
CREATE INDEX IF NOT EXISTS idx_review_import_jobs_created ON public.review_import_jobs (created_at desc);

ALTER TABLE public.product_review_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_import_jobs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can manage product review sources" ON public.product_review_sources;
CREATE POLICY "Admins can manage product review sources"
  ON public.product_review_sources FOR ALL TO authenticated
  USING ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  WITH CHECK ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Admins can manage review import jobs" ON public.review_import_jobs;
CREATE POLICY "Admins can manage review import jobs"
  ON public.review_import_jobs FOR ALL TO authenticated
  USING ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  WITH CHECK ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

CREATE OR REPLACE FUNCTION public.set_review_source_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  new.updated_at = now();
  RETURN new;
END $$;

DROP TRIGGER IF EXISTS set_product_review_sources_updated_at ON public.product_review_sources;
CREATE TRIGGER set_product_review_sources_updated_at
  BEFORE UPDATE ON public.product_review_sources
  FOR EACH ROW EXECUTE FUNCTION public.set_review_source_updated_at();

-- 38. Live analytics
CREATE TABLE IF NOT EXISTS public.analytics_sessions (
  id uuid primary key default gen_random_uuid(),
  session_id text not null unique,
  visitor_id text not null,
  user_id uuid references auth.users(id) on delete set null,
  country text,
  state text,
  city text,
  latitude double precision,
  longitude double precision,
  device text,
  browser text,
  referrer text,
  current_page text,
  product_id uuid references public.products(id) on delete set null,
  status text not null default 'browsing'
    CHECK (status IN ('browsing', 'cart', 'checkout', 'purchased')),
  started_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  created_at timestamptz not null default now()
);

CREATE INDEX IF NOT EXISTS idx_analytics_sessions_last_seen ON public.analytics_sessions (last_seen desc);
CREATE INDEX IF NOT EXISTS idx_analytics_sessions_visitor ON public.analytics_sessions (visitor_id);
CREATE INDEX IF NOT EXISTS idx_analytics_sessions_status ON public.analytics_sessions (status);
CREATE INDEX IF NOT EXISTS idx_analytics_sessions_created ON public.analytics_sessions (created_at desc);

CREATE TABLE IF NOT EXISTS public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  session_id text not null,
  event_type text not null
    CHECK (event_type IN (
      'page_view', 'product_view', 'add_to_cart', 'remove_from_cart',
      'checkout_started', 'payment_started', 'purchase', 'session_end'
    )),
  product_id uuid references public.products(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

CREATE INDEX IF NOT EXISTS idx_analytics_events_session ON public.analytics_events (session_id);
CREATE INDEX IF NOT EXISTS idx_analytics_events_type_created ON public.analytics_events (event_type, created_at desc);
CREATE INDEX IF NOT EXISTS idx_analytics_events_product ON public.analytics_events (product_id);

ALTER TABLE public.analytics_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.analytics_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Visitors can register sessions" ON public.analytics_sessions;
CREATE POLICY "Visitors can register sessions" ON public.analytics_sessions
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Visitors can heartbeat sessions" ON public.analytics_sessions;
CREATE POLICY "Visitors can heartbeat sessions" ON public.analytics_sessions
  FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true);

DROP POLICY IF EXISTS "Visitors can track events" ON public.analytics_events;
CREATE POLICY "Visitors can track events" ON public.analytics_events
  FOR INSERT TO anon, authenticated WITH CHECK (true);

DROP POLICY IF EXISTS "Admins can manage analytics sessions" ON public.analytics_sessions;
CREATE POLICY "Admins can manage analytics sessions" ON public.analytics_sessions
  FOR ALL TO authenticated
  USING ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  WITH CHECK ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Admins can manage analytics events" ON public.analytics_events;
CREATE POLICY "Admins can manage analytics events" ON public.analytics_events
  FOR ALL TO authenticated
  USING ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  WITH CHECK ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

-- 39. Analytics grants
GRANT SELECT, INSERT, UPDATE, DELETE ON public.analytics_sessions TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.analytics_events TO authenticated;
GRANT INSERT, UPDATE ON public.analytics_sessions TO anon;
GRANT INSERT ON public.analytics_events TO anon;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated;

-- 40. Fix live analytics admin RPC
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT exists (
    SELECT 1
    FROM auth.users u
    WHERE u.id = auth.uid()
      AND lower(trim(u.email)) = 'florleveoficial@gmail.com'
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_admin() FROM anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

GRANT SELECT ON public.analytics_sessions TO authenticated;
GRANT SELECT ON public.analytics_events TO authenticated;

DROP POLICY IF EXISTS "Admins can manage analytics sessions" ON public.analytics_sessions;
DROP POLICY IF EXISTS "Admins can view analytics sessions" ON public.analytics_sessions;
CREATE POLICY "Admins can view analytics sessions" ON public.analytics_sessions
  FOR SELECT TO authenticated USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can manage analytics events" ON public.analytics_events;
DROP POLICY IF EXISTS "Admins can view analytics events" ON public.analytics_events;
CREATE POLICY "Admins can view analytics events" ON public.analytics_events
  FOR SELECT TO authenticated USING (public.is_admin());

CREATE OR REPLACE FUNCTION public.analytics_heartbeat(
  p_session_id text,
  p_current_page text,
  p_status text
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF p_session_id IS NULL OR length(trim(p_session_id)) = 0 THEN
    RAISE EXCEPTION 'invalid session';
  END IF;
  IF p_status NOT IN ('browsing', 'cart', 'checkout', 'purchased') THEN
    RAISE EXCEPTION 'invalid status';
  END IF;
  UPDATE public.analytics_sessions
  SET last_seen = now(),
      current_page = left(p_current_page, 255),
      status = p_status,
      user_id = auth.uid()
  WHERE session_id = trim(p_session_id);
END;
$$;

REVOKE ALL ON FUNCTION public.analytics_heartbeat(text, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.analytics_heartbeat(text, text, text) TO anon, authenticated;

-- 41. Coupons
CREATE TABLE IF NOT EXISTS public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  type text not null CHECK (type IN ('percentual', 'valor_fixo')),
  value numeric(12,2) not null CHECK (value > 0),
  min_purchase numeric(12,2) not null default 0 CHECK (min_purchase >= 0),
  max_discount numeric(12,2) CHECK (max_discount IS NULL OR max_discount > 0),
  starts_at timestamptz,
  expires_at timestamptz,
  usage_limit_total integer CHECK (usage_limit_total IS NULL OR usage_limit_total > 0),
  usage_limit_per_customer integer CHECK (usage_limit_per_customer IS NULL OR usage_limit_per_customer > 0),
  active boolean not null default true,
  usage_count integer not null default 0 CHECK (usage_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  UNIQUE (code)
);

CREATE OR REPLACE FUNCTION public.normalize_coupon_code()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  new.code := upper(regexp_replace(trim(new.code), '\s+', '', 'g'));
  IF new.code = '' THEN
    RAISE EXCEPTION 'Coupon code must not be empty';
  END IF;
  RETURN new;
END $$;

DROP TRIGGER IF EXISTS normalize_coupons_code ON public.coupons;
CREATE TRIGGER normalize_coupons_code
  BEFORE INSERT OR UPDATE OF code ON public.coupons
  FOR EACH ROW EXECUTE FUNCTION public.normalize_coupon_code();

CREATE OR REPLACE FUNCTION public.set_coupon_updated_at()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  new.updated_at = now();
  RETURN new;
END $$;

DROP TRIGGER IF EXISTS set_coupons_updated_at ON public.coupons;
CREATE TRIGGER set_coupons_updated_at
  BEFORE UPDATE ON public.coupons
  FOR EACH ROW EXECUTE FUNCTION public.set_coupon_updated_at();

CREATE TABLE IF NOT EXISTS public.coupon_usages (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  customer_id uuid,
  customer_email text,
  used_at timestamptz not null default now(),
  UNIQUE (coupon_id, order_id)
);

CREATE INDEX IF NOT EXISTS idx_coupon_usages_coupon_id ON public.coupon_usages(coupon_id);
CREATE INDEX IF NOT EXISTS idx_coupon_usages_customer ON public.coupon_usages(coupon_id, customer_id);
CREATE INDEX IF NOT EXISTS idx_coupons_code ON public.coupons(code);
CREATE INDEX IF NOT EXISTS idx_coupons_active ON public.coupons(active);

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS coupon_id uuid REFERENCES public.coupons(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS coupon_code text,
  ADD COLUMN IF NOT EXISTS coupon_type text,
  ADD COLUMN IF NOT EXISTS coupon_value numeric(12,2);

CREATE INDEX IF NOT EXISTS idx_orders_coupon_id ON public.orders(coupon_id);

ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupon_usages ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins can manage coupons" ON public.coupons;
CREATE POLICY "Admins can manage coupons" ON public.coupons
  FOR ALL TO authenticated
  USING ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  WITH CHECK ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Admins can view coupon usages" ON public.coupon_usages;
CREATE POLICY "Admins can view coupon usages" ON public.coupon_usages
  FOR SELECT TO authenticated
  USING ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

-- 42. Fix all admin RLS is_admin
DROP POLICY IF EXISTS "Admins can manage coupons" ON public.coupons;
CREATE POLICY "Admins can manage coupons" ON public.coupons
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can view coupon usages" ON public.coupon_usages;
CREATE POLICY "Admins can view coupon usages" ON public.coupon_usages
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can view all orders" ON public.orders;
CREATE POLICY "Admins can view all orders" ON public.orders
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can update orders" ON public.orders;
CREATE POLICY "Admins can update orders" ON public.orders
  FOR UPDATE TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can insert orders" ON public.orders;
CREATE POLICY "Admins can insert orders" ON public.orders
  FOR INSERT TO authenticated
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can delete orders" ON public.orders;
CREATE POLICY "Admins can delete orders" ON public.orders
  FOR DELETE TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can view all customers" ON public.customers;
CREATE POLICY "Admins can view all customers" ON public.customers
  FOR SELECT TO authenticated
  USING (public.is_admin());

DROP POLICY IF EXISTS "Admins can manage order bumps" ON public.order_bumps;
CREATE POLICY "Admins can manage order bumps" ON public.order_bumps
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can manage order bump products" ON public.order_bump_products;
CREATE POLICY "Admins can manage order bump products" ON public.order_bump_products
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "Admins can manage review sources" ON public.product_review_sources;
CREATE POLICY "Admins can manage review sources" ON public.product_review_sources
  FOR ALL TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- 43. Branding storage
INSERT INTO storage.buckets (id, name, public)
VALUES ('branding', 'branding', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Branding images are publicly readable" ON storage.objects;
DROP POLICY IF EXISTS "Admins can upload branding images" ON storage.objects;
DROP POLICY IF EXISTS "Admins can update branding images" ON storage.objects;
DROP POLICY IF EXISTS "Admins can delete branding images" ON storage.objects;

CREATE POLICY "Branding images are publicly readable"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'branding');

CREATE POLICY "Admins can upload branding images"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'branding'
    AND (select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com'
  );

CREATE POLICY "Admins can update branding images"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'branding'
    AND (select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com'
  )
  WITH CHECK (bucket_id = 'branding');

CREATE POLICY "Admins can delete branding images"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'branding'
    AND (select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com'
  );
