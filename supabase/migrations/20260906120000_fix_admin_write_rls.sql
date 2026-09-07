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
