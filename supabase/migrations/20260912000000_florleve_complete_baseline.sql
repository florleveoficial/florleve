-- ============================================================================
-- FLOR LEVE — COMPLETE SUPABASE BASELINE (SCHEMA ONLY)
-- ============================================================================
-- Migration original: 20260912000000_florleve_complete_baseline.sql
-- Objetivo: reconstruir TODO o schema do projeto Flor Leve em um projeto
-- Supabase novo, a partir de uma única migration, refletindo o ESTADO FINAL
-- depois de aplicar as 51 migrations existentes (supabase/ALL_MIGRATIONS_COMBINED.sql)
-- cruzado com o uso real do código (apps/store, apps/admin, packages/shared,
-- supabase/functions).
--
-- ESCOPO: schema (extensions · tables · constraints · indexes · functions ·
-- triggers · RLS · policies · grants · storage · realtime). NÃO inclui dados
-- (migração de dados em arquivo separado) e NÃO inclui auth.users (plano
-- separado: config de providers/redirects + usuários).
--
-- IDEMPOTÊNCIA: todas as seções podem ser re-executadas com segurança
-- (CREATE TABLE IF NOT EXISTS, ADD COLUMN IF NOT EXISTS, DROP POLICY IF EXISTS,
-- CREATE OR REPLACE FUNCTION, DO $$ ... pg_constraint guards, ON CONFLICT).
--
-- ÍNDICE DE SEÇÕES:
--    1. Extensions
--    2. Schemas / Types (nenhum custom no projeto — apenas documentado)
--    3. Tables (colunas + defaults + PK inline + colunas faltantes guard)
--    4. Constraints (FKs, UNIQUE, CHECK)
--    5. Indexes
--    6. Functions
--    7. Triggers
--    8. Grants (papéis anon/authenticated/service_role)
--    9. Row Level Security (enable)
--   10. Policies (estado final de cada policy)
--   11. Seed data (idempotente)
--   12. Storage (buckets + policies)
--   13. Realtime (publicação supabase_realtime)
--   14. Reload do schema do PostgREST
--
-- DIFERENÇAS DELIBERADAS vs. migrations originais (corrigem o schema para que
-- o app funcione de verdade no projeto de destino; documentadas no final):
--   D1: GRANT SELECT em order_status_history p/ authenticated (usado pelo
--       frontend admin e pela conta do cliente — não havia grant nas migrations).
--   D2: GRANTs nos tables de dropshipping/suppliers (suppliers, supplier_products,
--       price_rules, webhook_events, tracking_events, sync_logs) p/ authenticated,
--       conforme leitura/escrita real do admin via navegador.
-- ============================================================================


-- ============================================================================
-- 1. EXTENSIONS
-- ============================================================================
-- O projeto usa gen_random_uuid() (pgcrypto) e auth.pgps—auth.* — ambos fazem
-- parte do Supabase padrão. Nenhum CREATE EXTENSION é necessário.

-- pgcrypto: gen_random_uuid() (já habilitado por padrão no Supabase)
-- create extension if not exists pgcrypto with schema extensions; -- (opcional)


-- ============================================================================
-- 2. SCHEMAS / TYPES
-- ============================================================================
-- Nenhum schema custom além de public/auth/storage (padrão Supabase).
-- Nenhum TYPE/enum custom: todos os checks são feitos via CHECK constraints
-- nas colunas (ver seção 4).


-- ============================================================================
-- 3. TABLES
-- ============================================================================

-- ----------------------------------------------------------------------------
-- profiles (vinculada a auth.users via trigger on_auth_user_created)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  first_name text not null default '',
  last_name text not null default '',
  email text,
  phone text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists first_name text,
  add column if not exists last_name text,
  add column if not exists email text,
  add column if not exists phone text,
  add column if not exists created_at timestamptz,
  add column if not exists updated_at timestamptz;

-- ----------------------------------------------------------------------------
-- addresses
-- ----------------------------------------------------------------------------
create table if not exists public.addresses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null default 'Casa',
  recipient text not null default '',
  zip_code text not null default '',
  street text not null default '',
  number text not null default '',
  complement text,
  district text not null default '',
  city text not null default '',
  state text not null default '',
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.addresses
  add column if not exists label text,
  add column if not exists recipient text,
  add column if not exists zip_code text,
  add column if not exists street text,
  add column if not exists number text,
  add column if not exists complement text,
  add column if not exists district text,
  add column if not exists city text,
  add column if not exists state text,
  add column if not exists is_default boolean;

