-- ============================================================
-- MIGRATION: 20250101_create_orders.sql
-- ============================================================
-- Orders and Order Items tables for Flor Leve
-- Run this migration after review

-- Customers table (extends auth.users profile info for orders)
create table if not exists public.customers (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  cpf text,
  phone text,
  full_name text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Orders table
create table if not exists public.orders (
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
  payment_method text not null, -- 'pix' | 'credit_card'
  payment_status text not null default 'pending', -- 'pending' | 'approved' | 'rejected' | 'cancelled' | 'refunded' | 'in_process'
  fulfillment_status text not null default 'pending', -- 'pending' | 'processing' | 'shipped' | 'delivered' | 'cancelled'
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

-- Order items table
create table if not exists public.order_items (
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

-- Indexes
create index if not exists idx_orders_customer_id on public.orders(customer_id);
create index if not exists idx_orders_payment_status on public.orders(payment_status);
create index if not exists idx_orders_fulfillment_status on public.orders(fulfillment_status);
create index if not exists idx_orders_mercado_pago_payment_id on public.orders(mercado_pago_payment_id);
create index if not exists idx_orders_idempotency_key on public.orders(idempotency_key);
create index if not exists idx_order_items_order_id on public.order_items(order_id);
create index if not exists idx_order_items_product_id on public.order_items(product_id);

-- RLS Policies
alter table public.customers enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

-- Customers: users can see their own data, admins see all
create policy "Customers can view own data" on public.customers
  for select using (auth.uid() = id);

create policy "Customers can insert own data" on public.customers
  for insert with check (auth.uid() = id);

create policy "Customers can update own data" on public.customers
  for update using (auth.uid() = id);

-- Orders: users can see their own orders (by email match or customer_id)
create policy "Users can view own orders" on public.orders
  for select using (
    auth.uid() = customer_id
    or email = (select email from auth.users where id = auth.uid())
  );

-- Admins can view all orders (using admin email check)
create policy "Admins can view all orders" on public.orders
  for select using (
    (select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com'
  );

-- Order items: users can see items of their orders
create policy "Users can view own order items" on public.order_items
  for select using (
    exists (
      select 1 from public.orders o
      where o.id = order_items.order_id
      and (o.customer_id = auth.uid() or o.email = (select email from auth.users where id = auth.uid()))
    )
  );

create policy "Admins can view all order items" on public.order_items
  for select using (
    (select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com'
  );

-- Updated_at triggers
create or replace function public.handle_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger set_customers_updated_at
  before update on public.customers
  for each row execute function public.handle_updated_at();

create trigger set_orders_updated_at
  before update on public.orders
  for each row execute function public.handle_updated_at();

-- Function to generate order number
create or replace function public.generate_order_number()
returns text language sql as $$
  select 'FL' || to_char(now(), 'YYYYMMDD') || '-' || lpad(floor(random() * 10000)::text, 4, '0');
$$;

-- Trigger to set order_number on insert
create or replace function public.set_order_number()
returns trigger language plpgsql as $$
begin
  if new.order_number is null then
    new.order_number = public.generate_order_number();
  end if;
  return new;
end $$;

create trigger trigger_set_order_number
  before insert on public.orders
  for each row execute function public.set_order_number();

-- Stock decrement functions (used by webhook)
create or replace function public.decrement_variant_stock(variant_id uuid, qty int)
returns void language plpgsql as $$
begin
  update public.product_variants
  set stock = greatest(stock - qty, 0)
  where id = variant_id;
end $$;

create or replace function public.decrement_product_stock(product_id uuid, qty int)
returns void language plpgsql as $$
begin
  update public.products
  set stock = greatest(stock - qty, 0)
  where id = product_id;
end $$;

-- ============================================================
-- MIGRATION: 20260827191905_7af17c12-425e-49da-b088-95a1982a68e6.sql
-- ============================================================
CREATE TABLE public.profiles (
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

CREATE TABLE public.addresses (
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

-- ============================================================
-- MIGRATION: 20260827191922_20fae80c-554a-44b8-9ba8-94dc4170479a.sql
-- ============================================================
REVOKE EXECUTE ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;

-- ============================================================
-- MIGRATION: 20260828120000_catalog_base.sql
-- ============================================================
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

-- ============================================================
-- MIGRATION: 20260830100000_kaiross_integration.sql
-- ============================================================
-- Add new columns to products
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS checkout_url TEXT,
  ADD COLUMN IF NOT EXISTS sold_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS free_shipping BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS video_url TEXT,
  ADD COLUMN IF NOT EXISTS is_available BOOLEAN NOT NULL DEFAULT true;

-- Collections table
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

-- Collection products junction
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

-- Reviews table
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

-- Banners table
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

-- Settings table (single row, id=1)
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

-- ============================================================
-- MIGRATION: 20260830120000_product_description_images.sql
-- ============================================================
-- Support up to 4 images inside the product description
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS description_images JSONB NOT NULL DEFAULT '[]';

-- ============================================================
-- MIGRATION: 20260830120001_product_rating_reviews.sql
-- ============================================================
-- Manual rating / reviews / sold count for each product
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS rating numeric(2, 1) NOT NULL DEFAULT 5.0;
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS reviews integer NOT NULL DEFAULT 0;

-- ============================================================
-- MIGRATION: 20260831_variant_system.sql
-- ============================================================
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

-- ============================================================
-- MIGRATION: 20260901090000_repair_store_settings.sql
-- ============================================================
-- Keep the existing singleton settings row and make the public/admin access explicit.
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

INSERT INTO public.settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

GRANT SELECT ON public.settings TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.settings TO authenticated;
GRANT ALL ON public.settings TO service_role;

ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Settings are viewable by everyone" ON public.settings;
DROP POLICY IF EXISTS "Settings are manageable by authenticated users" ON public.settings;
DROP POLICY IF EXISTS "Settings insertable by the admin" ON public.settings;
DROP POLICY IF EXISTS "Settings updatable by the admin" ON public.settings;
DROP POLICY IF EXISTS "Settings deletable by the admin" ON public.settings;

CREATE POLICY "Settings are viewable by everyone"
  ON public.settings FOR SELECT
  USING (true);

CREATE POLICY "Settings insertable by the admin"
  ON public.settings FOR INSERT TO authenticated
  WITH CHECK ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');

CREATE POLICY "Settings updatable by the admin"
  ON public.settings FOR UPDATE TO authenticated
  USING ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com')
  WITH CHECK ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');

CREATE POLICY "Settings deletable by the admin"
  ON public.settings FOR DELETE TO authenticated
  USING ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');

-- ============================================================
-- MIGRATION: 20260901100000_store_reviews.sql
-- ============================================================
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

-- ============================================================
-- MIGRATION: 20260901120000_admin_customer_access.sql
-- ============================================================
CREATE POLICY "Admins can view all customers"
  ON public.customers FOR SELECT TO authenticated
  USING ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

-- ============================================================
-- MIGRATION: 20260901130000_realtime_orders.sql
-- ============================================================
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

-- ============================================================
-- MIGRATION: 20260901150000_orders_completion.sql
-- ============================================================
-- Completes the existing orders model. It does not create a second order source.

alter table public.orders
  add column if not exists pix_discount numeric(12,2) not null default 0,
  add column if not exists tracking_code text,
  add column if not exists tracking_carrier text,
  add column if not exists stock_decremented boolean not null default false;

alter table public.order_items
  add column if not exists original_price numeric(12,2),
  add column if not exists line_total numeric(12,2),
  add column if not exists variant_options jsonb,
  add column if not exists product_image text;

update public.order_items
set original_price = coalesce(original_price, unit_price),
    line_total = coalesce(line_total, total_price)
where original_price is null or line_total is null;

create unique index if not exists orders_mercado_pago_payment_id_unique
  on public.orders (mercado_pago_payment_id)
  where mercado_pago_payment_id is not null;

drop policy if exists "Users can view own orders" on public.orders;
drop policy if exists "Admins can view all orders" on public.orders;
drop policy if exists "Admins can update all orders" on public.orders;
create policy "Users can view own orders" on public.orders
  for select to authenticated
  using (customer_id = (select auth.uid()));
create policy "Admins can view all orders" on public.orders
  for select to authenticated
  using ((select email from auth.users where id = (select auth.uid())) = 'florleveoficial@gmail.com');
create policy "Admins can update all orders" on public.orders
  for update to authenticated
  using ((select email from auth.users where id = (select auth.uid())) = 'florleveoficial@gmail.com')
  with check ((select email from auth.users where id = (select auth.uid())) = 'florleveoficial@gmail.com');

drop policy if exists "Users can view own order items" on public.order_items;
drop policy if exists "Admins can view all order items" on public.order_items;
create policy "Users can view own order items" on public.order_items
  for select to authenticated
  using (exists (
    select 1 from public.orders o
    where o.id = order_items.order_id
      and o.customer_id = (select auth.uid())
  ));
create policy "Admins can view all order items" on public.order_items
  for select to authenticated
  using ((select email from auth.users where id = (select auth.uid())) = 'florleveoficial@gmail.com');

-- Safely associates guest orders after authenticated login. The email comes from
-- the verified JWT, never from a browser-supplied value.
create or replace function public.claim_guest_orders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  claimed integer;
begin
  update public.orders
  set customer_id = auth.uid()
  where customer_id is null
    and lower(trim(email)) = lower(trim(auth.jwt() ->> 'email'));
  get diagnostics claimed = row_count;
  return claimed;
end;
$$;

revoke all on function public.claim_guest_orders() from public;
grant execute on function public.claim_guest_orders() to authenticated;

-- ============================================================
-- MIGRATION: 20260901160000_order_stock_idempotency.sql
-- ============================================================
alter table public.orders
  add column if not exists stock_decremented boolean not null default false;

-- ============================================================
-- MIGRATION: 20260901170000_fix_orders_rls_auth_users.sql
-- ============================================================
-- RLS policies must not query auth.users directly as authenticated.
-- The verified JWT already contains the user's email.

drop policy if exists "Admins can view all orders" on public.orders;
drop policy if exists "Admins can update all orders" on public.orders;
create policy "Admins can view all orders" on public.orders
  for select to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');
create policy "Admins can update all orders" on public.orders
  for update to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  with check (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

drop policy if exists "Admins can view all order items" on public.order_items;
create policy "Admins can view all order items" on public.order_items
  for select to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

drop policy if exists "Admins can view all customers" on public.customers;
create policy "Admins can view all customers" on public.customers
  for select to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

-- ============================================================
-- MIGRATION: 20260901180000_order_detail_history.sql
-- ============================================================
alter table public.orders
  add column if not exists internal_note text;

create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  event_type text not null,
  status text,
  description text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_order_status_history_order
  on public.order_status_history(order_id, created_at desc);

alter table public.order_status_history enable row level security;

drop policy if exists "Admins can view order history" on public.order_status_history;
create policy "Admins can view order history" on public.order_status_history
  for select to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

create or replace function public.record_order_status_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.order_status_history (order_id, event_type, status, description)
    values (new.id, 'created', new.fulfillment_status, 'Pedido criado');
  elsif old.payment_status is distinct from new.payment_status then
    insert into public.order_status_history (order_id, event_type, status, description)
    values (new.id, 'payment', new.payment_status, 'Pagamento ' || new.payment_status);
  elsif old.fulfillment_status is distinct from new.fulfillment_status then
    insert into public.order_status_history (order_id, event_type, status, description)
    values (new.id, 'fulfillment', new.fulfillment_status, 'Pedido ' || new.fulfillment_status);
  end if;
  return new;
end;
$$;

drop trigger if exists record_order_status_history on public.orders;
create trigger record_order_status_history
  after insert or update of payment_status, fulfillment_status on public.orders
  for each row execute function public.record_order_status_history();

-- ============================================================
-- MIGRATION: 20260901190000_verified_product_reviews.sql
-- ============================================================
alter table public.reviews
  add column if not exists order_id uuid references public.orders(id) on delete set null,
  add column if not exists customer_id uuid references auth.users(id) on delete set null,
  add column if not exists variant_id uuid references public.product_variants(id) on delete set null;

create unique index if not exists reviews_verified_order_product_variant
  on public.reviews(order_id, product_id, coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where order_id is not null and customer_id is not null;

create or replace function public.submit_verified_product_review(
  p_order_id uuid,
  p_product_id uuid,
  p_variant_id uuid,
  p_customer_name text,
  p_rating integer,
  p_comment text
)
returns public.reviews
language plpgsql
security definer
set search_path = public
as $$
declare
  result public.reviews;
begin
  if auth.uid() is null then raise exception 'Usuário não autenticado'; end if;
  if not exists (select 1 from public.orders where id = p_order_id and customer_id = auth.uid()) then
    raise exception 'Pedido não pertence ao usuário';
  end if;
  if not exists (select 1 from public.order_items where order_id = p_order_id and product_id = p_product_id and (p_variant_id is null or variant_id = p_variant_id)) then
    raise exception 'Produto não pertence ao pedido';
  end if;
  insert into public.reviews (product_id, customer_name, rating, comment, active, order_id, customer_id, variant_id)
  values (p_product_id, nullif(trim(p_customer_name), ''), greatest(1, least(5, p_rating)), nullif(trim(p_comment), ''), false, p_order_id, auth.uid(), p_variant_id)
  returning * into result;
  return result;
exception when unique_violation then
  raise exception 'Este produto já foi avaliado neste pedido';
end;
$$;

revoke all on function public.submit_verified_product_review(uuid, uuid, uuid, text, integer, text) from public;
grant execute on function public.submit_verified_product_review(uuid, uuid, uuid, text, integer, text) to authenticated;

alter table public.reviews enable row level security;
drop policy if exists "Users can view own product reviews" on public.reviews;
create policy "Users can view own product reviews" on public.reviews
  for select to authenticated using (customer_id = auth.uid());

-- ============================================================
-- MIGRATION: 20260901200000_customer_order_history_rls.sql
-- ============================================================
drop policy if exists "Customers can view own order history" on public.order_status_history;
create policy "Customers can view own order history" on public.order_status_history
  for select to authenticated
  using (exists (
    select 1 from public.orders
    where orders.id = order_status_history.order_id
      and orders.customer_id = auth.uid()
  ));

-- ============================================================
-- MIGRATION: 20260901210000_card_payment_metadata.sql
-- ============================================================
alter table public.orders
  add column if not exists payment_method_id text,
  add column if not exists card_last_four text,
  add column if not exists card_installments integer;

-- ============================================================
-- MIGRATION: 20260902120000_boleto_payment_metadata.sql
-- ============================================================
alter table public.orders
  add column if not exists boleto_barcode text,
  add column if not exists boleto_url text,
  add column if not exists boleto_expiration timestamptz;

-- ============================================================
-- MIGRATION: 20260902140000_order_margin_financials.sql
-- ============================================================
-- Financial inputs and immutable order snapshots for Admin margin estimates.
-- Existing cost_price and product_variants.cost are reused; no duplicate cost columns.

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

-- ============================================================
-- MIGRATION: 20260902160000_checkout_sessions_utm.sql
-- ============================================================
-- Persist checkout progress and attribution without duplicating orders.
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

-- ============================================================
-- MIGRATION: 20260902180000_product_reviews_public_flow.sql
-- ============================================================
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

-- ============================================================
-- MIGRATION: 20260902190000_preserve_product_reviews_on_product_delete.sql
-- ============================================================
ALTER TABLE public.reviews
  ALTER COLUMN product_id DROP NOT NULL;

ALTER TABLE public.reviews
  DROP CONSTRAINT IF EXISTS reviews_product_id_fkey;

ALTER TABLE public.reviews
  ADD CONSTRAINT reviews_product_id_fkey
  FOREIGN KEY (product_id) REFERENCES public.products(id) ON DELETE SET NULL;

-- ============================================================
-- MIGRATION: 20260902200000_fix_product_reviews_permissions.sql
-- ============================================================
-- Keep public review submission independent from private user tables.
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

-- Limit anonymous uploads to image files under a UUID review folder.
DROP POLICY IF EXISTS "Anyone can upload review images" ON storage.objects;
CREATE POLICY "Anyone can upload review images"
  ON storage.objects FOR INSERT TO anon, authenticated
  WITH CHECK (
    bucket_id = 'review-images'
    AND lower(coalesce(metadata ->> 'mimetype', '')) LIKE 'image/%'
    AND name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|gif|webp)$'
    AND coalesce((metadata ->> 'size')::bigint, 0) <= 5242880
  );

-- ============================================================
-- MIGRATION: 20260903090000_live_support_chat.sql
-- ============================================================
create table if not exists public.chat_agents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete set null,
  email text not null unique,
  display_name text not null,
  approval_status text not null default 'pending' check (approval_status in ('pending', 'approved', 'blocked')),
  is_online boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists chat_agents_user_id_key on public.chat_agents(user_id) where user_id is not null;

create table if not exists public.chat_conversations (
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

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations(id) on delete cascade,
  sender_type text not null check (sender_type in ('customer', 'agent')),
  sender_id uuid references auth.users(id) on delete set null,
  message text not null check (char_length(trim(message)) between 1 and 4000),
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index if not exists chat_conversations_customer_idx on public.chat_conversations(customer_user_id, updated_at desc);
create index if not exists chat_conversations_inbox_idx on public.chat_conversations(status, last_message_at desc);
create index if not exists chat_messages_conversation_idx on public.chat_messages(conversation_id, created_at);

create or replace function public.chat_set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists chat_agents_set_updated_at on public.chat_agents;
create trigger chat_agents_set_updated_at
before update on public.chat_agents
for each row execute function public.chat_set_updated_at();

drop trigger if exists chat_conversations_set_updated_at on public.chat_conversations;
create trigger chat_conversations_set_updated_at
before update on public.chat_conversations
for each row execute function public.chat_set_updated_at();

create or replace function public.is_chat_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select lower(trim(coalesce(auth.jwt() ->> 'email', ''))) = 'florleveoficial@gmail.com';
$$;

create or replace function public.is_approved_chat_agent()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.chat_agents
    where approval_status = 'approved'
      and (user_id = auth.uid() or lower(trim(email)) = lower(trim(coalesce(auth.jwt() ->> 'email', ''))))
  );
$$;

alter table public.chat_agents enable row level security;
alter table public.chat_conversations enable row level security;
alter table public.chat_messages enable row level security;

drop policy if exists chat_agents_admin_all on public.chat_agents;
create policy chat_agents_admin_all on public.chat_agents
for all to authenticated
using (public.is_chat_admin())
with check (public.is_chat_admin());

drop policy if exists chat_agents_own_read on public.chat_agents;
create policy chat_agents_own_read on public.chat_agents
for select to authenticated
using (user_id = auth.uid() or lower(trim(email)) = lower(trim(coalesce(auth.jwt() ->> 'email', ''))));

drop policy if exists chat_conversations_customer_read on public.chat_conversations;
create policy chat_conversations_customer_read on public.chat_conversations
for select to authenticated
using (customer_user_id = auth.uid());

drop policy if exists chat_conversations_staff_read on public.chat_conversations;
create policy chat_conversations_staff_read on public.chat_conversations
for select to authenticated
using (public.is_chat_admin() or public.is_approved_chat_agent());

drop policy if exists chat_messages_customer_read on public.chat_messages;
create policy chat_messages_customer_read on public.chat_messages
for select to authenticated
using (exists (
  select 1 from public.chat_conversations c
  where c.id = conversation_id and c.customer_user_id = auth.uid()
));

drop policy if exists chat_messages_staff_read on public.chat_messages;
create policy chat_messages_staff_read on public.chat_messages
for select to authenticated
using (public.is_chat_admin() or public.is_approved_chat_agent());

create or replace function public.create_chat_conversation(p_name text, p_phone text, p_message text default null)
returns public.chat_conversations
language plpgsql
security definer
set search_path = public
as $$
declare
  conversation public.chat_conversations;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if char_length(trim(coalesce(p_name, ''))) not between 2 and 120 then raise exception 'invalid customer name'; end if;
  if char_length(trim(coalesce(p_phone, ''))) not between 8 and 30 then raise exception 'invalid customer phone'; end if;

  insert into public.chat_conversations (customer_user_id, customer_name, customer_phone)
  values (auth.uid(), trim(p_name), trim(p_phone))
  returning * into conversation;

  if nullif(trim(coalesce(p_message, '')), '') is not null then
    insert into public.chat_messages (conversation_id, sender_type, sender_id, message)
    values (conversation.id, 'customer', auth.uid(), left(trim(p_message), 4000));
    update public.chat_conversations set last_message_at = now() where id = conversation.id returning * into conversation;
  end if;
  return conversation;
end;
$$;

create or replace function public.send_chat_message(p_conversation_id uuid, p_message text)
returns public.chat_messages
language plpgsql
security definer
set search_path = public
as $$
declare
  conversation public.chat_conversations;
  sender public.chat_messages;
  sender_kind text;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  if char_length(trim(coalesce(p_message, ''))) not between 1 and 4000 then raise exception 'invalid message'; end if;
  select * into conversation from public.chat_conversations where id = p_conversation_id for update;
  if conversation.id is null or conversation.status = 'closed' then raise exception 'conversation unavailable'; end if;

  if conversation.customer_user_id = auth.uid() then
    sender_kind := 'customer';
  elsif public.is_chat_admin() or (public.is_approved_chat_agent() and exists (
    select 1 from public.chat_agents a
    where a.approval_status = 'approved'
      and a.id = conversation.assigned_agent_id
      and (a.user_id = auth.uid() or lower(trim(a.email)) = lower(trim(coalesce(auth.jwt() ->> 'email', ''))))
  )) then
    sender_kind := 'agent';
  else
    raise exception 'not authorized';
  end if;

  insert into public.chat_messages (conversation_id, sender_type, sender_id, message)
  values (conversation.id, sender_kind, auth.uid(), trim(p_message))
  returning * into sender;
  update public.chat_conversations set last_message_at = now(), updated_at = now() where id = conversation.id;
  return sender;
end;
$$;

create or replace function public.claim_chat_conversation(p_conversation_id uuid)
returns public.chat_conversations
language plpgsql
security definer
set search_path = public
as $$
declare
  agent public.chat_agents;
  conversation public.chat_conversations;
begin
  if auth.uid() is null or not (public.is_chat_admin() or public.is_approved_chat_agent()) then raise exception 'not authorized'; end if;
  select * into agent from public.chat_agents
  where approval_status = 'approved'
    and (user_id = auth.uid() or lower(trim(email)) = lower(trim(coalesce(auth.jwt() ->> 'email', ''))))
  order by created_at limit 1;
  if agent.id is null and public.is_chat_admin() then
    insert into public.chat_agents (user_id, email, display_name, approval_status)
    values (auth.uid(), lower(trim(coalesce(auth.jwt() ->> 'email', ''))), 'Admin Flor Leve', 'approved')
    on conflict (email) do update set user_id = excluded.user_id, approval_status = 'approved'
    returning * into agent;
  end if;
  update public.chat_conversations
  set assigned_agent_id = agent.id, status = 'active', updated_at = now()
  where id = p_conversation_id and assigned_agent_id is null and status = 'waiting'
  returning * into conversation;
  if conversation.id is null then raise exception 'conversation already assigned or closed'; end if;
  if agent.user_id is null then update public.chat_agents set user_id = auth.uid() where id = agent.id; end if;
  return conversation;
end;
$$;

create or replace function public.close_chat_conversation(p_conversation_id uuid)
returns public.chat_conversations
language plpgsql
security definer
set search_path = public
as $$
declare conversation public.chat_conversations;
begin
  update public.chat_conversations c
  set status = 'closed', updated_at = now()
  where c.id = p_conversation_id
    and (public.is_chat_admin() or c.customer_user_id = auth.uid() or exists (
      select 1 from public.chat_agents a
      where a.id = c.assigned_agent_id and a.approval_status = 'approved' and (a.user_id = auth.uid() or lower(trim(a.email)) = lower(trim(coalesce(auth.jwt() ->> 'email', ''))))
    ))
  returning * into conversation;
  if conversation.id is null then raise exception 'not authorized'; end if;
  return conversation;
end;
$$;

create or replace function public.set_chat_agent_online(p_online boolean)
returns public.chat_agents
language plpgsql
security definer
set search_path = public
as $$
declare agent public.chat_agents;
begin
  update public.chat_agents a
  set is_online = p_online, user_id = coalesce(a.user_id, auth.uid()), updated_at = now()
  where approval_status = 'approved'
    and (a.user_id = auth.uid() or lower(trim(a.email)) = lower(trim(coalesce(auth.jwt() ->> 'email', ''))))
  returning * into agent;
  if agent.id is null then raise exception 'not an approved chat agent'; end if;
  return agent;
end;
$$;

create or replace function public.get_chat_availability()
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (select 1 from public.chat_agents where approval_status = 'approved' and is_online);
$$;

revoke all on function public.is_chat_admin() from public, anon, authenticated;
revoke all on function public.is_approved_chat_agent() from public, anon, authenticated;
revoke all on function public.create_chat_conversation(text, text, text) from public, anon;
revoke all on function public.send_chat_message(uuid, text) from public, anon;
revoke all on function public.claim_chat_conversation(uuid) from public, anon;
revoke all on function public.close_chat_conversation(uuid) from public, anon;
revoke all on function public.set_chat_agent_online(boolean) from public, anon;
grant execute on function public.create_chat_conversation(text, text, text) to authenticated;
grant execute on function public.send_chat_message(uuid, text) to authenticated;
grant execute on function public.claim_chat_conversation(uuid) to authenticated;
grant execute on function public.close_chat_conversation(uuid) to authenticated;
grant execute on function public.set_chat_agent_online(boolean) to authenticated;
grant execute on function public.get_chat_availability() to anon, authenticated;

do $$
begin
  alter publication supabase_realtime add table public.chat_conversations;
exception when duplicate_object then null;
end;
$$;

do $$
begin
  alter publication supabase_realtime add table public.chat_messages;
exception when duplicate_object then null;
end;
$$;

-- ============================================================
-- MIGRATION: 20260903100000_live_support_chat_grants.sql
-- ============================================================
grant select on table public.chat_conversations to authenticated;
grant select on table public.chat_messages to authenticated;
grant select, insert, update, delete on table public.chat_agents to authenticated;
grant execute on function public.is_chat_admin() to authenticated;
grant execute on function public.is_approved_chat_agent() to authenticated;

notify pgrst, 'reload schema';

-- ============================================================
-- MIGRATION: 20260903110000_live_support_chat_helper_grants.sql
-- ============================================================
grant execute on function public.is_chat_admin() to authenticated;
grant execute on function public.is_approved_chat_agent() to authenticated;

notify pgrst, 'reload schema';

-- ============================================================
-- MIGRATION: 20260903130000_order_bumps.sql
-- ============================================================
-- Order Bumps use existing catalog products and are validated server-side.
create table if not exists public.order_bumps (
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

create table if not exists public.order_bump_products (
  id uuid primary key default gen_random_uuid(),
  order_bump_id uuid not null references public.order_bumps(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  unique (order_bump_id, product_id)
);

alter table public.order_items
  add column if not exists source text not null default 'regular',
  add column if not exists order_bump_id uuid references public.order_bumps(id) on delete set null;

create index if not exists idx_order_bumps_active_position
  on public.order_bumps(active, position);
create index if not exists idx_order_bumps_product_id
  on public.order_bumps(product_id);
create index if not exists idx_order_bump_products_product_id
  on public.order_bump_products(product_id);
create index if not exists idx_order_items_order_bump_id
  on public.order_items(order_bump_id);

alter table public.order_bumps enable row level security;
alter table public.order_bump_products enable row level security;

drop policy if exists "Public can view active order bumps" on public.order_bumps;
create policy "Public can view active order bumps" on public.order_bumps
  for select using (active = true);

drop policy if exists "Admins can manage order bumps" on public.order_bumps;
create policy "Admins can manage order bumps" on public.order_bumps
  for all using ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  with check ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

drop policy if exists "Public can view order bump conditions" on public.order_bump_products;
create policy "Public can view order bump conditions" on public.order_bump_products
  for select using (
    exists (select 1 from public.order_bumps b where b.id = order_bump_id and b.active = true)
  );

drop policy if exists "Admins can manage order bump conditions" on public.order_bump_products;
create policy "Admins can manage order bump conditions" on public.order_bump_products
  for all using ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  with check ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

create or replace function public.set_order_bump_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists set_order_bumps_updated_at on public.order_bumps;
create trigger set_order_bumps_updated_at
  before update on public.order_bumps
  for each row execute function public.set_order_bump_updated_at();

-- ============================================================
-- MIGRATION: 20260904090000_order_fulfillment_dropshipping.sql
-- ============================================================
-- Internal dropshipping/fulfillment fields for real operation.
-- Buyer/delivery snapshot already exists on orders (full_name, email, cpf, phone,
-- shipping_address jsonb) since 20250101_create_orders.sql, so no snapshot columns needed.
-- These new columns are INTERNAL (admin only, covered by existing orders RLS policies).

alter table public.orders
  add column if not exists supplier_status text not null default 'to_buy'
    check (supplier_status in ('to_buy', 'purchased', 'supplier_shipped', 'delivered', 'cancelled')),
  add column if not exists supplier_order_id text,
  add column if not exists tracking_url text,
  add column if not exists supplier_cost numeric(12,2);

create index if not exists idx_orders_supplier_status
  on public.orders(supplier_status);

-- ============================================================
-- MIGRATION: 20260904100000_dropshipping_core.sql
-- ============================================================
-- Dropshipping core: suppliers, product links, price rules, event/log tables.
-- Reuses existing structure: orders/request state stays on orders columns
-- (supplier_status, supplier_order_id, supplier_cost from 20260904090000;
-- item cost snapshots from 20260902140000). No destructive changes.

-- Separated supplier-side state on orders (§21: payment / fulfillment /
-- supplier order / supplier payment / shipping stay independent).
alter table public.orders
  add column if not exists supplier_payment_status text not null default 'pending'
    check (supplier_payment_status in ('pending', 'paid', 'refunded', 'cancelled')),
  add column if not exists supplier_created_at timestamptz;

-- Suppliers (aliexpress first, expandable: cjdropshipping, national, custom).
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  type text not null default 'custom'
    check (type in ('aliexpress', 'cjdropshipping', 'national', 'custom')),
  status text not null default 'disconnected'
    check (status in ('connected', 'disconnected', 'error')),
  store_url text,
  last_sync_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.suppliers (slug, name, type, status)
values ('aliexpress', 'AliExpress', 'aliexpress', 'disconnected')
on conflict (slug) do nothing;

-- Link between catalog products and supplier products (import/sync state).
create table if not exists public.supplier_products (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products(id) on delete set null,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  supplier_product_id text not null,
  supplier_url text,
  last_cost numeric(12,2),
  last_sync_at timestamptz,
  sync_status text not null default 'pending'
    check (sync_status in ('pending', 'ok', 'error')),
  sync_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (supplier_id, supplier_product_id)
);

create index if not exists idx_supplier_products_product
  on public.supplier_products(product_id);

-- Price rules (automatic markup bands).
create table if not exists public.price_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  min_cost numeric(12,2) not null default 0,
  max_cost numeric(12,2),
  multiplier numeric(8,4) not null default 2,
  rounding text not null default 'none'
    check (rounding in ('none', 'to_90', 'to_99')),
  min_price numeric(12,2),
  min_margin_percent numeric(8,4),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Webhook events (Mercado Pago notifications, idempotency log).
create table if not exists public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'mercado_pago',
  event_id text not null,
  event_type text,
  order_id uuid references public.orders(id) on delete set null,
  payment_id text,
  status text not null default 'received'
    check (status in ('received', 'processed', 'ignored', 'error')),
  error text,
  payload jsonb,
  created_at timestamptz not null default now(),
  unique (provider, event_id)
);

create index if not exists idx_webhook_events_order
  on public.webhook_events(order_id);

-- Tracking history per order.
create table if not exists public.tracking_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  code text,
  carrier text,
  url text,
  status text not null default 'registered',
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_tracking_events_order
  on public.tracking_events(order_id, occurred_at desc);

-- Generic sync/audit log (imports, syncs, supplier ops, errors).
create table if not exists public.sync_logs (
  id uuid primary key default gen_random_uuid(),
  kind text not null
    check (kind in ('import', 'sync', 'supplier_order', 'supplier_payment', 'tracking', 'price', 'webhook', 'other')),
  action text not null,
  entity text,
  entity_id text,
  success boolean not null default true,
  message text,
  error text,
  created_at timestamptz not null default now()
);

create index if not exists idx_sync_logs_kind_created
  on public.sync_logs(kind, created_at desc);

-- RLS: admin-only. Service role (Edge Functions) bypasses RLS.
alter table public.suppliers enable row level security;
alter table public.supplier_products enable row level security;
alter table public.price_rules enable row level security;
alter table public.webhook_events enable row level security;
alter table public.tracking_events enable row level security;
alter table public.sync_logs enable row level security;

drop policy if exists "Admins can manage suppliers" on public.suppliers;
create policy "Admins can manage suppliers" on public.suppliers
  for all to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  with check (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

drop policy if exists "Admins can manage supplier products" on public.supplier_products;
create policy "Admins can manage supplier products" on public.supplier_products
  for all to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  with check (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

drop policy if exists "Admins can manage price rules" on public.price_rules;
create policy "Admins can manage price rules" on public.price_rules
  for all to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  with check (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

drop policy if exists "Admins can view webhook events" on public.webhook_events;
create policy "Admins can view webhook events" on public.webhook_events
  for select to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

drop policy if exists "Admins can view tracking events" on public.tracking_events;
create policy "Admins can view tracking events" on public.tracking_events
  for select to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

drop policy if exists "Admins can view sync logs" on public.sync_logs;
create policy "Admins can view sync logs" on public.sync_logs
  for select to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

-- ============================================================
-- MIGRATION: 20260904110000_dropshipping_admin_write.sql
-- ============================================================
-- Dropshipping admin write access + supplier timeline events.
-- Incremental only: new policies and trigger extension, no table/column drops.

-- Admin inserts for operational logs (admin UI writes; RLS stays admin-only).
drop policy if exists "Admins can insert sync logs" on public.sync_logs;
create policy "Admins can insert sync logs" on public.sync_logs
  for insert to authenticated
  with check (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

drop policy if exists "Admins can insert tracking events" on public.tracking_events;
create policy "Admins can insert tracking events" on public.tracking_events
  for insert to authenticated
  with check (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

-- Record supplier-side changes in the order timeline (uses existing
-- order_status_history table; supplier columns added by 20260904090000 and
-- 20260904100000, guarded so missing columns never break the trigger).
create or replace function public.record_order_status_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.order_status_history (order_id, event_type, status, description)
    values (new.id, 'created', new.fulfillment_status, 'Pedido criado');
  elsif old.payment_status is distinct from new.payment_status then
    insert into public.order_status_history (order_id, event_type, status, description)
    values (new.id, 'payment', new.payment_status, 'Pagamento ' || new.payment_status);
  elsif old.fulfillment_status is distinct from new.fulfillment_status then
    insert into public.order_status_history (order_id, event_type, status, description)
    values (new.id, 'fulfillment', new.fulfillment_status, 'Pedido ' || new.fulfillment_status);
  elsif old.supplier_status is distinct from new.supplier_status then
    insert into public.order_status_history (order_id, event_type, status, description)
    values (new.id, 'supplier', new.supplier_status, 'Fornecedor ' || new.supplier_status);
  elsif old.supplier_payment_status is distinct from new.supplier_payment_status then
    insert into public.order_status_history (order_id, event_type, status, description)
    values (new.id, 'supplier_payment', new.supplier_payment_status, 'Pagamento fornecedor ' || new.supplier_payment_status);
  end if;
  return new;
end;
$$;

drop trigger if exists record_order_status_history on public.orders;
create trigger record_order_status_history
  after insert or update of payment_status, fulfillment_status, supplier_status, supplier_payment_status on public.orders
  for each row execute function public.record_order_status_history();

-- ============================================================
-- MIGRATION: 20260904120000_supplier_payment_audit.sql
-- ============================================================
-- Supplier payment audit: who confirmed and when (manual flow only).
-- Incremental only: new nullable columns, no data changes.

alter table public.orders
  add column if not exists supplier_paid_at timestamptz,
  add column if not exists supplier_paid_by uuid references auth.users(id) on delete set null;

-- ============================================================
-- MIGRATION: 20260904130000_fix_order_bumps_admin_rls.sql
-- ============================================================
-- Fixes 403/42501 on order_bumps for admins and public checkout.
-- RLS policies must not query auth.users directly as authenticated
-- (permission denied for table users aborts the whole query, even when a
-- public policy would pass). Uses the verified JWT email like orders.
-- Incremental only: drops + recreates two policies, no data changes.

drop policy if exists "Admins can manage order bumps" on public.order_bumps;
create policy "Admins can manage order bumps" on public.order_bumps
  for all to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  with check (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

drop policy if exists "Admins can manage order bump conditions" on public.order_bump_products;
create policy "Admins can manage order bump conditions" on public.order_bump_products
  for all to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  with check (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

-- ============================================================
-- MIGRATION: 20260904140000_fix_checkout_sessions_admin_rls.sql
-- ============================================================
-- Same auth.users RLS bug as order_bumps: policies must not query auth.users
-- directly as authenticated (permission denied aborts the whole query).
-- Incremental only: drops + recreates one policy, no data changes.

drop policy if exists "Admins can view checkout sessions" on public.checkout_sessions;
create policy "Admins can view checkout sessions" on public.checkout_sessions
  for select to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

-- ============================================================
-- MIGRATION: 20260904150000_review_import.sql
-- ============================================================
-- Importação de avaliações (AliExpress/Shopee): somente ADIÇÕES, nenhum dado
-- atual é apagado ou alterado. Mídia reaproveita reviews.photos (JSONB).
-- Avaliações manuais existentes continuam intactas (source='customer').

-- 1. Colunas de origem em reviews -------------------------------------------
alter table public.reviews
  add column if not exists source text not null default 'customer'
    check (source in ('customer', 'aliexpress', 'shopee')),
  add column if not exists source_url text,
  add column if not exists source_product_id text,
  add column if not exists source_review_id text,
  add column if not exists source_created_at timestamptz,
  add column if not exists country text,
  add column if not exists language text,
  add column if not exists is_imported boolean not null default false,
  add column if not exists has_media boolean not null default false,
  add column if not exists dedup_hash text;

-- Identidade forte quando a fonte dá ID: (source, produto, review).
create unique index if not exists reviews_source_identity_unique
  on public.reviews (source, source_product_id, source_review_id)
  where source_review_id is not null;

-- Fingerprint quando a fonte não dá ID confiável.
create unique index if not exists reviews_dedup_hash_unique
  on public.reviews (dedup_hash)
  where dedup_hash is not null;

create index if not exists idx_reviews_product_status
  on public.reviews (product_id, status);
create index if not exists idx_reviews_source_product
  on public.reviews (source, source_product_id);

-- Endurece o INSERT público: anônimos/autenticados comuns nunca criam
-- avaliações importadas (só o backend service_role importa).
drop policy if exists "Customers can submit pending product reviews" on public.reviews;
create policy "Customers can submit pending product reviews" on public.reviews
  for insert to anon, authenticated
  with check (
    status = 'pending'
    and active = false
    and verified = false
    and featured = false
    and customer_id is null
    and order_id is null
    and (source is null or source = 'customer')
    and coalesce(is_imported, false) = false
  );

-- 2. Vínculo produto interno <-> produto externo -----------------------------
create table if not exists public.product_review_sources (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  marketplace text not null check (marketplace in ('aliexpress', 'shopee')),
  source_product_id text not null,
  source_url text not null,
  auto_sync_enabled boolean not null default false,
  sync_interval_hours integer,
  last_import_at timestamptz,
  last_sync_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, marketplace, source_product_id)
);

create index if not exists idx_product_review_sources_product
  on public.product_review_sources (product_id);

-- 3. Jobs de importação (assíncrono + progresso + rate limit) -----------------
create table if not exists public.review_import_jobs (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  marketplace text not null check (marketplace in ('aliexpress', 'shopee')),
  source_url text not null,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'completed', 'failed')),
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

create index if not exists idx_review_import_jobs_product_status
  on public.review_import_jobs (product_id, status);
create index if not exists idx_review_import_jobs_created
  on public.review_import_jobs (created_at desc);

-- 4. RLS: tabelas novas são admin-only (nunca USING (true)) -------------------
alter table public.product_review_sources enable row level security;
alter table public.review_import_jobs enable row level security;

drop policy if exists "Admins can manage product review sources"
  on public.product_review_sources;
create policy "Admins can manage product review sources"
  on public.product_review_sources for all to authenticated
  using ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  with check ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

drop policy if exists "Admins can manage review import jobs"
  on public.review_import_jobs;
create policy "Admins can manage review import jobs"
  on public.review_import_jobs for all to authenticated
  using ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  with check ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

-- updated_at automático do vínculo (updated_at de reviews já tem trigger).
create or replace function public.set_review_source_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists set_product_review_sources_updated_at
  on public.product_review_sources;
create trigger set_product_review_sources_updated_at
  before update on public.product_review_sources
  for each row execute function public.set_review_source_updated_at();

-- ============================================================
-- MIGRATION: 20260904160000_live_analytics.sql
-- ============================================================
-- Live View analytics: sessões de visitantes + eventos de funil.
-- Somente ADIÇÕES. checkout_sessions continua existindo (exige login);
-- estas tabelas cobrem visitantes anônimos (sem PII sensível: sem CPF,
-- sem endereço, sem dados de pagamento — só cidade/região aproximada).

create table if not exists public.analytics_sessions (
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
    check (status in ('browsing', 'cart', 'checkout', 'purchased')),
  started_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_analytics_sessions_last_seen
  on public.analytics_sessions (last_seen desc);
create index if not exists idx_analytics_sessions_visitor
  on public.analytics_sessions (visitor_id);
create index if not exists idx_analytics_sessions_status
  on public.analytics_sessions (status);
create index if not exists idx_analytics_sessions_created
  on public.analytics_sessions (created_at desc);

create table if not exists public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  session_id text not null,
  event_type text not null
    check (event_type in (
      'page_view', 'product_view', 'add_to_cart', 'remove_from_cart',
      'checkout_started', 'payment_started', 'purchase', 'session_end'
    )),
  product_id uuid references public.products(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_analytics_events_session
  on public.analytics_events (session_id);
create index if not exists idx_analytics_events_type_created
  on public.analytics_events (event_type, created_at desc);
create index if not exists idx_analytics_events_product
  on public.analytics_events (product_id);

alter table public.analytics_sessions enable row level security;
alter table public.analytics_events enable row level security;

-- Visitante anônimo: pode registrar e atualizar sessões/eventos (heartbeat).
-- Sem SELECT/DELETE: nada de leitura cruzada. user_id é opcional e só
-- preenchido quando logado (nunca email/CPF/endereço).
drop policy if exists "Visitors can register sessions" on public.analytics_sessions;
create policy "Visitors can register sessions" on public.analytics_sessions
  for insert to anon, authenticated with check (true);

drop policy if exists "Visitors can heartbeat sessions" on public.analytics_sessions;
create policy "Visitors can heartbeat sessions" on public.analytics_sessions
  for update to anon, authenticated using (true) with check (true);

drop policy if exists "Visitors can track events" on public.analytics_events;
create policy "Visitors can track events" on public.analytics_events
  for insert to anon, authenticated with check (true);

drop policy if exists "Admins can manage analytics sessions" on public.analytics_sessions;
create policy "Admins can manage analytics sessions" on public.analytics_sessions
  for all to authenticated
  using ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  with check ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

drop policy if exists "Admins can manage analytics events" on public.analytics_events;
create policy "Admins can manage analytics events" on public.analytics_events
  for all to authenticated
  using ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  with check ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

-- ============================================================
-- MIGRATION: 20260904170000_analytics_grants.sql
-- ============================================================
-- Permissões das tabelas do Live View (as policies já existem; faltava o
-- GRANT para as roles — sem ele, anon/authenticated recebem 42501/401).
grant select, insert, update, delete on public.analytics_sessions to authenticated;
grant select, insert, update, delete on public.analytics_events to authenticated;
grant insert, update on public.analytics_sessions to anon;
grant insert on public.analytics_events to anon;
grant usage, select on all sequences in schema public to anon, authenticated;

-- ============================================================
-- MIGRATION: 20260904180000_fix_live_analytics_admin_rpc.sql
-- ============================================================
-- Live View: admin via is_admin() SECURITY DEFINER + heartbeat via RPC.
-- NÃO expõe auth.users (sem GRANT SELECT nele), NÃO usa service_role no
-- navegador, RLS continua ativo em tudo. Somente ADIÇÕES/substituições de
-- policies; nenhum dado é tocado.

-- 1. Helper admin: mesma regra real do projeto (e-mail do admin), sem
-- consultar auth.users com privilégios do chamador.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    where u.id = auth.uid()
      and lower(trim(u.email)) = 'florleveoficial@gmail.com'
  );
$$;

revoke all on function public.is_admin() from public;
revoke all on function public.is_admin() from anon;
grant execute on function public.is_admin() to authenticated;

-- 2. Leitura admin (antes quebrava com 42501 permission denied for table
-- users, pois a policy consultava auth.users direto).
alter table public.analytics_sessions enable row level security;
alter table public.analytics_events enable row level security;

grant select on public.analytics_sessions to authenticated;
grant select on public.analytics_events to authenticated;

drop policy if exists "Admins can manage analytics sessions" on public.analytics_sessions;
drop policy if exists "Admins can view analytics sessions" on public.analytics_sessions;
create policy "Admins can view analytics sessions" on public.analytics_sessions
  for select to authenticated using (public.is_admin());

drop policy if exists "Admins can manage analytics events" on public.analytics_events;
drop policy if exists "Admins can view analytics events" on public.analytics_events;
create policy "Admins can view analytics events" on public.analytics_events
  for select to authenticated using (public.is_admin());

-- 3. Heartbeat seguro via RPC: o visitante atualiza SOMENTE last_seen,
-- current_page e status da PRÓPRIA sessão (por session_id). user_id vem
-- sempre de auth.uid() (NULL p/ anon) — nunca do navegador. PATCH direto
-- continua permitido mas o app passa a usar a RPC.
create or replace function public.analytics_heartbeat(
  p_session_id text,
  p_current_page text,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_session_id is null or length(trim(p_session_id)) = 0 then
    raise exception 'invalid session';
  end if;
  if p_status not in ('browsing', 'cart', 'checkout', 'purchased') then
    raise exception 'invalid status';
  end if;
  update public.analytics_sessions
  set last_seen = now(),
      current_page = left(p_current_page, 255),
      status = p_status,
      user_id = auth.uid()
  where session_id = trim(p_session_id);
end;
$$;

revoke all on function public.analytics_heartbeat(text, text, text) from public;
grant execute on function public.analytics_heartbeat(text, text, text) to anon, authenticated;

-- ============================================================
-- MIGRATION: 20260905000000_coupons.sql
-- ============================================================
-- Sistema de cupons Flor Leve: desconto real aplicado no backend e cobrado no Mercado Pago.
-- O frontend nunca define valores: subtotal é recalculado do banco e o desconto é
-- validado nas Edge Functions antes de criar a cobrança.

create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  type text not null check (type in ('percentual', 'valor_fixo')),
  value numeric(12,2) not null check (value > 0),
  min_purchase numeric(12,2) not null default 0 check (min_purchase >= 0),
  max_discount numeric(12,2) check (max_discount is null or max_discount > 0),
  starts_at timestamptz,
  expires_at timestamptz,
  usage_limit_total integer check (usage_limit_total is null or usage_limit_total > 0),
  usage_limit_per_customer integer check (usage_limit_per_customer is null or usage_limit_per_customer > 0),
  active boolean not null default true,
  usage_count integer not null default 0 check (usage_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (code)
);

-- Normaliza o código: maiúsculo e sem espaços (internos ou nas bordas).
create or replace function public.normalize_coupon_code()
returns trigger language plpgsql as $$
begin
  new.code := upper(regexp_replace(trim(new.code), '\s+', '', 'g'));
  if new.code = '' then
    raise exception 'Coupon code must not be empty';
  end if;
  return new;
end $$;

drop trigger if exists normalize_coupons_code on public.coupons;
create trigger normalize_coupons_code
  before insert or update of code on public.coupons
  for each row execute function public.normalize_coupon_code();

create or replace function public.set_coupon_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists set_coupons_updated_at on public.coupons;
create trigger set_coupons_updated_at
  before update on public.coupons
  for each row execute function public.set_coupon_updated_at();

-- Utilizações confirmadas (somente quando o pagamento é aprovado).
-- unique (coupon_id, order_id) garante idempotência do webhook.
create table if not exists public.coupon_usages (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  customer_id uuid,
  customer_email text,
  used_at timestamptz not null default now(),
  unique (coupon_id, order_id)
);

create index if not exists idx_coupon_usages_coupon_id on public.coupon_usages(coupon_id);
create index if not exists idx_coupon_usages_customer on public.coupon_usages(coupon_id, customer_id);
create index if not exists idx_coupons_code on public.coupons(code);
create index if not exists idx_coupons_active on public.coupons(active);

-- Snapshot do cupom no pedido: mesmo que o cupom seja alterado/excluído depois,
-- o desconto usado naquele pedido continua registrado.
alter table public.orders
  add column if not exists coupon_id uuid references public.coupons(id) on delete set null,
  add column if not exists coupon_code text,
  add column if not exists coupon_type text,
  add column if not exists coupon_value numeric(12,2);

create index if not exists idx_orders_coupon_id on public.orders(coupon_id);

alter table public.coupons enable row level security;
alter table public.coupon_usages enable row level security;

-- Nenhum acesso público: a validação acontece nas Edge Functions (service role).
-- O código do cupom nunca é exposto em listagem pública.
drop policy if exists "Admins can manage coupons" on public.coupons;
create policy "Admins can manage coupons" on public.coupons
  for all to authenticated
  using ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  with check ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

drop policy if exists "Admins can view coupon usages" on public.coupon_usages;
create policy "Admins can view coupon usages" on public.coupon_usages
  for select to authenticated
  using ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

-- ============================================================
-- MIGRATION: 20260905120000_fix_all_admin_rls_is_admin.sql
-- ============================================================
-- Fix ALL admin RLS policies: replace direct auth.users queries with
-- is_admin() SECURITY DEFINER to avoid "permission denied for table users".
--
-- Background: the `authenticated` role lacks SELECT on auth.users.
-- Policies using `(select email from auth.users where id = auth.uid())` fail
-- with 42501. The is_admin() function is SECURITY DEFINER so it can read
-- auth.users internally without granting access to the caller.

-- ── coupons ──────────────────────────────────────────────────────────
drop policy if exists "Admins can manage coupons" on public.coupons;
create policy "Admins can manage coupons" on public.coupons
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can view coupon usages" on public.coupon_usages;
create policy "Admins can view coupon usages" on public.coupon_usages
  for select to authenticated
  using (public.is_admin());

-- ── orders (admin policies) ──────────────────────────────────────────
drop policy if exists "Admins can view all orders" on public.orders;
create policy "Admins can view all orders" on public.orders
  for select to authenticated
  using (public.is_admin());

drop policy if exists "Admins can update orders" on public.orders;
create policy "Admins can update orders" on public.orders
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can insert orders" on public.orders;
create policy "Admins can insert orders" on public.orders
  for insert to authenticated
  with check (public.is_admin());

drop policy if exists "Admins can delete orders" on public.orders;
create policy "Admins can delete orders" on public.orders
  for delete to authenticated
  using (public.is_admin());

-- ── customers (admin access) ─────────────────────────────────────────
drop policy if exists "Admins can view all customers" on public.customers;
create policy "Admins can view all customers" on public.customers
  for select to authenticated
  using (public.is_admin());

-- ── order_bumps ──────────────────────────────────────────────────────
drop policy if exists "Admins can manage order bumps" on public.order_bumps;
create policy "Admins can manage order bumps" on public.order_bumps
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can manage order bump products" on public.order_bump_products;
create policy "Admins can manage order bump products" on public.order_bump_products
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ── review sources ───────────────────────────────────────────────────
drop policy if exists "Admins can manage review sources" on public.product_review_sources;
create policy "Admins can manage review sources" on public.product_review_sources
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ── imported_reviews (tabela legada: nunca criada; importados vivem em
--    reviews.is_imported — e o import está desativado). Guarda anti-42P01:
--    só toca na policy se a tabela existir.
DO $$
BEGIN
  IF to_regclass('public.imported_reviews') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admins can manage imported reviews" ON public.imported_reviews;
    EXECUTE 'CREATE POLICY "Admins can manage imported reviews"'
      || ' ON public.imported_reviews FOR ALL TO authenticated'
      || ' USING (public.is_admin()) WITH CHECK (public.is_admin())';
  END IF;
END
$$;

-- ── analytics (already fixed in 20260904 migration, but ensure) ─────
-- analytics_sessions and analytics_events already use is_admin().

-- ── storage (branding) ──────────────────────────────────────────────
-- Storage policies use a different syntax; leave as-is since they're
-- applied via supabase.storage API and may already work differently.

-- ============================================================
-- MIGRATION: 20260906000000_branding_storage.sql
-- ============================================================
-- Branding da loja (logo/favicon do Admin): arquivo real no Storage + URL
-- pública estável em settings.logo/settings.favicon (sem base64 no banco).
-- Somente o admin escreve; leitura pública (favicon de loja pública não
-- pode depender de sessão autenticada).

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

-- ============================================================
-- MIGRATION: 20260906120000_fix_admin_write_rls.sql
-- ============================================================
-- ============================================================================
-- P0-1 FIX: Restrict admin table writes to is_admin() only
-- ============================================================================
-- This migration fixes 10 tables that had permissive RLS policies allowing
-- ANY authenticated user to INSERT/UPDATE/DELETE. The public SELECT policies
-- are preserved so the storefront continues to work.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- products
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Products are manageable by authenticated users" ON public.products;

CREATE POLICY "Products are admin-writable"
  ON public.products
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- categories
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Categories are manageable by authenticated users" ON public.categories;

CREATE POLICY "Categories are admin-writable"
  ON public.categories
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- product_images
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Product images are manageable by authenticated users" ON public.product_images;

CREATE POLICY "Product images are admin-writable"
  ON public.product_images
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- product_variants
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Product variants are manageable by authenticated users" ON public.product_variants;

CREATE POLICY "Product variants are admin-writable"
  ON public.product_variants
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- banners
-- ---------------------------------------------------------------------------
-- Remove a policy antiga e permissiva (qualquer autenticado escrevia).
DROP POLICY IF EXISTS "Banners are manageable by authenticated users" ON public.banners;

-- Bloco auto-suficiente (pode ser rodado sozinho, quantas vezes for preciso).
DO $$ BEGIN
  DROP POLICY IF EXISTS "Banners are admin-writable" ON public.banners;
  EXECUTE 'CREATE POLICY "Banners are admin-writable"'
    || ' ON public.banners FOR ALL TO authenticated'
    || ' USING (public.is_admin()) WITH CHECK (public.is_admin())';
END $$;

-- ---------------------------------------------------------------------------
-- collections
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Collections are manageable by authenticated users" ON public.collections;

CREATE POLICY "Collections are admin-writable"
  ON public.collections
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- collection_products
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Collection products are manageable by authenticated users" ON public.collection_products;

CREATE POLICY "Collection products are admin-writable"
  ON public.collection_products
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- product_options
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Product options are manageable by authenticated users" ON public.product_options;

CREATE POLICY "Product options are admin-writable"
  ON public.product_options
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- product_option_values
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Product option values are manageable by authenticated users" ON public.product_option_values;

CREATE POLICY "Product option values are admin-writable"
  ON public.product_option_values
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ---------------------------------------------------------------------------
-- variant_option_values
-- ---------------------------------------------------------------------------
DROP POLICY IF EXISTS "Variant option values are manageable by authenticated users" ON public.variant_option_values;

CREATE POLICY "Variant option values are admin-writable"
  ON public.variant_option_values
  FOR ALL
  TO authenticated
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- ============================================================
-- MIGRATION: 20260906150000_optimize_reviews_admin_queries.sql
-- ============================================================
-- Optimize admin reviews queries
-- Created for: reviews admin page performance fix (statement timeout 57014)

-- Index for admin reviews listing: ORDER BY created_at DESC with optional status filter
-- The existing reviews_product_status_created_at index is (product_id, status, created_at DESC)
-- which doesn't help the general admin listing query.
CREATE INDEX IF NOT EXISTS idx_reviews_created_at_desc
  ON public.reviews (created_at DESC)
  WHERE product_id IS NOT NULL;

-- Index for batch loading primary product images
-- Supports: SELECT ... WHERE product_id IN (...) ORDER BY is_primary DESC, sort_order
CREATE INDEX IF NOT EXISTS idx_product_images_product_primary_sort
  ON public.product_images (product_id, is_primary DESC, sort_order);

-- Index for product listing in admin dropdown (filtered by name)
CREATE INDEX IF NOT EXISTS idx_products_name_asc
  ON public.products (name ASC);

-- ============================================================
-- MIGRATION: 20260906180000_fix_remaining_auth_users_policies.sql
-- ============================================================
-- Fix remaining RLS policies that still query auth.users directly as authenticated.
-- These cause "permission denied for table users" (42501) / 403 errors because the
-- authenticated role has no SELECT on auth.users. Using is_admin() (SECURITY DEFINER)
-- avoids the permission issue entirely.

-- 1. Coupons: replace auth.users email check with is_admin()
--    Original in 20260905000000_coupons.sql used auth.users directly.
drop policy if exists "Admins can manage coupons" on public.coupons;
create policy "Admins can manage coupons" on public.coupons
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

drop policy if exists "Admins can view coupon usages" on public.coupon_usages;
create policy "Admins can view coupon usages" on public.coupon_usages
  for select to authenticated
  using (public.is_admin());

-- 2. Storage branding: replace auth.users email check with is_admin()
--    Original in 20260906000000_branding_storage.sql used auth.users directly.
drop policy if exists "Admins can upload branding images" ON storage.objects;
drop policy if exists "Admins can update branding images" ON storage.objects;
drop policy if exists "Admins can delete branding images" ON storage.objects;

create policy "Admins can upload branding images"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'branding'
    and public.is_admin()
  );

create policy "Admins can update branding images"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'branding'
    and public.is_admin()
  )
  with check (bucket_id = 'branding');

create policy "Admins can delete branding images"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'branding'
    and public.is_admin()
  );

-- 3. Ensure all admin tables have proper GRANTs for the authenticated role.
--    Without these, PostgREST returns 403 before RLS is even evaluated.
grant select, insert, update, delete on public.coupons to authenticated;
grant select, insert, update, delete on public.coupon_usages to authenticated;
grant select on public.orders to authenticated;
grant select on public.order_items to authenticated;
grant select on public.analytics_sessions to authenticated;
grant select on public.analytics_events to authenticated;
grant select on public.reviews to authenticated;
grant select on public.product_review_sources to authenticated;
grant select on public.review_import_jobs to authenticated;
grant select, insert, update, delete on public.order_bumps to authenticated;
grant select, insert, update, delete on public.order_bump_products to authenticated;
grant select on public.customers to authenticated;
grant select on public.checkout_sessions to authenticated;

-- ============================================================
-- MIGRATION: 20260906200000_fix_is_admin_jwt_and_coupons_rls.sql
-- ============================================================
-- ============================================================================
-- FIX DEFINITIVO: is_admin() via auth.jwt() + coupons RLS + GRANTs
-- ============================================================================
-- Causa do 42501 "permission denied for table users":
--
-- A funcao public.is_admin() faz SELECT FROM auth.users. Embora seja
-- SECURITY DEFINER, em algumas versoes do Supabase/PostgreSQL o planner
-- pode fazer inline da subquery na policy, executando-a como a role
-- chamadora (authenticated) que NAO tem SELECT em auth.users.
--
-- Solucao: reescrever is_admin() para ler o email do JWT
-- (auth.jwt() ->> 'email') em vez de consultar auth.users.
-- Nenhuma tabela sensivel e acessada pela role chamadora.
-- ============================================================================

-- ── 1. Recriar is_admin() via auth.jwt() ─────────────────────────────
-- Remove dependencia total de auth.users.
-- Mantem: mesmo email admin, mesma interface ( retorna boolean ),
-- mesma permissao (grant execute to authenticated).
-- ============================================================================

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (auth.jwt() ->> 'email') = 'florleveoficial@gmail.com',
    false
  );
$$;

revoke all on function public.is_admin() from public;
revoke all on function public.is_admin() from anon;
grant execute on function public.is_admin() to authenticated;

-- ── 2. Coupons: drop + recreate policies ──────────────────────────────
-- Garante que a policy final USA is_admin() (ja reescrito acima).
-- QUALQUER policy anterior com auth.users e descartada.
-- ============================================================================

-- coupons
drop policy if exists "Admins can manage coupons" on public.coupons;
create policy "Admins can manage coupons" on public.coupons
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- coupon_usages
drop policy if exists "Admins can view coupon usages" on public.coupon_usages;
create policy "Admins can view coupon usages" on public.coupon_usages
  for select to authenticated
  using (public.is_admin());

-- ── 3. Storage branding: drop + recreate policies ─────────────────────
-- Policies anteriores (20260906000000) usavam auth.users direto.
-- Agora usam is_admin() que le do JWT.
-- ============================================================================

drop policy if exists "Admins can upload branding images" ON storage.objects;
drop policy if exists "Admins can update branding images" ON storage.objects;
drop policy if exists "Admins can delete branding images" ON storage.objects;

create policy "Admins can upload branding images"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'branding'
    and public.is_admin()
  );

create policy "Admins can update branding images"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'branding'
    and public.is_admin()
  )
  with check (bucket_id = 'branding');

create policy "Admins can delete branding images"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'branding'
    and public.is_admin()
  );

-- ── 4. GRANTs para authenticated ──────────────────────────────────────
-- RLS decide SE pode; GRANT decide PODE CHEGAR ATE a policy.
-- Sem esses GRANTs, PostgREST retorna 403 antes de avaliar RLS.
-- ============================================================================

-- coupons (admin CRUD completo)
grant select, insert, update, delete on public.coupons to authenticated;

-- coupon_usages (admin leitura)
grant select on public.coupon_usages to authenticated;

-- coupons-validate Edge Function usa service_role (bypassa RLS) —
-- fluxo de checkout NAO e afetado por esses GRANTs.

-- ============================================================
-- MIGRATION: 20260906220000_add_secure_order_delete_rpc.sql
-- ============================================================
-- ============================================================================
-- RPC segura para exclusão de pedidos com validação de status no banco.
-- ============================================================================
-- Regra: SOMENTE pedidos com payment_status = 'rejected'
-- OU fulfillment_status = 'delivered' podem ser excluídos.
-- A validação happen inteiramente no banco — frontend envia SOMENTE o ID.
-- ============================================================================

-- ── 1. Exclusão individual segura ────────────────────────────────────
CREATE OR REPLACE FUNCTION public.delete_order_if_allowed(p_order_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_order record;
  v_is_admin boolean;
BEGIN
  -- Verificar se é admin
  v_is_admin := public.is_admin();
  IF NOT v_is_admin THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Acesso negado.'
    );
  END IF;

  -- Buscar o pedido
  SELECT id, payment_status, fulfillment_status
  INTO v_order
  FROM public.orders
  WHERE id = p_order_id;

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Pedido não encontrado.'
    );
  END IF;

  -- Validar status permitido
  IF v_order.payment_status != 'rejected'
     AND v_order.fulfillment_status != 'delivered' THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Este pedido não pode ser excluído.'
    );
  END IF;

  -- Excluir (FKs com CASCADE removem dependências automaticamente)
  DELETE FROM public.orders WHERE id = p_order_id;

  RETURN jsonb_build_object(
    'success', true,
    'deleted_order_id', p_order_id
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_order_if_allowed(uuid) FROM public;
REVOKE ALL ON FUNCTION public.delete_order_if_allowed(uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.delete_order_if_allowed(uuid) TO authenticated;

-- ── 2. Exclusão em lote segura ───────────────────────────────────────
CREATE OR REPLACE FUNCTION public.delete_orders_if_allowed(p_order_ids uuid[])
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_is_admin boolean;
  v_id uuid;
  v_order record;
  v_deleted uuid[] := '{}';
  v_blocked uuid[] := '{}';
  v_not_found uuid[] := '{}';
BEGIN
  -- Verificar se é admin
  v_is_admin := public.is_admin();
  IF NOT v_is_admin THEN
    RETURN jsonb_build_object(
      'deleted', '[]'::jsonb,
      'blocked', '[]'::jsonb,
      'not_found', '[]'::jsonb,
      'error', 'Acesso negado.'
    );
  END IF;

  -- Processar cada ID
  FOREACH v_id IN ARRAY p_order_ids
  LOOP
    -- Buscar o pedido
    SELECT id, payment_status, fulfillment_status
    INTO v_order
    FROM public.orders
    WHERE id = v_id;

    IF NOT FOUND THEN
      v_not_found := array_append(v_not_found, v_id);
      CONTINUE;
    END IF;

    -- Validar status permitido
    IF v_order.payment_status != 'rejected'
       AND v_order.fulfillment_status != 'delivered' THEN
      v_blocked := array_append(v_blocked, v_id);
      CONTINUE;
    END IF;

    -- Excluir
    DELETE FROM public.orders WHERE id = v_id;
    v_deleted := array_append(v_deleted, v_id);
  END LOOP;

  RETURN jsonb_build_object(
    'deleted', to_jsonb(v_deleted),
    'blocked', to_jsonb(v_blocked),
    'not_found', to_jsonb(v_not_found)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.delete_orders_if_allowed(uuid[]) FROM public;
REVOKE ALL ON FUNCTION public.delete_orders_if_allowed(uuid[]) FROM anon;
GRANT EXECUTE ON FUNCTION public.delete_orders_if_allowed(uuid[]) TO authenticated;

-- ============================================================
-- MIGRATION: 20260907010000_product_images_storage_infra.sql
-- ============================================================
-- ============================================================================
-- FASE 2: Infraestrutura para migração de imagens base64 → Storage
-- ============================================================================

-- ── FASE 1: Inventário (executar no SQL Editor para ver resultados) ──────
-- Execute estas queries manualmente no SQL Editor para obter estatísticas:
--
-- SELECT count(*) AS total FROM public.product_images;
--
-- SELECT count(*) AS base64_count
-- FROM public.product_images
-- WHERE storage_path LIKE 'data:image/%';
--
-- SELECT count(*) AS storage_count
-- FROM public.product_images
-- WHERE storage_path NOT LIKE 'data:image/%'
--   AND storage_path NOT LIKE 'http%'
--   AND storage_path NOT LIKE '/%';
--
-- SELECT count(*) AS http_count
-- FROM public.product_images
-- WHERE storage_path LIKE 'http%';
--
-- SELECT
--   pg_size_pretty(sum(octet_length(storage_path))) AS total_size,
--   pg_size_pretty(max(octet_length(storage_path))) AS largest,
--   pg_size_pretty(avg(octet_length(storage_path)))::numeric(10,0) AS average
-- FROM public.product_images
-- WHERE storage_path LIKE 'data:image/%';
--
-- SELECT
--   CASE
--     WHEN storage_path LIKE 'data:image/jpeg%' THEN 'image/jpeg'
--     WHEN storage_path LIKE 'data:image/png%' THEN 'image/png'
--     WHEN storage_path LIKE 'data:image/webp%' THEN 'image/webp'
--     WHEN storage_path LIKE 'data:image/gif%' THEN 'image/gif'
--     ELSE 'other'
--   END AS mime_type,
--   count(*) AS qty
-- FROM public.product_images
-- WHERE storage_path LIKE 'data:image/%'
-- GROUP BY 1
-- ORDER BY 2 DESC;

-- ── FASE 15: Tabela de backup ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.product_images_legacy_backup (
  image_id UUID PRIMARY KEY REFERENCES public.product_images(id) ON DELETE CASCADE,
  original_storage_path TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  migrated_at TIMESTAMPTZ
);

-- Proteger backup de acesso público
ALTER TABLE public.product_images_legacy_backup ENABLE ROW LEVEL SECURITY;

-- Sem policies = sem acesso via PostgREST (somente service_role)
-- Isso garante que o frontend NUNCA leia esta tabela

-- ── FASE 3: Bucket product-images ────────────────────────────────────────
-- Criar bucket via Supabase Dashboard:
--   Storage → Buckets → New bucket
--   Name: product-images
--   Public: ON (leitura pública)
--   File size limit: 5 MB
--   Allowed MIME types: image/jpeg, image/png, image/webp, image/gif
--
-- OU via SQL (se suportado):
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ── FASE 4: Storage Policies ─────────────────────────────────────────────

-- Leitura pública: qualquer pessoa pode ler objetos do bucket product-images
CREATE POLICY "Public read for product images"
ON storage.objects
FOR SELECT
USING (bucket_id = 'product-images');

-- Escrita: somente admin autenticado pode fazer upload
CREATE POLICY "Admin insert product images"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'product-images'
  AND public.is_admin()
);

-- Update: somente admin
CREATE POLICY "Admin update product images"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'product-images'
  AND public.is_admin()
)
WITH CHECK (
  bucket_id = 'product-images'
  AND public.is_admin()
);

-- Delete: somente admin
CREATE POLICY "Admin delete product images"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'product-images'
  AND public.is_admin()
);

-- ============================================================
-- MIGRATION: 20260907120000_ensure_storefront_public_tables.sql
-- ============================================================
-- Garante as tabelas públicas da vitrine: banners, settings, store_reviews.
-- Consolida o estado final de 20260830100000 (banners + settings base),
-- 20260901090000 (settings: colunas + seed + RLS), 20260901100000
-- (store_reviews), 20260902140000 (payment_fee_*), 20260906120000 (banners
-- escrita via is_admin()) e 20260906200000 (is_admin() via JWT).
-- Tudo idempotente. Diferença deliberada: GRANT SELECT ON banners TO anon
-- (a policy USING (true) sozinha geraria 42501 no visitante deslogado).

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

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT COALESCE(
    (auth.jwt() ->> 'email') = 'florleveoficial@gmail.com',
    FALSE
  );
$$;

REVOKE ALL ON FUNCTION public.is_admin() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.is_admin() FROM anon;
GRANT EXECUTE ON FUNCTION public.is_admin() TO authenticated;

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

GRANT SELECT ON public.banners TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.banners TO authenticated;
GRANT ALL ON public.banners TO service_role;

ALTER TABLE public.banners ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Banners are viewable by everyone" ON public.banners;
CREATE POLICY "Banners are viewable by everyone"
  ON public.banners FOR SELECT USING (true);

-- Remove a policy antiga e permissiva + recria a de admin.
-- Bloco auto-suficiente (pode ser rodado sozinho, quantas vezes for preciso).
DROP POLICY IF EXISTS "Banners are manageable by authenticated users" ON public.banners;
DO $$ BEGIN
  DROP POLICY IF EXISTS "Banners are admin-writable" ON public.banners;
  EXECUTE 'CREATE POLICY "Banners are admin-writable"'
    || ' ON public.banners FOR ALL TO authenticated'
    || ' USING (public.is_admin()) WITH CHECK (public.is_admin())';
END $$;

DROP TRIGGER IF EXISTS banners_set_updated_at ON public.banners;
CREATE TRIGGER banners_set_updated_at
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

ALTER TABLE public.settings
  ADD COLUMN IF NOT EXISTS payment_fee_credit_one_time NUMERIC(6,3) NOT NULL DEFAULT 4.980,
  ADD COLUMN IF NOT EXISTS payment_fee_credit_installments NUMERIC(6,3) NOT NULL DEFAULT 5.310,
  ADD COLUMN IF NOT EXISTS payment_fee_debit NUMERIC(6,3) NOT NULL DEFAULT 1.990,
  ADD COLUMN IF NOT EXISTS payment_fee_pix NUMERIC(6,3) NOT NULL DEFAULT 0.000,
  ADD COLUMN IF NOT EXISTS payment_fee_boleto NUMERIC(6,3) NOT NULL DEFAULT 0.000;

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

INSERT INTO public.settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

GRANT SELECT ON public.settings TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.settings TO authenticated;
GRANT ALL ON public.settings TO service_role;

ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Settings are viewable by everyone" ON public.settings;
DROP POLICY IF EXISTS "Settings are manageable by authenticated users" ON public.settings;
DROP POLICY IF EXISTS "Settings insertable by the admin" ON public.settings;
DROP POLICY IF EXISTS "Settings updatable by the admin" ON public.settings;
DROP POLICY IF EXISTS "Settings deletable by the admin" ON public.settings;

CREATE POLICY "Settings are viewable by everyone"
  ON public.settings FOR SELECT USING (true);

CREATE POLICY "Settings insertable by the admin"
  ON public.settings FOR INSERT TO authenticated
  WITH CHECK ((SELECT auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');

CREATE POLICY "Settings updatable by the admin"
  ON public.settings FOR UPDATE TO authenticated
  USING ((SELECT auth.jwt() ->> 'email') = 'florleveoficial@gmail.com')
  WITH CHECK ((SELECT auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');

CREATE POLICY "Settings deletable by the admin"
  ON public.settings FOR DELETE TO authenticated
  USING ((SELECT auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');

DROP TRIGGER IF EXISTS settings_set_updated_at ON public.settings;
CREATE TRIGGER settings_set_updated_at
BEFORE UPDATE ON public.settings
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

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

DROP POLICY IF EXISTS "Customers can submit pending store reviews" ON public.store_reviews;
CREATE POLICY "Customers can submit pending store reviews"
  ON public.store_reviews FOR INSERT TO anon, authenticated
  WITH CHECK (status = 'pending' AND featured = false AND source = 'customer');

DROP POLICY IF EXISTS "Store reviews are manageable by the admin" ON public.store_reviews;
CREATE POLICY "Store reviews are manageable by the admin"
  ON public.store_reviews FOR SELECT TO authenticated
  USING ((SELECT auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Admin can update store reviews" ON public.store_reviews;
CREATE POLICY "Admin can update store reviews"
  ON public.store_reviews FOR UPDATE TO authenticated
  USING ((SELECT auth.jwt() ->> 'email') = 'florleveoficial@gmail.com')
  WITH CHECK ((SELECT auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Admin can delete store reviews" ON public.store_reviews;
CREATE POLICY "Admin can delete store reviews"
  ON public.store_reviews FOR DELETE TO authenticated
  USING ((SELECT auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');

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

NOTIFY pgrst, 'reload schema';

-- ============================================================
-- MIGRATION: 20260907130000_public_catalog_access_fix.sql
-- ============================================================
-- FIX: acesso público (anon) ao catálogo + acesso a order_bumps.
-- Várias tabelas têm policies permissivas ("... viewable by everyone"
-- USING (true)) mas nunca receberam GRANT para anon → visitante deslogado
-- recebia 42501. E order_bumps / order_bump_products têm RLS + policies mas
-- nenhum GRANT (nem authenticated) → checkout logado quebrava com 42501.
-- Só GRANTs (idempotentes); as policies existentes seguem valendo.

GRANT SELECT ON public.products TO anon;
GRANT SELECT ON public.categories TO anon;
GRANT SELECT ON public.product_images TO anon;
GRANT SELECT ON public.product_variants TO anon;
GRANT SELECT ON public.collections TO anon;
GRANT SELECT ON public.collection_products TO anon;
GRANT SELECT ON public.banners TO anon;

GRANT SELECT ON public.order_bumps TO anon, authenticated;
GRANT SELECT ON public.order_bump_products TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.order_bumps TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.order_bump_products TO authenticated;

NOTIFY pgrst, 'reload schema';

-- ============================================================
-- MIGRATION: 20260907140000_review_entry_method.sql
-- ============================================================
-- Importação por texto em public.reviews (projeto principal).
-- entry_method NULLABLE + CHECK; UNIQUE parcial de dedup_hash -> total
-- (ON CONFLICT direto); sem tocar dados, RLS ou outras tabelas.

ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS entry_method TEXT;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'reviews_entry_method_allowed'
  ) THEN
    ALTER TABLE public.reviews
      ADD CONSTRAINT reviews_entry_method_allowed CHECK (
        entry_method IS NULL
        OR entry_method IN ('customer_form', 'admin_text_import', 'marketplace_import')
      );
  END IF;
END $$;

DROP INDEX IF EXISTS public.reviews_dedup_hash_unique;

CREATE UNIQUE INDEX IF NOT EXISTS reviews_dedup_hash_unique
  ON public.reviews (dedup_hash);

NOTIFY pgrst, 'reload schema';
