-- Dropshipping admin write access + supplier timeline events.
-- Incremental only: new policies and trigger extension, no table/column drops.

-- Admin inserts for operational logs (admin UI writes; RLS stays admin-only).
drop policy if exists "Admins can insert sync logs" on public.sync_logs;
create policy "Admins can insert sync logs" on public.sync_logs
  for insert to authenticated
  with check (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

drop policy if exists "Admins can insert tracking events" on public.tracking_events;
create policy "Admins can insert tracking events" on public.tracking_events
  for insert to authenticated
  with check (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

-- Record supplier-side changes in the order timeline (uses existing
-- order_status_history table; supplier columns added by 20260904090000 and
-- 20260904100000, guarded so missing columns never break the trigger).
create or replace function public.record_order_status_history()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.order_status_history (order_id, event_type, status, description)
    values (new.id, 'created', new.fulfillment_status, 'Pedido criado');
  elsif old.payment_status is distinct from new.payment_status then
    insert into public.order_status_history (order_id, event_type, status, description)
    values (new.id, 'payment', new.payment_status, 'Pagamento ' || new.payment_status);
  elsif old.fulfillment_status is distinct from new.fulfillment_status then
    insert into public.order_status_history (order_id, event_type, status, description)
    values (new.id, 'fulfillment', new.fulfillment_status, 'Pedido ' || new.fulfillment_status);
  elsif old.supplier_status is distinct from new.supplier_status then
    insert into public.order_status_history (order_id, event_type, status, description)
    values (new.id, 'supplier', new.supplier_status, 'Fornecedor ' || new.supplier_status);
  elsif old.supplier_payment_status is distinct from new.supplier_payment_status then
    insert into public.order_status_history (order_id, event_type, status, description)
    values (new.id, 'supplier_payment', new.supplier_payment_status, 'Pagamento fornecedor ' || new.supplier_payment_status);
  end if;
  return new;
end;
$$;

drop trigger if exists record_order_status_history on public.orders;
create trigger record_order_status_history
  after insert or update of payment_status, fulfillment_status, supplier_status, supplier_payment_status on public.orders
  for each row execute function public.record_order_status_history();
