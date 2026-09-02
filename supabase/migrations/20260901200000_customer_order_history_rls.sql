drop policy if exists "Customers can view own order history" on public.order_status_history;
create policy "Customers can view own order history" on public.order_status_history
  for select to authenticated
  using (exists (
    select 1 from public.orders
    where orders.id = order_status_history.order_id
      and orders.customer_id = auth.uid()
  ));
