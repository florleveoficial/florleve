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
drop policy if exists "Admins can upload branding images" on storage.objects;
drop policy if exists "Admins can update branding images" on storage.objects;
drop policy if exists "Admins can delete branding images" on storage.objects;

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
grant select on public.product_reviews to authenticated;
grant select on public.review_sources to authenticated;
grant select on public.review_import_jobs to authenticated;
grant select, insert, update, delete on public.order_bumps to authenticated;
grant select, insert, update, delete on public.order_bump_products to authenticated;
grant select on public.customers to authenticated;
grant select on public.checkout_sessions to authenticated;