-- ----------------------------------------------------------------------------
-- customers (perfil de compra vinculado a auth.users)
-- ----------------------------------------------------------------------------
create table if not exists public.customers (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  cpf text,
  phone text,
  full_name text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

alter table public.customers
  add column if not exists email text,
  add column if not exists cpf text,
  add column if not exists phone text,
  add column if not exists full_name text;

-- ----------------------------------------------------------------------------
-- categories
-- ----------------------------------------------------------------------------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text default '',
  image_path text,
  active boolean not null default true,
  sort_order int not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.categories
  add column if not exists name text,
  add column if not exists slug text,
  add column if not exists description text,
  add column if not exists image_path text,
  add column if not exists active boolean,
  add column if not exists sort_order int;

-- ----------------------------------------------------------------------------
-- products
-- ----------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  sku text,
  short_description text default '',
  description text default '',
  price numeric(12,2) not null default 0,
  compare_at_price numeric(12,2),
  cost_price numeric(12,2),
  category_id uuid,
  stock integer not null default 0,
  low_stock_threshold integer not null default 5,
  track_inventory boolean not null default true,
  allow_backorder boolean not null default false,
  status text not null default 'active',
  is_featured boolean not null default false,
  is_offer boolean not null default false,
  is_new boolean not null default false,
  is_best_seller boolean not null default false,
  installments integer,
  seo_title text,
  seo_description text,
  checkout_url text,
  sold_count integer not null default 0,
  free_shipping boolean not null default false,
  video_url text,
  is_available boolean not null default true,
  description_images jsonb not null default '[]',
  rating numeric(2,1) not null default 5.0,
  reviews integer not null default 0,
  has_variants boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.products
  add column if not exists name text,
  add column if not exists slug text,
  add column if not exists sku text,
  add column if not exists short_description text,
  add column if not exists description text,
  add column if not exists price numeric(12,2),
  add column if not exists compare_at_price numeric(12,2),
  add column if not exists cost_price numeric(12,2),
  add column if not exists category_id uuid,
  add column if not exists stock integer,
  add column if not exists low_stock_threshold integer,
  add column if not exists track_inventory boolean,
  add column if not exists allow_backorder boolean,
  add column if not exists status text,
  add column if not exists is_featured boolean,
  add column if not exists is_offer boolean,
  add column if not exists is_new boolean,
  add column if not exists is_best_seller boolean,
  add column if not exists installments integer,
  add column if not exists seo_title text,
  add column if not exists seo_description text,
  add column if not exists checkout_url text,
  add column if not exists sold_count integer,
  add column if not exists free_shipping boolean,
  add column if not exists video_url text,
  add column if not exists is_available boolean,
  add column if not exists description_images jsonb,
  add column if not exists rating numeric(2,1),
  add column if not exists reviews integer,
  add column if not exists has_variants boolean;

-- ----------------------------------------------------------------------------
-- product_images
-- ----------------------------------------------------------------------------
create table if not exists public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null,
  storage_path text not null,
  is_primary boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.product_images
  add column if not exists storage_path text,
  add column if not exists is_primary boolean,
  add column if not exists sort_order integer;

-- ----------------------------------------------------------------------------
-- product_variants
-- ----------------------------------------------------------------------------
create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null,
  sku text,
  price numeric(12,2),
  compare_at_price numeric(12,2),
  stock integer default 0,
  option_values jsonb,
  title text,
  barcode text,
  cost numeric(12,2),
  image_url text,
  weight numeric(10,3),
  length numeric(10,3),
  width numeric(10,3),
  height numeric(10,3),
  is_active boolean not null default true,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.product_variants
  add column if not exists sku text,
  add column if not exists price numeric(12,2),
  add column if not exists compare_at_price numeric(12,2),
  add column if not exists stock integer,
  add column if not exists option_values jsonb,
  add column if not exists title text,
  add column if not exists barcode text,
  add column if not exists cost numeric(12,2),
  add column if not exists image_url text,
  add column if not exists weight numeric(10,3),
  add column if not exists length numeric(10,3),
  add column if not exists width numeric(10,3),
  add column if not exists height numeric(10,3),
  add column if not exists is_active boolean,
  add column if not exists position integer;

-- ----------------------------------------------------------------------------
-- product_options
-- ----------------------------------------------------------------------------
create table if not exists public.product_options (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null,
  name text not null,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.product_options
  add column if not exists name text,
  add column if not exists position integer;

-- ----------------------------------------------------------------------------
-- product_option_values
-- ----------------------------------------------------------------------------
create table if not exists public.product_option_values (
  id uuid primary key default gen_random_uuid(),
  option_id uuid not null,
  value text not null,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

alter table public.product_option_values
  add column if not exists value text,
  add column if not exists position integer;

-- ----------------------------------------------------------------------------
-- variant_option_values
-- ----------------------------------------------------------------------------
create table if not exists public.variant_option_values (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null,
  option_value_id uuid not null
);

-- ----------------------------------------------------------------------------
-- collections
-- ----------------------------------------------------------------------------
create table if not exists public.collections (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text default '',
  image_path text,
  active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.collections
  add column if not exists name text,
  add column if not exists slug text,
  add column if not exists description text,
  add column if not exists image_path text,
  add column if not exists active boolean,
  add column if not exists sort_order integer;

-- ----------------------------------------------------------------------------
-- collection_products
-- ----------------------------------------------------------------------------
create table if not exists public.collection_products (
  id uuid primary key default gen_random_uuid(),
  collection_id uuid not null,
  product_id uuid not null,
  created_at timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- coupons
-- ----------------------------------------------------------------------------
create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  type text not null,
  value numeric(12,2) not null,
  min_purchase numeric(12,2) not null default 0,
  max_discount numeric(12,2),
  starts_at timestamptz,
  expires_at timestamptz,
  usage_limit_total integer,
  usage_limit_per_customer integer,
  active boolean not null default true,
  usage_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.coupons
  add column if not exists code text,
  add column if not exists type text,
  add column if not exists value numeric(12,2),
  add column if not exists min_purchase numeric(12,2),
  add column if not exists max_discount numeric(12,2),
  add column if not exists starts_at timestamptz,
  add column if not exists expires_at timestamptz,
  add column if not exists usage_limit_total integer,
  add column if not exists usage_limit_per_customer integer,
  add column if not exists active boolean,
  add column if not exists usage_count integer;

-- ----------------------------------------------------------------------------
-- orders
-- ----------------------------------------------------------------------------
create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique,
  customer_id uuid,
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
  coupon_id uuid,
  coupon_code text,
  coupon_type text,
  coupon_value numeric(12,2),
  pix_discount numeric(12,2) not null default 0,
  tracking_code text,
  tracking_carrier text,
  stock_decremented boolean not null default false,
  internal_note text,
  payment_method_id text,
  card_last_four text,
  card_installments integer,
  boleto_barcode text,
  boleto_url text,
  boleto_expiration timestamptz,
  payment_fee_rate_snapshot numeric(6,3),
  payment_fee_amount_snapshot numeric(12,2),
  payment_fee_label_snapshot text,
  shipping_cost_actual numeric(12,2),
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  supplier_status text not null default 'to_buy',
  supplier_order_id text,
  tracking_url text,
  supplier_cost numeric(12,2),
  supplier_payment_status text not null default 'pending',
  supplier_created_at timestamptz,
  supplier_paid_at timestamptz,
  supplier_paid_by uuid,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  paid_at timestamptz,
  shipped_at timestamptz,
  delivered_at timestamptz
);

alter table public.orders
  add column if not exists order_number text,
  add column if not exists email text,
  add column if not exists cpf text,
  add column if not exists phone text,
  add column if not exists full_name text,
  add column if not exists shipping_address jsonb,
  add column if not exists subtotal numeric(12,2),
  add column if not exists discount numeric(12,2),
  add column if not exists shipping_cost numeric(12,2),
  add column if not exists total numeric(12,2),
  add column if not exists payment_method text,
  add column if not exists payment_status text,
  add column if not exists fulfillment_status text,
  add column if not exists mercado_pago_payment_id text,
  add column if not exists mercado_pago_preference_id text,
  add column if not exists mercado_pago_status text,
  add column if not exists mercado_pago_status_detail text,
  add column if not exists idempotency_key text,
  add column if not exists coupon_code text,
  add column if not exists coupon_type text,
  add column if not exists coupon_value numeric(12,2),
  add column if not exists pix_discount numeric(12,2),
  add column if not exists tracking_code text,
  add column if not exists tracking_carrier text,
  add column if not exists stock_decremented boolean,
  add column if not exists internal_note text,
  add column if not exists payment_method_id text,
  add column if not exists card_last_four text,
  add column if not exists card_installments integer,
  add column if not exists boleto_barcode text,
  add column if not exists boleto_url text,
  add column if not exists boleto_expiration timestamptz,
  add column if not exists payment_fee_rate_snapshot numeric(6,3),
  add column if not exists payment_fee_amount_snapshot numeric(12,2),
  add column if not exists payment_fee_label_snapshot text,
  add column if not exists shipping_cost_actual numeric(12,2),
  add column if not exists utm_source text,
  add column if not exists utm_medium text,
  add column if not exists utm_campaign text,
  add column if not exists utm_content text,
  add column if not exists utm_term text,
  add column if not exists supplier_status text,
  add column if not exists supplier_order_id text,
  add column if not exists tracking_url text,
  add column if not exists supplier_cost numeric(12,2),
  add column if not exists supplier_payment_status text,
  add column if not exists supplier_created_at timestamptz,
  add column if not exists supplier_paid_at timestamptz;

-- ----------------------------------------------------------------------------
-- order_bumps
-- ----------------------------------------------------------------------------
create table if not exists public.order_bumps (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null,
  title text not null,
  headline text not null default '',
  description text not null default '',
  custom_image text,
  discount_type text not null default 'percentage',
  discount_value numeric(12,2) not null default 0,
  sale_price numeric(12,2) not null,
  button_text text not null default 'APROVEITAR OFERTA',
  badge_text text,
  show_discount boolean not null default true,
  position integer not null default 1,
  active boolean not null default false,
  payment_methods text[] not null default array['pix']::text[],
  audience_type text not null default 'all',
  minimum_cart_value numeric(12,2) not null default 0,
  hide_if_in_cart boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.order_bumps
  add column if not exists title text,
  add column if not exists headline text,
  add column if not exists description text,
  add column if not exists custom_image text,
  add column if not exists discount_type text,
  add column if not exists discount_value numeric(12,2),
  add column if not exists sale_price numeric(12,2),
  add column if not exists button_text text,
  add column if not exists badge_text text,
  add column if not exists show_discount boolean,
  add column if not exists position integer,
  add column if not exists active boolean,
  add column if not exists payment_methods text[],
  add column if not exists audience_type text,
  add column if not exists minimum_cart_value numeric(12,2),
  add column if not exists hide_if_in_cart boolean;

-- ----------------------------------------------------------------------------
-- order_bump_products
-- ----------------------------------------------------------------------------
create table if not exists public.order_bump_products (
  id uuid primary key default gen_random_uuid(),
  order_bump_id uuid not null,
  product_id uuid not null
);

-- ----------------------------------------------------------------------------
-- order_items
-- ----------------------------------------------------------------------------
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null,
  product_id uuid not null,
  variant_id uuid,
  product_name text not null,
  variant_name text,
  sku text,
  quantity int not null default 1,
  unit_price numeric(12,2) not null,
  total_price numeric(12,2) not null,
  original_price numeric(12,2),
  line_total numeric(12,2),
  variant_options jsonb,
  product_image text,
  supplier_cost_unit_snapshot numeric(12,2),
  supplier_cost_total_snapshot numeric(12,2),
  source text not null default 'regular',
  order_bump_id uuid,
  created_at timestamptz default now()
);

alter table public.order_items
  add column if not exists product_name text,
  add column if not exists variant_name text,
  add column if not exists sku text,
  add column if not exists quantity int,
  add column if not exists unit_price numeric(12,2),
  add column if not exists total_price numeric(12,2),
  add column if not exists original_price numeric(12,2),
  add column if not exists line_total numeric(12,2),
  add column if not exists variant_options jsonb,
  add column if not exists product_image text,
  add column if not exists supplier_cost_unit_snapshot numeric(12,2),
  add column if not exists supplier_cost_total_snapshot numeric(12,2),
  add column if not exists source text,
  add column if not exists order_bump_id uuid;

-- ----------------------------------------------------------------------------
-- order_status_history
-- ----------------------------------------------------------------------------
create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null,
  event_type text not null,
  status text,
  description text not null,
  created_at timestamptz not null default now()
);

alter table public.order_status_history
  add column if not exists event_type text,
  add column if not exists status text,
  add column if not exists description text;

-- ----------------------------------------------------------------------------
-- reviews (produto)
-- ----------------------------------------------------------------------------
create table if not exists public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid,
  customer_name text not null default '',
  rating integer not null default 5,
  comment text default '',
  photos jsonb default '[]',
  verified boolean not null default false,
  active boolean not null default true,
  likes integer not null default 0,
  order_id uuid,
  customer_id uuid,
  variant_id uuid,
  email text,
  title text,
  status text not null default 'pending',
  featured boolean not null default false,
  source text not null default 'customer',
  source_url text,
  source_product_id text,
  source_review_id text,
  source_created_at timestamptz,
  country text,
  language text,
  is_imported boolean not null default false,
  has_media boolean not null default false,
  dedup_hash text,
  entry_method text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.reviews
  add column if not exists customer_name text,
  add column if not exists rating integer,
  add column if not exists comment text,
  add column if not exists photos jsonb,
  add column if not exists verified boolean,
  add column if not exists active boolean,
  add column if not exists likes integer,
  add column if not exists email text,
  add column if not exists title text,
  add column if not exists status text,
  add column if not exists featured boolean,
  add column if not exists source text,
  add column if not exists source_url text,
  add column if not exists source_product_id text,
  add column if not exists source_review_id text,
  add column if not exists source_created_at timestamptz,
  add column if not exists country text,
  add column if not exists language text,
  add column if not exists is_imported boolean,
  add column if not exists has_media boolean,
  add column if not exists dedup_hash text,
  add column if not exists entry_method text;

-- ----------------------------------------------------------------------------
-- settings (singleton, id = 1)
-- ----------------------------------------------------------------------------
create table if not exists public.settings (
  id integer primary key default 1,
  logo text,
  favicon text,
  store_name text default 'Flor Leve',
  whatsapp text,
  email text,
  instagram text,
  tiktok text,
  facebook text,
  about_text text,
  payment_fee_credit_one_time numeric(6,3) not null default 4.980,
  payment_fee_credit_installments numeric(6,3) not null default 5.310,
  payment_fee_debit numeric(6,3) not null default 1.990,
  payment_fee_pix numeric(6,3) not null default 0.000,
  payment_fee_boleto numeric(6,3) not null default 0.000,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.settings
  add column if not exists logo text,
  add column if not exists favicon text,
  add column if not exists store_name text,
  add column if not exists whatsapp text,
  add column if not exists email text,
  add column if not exists instagram text,
  add column if not exists tiktok text,
  add column if not exists facebook text,
  add column if not exists about_text text,
  add column if not exists payment_fee_credit_one_time numeric(6,3),
  add column if not exists payment_fee_credit_installments numeric(6,3),
  add column if not exists payment_fee_debit numeric(6,3),
  add column if not exists payment_fee_pix numeric(6,3),
  add column if not exists payment_fee_boleto numeric(6,3);

-- ----------------------------------------------------------------------------
-- banners
-- ----------------------------------------------------------------------------
create table if not exists public.banners (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  desktop_image text,
  mobile_image text,
  title text,
  subtitle text,
  link text,
  sort_order integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.banners
  add column if not exists name text,
  add column if not exists desktop_image text,
  add column if not exists mobile_image text,
  add column if not exists title text,
  add column if not exists subtitle text,
  add column if not exists link text,
  add column if not exists sort_order integer,
  add column if not exists active boolean;

-- ----------------------------------------------------------------------------
-- store_reviews (avaliações da loja)
-- ----------------------------------------------------------------------------
create table if not exists public.store_reviews (
  id uuid primary key default gen_random_uuid(),
  customer_name text not null,
  rating integer not null,
  comment text not null,
  email text,
  status text not null default 'pending',
  featured boolean not null default false,
  source text not null default 'customer',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.store_reviews
  add column if not exists customer_name text,
  add column if not exists rating integer,
  add column if not exists comment text,
  add column if not exists email text,
  add column if not exists status text,
  add column if not exists featured boolean,
  add column if not exists source text;

-- ----------------------------------------------------------------------------
-- checkout_sessions
-- ----------------------------------------------------------------------------
create table if not exists public.checkout_sessions (
  id uuid primary key default gen_random_uuid(),
  session_id text not null unique,
  user_id uuid not null,
  customer_email text,
  customer_phone text,
  cart_items jsonb not null default '[]'::jsonb,
  cart_total numeric(12,2) not null default 0,
  checkout_step text not null default 'identification',
  status text not null default 'active',
  converted_order_id uuid,
  utm_source text,
  utm_medium text,
  utm_campaign text,
  utm_content text,
  utm_term text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.checkout_sessions
  add column if not exists session_id text,
  add column if not exists customer_email text,
  add column if not exists customer_phone text,
  add column if not exists cart_items jsonb,
  add column if not exists cart_total numeric(12,2),
  add column if not exists checkout_step text,
  add column if not exists status text,
  add column if not exists converted_order_id uuid,
  add column if not exists utm_source text,
  add column if not exists utm_medium text,
  add column if not exists utm_campaign text,
  add column if not exists utm_content text,
  add column if not exists utm_term text;

-- ----------------------------------------------------------------------------
-- coupon_usages
-- ----------------------------------------------------------------------------
create table if not exists public.coupon_usages (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null,
  order_id uuid not null,
  customer_id uuid,
  customer_email text,
  used_at timestamptz not null default now()
);

alter table public.coupon_usages
  add column if not exists customer_id uuid,
  add column if not exists customer_email text;

-- ----------------------------------------------------------------------------
-- chat_agents
-- ----------------------------------------------------------------------------
create table if not exists public.chat_agents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid,
  email text not null unique,
  display_name text not null,
  approval_status text not null default 'pending',
  is_online boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.chat_agents
  add column if not exists user_id uuid,
  add column if not exists email text,
  add column if not exists display_name text,
  add column if not exists approval_status text,
  add column if not exists is_online boolean;

-- ----------------------------------------------------------------------------
-- chat_conversations
-- ----------------------------------------------------------------------------
create table if not exists public.chat_conversations (
  id uuid primary key default gen_random_uuid(),
  customer_user_id uuid not null,
  customer_name text not null,
  customer_phone text not null,
  status text not null default 'waiting',
  assigned_agent_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz not null default now()
);

alter table public.chat_conversations
  add column if not exists customer_user_id uuid,
  add column if not exists customer_name text,
  add column if not exists customer_phone text,
  add column if not exists status text,
  add column if not exists assigned_agent_id uuid,
  add column if not exists last_message_at timestamptz;

-- ----------------------------------------------------------------------------
-- chat_messages
-- ----------------------------------------------------------------------------
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null,
  sender_type text not null,
  sender_id uuid,
  message text not null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

alter table public.chat_messages
  add column if not exists conversation_id uuid,
  add column if not exists sender_type text,
  add column if not exists message text,
  add column if not exists read_at timestamptz;

-- ----------------------------------------------------------------------------
-- suppliers (dropshipping)
-- ----------------------------------------------------------------------------
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  type text not null default 'custom',
  status text not null default 'disconnected',
  store_url text,
  last_sync_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.suppliers
  add column if not exists slug text,
  add column if not exists name text,
  add column if not exists type text,
  add column if not exists status text,
  add column if not exists store_url text,
  add column if not exists last_sync_at timestamptz,
  add column if not exists last_error text;

-- ----------------------------------------------------------------------------
-- supplier_products
-- ----------------------------------------------------------------------------
create table if not exists public.supplier_products (
  id uuid primary key default gen_random_uuid(),
  product_id uuid,
  supplier_id uuid not null,
  supplier_product_id text not null,
  supplier_url text,
  last_cost numeric(12,2),
  last_sync_at timestamptz,
  sync_status text not null default 'pending',
  sync_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.supplier_products
  add column if not exists product_id uuid,
  add column if not exists supplier_id uuid,
  add column if not exists supplier_product_id text,
  add column if not exists supplier_url text,
  add column if not exists last_cost numeric(12,2),
  add column if not exists last_sync_at timestamptz,
  add column if not exists sync_status text,
  add column if not exists sync_error text;

-- ----------------------------------------------------------------------------
-- price_rules
-- ----------------------------------------------------------------------------
create table if not exists public.price_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  min_cost numeric(12,2) not null default 0,
  max_cost numeric(12,2),
  multiplier numeric(8,4) not null default 2,
  rounding text not null default 'none',
  min_price numeric(12,2),
  min_margin_percent numeric(8,4),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.price_rules
  add column if not exists name text,
  add column if not exists min_cost numeric(12,2),
  add column if not exists max_cost numeric(12,2),
  add column if not exists multiplier numeric(8,4),
  add column if not exists rounding text,
  add column if not exists min_price numeric(12,2),
  add column if not exists min_margin_percent numeric(8,4),
  add column if not exists active boolean;

-- ----------------------------------------------------------------------------
-- webhook_events
-- ----------------------------------------------------------------------------
create table if not exists public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'mercado_pago',
  event_id text not null,
  event_type text,
  order_id uuid,
  payment_id text,
  status text not null default 'received',
  error text,
  payload jsonb,
  created_at timestamptz not null default now()
);

alter table public.webhook_events
  add column if not exists provider text,
  add column if not exists event_id text,
  add column if not exists event_type text,
  add column if not exists order_id uuid,
  add column if not exists payment_id text,
  add column if not exists status text,
  add column if not exists error text,
  add column if not exists payload jsonb;

-- ----------------------------------------------------------------------------
-- tracking_events
-- ----------------------------------------------------------------------------
create table if not exists public.tracking_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null,
  code text,
  carrier text,
  url text,
  status text not null default 'registered',
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.tracking_events
  add column if not exists order_id uuid,
  add column if not exists code text,
  add column if not exists carrier text,
  add column if not exists url text,
  add column if not exists status text,
  add column if not exists occurred_at timestamptz;

-- ----------------------------------------------------------------------------
-- sync_logs
-- ----------------------------------------------------------------------------
create table if not exists public.sync_logs (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  action text not null,
  entity text,
  entity_id text,
  success boolean not null default true,
  message text,
  error text,
  created_at timestamptz not null default now()
);

alter table public.sync_logs
  add column if not exists kind text,
  add column if not exists action text,
  add column if not exists entity text,
  add column if not exists entity_id text,
  add column if not exists success boolean,
  add column if not exists message text,
  add column if not exists error text;

-- ----------------------------------------------------------------------------
-- product_review_sources (importação de reviews)
-- ----------------------------------------------------------------------------
create table if not exists public.product_review_sources (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null,
  marketplace text not null,
  source_product_id text not null,
  source_url text not null,
  auto_sync_enabled boolean not null default false,
  sync_interval_hours integer,
  last_import_at timestamptz,
  last_sync_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.product_review_sources
  add column if not exists product_id uuid,
  add column if not exists marketplace text,
  add column if not exists source_product_id text,
  add column if not exists source_url text,
  add column if not exists auto_sync_enabled boolean,
  add column if not exists sync_interval_hours integer,
  add column if not exists last_import_at timestamptz,
  add column if not exists last_sync_at timestamptz,
  add column if not exists active boolean;

-- ----------------------------------------------------------------------------
-- review_import_jobs
-- ----------------------------------------------------------------------------
create table if not exists public.review_import_jobs (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null,
  marketplace text not null,
  source_url text not null,
  status text not null default 'pending',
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

alter table public.review_import_jobs
  add column if not exists product_id uuid,
  add column if not exists marketplace text,
  add column if not exists source_url text,
  add column if not exists status text,
  add column if not exists requested_limit integer,
  add column if not exists found_count integer,
  add column if not exists imported_count integer,
  add column if not exists duplicate_count integer,
  add column if not exists ignored_count integer,
  add column if not exists error_message text,
  add column if not exists requested_by uuid,
  add column if not exists started_at timestamptz,
  add column if not exists finished_at timestamptz;

-- ----------------------------------------------------------------------------
-- analytics_sessions (Live View)
-- ----------------------------------------------------------------------------
create table if not exists public.analytics_sessions (
  id uuid primary key default gen_random_uuid(),
  session_id text not null unique,
  visitor_id text not null,
  user_id uuid,
  country text,
  state text,
  city text,
  latitude double precision,
  longitude double precision,
  device text,
  browser text,
  referrer text,
  current_page text,
  product_id uuid,
  status text not null default 'browsing',
  started_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  created_at timestamptz not null default now()
);

alter table public.analytics_sessions
  add column if not exists session_id text,
  add column if not exists visitor_id text,
  add column if not exists country text,
  add column if not exists state text,
  add column if not exists city text,
  add column if not exists latitude double precision,
  add column if not exists longitude double precision,
  add column if not exists device text,
  add column if not exists browser text,
  add column if not exists referrer text,
  add column if not exists current_page text,
  add column if not exists product_id uuid,
  add column if not exists status text,
  add column if not exists started_at timestamptz,
  add column if not exists last_seen timestamptz;

-- ----------------------------------------------------------------------------
-- analytics_events (Live View)
-- ----------------------------------------------------------------------------
create table if not exists public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  session_id text not null,
  event_type text not null,
  product_id uuid,
  order_id uuid,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

alter table public.analytics_events
  add column if not exists session_id text,
  add column if not exists event_type text,
  add column if not exists product_id uuid,
  add column if not exists order_id uuid,
  add column if not exists metadata jsonb;

-- ----------------------------------------------------------------------------
-- product_images_legacy_backup (backup da migração base64 -> storage)
-- ----------------------------------------------------------------------------
create table if not exists public.product_images_legacy_backup (
  image_id uuid primary key,
  original_storage_path text not null,
  created_at timestamptz not null default now(),
  migrated_at timestamptz
);


-- ============================================================================
-- 4. CONSTRAINTS (FKs, UNIQUE, CHECK)
-- ============================================================================

-- products.category_id -> categories
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'products_category_id_fkey') then
    alter table public.products
      add constraint products_category_id_fkey
      foreign key (category_id) references public.categories(id) on delete set null;
  end if;
end $$;

-- product_images.product_id -> products
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'product_images_product_id_fkey') then
    alter table public.product_images
      add constraint product_images_product_id_fkey
      foreign key (product_id) references public.products(id) on delete cascade;
  end if;
end $$;

-- product_variants.product_id -> products
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'product_variants_product_id_fkey') then
    alter table public.product_variants
      add constraint product_variants_product_id_fkey
      foreign key (product_id) references public.products(id) on delete cascade;
  end if;
end $$;

-- product_options.product_id -> products
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'product_options_product_id_fkey') then
    alter table public.product_options
      add constraint product_options_product_id_fkey
      foreign key (product_id) references public.products(id) on delete cascade;
  end if;
end $$;

-- product_option_values.option_id -> product_options
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'product_option_values_option_id_fkey') then
    alter table public.product_option_values
      add constraint product_option_values_option_id_fkey
      foreign key (option_id) references public.product_options(id) on delete cascade;
  end if;
end $$;

-- variant_option_values.variant_id/option_value_id
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'variant_option_values_variant_id_fkey') then
    alter table public.variant_option_values
      add constraint variant_option_values_variant_id_fkey
      foreign key (variant_id) references public.product_variants(id) on delete cascade;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'variant_option_values_option_value_id_fkey') then
    alter table public.variant_option_values
      add constraint variant_option_values_option_value_id_fkey
      foreign key (option_value_id) references public.product_option_values(id) on delete cascade;
  end if;
end $$;

-- collection_products
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'collection_products_collection_id_fkey') then
    alter table public.collection_products
      add constraint collection_products_collection_id_fkey
      foreign key (collection_id) references public.collections(id) on delete cascade;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'collection_products_product_id_fkey') then
    alter table public.collection_products
      add constraint collection_products_product_id_fkey
      foreign key (product_id) references public.products(id) on delete cascade;
  end if;
