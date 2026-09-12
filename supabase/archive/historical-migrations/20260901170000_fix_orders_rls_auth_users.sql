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
