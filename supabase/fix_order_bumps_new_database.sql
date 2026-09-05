-- ============================================================
-- FIX: Order Bumps no novo banco (sgfjzdukbtssvgycfzkr)
-- Rodar no Supabase SQL Editor: https://supabase.com/dashboard/project/sgfjzdukbtssvgycfzkr/sql/new
-- ============================================================

-- 1. Garantir que is_admin() existe (necessário para policies admin)
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM auth.users
    WHERE id = auth.uid()
      AND lower(trim(email)) = 'florleveoficial@gmail.com'
  );
$$;

-- 2. Garantir que a tabela order_bumps existe
CREATE TABLE IF NOT EXISTS public.order_bumps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE RESTRICT,
  title text NOT NULL,
  headline text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  custom_image text,
  discount_type text NOT NULL DEFAULT 'percentage' CHECK (discount_type IN ('percentage', 'fixed', 'custom')),
  discount_value numeric(12,2) NOT NULL DEFAULT 0 CHECK (discount_value >= 0),
  sale_price numeric(12,2) NOT NULL CHECK (sale_price >= 0),
  button_text text NOT NULL DEFAULT 'APROVEITAR OFERTA',
  badge_text text,
  show_discount boolean NOT NULL DEFAULT true,
  position integer NOT NULL DEFAULT 1 CHECK (position > 0),
  active boolean NOT NULL DEFAULT false,
  payment_methods text[] NOT NULL DEFAULT ARRAY['pix']::text[],
  audience_type text NOT NULL DEFAULT 'all' CHECK (audience_type IN ('all', 'products', 'categories', 'minimum_cart_value')),
  minimum_cart_value numeric(12,2) NOT NULL DEFAULT 0 CHECK (minimum_cart_value >= 0),
  hide_if_in_cart boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Garantir que a tabela order_bump_products existe
CREATE TABLE IF NOT EXISTS public.order_bump_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_bump_id uuid NOT NULL REFERENCES public.order_bumps(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  UNIQUE (order_bump_id, product_id)
);

-- 4. Garantir que order_items tem as colunas necessárias
ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'regular',
  ADD COLUMN IF NOT EXISTS order_bump_id uuid REFERENCES public.order_bumps(id) ON DELETE SET NULL;

-- 5. Índices
CREATE INDEX IF NOT EXISTS idx_order_bumps_active_position ON public.order_bumps(active, position);
CREATE INDEX IF NOT EXISTS idx_order_bumps_product_id ON public.order_bumps(product_id);
CREATE INDEX IF NOT EXISTS idx_order_bump_products_product_id ON public.order_bump_products(product_id);
CREATE INDEX IF NOT EXISTS idx_order_items_order_bump_id ON public.order_items(order_bump_id);

-- 6. Habilitar RLS
ALTER TABLE public.order_bumps ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_bump_products ENABLE ROW LEVEL SECURITY;

-- ══════════════════════════════════════════════════════════════
-- 7. POLICIES PÚBLICAS (checkout anônimo) ← ESTA É A PARTE CRÍTICA
-- ══════════════════════════════════════════════════════════════

-- Pública pode ver bumps ativos (checkout sem login)
DROP POLICY IF EXISTS "Public can view active order bumps" ON public.order_bumps;
CREATE POLICY "Public can view active order bumps" ON public.order_bumps
  FOR SELECT USING (active = true);

-- Pública pode ver condições de bumps ativos
DROP POLICY IF EXISTS "Public can view order bump conditions" ON public.order_bump_products;
CREATE POLICY "Public can view order bump conditions" ON public.order_bump_products
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.order_bumps b WHERE b.id = order_bump_id AND b.active = true)
  );

-- ══════════════════════════════════════════════════════════════
-- 8. POLICIES ADMIN (is_admin() SECURITY DEFINER)
-- ══════════════════════════════════════════════════════════════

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

-- 9. Trigger updated_at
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

-- ══════════════════════════════════════════════════════════════
-- VERIFICAÇÃO: rodar para confirmar que tudo está ok
-- ══════════════════════════════════════════════════════════════
SELECT 'order_bumps' AS tbl, count(*) AS total FROM public.order_bumps
UNION ALL
SELECT 'order_bump_products', count(*) FROM public.order_bump_products
UNION ALL
SELECT 'active_bumps', count(*) FROM public.order_bumps WHERE active = true;