end $$;

-- orders.customer_id -> customers
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'orders_customer_id_fkey') then
    alter table public.orders
      add constraint orders_customer_id_fkey
      foreign key (customer_id) references public.customers(id) on delete set null;
  end if;
end $$;

-- orders.coupon_id -> coupons
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'orders_coupon_id_fkey') then
    alter table public.orders
      add constraint orders_coupon_id_fkey
      foreign key (coupon_id) references public.coupons(id) on delete set null;
  end if;
end $$;

-- orders.supplier_paid_by -> auth.users
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'orders_supplier_paid_by_fkey') then
    alter table public.orders
      add constraint orders_supplier_paid_by_fkey
      foreign key (supplier_paid_by) references auth.users(id) on delete set null;
  end if;
end $$;

-- order_bumps.product_id -> products
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'order_bumps_product_id_fkey') then
    alter table public.order_bumps
      add constraint order_bumps_product_id_fkey
      foreign key (product_id) references public.products(id) on delete restrict;
  end if;
end $$;

-- order_bump_products
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'order_bump_products_order_bump_id_fkey') then
    alter table public.order_bump_products
      add constraint order_bump_products_order_bump_id_fkey
      foreign key (order_bump_id) references public.order_bumps(id) on delete cascade;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'order_bump_products_product_id_fkey') then
    alter table public.order_bump_products
      add constraint order_bump_products_product_id_fkey
      foreign key (product_id) references public.products(id) on delete cascade;
  end if;
