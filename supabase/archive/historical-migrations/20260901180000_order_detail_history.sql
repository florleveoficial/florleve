alter table public.orders
  add column if not exists internal_note text;

create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  event_type text not null,
  status text,
  description text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_order_status_history_order
  on public.order_status_history(order_id, created_at desc);

alter table public.order_status_history enable row level security;

drop policy if exists "Admins can view order history" on public.order_status_history;
create policy "Admins can view order history" on public.order_status_history
  for select to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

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
  end if;
  return new;
end;
$$;

drop trigger if exists record_order_status_history on public.orders;
create trigger record_order_status_history
  after insert or update of payment_status, fulfillment_status on public.orders
  for each row execute function public.record_order_status_history();
