-- ============================================================================
-- Garante as tabelas públicas da vitrine: banners, settings, store_reviews.
-- ============================================================================
-- Contexto: o frontend passou a retornar PGRST205
-- ("Could not find the table 'public.X' in the schema cache") para essas
-- três tabelas, ou seja, a migration original nunca foi aplicada neste banco
-- remoto ou o cache do PostgREST está desatualizado.
--
-- Este arquivo CONSOLIDA (sem reinventar) o estado final já definido em:
--   20260830100000_kaiross_integration.sql  (banners + settings base)
--   20260901090000_repair_store_settings.sql (settings: colunas + seed + RLS)
--   20260901100000_store_reviews.sql         (store_reviews completa)
--   20260902140000_order_margin_financials.sql (colunas payment_fee_* no settings)
--   20260906120000_fix_admin_write_rls.sql   (banners: escrita só via is_admin())
--   20260906200000_fix_is_admin_jwt_and_coupons_rls.sql (is_admin() via JWT)
--
-- Tudo é idempotente (IF NOT EXISTS / DROP POLICY IF EXISTS / ON CONFLICT DO
-- NOTHING): pode rodar com segurança mesmo se parte já existir.
-- Como aplicar: `supabase db push` ou colar o conteúdo no SQL Editor.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 0. Helpers (exigidos pelos triggers e pelas policies abaixo)
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 1. banners (vitrine pública lê; admin escreve)
-- ----------------------------------------------------------------------------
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

-- Leitura pública (visitante deslogado vê os banners da home): a policy
-- USING (true) sozinha não basta — sem GRANT o anon recebe 42501.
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

-- ----------------------------------------------------------------------------
-- 2. settings (linha única id = 1)
-- ----------------------------------------------------------------------------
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

-- Taxas de pagamento (lidas por settings-db e pelo detalhe do pedido admin).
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

-- ----------------------------------------------------------------------------
-- 3. store_reviews (depoimentos da loja)
-- ----------------------------------------------------------------------------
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

-- ----------------------------------------------------------------------------
-- 4. Força o PostgREST a recarregar o schema cache (resolve o PGRST205
--    quando as tabelas já existiam mas o cache estava desatualizado).
-- ----------------------------------------------------------------------------
NOTIFY pgrst, 'reload schema';
