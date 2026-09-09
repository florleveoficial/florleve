-- Flor Leve — D1 público (vitrine). SOMENTE dados públicos.
-- Auth/pedidos/pagamentos/dados pessoais FICAM no Supabase. Nunca migrar.
-- Convenções: id TEXT (UUID preservado do Supabase), booleanos 0/1,
-- timestamps ISO8601 TEXT, dinheiro em REAL (igual ao Supabase NUMERIC).
-- (Sem PRAGMA: D1 gerencia journaling sozinho; PRAGMA quebra no miniflare.)

-- ------------------------------------------------------------------
-- categories
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  image TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_categories_slug ON categories(slug);
CREATE INDEX IF NOT EXISTS idx_categories_active_sort ON categories(active, sort_order);

-- ------------------------------------------------------------------
-- products (sem cost_price e sem dados sensíveis — nunca migrar custo)
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS products (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  sku TEXT,
  name TEXT NOT NULL,
  short_description TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  price REAL NOT NULL DEFAULT 0,
  compare_at_price REAL,
  category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
  stock INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'draft', 'inactive')),
  rating REAL NOT NULL DEFAULT 5,
  reviews_count INTEGER NOT NULL DEFAULT 0,
  sold_count INTEGER NOT NULL DEFAULT 0,
  is_featured INTEGER NOT NULL DEFAULT 0,
  is_offer INTEGER NOT NULL DEFAULT 0,
  is_new INTEGER NOT NULL DEFAULT 0,
  is_best_seller INTEGER NOT NULL DEFAULT 0,
  is_available INTEGER NOT NULL DEFAULT 1,
  free_shipping INTEGER NOT NULL DEFAULT 0,
  installments INTEGER,
  image TEXT,
  gallery_json TEXT NOT NULL DEFAULT '[]',
  description_images_json TEXT NOT NULL DEFAULT '[]',
  video_url TEXT,
  checkout_url TEXT,
  has_variants INTEGER NOT NULL DEFAULT 0,
  seo_title TEXT,
  seo_description TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_products_slug ON products(slug);
CREATE INDEX IF NOT EXISTS idx_products_category ON products(category_id);
CREATE INDEX IF NOT EXISTS idx_products_active ON products(status, is_available);
CREATE INDEX IF NOT EXISTS idx_products_flags ON products(is_best_seller, is_new, is_offer, is_featured);
CREATE INDEX IF NOT EXISTS idx_products_created ON products(created_at DESC);

-- ------------------------------------------------------------------
-- product_variants (somente campos públicos: NUNCA cost/weight/dims)
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS product_variants (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  title TEXT NOT NULL DEFAULT '',
  sku TEXT,
  price REAL,
  compare_at_price REAL,
  stock INTEGER NOT NULL DEFAULT 0,
  option_values_json TEXT NOT NULL DEFAULT '{}',
  image_url TEXT,
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_variants_product ON product_variants(product_id, is_active);

-- ------------------------------------------------------------------
-- banners (vitrine; somente ativos na API pública)
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS banners (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  desktop_image TEXT,
  mobile_image TEXT,
  title TEXT,
  subtitle TEXT,
  link TEXT,
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_banners_active_sort ON banners(active, sort_order);

-- ------------------------------------------------------------------
-- reviews (texto; imagens ficam no R2 em reviews/<product-id>/<arquivo>)
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS reviews (
  id TEXT PRIMARY KEY,
  product_id TEXT NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT '',
  comment TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  approved INTEGER NOT NULL DEFAULT 0 CHECK (approved IN (0, 1)),
  featured INTEGER NOT NULL DEFAULT 0 CHECK (featured IN (0, 1)),
  image_urls_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_reviews_product ON reviews(product_id, approved, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reviews_rating ON reviews(product_id, approved, rating);

-- ------------------------------------------------------------------
-- coupons (somente regras públicas; validação final continua no backend
-- com preços reais — nunca confiar no total vindo do navegador)
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS coupons (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  type TEXT NOT NULL CHECK (type IN ('percentual', 'valor_fixo')),
  value REAL NOT NULL,
  min_purchase REAL NOT NULL DEFAULT 0,
  max_discount REAL,
  active INTEGER NOT NULL DEFAULT 1,
  starts_at TEXT,
  expires_at TEXT,
  usage_limit_total INTEGER,
  usage_limit_per_customer INTEGER,
  usage_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX IF NOT EXISTS idx_coupons_code ON coupons(code);
CREATE INDEX IF NOT EXISTS idx_coupons_active ON coupons(active);

-- ------------------------------------------------------------------
-- public_settings (chave/valor; ex.: branding, textos da vitrine)
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public_settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