end $$;

-- order_items
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'order_items_order_id_fkey') then
    alter table public.order_items
      add constraint order_items_order_id_fkey
      foreign key (order_id) references public.orders(id) on delete cascade;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'order_items_order_bump_id_fkey') then
    alter table public.order_items
      add constraint order_items_order_bump_id_fkey
      foreign key (order_bump_id) references public.order_bumps(id) on delete set null;
  end if;
end $$;

-- order_status_history.order_id -> orders
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'order_status_history_order_id_fkey') then
    alter table public.order_status_history
      add constraint order_status_history_order_id_fkey
      foreign key (order_id) references public.orders(id) on delete cascade;
  end if;
end $$;

-- reviews (product_id SET NULL; order_id SET NULL; customer_id/auth; variant_id SET NULL)
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'reviews_product_id_fkey') then
    alter table public.reviews
      add constraint reviews_product_id_fkey
      foreign key (product_id) references public.products(id) on delete set null;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'reviews_order_id_fkey') then
    alter table public.reviews
      add constraint reviews_order_id_fkey
      foreign key (order_id) references public.orders(id) on delete set null;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'reviews_customer_id_fkey') then
    alter table public.reviews
      add constraint reviews_customer_id_fkey
      foreign key (customer_id) references auth.users(id) on delete set null;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'reviews_variant_id_fkey') then
    alter table public.reviews
      add constraint reviews_variant_id_fkey
      foreign key (variant_id) references public.product_variants(id) on delete set null;
  end if;
end $$;

-- checkout_sessions
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'checkout_sessions_user_id_fkey') then
    alter table public.checkout_sessions
      add constraint checkout_sessions_user_id_fkey
      foreign key (user_id) references auth.users(id) on delete cascade;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'checkout_sessions_converted_order_id_fkey') then
    alter table public.checkout_sessions
      add constraint checkout_sessions_converted_order_id_fkey
      foreign key (converted_order_id) references public.orders(id) on delete set null;
  end if;
end $$;

-- coupon_usages
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'coupon_usages_coupon_id_fkey') then
    alter table public.coupon_usages
      add constraint coupon_usages_coupon_id_fkey
      foreign key (coupon_id) references public.coupons(id) on delete cascade;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'coupon_usages_order_id_fkey') then
    alter table public.coupon_usages
      add constraint coupon_usages_order_id_fkey
      foreign key (order_id) references public.orders(id) on delete cascade;
  end if;
end $$;

-- chat_agents.user_id -> auth.users
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'chat_agents_user_id_fkey') then
    alter table public.chat_agents
      add constraint chat_agents_user_id_fkey
      foreign key (user_id) references auth.users(id) on delete set null;
  end if;
end $$;

-- chat_conversations
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'chat_conversations_customer_user_id_fkey') then
    alter table public.chat_conversations
      add constraint chat_conversations_customer_user_id_fkey
      foreign key (customer_user_id) references auth.users(id) on delete cascade;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'chat_conversations_assigned_agent_id_fkey') then
    alter table public.chat_conversations
      add constraint chat_conversations_assigned_agent_id_fkey
      foreign key (assigned_agent_id) references public.chat_agents(id) on delete set null;
  end if;
end $$;

-- chat_messages
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'chat_messages_conversation_id_fkey') then
    alter table public.chat_messages
      add constraint chat_messages_conversation_id_fkey
      foreign key (conversation_id) references public.chat_conversations(id) on delete cascade;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'chat_messages_sender_id_fkey') then
    alter table public.chat_messages
      add constraint chat_messages_sender_id_fkey
      foreign key (sender_id) references auth.users(id) on delete set null;
  end if;
end $$;

-- suppliers / supplier_products / webhook / tracking
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'supplier_products_product_id_fkey') then
    alter table public.supplier_products
      add constraint supplier_products_product_id_fkey
      foreign key (product_id) references public.products(id) on delete set null;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'supplier_products_supplier_id_fkey') then
    alter table public.supplier_products
      add constraint supplier_products_supplier_id_fkey
      foreign key (supplier_id) references public.suppliers(id) on delete cascade;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'webhook_events_order_id_fkey') then
    alter table public.webhook_events
      add constraint webhook_events_order_id_fkey
      foreign key (order_id) references public.orders(id) on delete set null;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'tracking_events_order_id_fkey') then
    alter table public.tracking_events
      add constraint tracking_events_order_id_fkey
      foreign key (order_id) references public.orders(id) on delete cascade;
  end if;
end $$;

-- review sources / jobs
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'product_review_sources_product_id_fkey') then
    alter table public.product_review_sources
      add constraint product_review_sources_product_id_fkey
      foreign key (product_id) references public.products(id) on delete cascade;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'review_import_jobs_product_id_fkey') then
    alter table public.review_import_jobs
      add constraint review_import_jobs_product_id_fkey
      foreign key (product_id) references public.products(id) on delete cascade;
  end if;
end $$;

-- analytics
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'analytics_sessions_user_id_fkey') then
    alter table public.analytics_sessions
      add constraint analytics_sessions_user_id_fkey
      foreign key (user_id) references auth.users(id) on delete set null;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'analytics_sessions_product_id_fkey') then
    alter table public.analytics_sessions
      add constraint analytics_sessions_product_id_fkey
      foreign key (product_id) references public.products(id) on delete set null;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'analytics_events_product_id_fkey') then
    alter table public.analytics_events
      add constraint analytics_events_product_id_fkey
      foreign key (product_id) references public.products(id) on delete set null;
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'analytics_events_order_id_fkey') then
    alter table public.analytics_events
      add constraint analytics_events_order_id_fkey
      foreign key (order_id) references public.orders(id) on delete set null;
  end if;
end $$;

-- product_images_legacy_backup.image_id -> product_images
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'product_images_legacy_backup_image_id_fkey') then
    alter table public.product_images_legacy_backup
      add constraint product_images_legacy_backup_image_id_fkey
      foreign key (image_id) references public.product_images(id) on delete cascade;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- UNIQUE constraints (além das inline)
-- ----------------------------------------------------------------------------
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'collection_products_collection_id_product_id_key') then
    alter table public.collection_products
      add constraint collection_products_collection_id_product_id_key
      unique (collection_id, product_id);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'product_options_product_id_name_key') then
    alter table public.product_options
      add constraint product_options_product_id_name_key
      unique (product_id, name);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'product_option_values_option_id_value_key') then
    alter table public.product_option_values
      add constraint product_option_values_option_id_value_key
      unique (option_id, value);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'variant_option_values_variant_id_option_value_id_key') then
    alter table public.variant_option_values
      add constraint variant_option_values_variant_id_option_value_id_key
      unique (variant_id, option_value_id);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'order_bump_products_order_bump_id_product_id_key') then
    alter table public.order_bump_products
      add constraint order_bump_products_order_bump_id_product_id_key
      unique (order_bump_id, product_id);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'coupon_usages_coupon_id_order_id_key') then
    alter table public.coupon_usages
      add constraint coupon_usages_coupon_id_order_id_key
      unique (coupon_id, order_id);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'webhook_events_provider_event_id_key') then
    alter table public.webhook_events
      add constraint webhook_events_provider_event_id_key
      unique (provider, event_id);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'supplier_products_supplier_id_supplier_product_id_key') then
    alter table public.supplier_products
      add constraint supplier_products_supplier_id_supplier_product_id_key
      unique (supplier_id, supplier_product_id);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'product_review_sources_product_id_marketplace_source_product_id_key') then
    alter table public.product_review_sources
      add constraint product_review_sources_product_id_marketplace_source_product_id_key
      unique (product_id, marketplace, source_product_id);
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- CHECK constraints
-- ----------------------------------------------------------------------------
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'products_status_check') then
    alter table public.products
      add constraint products_status_check check (status in ('active', 'draft', 'inactive'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'product_variants_stock_non_negative') then
    alter table public.product_variants
      add constraint product_variants_stock_non_negative check (stock is null or stock >= 0);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'product_variants_price_non_negative') then
    alter table public.product_variants
      add constraint product_variants_price_non_negative check (price is null or price >= 0);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'reviews_rating_check') then
    alter table public.reviews
      add constraint reviews_rating_check check (rating >= 1 and rating <= 5);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'reviews_status_check') then
    alter table public.reviews
      add constraint reviews_status_check check (status in ('pending', 'approved', 'rejected'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'reviews_entry_method_allowed') then
    alter table public.reviews
      add constraint reviews_entry_method_allowed check (
        entry_method is null
        or entry_method in ('customer_form', 'admin_text_import', 'marketplace_import')
      );
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'settings_payment_fee_rates_non_negative') then
    alter table public.settings
      add constraint settings_payment_fee_rates_non_negative check (
        payment_fee_credit_one_time >= 0 and
        payment_fee_credit_installments >= 0 and
        payment_fee_debit >= 0 and
        payment_fee_pix >= 0 and
        payment_fee_boleto >= 0
      );
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'store_reviews_customer_name_check') then
    alter table public.store_reviews
      add constraint store_reviews_customer_name_check check (char_length(trim(customer_name)) between 2 and 60);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'store_reviews_rating_check') then
    alter table public.store_reviews
      add constraint store_reviews_rating_check check (rating >= 1 and rating <= 5);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'store_reviews_comment_check') then
    alter table public.store_reviews
      add constraint store_reviews_comment_check check (char_length(trim(comment)) between 10 and 600);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'store_reviews_status_check') then
    alter table public.store_reviews
      add constraint store_reviews_status_check check (status in ('pending', 'approved', 'rejected'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'store_reviews_source_check') then
    alter table public.store_reviews
      add constraint store_reviews_source_check check (source in ('customer', 'admin', 'demo'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'orders_shipping_cost_actual_non_negative') then
    alter table public.orders
      add constraint orders_shipping_cost_actual_non_negative check (shipping_cost_actual is null or shipping_cost_actual >= 0);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'order_items_supplier_cost_snapshot_non_negative') then
    alter table public.order_items
      add constraint order_items_supplier_cost_snapshot_non_negative check (
        (supplier_cost_unit_snapshot is null or supplier_cost_unit_snapshot >= 0) and
        (supplier_cost_total_snapshot is null or supplier_cost_total_snapshot >= 0)
      );
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'orders_supplier_status_check') then
    alter table public.orders
      add constraint orders_supplier_status_check check (supplier_status in ('to_buy', 'purchased', 'supplier_shipped', 'delivered', 'cancelled'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'orders_supplier_payment_status_check') then
    alter table public.orders
      add constraint orders_supplier_payment_status_check check (supplier_payment_status in ('pending', 'paid', 'refunded', 'cancelled'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'coupons_type_check') then
    alter table public.coupons
      add constraint coupons_type_check check (type in ('percentual', 'valor_fixo'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'coupons_value_check') then
    alter table public.coupons
      add constraint coupons_value_check check (value > 0);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'coupons_min_purchase_check') then
    alter table public.coupons
      add constraint coupons_min_purchase_check check (min_purchase >= 0);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'coupons_max_discount_check') then
    alter table public.coupons
      add constraint coupons_max_discount_check check (max_discount is null or max_discount > 0);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'coupons_usage_limit_total_check') then
    alter table public.coupons
      add constraint coupons_usage_limit_total_check check (usage_limit_total is null or usage_limit_total > 0);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'coupons_usage_limit_per_customer_check') then
    alter table public.coupons
      add constraint coupons_usage_limit_per_customer_check check (usage_limit_per_customer is null or usage_limit_per_customer > 0);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'coupons_usage_count_check') then
    alter table public.coupons
      add constraint coupons_usage_count_check check (usage_count >= 0);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'checkout_sessions_status_check') then
    alter table public.checkout_sessions
      add constraint checkout_sessions_status_check check (status in ('active', 'abandoned', 'converted'));
  end if;
