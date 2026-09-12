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
