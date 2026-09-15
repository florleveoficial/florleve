-- Additive: keep the already-applied 000001 migration and legacy payments.
-- PAY identifies an Orders transaction, never a legacy Payments API payment.
alter table public.orders add column mercado_pago_transaction_id text;

-- A durable attempt is not an order. Never store a card token or raw MP response.
create table public.payment_attempts (
  id uuid primary key,
  customer_id uuid not null references auth.users(id),
  idempotency_key text not null unique,
  request_hash text not null,
  draft jsonb not null,
  state text not null default 'processing' check (state in ('processing','failed','completed')),
  response jsonb,
  http_status integer,
  created_at timestamptz not null default now()
);
alter table public.payment_attempts enable row level security;
revoke all on public.payment_attempts from public, anon, authenticated;
grant select, insert, update, delete on public.payment_attempts to service_role;

-- All callers (creation, polling and webhook) share the same row lock and
-- transaction. The stock flag is committed only if every stock update succeeds.
create function public.apply_order_payment(
  p_order_id uuid, p_status text, p_mp_status text, p_detail text,
  p_mp_order_id text default null, p_mp_payment_id text default null,
  p_mp_transaction_id text default null
) returns public.orders
language plpgsql security definer set search_path = public as $$
declare
  o public.orders;
  item record;
  inventory record;
  variant_stock integer;
begin
  if p_status not in ('approved','pending','rejected','cancelled','refunded','charged_back') then
    raise exception 'Invalid payment status';
  end if;
  select * into strict o from public.orders where id = p_order_id for update;
  if p_mp_order_id is not null and p_mp_order_id !~ '^ORD[A-Za-z0-9]+$' then
    raise exception 'Invalid MP Order ID';
  end if;
  if p_mp_transaction_id is not null and p_mp_transaction_id !~ '^PAY[A-Za-z0-9]+$' then
    raise exception 'Invalid MP transaction ID';
  end if;
  if p_mp_order_id is not null and o.mercado_pago_order_id is not null and o.mercado_pago_order_id <> p_mp_order_id then
    raise exception 'Order association mismatch';
  end if;
  if p_mp_transaction_id is not null and o.mercado_pago_transaction_id is not null and o.mercado_pago_transaction_id <> p_mp_transaction_id then
    raise exception 'Transaction association mismatch';
  end if;
  if p_mp_payment_id is not null and o.mercado_pago_payment_id is not null and o.mercado_pago_payment_id <> p_mp_payment_id then
    raise exception 'Legacy payment association mismatch';
  end if;
  if (p_mp_order_id is not null or o.mercado_pago_order_id is not null) and p_mp_payment_id is not null then
    raise exception 'Orders must not write a legacy payment ID';
  end if;
  if p_mp_transaction_id is not null and coalesce(p_mp_order_id,o.mercado_pago_order_id) is null then
    raise exception 'Transaction requires an Order ID';
  end if;
  if p_mp_order_id is not null and o.mercado_pago_order_id is null and o.mercado_pago_payment_id is not null then
    raise exception 'Legacy payment cannot be reassociated as an Order';
  end if;
  -- Enrich identifiers even if the status below is a delayed pending response.
  update public.orders set
    mercado_pago_order_id=coalesce(mercado_pago_order_id,p_mp_order_id),
    mercado_pago_transaction_id=coalesce(mercado_pago_transaction_id,p_mp_transaction_id),
    mercado_pago_payment_id=coalesce(mercado_pago_payment_id,p_mp_payment_id)
    where id=o.id returning * into o;
  -- A slow initial response must not undo a more recent approved/terminal state.
  if (p_status = 'pending' and o.payment_status <> 'pending') or
     (o.payment_status in ('refunded','charged_back','cancelled') and p_status = 'approved') then
    return o;
  end if;
  if p_status = 'approved' and not coalesce(o.stock_decremented, false) then
    for item in select product_id, variant_id, sum(quantity)::int as qty
      from public.order_items where order_id = o.id
      group by product_id, variant_id order by product_id, variant_id
    loop
      if item.qty <= 0 then raise exception 'Invalid stock quantity'; end if;
      select stock, track_inventory, allow_backorder into strict inventory
        from public.products where id=item.product_id for update;
      if not inventory.track_inventory then continue; end if;
      if item.variant_id is not null then
        select stock into strict variant_stock from public.product_variants
          where id=item.variant_id and product_id=item.product_id for update;
        if variant_stock < item.qty and not inventory.allow_backorder then
          raise exception 'Insufficient variant stock during reconciliation';
        end if;
        update public.product_variants set stock = greatest(stock - item.qty, 0) where id=item.variant_id;
      else
        if inventory.stock < item.qty and not inventory.allow_backorder then
          raise exception 'Insufficient product stock during reconciliation';
        end if;
        update public.products set stock = greatest(stock - item.qty, 0) where id=item.product_id;
      end if;
    end loop;
  end if;
  update public.orders set
    payment_status = p_status, mercado_pago_status = p_mp_status,
    mercado_pago_status_detail = p_detail,
    paid_at = case when p_status = 'approved' then coalesce(paid_at, now()) else paid_at end,
    stock_decremented = coalesce(stock_decremented, false) or p_status = 'approved'
  where id = o.id returning * into o;
  return o;