end $$;

-- chat constraints
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'chat_agents_approval_status_check') then
    alter table public.chat_agents
      add constraint chat_agents_approval_status_check check (approval_status in ('pending', 'approved', 'blocked'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'chat_conversations_status_check') then
    alter table public.chat_conversations
      add constraint chat_conversations_status_check check (status in ('waiting', 'active', 'closed'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'chat_messages_sender_type_check') then
    alter table public.chat_messages
      add constraint chat_messages_sender_type_check check (sender_type in ('customer', 'agent'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'chat_messages_message_check') then
    alter table public.chat_messages
      add constraint chat_messages_message_check check (char_length(trim(message)) between 1 and 4000);
  end if;
end $$;

-- order_bumps constraints
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'order_bumps_discount_type_check') then
    alter table public.order_bumps
      add constraint order_bumps_discount_type_check check (discount_type in ('percentage', 'fixed', 'custom'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'order_bumps_discount_value_check') then
    alter table public.order_bumps
      add constraint order_bumps_discount_value_check check (discount_value >= 0);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'order_bumps_sale_price_check') then
    alter table public.order_bumps
      add constraint order_bumps_sale_price_check check (sale_price >= 0);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'order_bumps_position_check') then
    alter table public.order_bumps
      add constraint order_bumps_position_check check (position > 0);
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'order_bumps_audience_type_check') then
    alter table public.order_bumps
      add constraint order_bumps_audience_type_check check (audience_type in ('all', 'products', 'categories', 'minimum_cart_value'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'order_bumps_minimum_cart_value_check') then
    alter table public.order_bumps
      add constraint order_bumps_minimum_cart_value_check check (minimum_cart_value >= 0);
  end if;
end $$;

-- dropshipping constraints
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'suppliers_type_check') then
    alter table public.suppliers
      add constraint suppliers_type_check check (type in ('aliexpress', 'cjdropshipping', 'national', 'custom'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'suppliers_status_check') then
    alter table public.suppliers
      add constraint suppliers_status_check check (status in ('connected', 'disconnected', 'error'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'supplier_products_sync_status_check') then
    alter table public.supplier_products
      add constraint supplier_products_sync_status_check check (sync_status in ('pending', 'ok', 'error'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'price_rules_rounding_check') then
    alter table public.price_rules
      add constraint price_rules_rounding_check check (rounding in ('none', 'to_90', 'to_99'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'webhook_events_status_check') then
    alter table public.webhook_events
      add constraint webhook_events_status_check check (status in ('received', 'processed', 'ignored', 'error'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'sync_logs_kind_check') then
    alter table public.sync_logs
      add constraint sync_logs_kind_check check (kind in ('import', 'sync', 'supplier_order', 'supplier_payment', 'tracking', 'price', 'webhook', 'other'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'product_review_sources_marketplace_check') then
    alter table public.product_review_sources
      add constraint product_review_sources_marketplace_check check (marketplace in ('aliexpress', 'shopee'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'review_import_jobs_marketplace_check') then
    alter table public.review_import_jobs
      add constraint review_import_jobs_marketplace_check check (marketplace in ('aliexpress', 'shopee'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'review_import_jobs_status_check') then
    alter table public.review_import_jobs
      add constraint review_import_jobs_status_check check (status in ('pending', 'processing', 'completed', 'failed'));
  end if;
end $$;

-- analytics constraints
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'analytics_sessions_status_check') then
    alter table public.analytics_sessions
      add constraint analytics_sessions_status_check check (status in ('browsing', 'cart', 'checkout', 'purchased'));
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'analytics_events_event_type_check') then
    alter table public.analytics_events
      add constraint analytics_events_event_type_check check (event_type in (
        'page_view', 'product_view', 'add_to_cart', 'remove_from_cart',
        'checkout_started', 'payment_started', 'purchase', 'session_end'
      ));
  end if;
end $$;

-- settings singleton
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'settings_id_check') then
    alter table public.settings
      add constraint settings_id_check check (id = 1);
  end if;
end $$;

-- reviews source check (coluna adicionada na migração de importação)
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'reviews_source_check') then
    alter table public.reviews
      add constraint reviews_source_check check (source in ('customer', 'aliexpress', 'shopee'));
  end if;
end $$;


-- ============================================================================
-- 5. INDEXES
-- ============================================================================

-- orders
create index if not exists idx_orders_customer_id on public.orders(customer_id);
create index if not exists idx_orders_payment_status on public.orders(payment_status);
create index if not exists idx_orders_fulfillment_status on public.orders(fulfillment_status);
create index if not exists idx_orders_mercado_pago_payment_id on public.orders(mercado_pago_payment_id);
create index if not exists idx_orders_idempotency_key on public.orders(idempotency_key);
create index if not exists idx_orders_utm_source on public.orders(utm_source);
create index if not exists idx_orders_supplier_status on public.orders(supplier_status);
create index if not exists idx_orders_coupon_id on public.orders(coupon_id);
create unique index if not exists orders_mercado_pago_payment_id_unique
  on public.orders (mercado_pago_payment_id)
  where mercado_pago_payment_id is not null;

-- order_items
create index if not exists idx_order_items_order_id on public.order_items(order_id);
create index if not exists idx_order_items_product_id on public.order_items(product_id);
create index if not exists idx_order_items_order_bump_id on public.order_items(order_bump_id);

-- order_status_history
create index if not exists idx_order_status_history_order
  on public.order_status_history(order_id, created_at desc);

-- products / product_variants
create index if not exists products_has_variants_idx on public.products (has_variants);
create index if not exists idx_products_name_asc on public.products (name asc);
create index if not exists product_variants_product_id_idx on public.product_variants (product_id);

-- product options
create index if not exists product_options_product_id_idx on public.product_options (product_id);
create index if not exists product_option_values_option_id_idx on public.product_option_values (option_id);
create index if not exists variant_option_values_variant_id_idx on public.variant_option_values (variant_id);
create index if not exists variant_option_values_option_value_id_idx on public.variant_option_values (option_value_id);

-- product_images
create index if not exists idx_product_images_product_primary_sort
  on public.product_images (product_id, is_primary desc, sort_order);

-- reviews
create index if not exists reviews_product_status_created_at
  on public.reviews(product_id, status, created_at desc);
create index if not exists idx_reviews_created_at_desc
  on public.reviews (created_at desc)
  where product_id is not null;
create index if not exists idx_reviews_product_status
  on public.reviews (product_id, status);
create index if not exists idx_reviews_source_product
  on public.reviews (source, source_product_id);
create unique index if not exists reviews_source_identity_unique
  on public.reviews (source, source_product_id, source_review_id)
  where source_review_id is not null;
create unique index if not exists reviews_dedup_hash_unique
  on public.reviews (dedup_hash);
create unique index if not exists reviews_verified_order_product_variant
  on public.reviews(order_id, product_id, coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid))
  where order_id is not null and customer_id is not null;

-- checkout_sessions
create index if not exists idx_checkout_sessions_user_id on public.checkout_sessions(user_id);
create index if not exists idx_checkout_sessions_status_updated on public.checkout_sessions(status, updated_at);

-- coupons
create index if not exists idx_coupons_code on public.coupons(code);
create index if not exists idx_coupons_active on public.coupons(active);
create index if not exists idx_coupon_usages_coupon_id on public.coupon_usages(coupon_id);
create index if not exists idx_coupon_usages_customer on public.coupon_usages(coupon_id, customer_id);

-- chat
create unique index if not exists chat_agents_user_id_key on public.chat_agents(user_id) where user_id is not null;
create index if not exists chat_conversations_customer_idx on public.chat_conversations(customer_user_id, updated_at desc);
create index if not exists chat_conversations_inbox_idx on public.chat_conversations(status, last_message_at desc);
create index if not exists chat_messages_conversation_idx on public.chat_messages(conversation_id, created_at);

-- order bumps
create index if not exists idx_order_bumps_active_position on public.order_bumps(active, position);
create index if not exists idx_order_bumps_product_id on public.order_bumps(product_id);
create index if not exists idx_order_bump_products_product_id on public.order_bump_products(product_id);

-- dropshipping
create index if not exists idx_supplier_products_product on public.supplier_products(product_id);
create index if not exists idx_webhook_events_order on public.webhook_events(order_id);
create index if not exists idx_tracking_events_order on public.tracking_events(order_id, occurred_at desc);
create index if not exists idx_sync_logs_kind_created on public.sync_logs(kind, created_at desc);

-- review import
create index if not exists idx_product_review_sources_product on public.product_review_sources (product_id);
create index if not exists idx_review_import_jobs_product_status on public.review_import_jobs (product_id, status);
create index if not exists idx_review_import_jobs_created on public.review_import_jobs (created_at desc);

-- analytics
create index if not exists idx_analytics_sessions_last_seen on public.analytics_sessions (last_seen desc);
create index if not exists idx_analytics_sessions_visitor on public.analytics_sessions (visitor_id);
create index if not exists idx_analytics_sessions_status on public.analytics_sessions (status);
create index if not exists idx_analytics_sessions_created on public.analytics_sessions (created_at desc);
create index if not exists idx_analytics_events_session on public.analytics_events (session_id);
create index if not exists idx_analytics_events_type_created on public.analytics_events (event_type, created_at desc);
create index if not exists idx_analytics_events_product on public.analytics_events (product_id);


-- ============================================================================
-- 6. FUNCTIONS
-- ============================================================================

-- Trigger helper: updated_at (v1 — handle_updated_at, usada por customers/orders/checkout_sessions)
create or replace function public.handle_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- Trigger helper: updated_at (v2 — set_updated_at, usada pelo resto do schema)
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end $$;

create or replace function public.set_store_review_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end $$;

create or replace function public.set_order_bump_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create or replace function public.set_review_source_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create or replace function public.chat_set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- Geração do número do pedido
create or replace function public.generate_order_number()
returns text language sql as $$
  select 'FL' || to_char(now(), 'YYYYMMDD') || '-' || lpad(floor(random() * 10000)::text, 4, '0');
$$;

create or replace function public.set_order_number()
returns trigger language plpgsql as $$
begin
  if new.order_number is null then
    new.order_number = public.generate_order_number();
  end if;
  return new;
end $$;

-- Criação automática do profile ao criar usuário
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, first_name, last_name, email)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'first_name', split_part(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', ''), ' ', 1), ''),
    coalesce(new.raw_user_meta_data->>'last_name', nullif(substring(coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', '') from position(' ' in coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', '')) + 1), ''), ''),
    new.email
  )
  on conflict (id) do nothing;
  return new;
