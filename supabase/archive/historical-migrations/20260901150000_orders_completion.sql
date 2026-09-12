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