end $$;

-- Called only after an authoritative MP response. Creation of customer, order,
-- items, session conversion and stock are one transaction, or none persist.
create function public.finalize_mp_order(
  p_attempt_id uuid, p_mp_order_id text, p_mp_transaction_id text,
  p_total numeric, p_status text, p_mp_status text, p_detail text,
  p_payment_fields jsonb default '{}'::jsonb
) returns public.orders
language plpgsql security definer set search_path = public as $$
declare
  a public.payment_attempts;
  o public.orders;
  item jsonb;
begin
  select * into strict a from public.payment_attempts where id = p_attempt_id for update;
  if p_mp_order_id is null or p_mp_order_id !~ '^ORD[A-Za-z0-9]+$' or
     (p_mp_transaction_id is not null and p_mp_transaction_id !~ '^PAY[A-Za-z0-9]+$') or
     p_total is distinct from (a.draft->'order'->>'total')::numeric then
    raise exception 'Invalid MP association or amount';
  end if;
  select * into o from public.orders where id = a.id;
  if found then
    return public.apply_order_payment(o.id, p_status, p_mp_status, p_detail, p_mp_order_id, null, p_mp_transaction_id);
  end if;
  if p_status not in ('pending','approved') then
    update public.payment_attempts set state = 'failed' where id = a.id;
    return null;
  end if;
  insert into public.customers (id, email, cpf, phone, full_name)
  values (a.customer_id, a.draft->'order'->>'email', a.draft->'order'->>'cpf',
    a.draft->'order'->>'phone', a.draft->'order'->>'full_name')
  on conflict (id) do update set email = excluded.email, cpf = excluded.cpf,
    phone = excluded.phone, full_name = excluded.full_name;

  insert into public.orders select (jsonb_populate_record(null::public.orders,
    jsonb_build_object('pix_discount',0,'supplier_status','to_buy','supplier_payment_status','pending',
      'created_at',now(),'updated_at',now()) || (a.draft->'order') ||
    jsonb_build_object('id',a.id,'customer_id',a.customer_id,'idempotency_key',a.idempotency_key,
      'payment_status','pending','fulfillment_status','processing','stock_decremented',false,
      'mercado_pago_order_id',p_mp_order_id,'mercado_pago_transaction_id',p_mp_transaction_id,
      'mercado_pago_payment_id',null,
      'boleto_url',p_payment_fields->>'boleto_url','boleto_barcode',p_payment_fields->>'boleto_barcode',
      'boleto_expiration',p_payment_fields->>'boleto_expiration',
      'payment_method_id',p_payment_fields->>'payment_method_id',
      'card_installments',p_payment_fields->'card_installments'))).* returning * into o;
  for item in select value from jsonb_array_elements(a.draft->'items') loop
    insert into public.order_items select (jsonb_populate_record(null::public.order_items,
      item || jsonb_build_object('id',gen_random_uuid(),'order_id',o.id,'created_at',now()))).*;
  end loop;
  if not exists (select 1 from public.order_items where order_id=o.id) then
    raise exception 'Order must contain items';
  end if;
  update public.checkout_sessions set status='converted', converted_order_id=o.id
    where session_id=a.draft->>'checkoutSessionId' and user_id=a.customer_id;
  o := public.apply_order_payment(o.id, p_status, p_mp_status, p_detail, p_mp_order_id, null, p_mp_transaction_id);
  update public.payment_attempts set state='completed' where id=a.id;
  return o;
end $$;

revoke all on function public.apply_order_payment(uuid,text,text,text,text,text,text) from public, anon, authenticated;
revoke all on function public.finalize_mp_order(uuid,text,text,numeric,text,text,text,jsonb) from public, anon, authenticated;
grant execute on function public.apply_order_payment(uuid,text,text,text,text,text,text) to service_role;
grant execute on function public.finalize_mp_order(uuid,text,text,numeric,text,text,text,jsonb) to service_role;