end $$;

-- Decremento de estoque (usado pelo webhook)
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

-- Timeline de status (registro automático)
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
end $$;

-- Associação de pedidos de visitante após login (email vem do JWT)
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
end $$;

-- Review verificada (pedido obrigatório)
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
end $$;

-- Admin (leitura do email do JWT — SEM acesso a auth.users)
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

-- Chat: helpers e RPCs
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
end $$;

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
end $$;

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
end $$;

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
end $$;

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
end $$;

create or replace function public.get_chat_availability()
returns boolean
language sql
security definer
set search_path = public
as $$
  select exists (select 1 from public.chat_agents where approval_status = 'approved' and is_online);
$$;

-- Cupons: normalização e updated_at
create or replace function public.normalize_coupon_code()
returns trigger language plpgsql as $$
begin
  new.code := upper(regexp_replace(trim(new.code), '\s+', '', 'g'));
  if new.code = '' then
    raise exception 'Coupon code must not be empty';
  end if;
  return new;
end $$;

create or replace function public.set_coupon_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- Analytics: heartbeat por session_id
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
end $$;

-- Exclusão segura de pedidos (admin, validação no banco)
create or replace function public.delete_order_if_allowed(p_order_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order record;
  v_is_admin boolean;
begin
  v_is_admin := public.is_admin();
  if not v_is_admin then
    return jsonb_build_object('success', false, 'error', 'Acesso negado.');
  end if;

  select id, payment_status, fulfillment_status
  into v_order
  from public.orders
  where id = p_order_id;

  if not found then
    return jsonb_build_object('success', false, 'error', 'Pedido não encontrado.');
  end if;

  if v_order.payment_status != 'rejected'
     and v_order.fulfillment_status != 'delivered' then
    return jsonb_build_object('success', false, 'error', 'Este pedido não pode ser excluído.');
  end if;

  delete from public.orders where id = p_order_id;

  return jsonb_build_object('success', true, 'deleted_order_id', p_order_id);
end $$;

create or replace function public.delete_orders_if_allowed(p_order_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_admin boolean;
  v_id uuid;
  v_order record;
  v_deleted uuid[] := '{}';
  v_blocked uuid[] := '{}';
  v_not_found uuid[] := '{}';
begin
  v_is_admin := public.is_admin();
  if not v_is_admin then
    return jsonb_build_object('deleted', '[]'::jsonb, 'blocked', '[]'::jsonb, 'not_found', '[]'::jsonb, 'error', 'Acesso negado.');
  end if;

  foreach v_id in array p_order_ids
  loop
    select id, payment_status, fulfillment_status
    into v_order
    from public.orders
    where id = v_id;

    if not found then
      v_not_found := array_append(v_not_found, v_id);
      continue;
    end if;

    if v_order.payment_status != 'rejected'
       and v_order.fulfillment_status != 'delivered' then
      v_blocked := array_append(v_blocked, v_id);
      continue;
    end if;

    delete from public.orders where id = v_id;
    v_deleted := array_append(v_deleted, v_id);
  end loop;

  return jsonb_build_object(
    'deleted', to_jsonb(v_deleted),
    'blocked', to_jsonb(v_blocked),
    'not_found', to_jsonb(v_not_found)
  );
end $$;


-- ============================================================================
-- 7. TRIGGERS
-- ============================================================================

-- Perfil automático em auth.users
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- orders
drop trigger if exists trigger_set_order_number on public.orders;
create trigger trigger_set_order_number
  before insert on public.orders
  for each row execute function public.set_order_number();

drop trigger if exists set_orders_updated_at on public.orders;
create trigger set_orders_updated_at
  before update on public.orders
  for each row execute function public.handle_updated_at();

drop trigger if exists record_order_status_history on public.orders;
create trigger record_order_status_history
  after insert or update of payment_status, fulfillment_status, supplier_status, supplier_payment_status on public.orders
  for each row execute function public.record_order_status_history();

-- customers
drop trigger if exists set_customers_updated_at on public.customers;
create trigger set_customers_updated_at
  before update on public.customers
  for each row execute function public.handle_updated_at();

-- profiles / addresses
drop trigger if exists profiles_set_updated_at on public.profiles;
create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

drop trigger if exists addresses_set_updated_at on public.addresses;
create trigger addresses_set_updated_at
  before update on public.addresses
  for each row execute function public.set_updated_at();

-- catálogo
drop trigger if exists categories_set_updated_at on public.categories;
create trigger categories_set_updated_at
  before update on public.categories
  for each row execute function public.set_updated_at();

drop trigger if exists products_set_updated_at on public.products;
create trigger products_set_updated_at
  before update on public.products
  for each row execute function public.set_updated_at();

drop trigger if exists product_images_set_updated_at on public.product_images;
create trigger product_images_set_updated_at
  before update on public.product_images
  for each row execute function public.set_updated_at();

drop trigger if exists product_variants_set_updated_at on public.product_variants;
create trigger product_variants_set_updated_at
  before update on public.product_variants
  for each row execute function public.set_updated_at();

drop trigger if exists collections_set_updated_at on public.collections;
create trigger collections_set_updated_at
  before update on public.collections
  for each row execute function public.set_updated_at();

drop trigger if exists product_options_set_updated_at on public.product_options;
create trigger product_options_set_updated_at
  before update on public.product_options
  for each row execute function public.set_updated_at();

drop trigger if exists reviews_set_updated_at on public.reviews;
create trigger reviews_set_updated_at
  before update on public.reviews
  for each row execute function public.set_updated_at();

-- settings / banners
drop trigger if exists settings_set_updated_at on public.settings;
create trigger settings_set_updated_at
  before update on public.settings
  for each row execute function public.set_updated_at();

drop trigger if exists banners_set_updated_at on public.banners;
create trigger banners_set_updated_at
  before update on public.banners
  for each row execute function public.set_updated_at();

-- store_reviews
drop trigger if exists store_reviews_set_updated_at on public.store_reviews;
create trigger store_reviews_set_updated_at
  before update on public.store_reviews
  for each row execute function public.set_store_review_updated_at();

-- checkout_sessions
drop trigger if exists set_checkout_sessions_updated_at on public.checkout_sessions;
create trigger set_checkout_sessions_updated_at
  before update on public.checkout_sessions
  for each row execute function public.handle_updated_at();

-- chat
drop trigger if exists chat_agents_set_updated_at on public.chat_agents;
create trigger chat_agents_set_updated_at
  before update on public.chat_agents
  for each row execute function public.chat_set_updated_at();

drop trigger if exists chat_conversations_set_updated_at on public.chat_conversations;
create trigger chat_conversations_set_updated_at
  before update on public.chat_conversations
  for each row execute function public.chat_set_updated_at();

-- order bumps
drop trigger if exists set_order_bumps_updated_at on public.order_bumps;
create trigger set_order_bumps_updated_at
  before update on public.order_bumps
  for each row execute function public.set_order_bump_updated_at();

-- cupons
drop trigger if exists normalize_coupons_code on public.coupons;
create trigger normalize_coupons_code
  before insert or update of code on public.coupons
  for each row execute function public.normalize_coupon_code();

drop trigger if exists set_coupons_updated_at on public.coupons;
create trigger set_coupons_updated_at
  before update on public.coupons
  for each row execute function public.set_coupon_updated_at();

-- review sources
drop trigger if exists set_product_review_sources_updated_at on public.product_review_sources;
create trigger set_product_review_sources_updated_at
  before update on public.product_review_sources
  for each row execute function public.set_review_source_updated_at();


-- ============================================================================
-- 8. GRANTS (papéis anon / authenticated / service_role)
-- ============================================================================

-- service_role: acesso total administrado pelo Supabase (padrão)
grant all on all tables in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant all on all routines in schema public to service_role;

-- profiles / addresses / customers (cliente autenticado)
grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, update, delete on public.addresses to authenticated;
grant select on public.customers to authenticated;

-- catálogo
grant select on public.categories to anon, authenticated;
grant select on public.products to anon, authenticated;
grant select on public.product_images to anon, authenticated;
grant select on public.product_variants to anon, authenticated;
grant select on public.collections to anon, authenticated;
grant select on public.collection_products to anon, authenticated;
grant select, insert, update, delete on public.categories to authenticated;
grant select, insert, update, delete on public.products to authenticated;
grant select, insert, update, delete on public.product_images to authenticated;
grant select, insert, update, delete on public.product_variants to authenticated;
grant select, insert, update, delete on public.collections to authenticated;
grant select, insert, update, delete on public.collection_products to authenticated;
grant all on public.product_options to anon, authenticated, service_role;
grant all on public.product_option_values to anon, authenticated, service_role;
grant all on public.variant_option_values to anon, authenticated, service_role;

-- reviews
grant select, insert on public.reviews to anon;
grant select, insert, update, delete on public.reviews to authenticated;

-- settings / banners / store_reviews
grant select on public.settings to anon;
grant select, insert, update, delete on public.settings to authenticated;
grant select on public.banners to anon;
grant select, insert, update, delete on public.banners to authenticated;
grant select, insert on public.store_reviews to anon;
grant select, insert, update, delete on public.store_reviews to authenticated;

-- orders / order_items / order_status_history / checkout_sessions
grant select on public.orders to authenticated;
grant select on public.order_items to authenticated;
grant select on public.order_status_history to authenticated; -- D1 (uso do frontend admin + conta do cliente)
grant select on public.checkout_sessions to authenticated;
grant select, insert, update, delete on public.checkout_sessions to authenticated;

-- cupons
grant select, insert, update, delete on public.coupons to authenticated;
grant select on public.coupon_usages to authenticated;

-- order bumps
grant select on public.order_bumps to anon, authenticated;
grant select on public.order_bump_products to anon, authenticated;
grant select, insert, update, delete on public.order_bumps to authenticated;
grant select, insert, update, delete on public.order_bump_products to authenticated;

-- chat
grant select on public.chat_conversations to authenticated;
grant select on public.chat_messages to authenticated;
grant select, insert, update, delete on public.chat_agents to authenticated;
grant all on public.chat_agents to service_role;
grant all on public.chat_conversations to service_role;
grant all on public.chat_messages to service_role;

-- dropshipping (D2: usados pelo admin via navegador — faltavam nas migrations)
grant select on public.suppliers to authenticated;
grant select, insert, update, delete on public.suppliers to authenticated;
grant select on public.supplier_products to authenticated;
grant select on public.price_rules to authenticated;
grant select, insert, update, delete on public.price_rules to authenticated;
grant select on public.webhook_events to authenticated;
grant select on public.tracking_events to authenticated;
grant select, insert on public.tracking_events to authenticated;
grant select on public.sync_logs to authenticated;
grant select, insert on public.sync_logs to authenticated;

-- review import
grant select on public.product_review_sources to authenticated;
grant select on public.review_import_jobs to authenticated;

-- analytics (Live View)
grant select, insert, update, delete on public.analytics_sessions to authenticated;
grant select, insert, update, delete on public.analytics_events to authenticated;
grant insert, update on public.analytics_sessions to anon;
grant insert on public.analytics_events to anon;

-- sequences (geral: descoberta/nextval)
grant usage, select on all sequences in schema public to anon, authenticated;

-- Functions grants (execute)
revoke all on function public.is_admin() from public;
revoke all on function public.is_admin() from anon;
grant execute on function public.is_admin() to authenticated;

revoke all on function public.handle_new_user() from public, anon, authenticated;

revoke all on function public.claim_guest_orders() from public;
grant execute on function public.claim_guest_orders() to authenticated;
revoke all on function public.submit_verified_product_review(uuid, uuid, uuid, text, integer, text) from public;
grant execute on function public.submit_verified_product_review(uuid, uuid, uuid, text, integer, text) to authenticated;
revoke all on function public.delete_order_if_allowed(uuid) from public;
grant execute on function public.delete_order_if_allowed(uuid) to authenticated;
revoke all on function public.delete_orders_if_allowed(uuid[]) from public;
grant execute on function public.delete_orders_if_allowed(uuid[]) to authenticated;
revoke all on function public.analytics_heartbeat(text, text, text) from public;
grant execute on function public.analytics_heartbeat(text, text, text) to anon, authenticated;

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
grant execute on function public.is_chat_admin() to authenticated;
grant execute on function public.is_approved_chat_agent() to authenticated;


-- ============================================================================
-- 9. ROW LEVEL SECURITY (enable)
-- ============================================================================

alter table public.customers enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.profiles enable row level security;
alter table public.addresses enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.product_variants enable row level security;
alter table public.product_options enable row level security;
alter table public.product_option_values enable row level security;
alter table public.variant_option_values enable row level security;
alter table public.collections enable row level security;
alter table public.collection_products enable row level security;
alter table public.reviews enable row level security;
alter table public.settings enable row level security;
alter table public.banners enable row level security;
alter table public.store_reviews enable row level security;
alter table public.order_status_history enable row level security;
alter table public.checkout_sessions enable row level security;
alter table public.coupons enable row level security;
alter table public.coupon_usages enable row level security;
alter table public.chat_agents enable row level security;
alter table public.chat_conversations enable row level security;
alter table public.chat_messages enable row level security;
alter table public.order_bumps enable row level security;
alter table public.order_bump_products enable row level security;
alter table public.suppliers enable row level security;
alter table public.supplier_products enable row level security;
alter table public.price_rules enable row level security;
alter table public.webhook_events enable row level security;
alter table public.tracking_events enable row level security;
alter table public.sync_logs enable row level security;
alter table public.product_review_sources enable row level security;
alter table public.review_import_jobs enable row level security;
alter table public.analytics_sessions enable row level security;
alter table public.analytics_events enable row level security;
-- product_images_legacy_backup: RLS habilitado SEM policies (acesso só via service_role)
alter table public.product_images_legacy_backup enable row level security;


-- ============================================================================
-- 10. POLICIES (estado final)
-- ============================================================================

-- ==================== profiles ====================
drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile" on public.profiles for select to authenticated using (auth.uid() = id);
drop policy if exists "Users can insert own profile" on public.profiles;
create policy "Users can insert own profile" on public.profiles for insert to authenticated with check (auth.uid() = id);
drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile" on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- ==================== addresses ====================
drop policy if exists "Users can manage own addresses" on public.addresses;
create policy "Users can manage own addresses" on public.addresses for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- ==================== customers ====================
drop policy if exists "Customers can view own data" on public.customers;
create policy "Customers can view own data" on public.customers for select using (auth.uid() = id);
drop policy if exists "Customers can insert own data" on public.customers;
create policy "Customers can insert own data" on public.customers for insert with check (auth.uid() = id);
drop policy if exists "Customers can update own data" on public.customers;
create policy "Customers can update own data" on public.customers for update using (auth.uid() = id);
drop policy if exists "Admins can view all customers" on public.customers;
create policy "Admins can view all customers" on public.customers for select to authenticated using (public.is_admin());

-- ==================== orders ====================
drop policy if exists "Users can view own orders" on public.orders;
create policy "Users can view own orders" on public.orders
  for select to authenticated
  using (customer_id = (select auth.uid()));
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

-- ==================== order_items ====================
drop policy if exists "Users can view own order items" on public.order_items;
create policy "Users can view own order items" on public.order_items
  for select to authenticated
  using (exists (
    select 1 from public.orders o
    where o.id = order_items.order_id
      and o.customer_id = (select auth.uid())
  ));
drop policy if exists "Admins can view all order items" on public.order_items;
create policy "Admins can view all order items" on public.order_items
  for select to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

-- ==================== order_status_history ====================
drop policy if exists "Admins can view order history" on public.order_status_history;
create policy "Admins can view order history" on public.order_status_history
  for select to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');
drop policy if exists "Customers can view own order history" on public.order_status_history;
create policy "Customers can view own order history" on public.order_status_history
  for select to authenticated
  using (exists (
    select 1 from public.orders
    where orders.id = order_status_history.order_id
      and orders.customer_id = auth.uid()
  ));

-- ==================== categories ====================
drop policy if exists "Categories are viewable by everyone" on public.categories;
create policy "Categories are viewable by everyone" on public.categories for select using (true);
drop policy if exists "Categories are admin-writable" on public.categories;
create policy "Categories are admin-writable" on public.categories
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ==================== products ====================
drop policy if exists "Products are viewable by everyone" on public.products;
create policy "Products are viewable by everyone" on public.products for select using (true);
drop policy if exists "Products are admin-writable" on public.products;
create policy "Products are admin-writable" on public.products
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ==================== product_images ====================
drop policy if exists "Product images are viewable by everyone" on public.product_images;
create policy "Product images are viewable by everyone" on public.product_images for select using (true);
drop policy if exists "Product images are admin-writable" on public.product_images;
create policy "Product images are admin-writable" on public.product_images
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ==================== product_variants ====================
drop policy if exists "Product variants are viewable by everyone" on public.product_variants;
create policy "Product variants are viewable by everyone" on public.product_variants for select using (true);
drop policy if exists "Product variants are admin-writable" on public.product_variants;
create policy "Product variants are admin-writable" on public.product_variants
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ==================== collections ====================
drop policy if exists "Collections are viewable by everyone" on public.collections;
create policy "Collections are viewable by everyone" on public.collections for select using (true);
drop policy if exists "Collections are admin-writable" on public.collections;
create policy "Collections are admin-writable" on public.collections
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ==================== collection_products ====================
drop policy if exists "Collection products are viewable by everyone" on public.collection_products;
create policy "Collection products are viewable by everyone" on public.collection_products for select using (true);
drop policy if exists "Collection products are admin-writable" on public.collection_products;
create policy "Collection products are admin-writable" on public.collection_products
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ==================== product_options ====================
drop policy if exists "Product options are viewable by everyone" on public.product_options;
create policy "Product options are viewable by everyone" on public.product_options for select using (true);
drop policy if exists "Product options are admin-writable" on public.product_options;
create policy "Product options are admin-writable" on public.product_options
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ==================== product_option_values ====================
drop policy if exists "Product option values are viewable by everyone" on public.product_option_values;
create policy "Product option values are viewable by everyone" on public.product_option_values for select using (true);
drop policy if exists "Product option values are admin-writable" on public.product_option_values;
create policy "Product option values are admin-writable" on public.product_option_values
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ==================== variant_option_values ====================
drop policy if exists "Variant option values are viewable by everyone" on public.variant_option_values;
create policy "Variant option values are viewable by everyone" on public.variant_option_values for select using (true);
drop policy if exists "Variant option values are admin-writable" on public.variant_option_values;
create policy "Variant option values are admin-writable" on public.variant_option_values
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ==================== reviews ====================
drop policy if exists "Published product reviews are viewable by everyone" on public.reviews;
create policy "Published product reviews are viewable by everyone" on public.reviews
  for select using (status = 'approved' and active = true);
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
drop policy if exists "Admins can manage product reviews" on public.reviews;
create policy "Admins can manage product reviews" on public.reviews
  for all to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  with check (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

-- ==================== settings ====================
drop policy if exists "Settings are viewable by everyone" on public.settings;
create policy "Settings are viewable by everyone" on public.settings for select using (true);
drop policy if exists "Settings insertable by the admin" on public.settings;
create policy "Settings insertable by the admin"
  on public.settings for insert to authenticated
  with check ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');
drop policy if exists "Settings updatable by the admin" on public.settings;
create policy "Settings updatable by the admin"
  on public.settings for update to authenticated
  using ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com')
  with check ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');
drop policy if exists "Settings deletable by the admin" on public.settings;
create policy "Settings deletable by the admin"
  on public.settings for delete to authenticated
  using ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');

-- ==================== banners ====================
drop policy if exists "Banners are viewable by everyone" on public.banners;
create policy "Banners are viewable by everyone" on public.banners for select using (true);
drop policy if exists "Banners are admin-writable" on public.banners;
create policy "Banners are admin-writable" on public.banners
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ==================== store_reviews ====================
drop policy if exists "Published store reviews are viewable by everyone" on public.store_reviews;
create policy "Published store reviews are viewable by everyone" on public.store_reviews
  for select using (status = 'approved');
drop policy if exists "Customers can submit pending store reviews" on public.store_reviews;
create policy "Customers can submit pending store reviews" on public.store_reviews
  for insert to anon, authenticated
  with check (status = 'pending' and featured = false and source = 'customer');
drop policy if exists "Store reviews are manageable by the admin" on public.store_reviews;
create policy "Store reviews are manageable by the admin" on public.store_reviews
  for select to authenticated
  using ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');
drop policy if exists "Admin can update store reviews" on public.store_reviews;
create policy "Admin can update store reviews" on public.store_reviews
  for update to authenticated
  using ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com')
  with check ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');
drop policy if exists "Admin can delete store reviews" on public.store_reviews;
create policy "Admin can delete store reviews" on public.store_reviews
  for delete to authenticated
  using ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');

-- ==================== checkout_sessions ====================
drop policy if exists "Users can view own checkout sessions" on public.checkout_sessions;
create policy "Users can view own checkout sessions" on public.checkout_sessions
  for select using (auth.uid() = user_id);
drop policy if exists "Users can create own checkout sessions" on public.checkout_sessions;
create policy "Users can create own checkout sessions" on public.checkout_sessions
  for insert with check (auth.uid() = user_id);
drop policy if exists "Users can update own checkout sessions" on public.checkout_sessions;
create policy "Users can update own checkout sessions" on public.checkout_sessions
  for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "Admins can view checkout sessions" on public.checkout_sessions;
create policy "Admins can view checkout sessions" on public.checkout_sessions
  for select to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

-- ==================== coupons ====================
drop policy if exists "Admins can manage coupons" on public.coupons;
create policy "Admins can manage coupons" on public.coupons
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ==================== coupon_usages ====================
drop policy if exists "Admins can view coupon usages" on public.coupon_usages;
create policy "Admins can view coupon usages" on public.coupon_usages
  for select to authenticated
  using (public.is_admin());

-- ==================== chat_agents ====================
drop policy if exists chat_agents_admin_all on public.chat_agents;
create policy chat_agents_admin_all on public.chat_agents
  for all to authenticated
  using (public.is_chat_admin())
  with check (public.is_chat_admin());
drop policy if exists chat_agents_own_read on public.chat_agents;
create policy chat_agents_own_read on public.chat_agents
  for select to authenticated
  using (user_id = auth.uid() or lower(trim(email)) = lower(trim(coalesce(auth.jwt() ->> 'email', ''))));

-- ==================== chat_conversations ====================
drop policy if exists chat_conversations_customer_read on public.chat_conversations;
create policy chat_conversations_customer_read on public.chat_conversations
  for select to authenticated
  using (customer_user_id = auth.uid());
drop policy if exists chat_conversations_staff_read on public.chat_conversations;
create policy chat_conversations_staff_read on public.chat_conversations
  for select to authenticated
  using (public.is_chat_admin() or public.is_approved_chat_agent());

-- ==================== chat_messages ====================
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

-- ==================== order_bumps ====================
drop policy if exists "Public can view active order bumps" on public.order_bumps;
create policy "Public can view active order bumps" on public.order_bumps
  for select using (active = true);
drop policy if exists "Admins can manage order bumps" on public.order_bumps;
create policy "Admins can manage order bumps" on public.order_bumps
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ==================== order_bump_products ====================
drop policy if exists "Public can view order bump conditions" on public.order_bump_products;
create policy "Public can view order bump conditions" on public.order_bump_products
  for select using (
    exists (select 1 from public.order_bumps b where b.id = order_bump_id and b.active = true)
  );
drop policy if exists "Admins can manage order bump conditions" on public.order_bump_products;
create policy "Admins can manage order bump conditions" on public.order_bump_products
  for all to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  with check (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');
drop policy if exists "Admins can manage order bump products" on public.order_bump_products;
create policy "Admins can manage order bump products" on public.order_bump_products
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ==================== suppliers ====================
drop policy if exists "Admins can manage suppliers" on public.suppliers;
create policy "Admins can manage suppliers" on public.suppliers
  for all to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  with check (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

-- ==================== supplier_products ====================
drop policy if exists "Admins can manage supplier products" on public.supplier_products;
create policy "Admins can manage supplier products" on public.supplier_products
  for all to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  with check (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

-- ==================== price_rules ====================
drop policy if exists "Admins can manage price rules" on public.price_rules;
create policy "Admins can manage price rules" on public.price_rules
  for all to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  with check (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

-- ==================== webhook_events ====================
drop policy if exists "Admins can view webhook events" on public.webhook_events;
create policy "Admins can view webhook events" on public.webhook_events
  for select to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

-- ==================== tracking_events ====================
drop policy if exists "Admins can view tracking events" on public.tracking_events;
create policy "Admins can view tracking events" on public.tracking_events
  for select to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');
drop policy if exists "Admins can insert tracking events" on public.tracking_events;
create policy "Admins can insert tracking events" on public.tracking_events
  for insert to authenticated
  with check (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

-- ==================== sync_logs ====================
drop policy if exists "Admins can view sync logs" on public.sync_logs;
create policy "Admins can view sync logs" on public.sync_logs
  for select to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');
drop policy if exists "Admins can insert sync logs" on public.sync_logs;
create policy "Admins can insert sync logs" on public.sync_logs
  for insert to authenticated
  with check (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

-- ==================== product_review_sources ====================
drop policy if exists "Admins can manage product review sources" on public.product_review_sources;
create policy "Admins can manage product review sources" on public.product_review_sources
  for all to authenticated
  using ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  with check ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');
drop policy if exists "Admins can manage review sources" on public.product_review_sources;
create policy "Admins can manage review sources" on public.product_review_sources
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- ==================== review_import_jobs ====================
drop policy if exists "Admins can manage review import jobs" on public.review_import_jobs;
create policy "Admins can manage review import jobs" on public.review_import_jobs
  for all to authenticated
  using ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  with check ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

-- ==================== analytics_sessions ====================
drop policy if exists "Visitors can register sessions" on public.analytics_sessions;
create policy "Visitors can register sessions" on public.analytics_sessions
  for insert to anon, authenticated with check (true);
drop policy if exists "Visitors can heartbeat sessions" on public.analytics_sessions;
create policy "Visitors can heartbeat sessions" on public.analytics_sessions
  for update to anon, authenticated using (true) with check (true);
drop policy if exists "Admins can view analytics sessions" on public.analytics_sessions;
create policy "Admins can view analytics sessions" on public.analytics_sessions
  for select to authenticated using (public.is_admin());

-- ==================== analytics_events ====================
drop policy if exists "Visitors can track events" on public.analytics_events;
create policy "Visitors can track events" on public.analytics_events
  for insert to anon, authenticated with check (true);
drop policy if exists "Admins can view analytics events" on public.analytics_events;
create policy "Admins can view analytics events" on public.analytics_events
  for select to authenticated using (public.is_admin());

-- Tabela importada legada (se existir no destino, garante a policy correta)
do $$
begin
  if to_regclass('public.imported_reviews') is not null then
    drop policy if exists "Admins can manage imported reviews" on public.imported_reviews;
    execute 'create policy "Admins can manage imported reviews"'
      || ' on public.imported_reviews for all to authenticated'
      || ' using (public.is_admin()) with check (public.is_admin())';
    alter table public.imported_reviews enable row level security;
  end if;
end $$;


-- ============================================================================
-- 11. SEED (idempotente)
-- ============================================================================

-- Linha única de settings
insert into public.settings (id) values (1) on conflict (id) do nothing;

-- Suppliers padrão
insert into public.suppliers (slug, name, type, status)
values ('aliexpress', 'AliExpress', 'aliexpress', 'disconnected')
on conflict (slug) do nothing;


-- ============================================================================
-- 12. STORAGE
-- ============================================================================

-- Buckets
insert into storage.buckets (id, name, public)
values ('review-images', 'review-images', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('branding', 'branding', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'product-images',
  'product-images',
  true,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- Policy storage: review-images (leitura pública + upload anônimo restrito)
drop policy if exists "Review images are publicly readable" on storage.objects;
create policy "Review images are publicly readable"
  on storage.objects for select
  using (bucket_id = 'review-images');

drop policy if exists "Anyone can upload review images" on storage.objects;
create policy "Anyone can upload review images"
  on storage.objects for insert to anon, authenticated
  with check (
    bucket_id = 'review-images'
    and lower(coalesce(metadata ->> 'mimetype', '')) like 'image/%'
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|gif|webp)$'
    and coalesce((metadata ->> 'size')::bigint, 0) <= 5242880
  );

-- Policy storage: branding (leitura pública + admin via is_admin())
drop policy if exists "Branding images are publicly readable" on storage.objects;
create policy "Branding images are publicly readable"
  on storage.objects for select
  using (bucket_id = 'branding');

drop policy if exists "Admins can upload branding images" on storage.objects;
create policy "Admins can upload branding images"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'branding' and public.is_admin());

drop policy if exists "Admins can update branding images" on storage.objects;
create policy "Admins can update branding images"
  on storage.objects for update to authenticated
  using (bucket_id = 'branding' and public.is_admin())
  with check (bucket_id = 'branding');

drop policy if exists "Admins can delete branding images" on storage.objects;
create policy "Admins can delete branding images"
  on storage.objects for delete to authenticated
  using (bucket_id = 'branding' and public.is_admin());

-- Policy storage: product-images (leitura pública + admin via is_admin())
drop policy if exists "Public read for product images" on storage.objects;
create policy "Public read for product images"
  on storage.objects for select
  using (bucket_id = 'product-images');

drop policy if exists "Admin insert product images" on storage.objects;
create policy "Admin insert product images"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'product-images' and public.is_admin());

drop policy if exists "Admin update product images" on storage.objects;
create policy "Admin update product images"
  on storage.objects for update to authenticated
  using (bucket_id = 'product-images' and public.is_admin())
  with check (bucket_id = 'product-images' and public.is_admin());

drop policy if exists "Admin delete product images" on storage.objects;
create policy "Admin delete product images"
  on storage.objects for delete to authenticated
  using (bucket_id = 'product-images' and public.is_admin());


-- ============================================================================
-- 13. REALTIME (publicação supabase_realtime)
-- ============================================================================

do $$ begin
  alter publication supabase_realtime add table public.orders;
exception when duplicate_object then null;
end $$;

do $$ begin
  alter publication supabase_realtime add table public.checkout_sessions;
exception when duplicate_object then null;
end $$;

do $$ begin
  alter publication supabase_realtime add table public.chat_conversations;
exception when duplicate_object then null;
end $$;

do $$ begin
  alter publication supabase_realtime add table public.chat_messages;
exception when duplicate_object then null;
end $$;


-- ============================================================================
-- 14. RELOAD DO SCHEMA (PostgREST)
-- ============================================================================
notify pgrst, 'reload schema';