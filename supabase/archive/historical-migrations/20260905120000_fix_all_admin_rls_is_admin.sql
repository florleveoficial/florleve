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
-- ─────────────────────────────────────────────────────────────────────────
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
