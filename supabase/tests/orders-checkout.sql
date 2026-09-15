-- Tests v3: only fresh UUID fixtures; no provider request.
create temporary table orders_v3_session_updates (session_id text);
create function pg_temp.orders_v3_count_session() returns trigger
language plpgsql as $$
begin
  insert into pg_temp.orders_v3_session_updates values (new.session_id);
  return new;
end $$;
create trigger orders_v3_count_session
  after update of status, converted_order_id on public.checkout_sessions
  for each row execute function pg_temp.orders_v3_count_session();

create function pg_temp.orders_v3_assert(ok boolean, label text) returns void
language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'FAIL: %', label; end if;
end $$;

do $$
declare
  u uuid := gen_random_uuid();
  p uuid := gen_random_uuid();
  empty_product uuid := gen_random_uuid();
  a uuid := gen_random_uuid();
  rejected uuid := gen_random_uuid();
  legacy uuid := gen_random_uuid();
  attempt uuid;
  bad_variant uuid := gen_random_uuid();
  d jsonb;
  bad_draft jsonb;
  o public.orders;
  ids record;
  scenario integer;
  caught boolean;
  code text;
  msg text;
begin
  -- Audited auth.users INSERT trigger only inserts public.profiles.
  insert into auth.users(id,email)
    values(u,'orders-v3-'||u||'@example.invalid');
  insert into public.products(id,name,slug,price,stock,track_inventory,allow_backorder)
    values(p,'Orders v3 test',p::text,10,10,true,false),
          (empty_product,'Orders v3 empty',empty_product::text,10,0,true,false);
  insert into public.checkout_sessions(session_id,user_id) values(a::text,u);
  d := jsonb_build_object('checkoutSessionId',a::text,'order',jsonb_build_object(
    'email','orders-v3-'||u||'@example.invalid','shipping_address','{}'::jsonb,
    'subtotal',10,'discount',0,'shipping_cost',0,'total',10,'payment_method','pix'),
    'items',jsonb_build_array(jsonb_build_object('product_id',p,
      'product_name','Orders v3 test','quantity',1,'unit_price',10,
      'total_price',10,'source','regular')));
  insert into public.payment_attempts(id,customer_id,idempotency_key,request_hash,draft)
    values(a,u,a::text,'v3',d),(rejected,u,rejected::text,'v3',d);

  -- 1: rejected creates neither order nor customer.
  perform public.finalize_mp_order(rejected,'ORDREJECTED','PAYREJECTED',10,
    'rejected','failed','failed');
  perform pg_temp.orders_v3_assert(
    not exists(select 1 from public.orders where id=rejected) and
    not exists(select 1 from public.customers where id=u) and
    not exists(select 1 from public.order_items where order_id=rejected),
    'rejected has no order/customer/items');

  -- 2: each null/invalid identifier must raise the current validation error.
  for ids in select * from (values
    (null::text,'PAYVALID'::text),(null,null),
    ('','PAYVALID'),('ORDVALID',''),('BAD','PAYVALID'),('ORDVALID','BAD'),
    ('ORD bad','PAYVALID'),('ORDVALID','PAY bad')
  ) as cases(ord,pay) loop
    caught := false;
    begin
      perform public.finalize_mp_order(a,ids.ord,ids.pay,10,
        'pending','action_required','waiting_transfer');
    exception when sqlstate 'P0001' then
      get stacked diagnostics msg = message_text;
      if msg <> 'Invalid MP association or amount' then raise; end if;
      caught := true;
    end;
    perform pg_temp.orders_v3_assert(caught,'null/invalid MP IDs rejected');
    perform pg_temp.orders_v3_assert(
      not exists(select 1 from public.orders where id=a) and
      not exists(select 1 from public.customers where id=u),
      'invalid IDs leave no order/customer');
  end loop;

  -- 3: failure during finalization rolls back its entire subtransaction.
  -- Scenario 1: insufficient tracked product stock. Scenario 2: missing variant.
  for scenario in 1..2 loop
    attempt := gen_random_uuid();
    bad_draft := d;
    if scenario=1 then
      bad_draft := jsonb_set(bad_draft,'{items,0,product_id}',to_jsonb(empty_product));
    else
      bad_draft := jsonb_set(bad_draft,'{items,0,variant_id}',to_jsonb(bad_variant));
    end if;
    insert into public.payment_attempts(id,customer_id,idempotency_key,request_hash,draft)
      values(attempt,u,attempt::text,'v3',bad_draft);
    caught := false;
    begin
      perform public.finalize_mp_order(attempt,'ORDERROR','PAYERROR',10,
        'approved','processed','accredited');
    exception when others then
      get stacked diagnostics code = returned_sqlstate, msg = message_text;
      if scenario=1 and code='P0001' and
         msg='Insufficient product stock during reconciliation' then
        caught := true;
      elsif scenario=2 and code in ('P0002','23503') then
        caught := true;
      else raise;
      end if;
    end;
    perform pg_temp.orders_v3_assert(caught,'stock/variant error raised');
    perform pg_temp.orders_v3_assert(
      not exists(select 1 from public.orders where id=attempt) and
      not exists(select 1 from public.order_items where order_id=attempt) and
      not exists(select 1 from public.customers where id=u) and
      not exists(select 1 from public.order_status_history where order_id=attempt) and
      (select stock from public.products where id=p)=10 and
      (select stock from public.products where id=empty_product)=0 and
      (select state from public.payment_attempts where id=attempt)='processing' and
      (select status from public.checkout_sessions where session_id=a::text)='active' and
      not exists(select 1 from pg_temp.orders_v3_session_updates where session_id=a::text),
      'stock/variant failure rolled back all finalization writes');
  end loop;

  -- 4: asynchronous processing can persist ORD without a transaction ID.
  o := public.finalize_mp_order(a,'ORDVALID',null,10,'pending','processing','in_process');
  perform pg_temp.orders_v3_assert(
    o.mercado_pago_order_id='ORDVALID' and o.mercado_pago_transaction_id is null and
    o.mercado_pago_payment_id is null and o.payment_status='pending' and
    o.stock_decremented=false and (select stock from public.products where id=p)=10,
    'processing accepts ORD with null transaction and leaves legacy ID empty');
  -- Polling uses apply_order_payment; webhook/create retry uses finalize_mp_order.
  o := public.apply_order_payment(a,'pending','action_required','waiting_transfer','ORDVALID',null,'PAYVALID');
  perform public.finalize_mp_order(a,'ORDVALID','PAYVALID',10,
    'pending','action_required','waiting_transfer');
  perform public.apply_order_payment(a,'pending','processing','in_process','ORDVALID',null,null);
  perform pg_temp.orders_v3_assert(
    o.id=a and o.mercado_pago_order_id='ORDVALID' and
    o.mercado_pago_transaction_id='PAYVALID' and o.mercado_pago_payment_id is null and o.payment_status='pending' and
    o.stock_decremented=false and o.paid_at is null and
    (select stock from public.products where id=p)=10 and
    (select count(*) from public.order_items where order_id=a)=1 and
    exists(select 1 from public.customers where id=u),'pending created without stock debit');

  perform pg_temp.orders_v3_assert(
    (select mercado_pago_transaction_id='PAYVALID' and mercado_pago_payment_id is null
      from public.orders where id=a),'same ID retry and missing ID response preserve association');

  -- Both RPCs must reject changing an existing ORD or PAY association.
  for scenario in 1..4 loop
    caught := false;
    begin
      if scenario=1 then
        perform public.finalize_mp_order(a,'ORDVALID','PAYOTHER',10,'pending','processing','in_process');
      elsif scenario=2 then
        perform public.finalize_mp_order(a,'ORDOTHER','PAYVALID',10,'pending','processing','in_process');
      elsif scenario=3 then
        perform public.apply_order_payment(a,'pending','processing','in_process','ORDVALID',null,'PAYOTHER');
      else
        perform public.apply_order_payment(a,'pending','processing','in_process','ORDOTHER',null,'PAYVALID');
      end if;
    exception when sqlstate 'P0001' then
      get stacked diagnostics msg = message_text;
      if (scenario in (1,3) and msg='Transaction association mismatch') or
         (scenario in (2,4) and msg='Order association mismatch') then caught := true;
      else raise; end if;
    end;
    perform pg_temp.orders_v3_assert(caught,'existing ORD/PAY mismatch rejected');
    perform pg_temp.orders_v3_assert(
      (select mercado_pago_order_id='ORDVALID' and mercado_pago_transaction_id='PAYVALID'
        and mercado_pago_payment_id is null from public.orders where id=a),
      'mismatch does not alter identifiers');
  end loop;

  -- 5: approval, repeated approval via both RPCs, then delayed pending.
  perform public.apply_order_payment(a,'approved','processed','accredited','ORDVALID',null,'PAYVALID');
  perform pg_temp.orders_v3_assert(
    (select stock from public.products where id=p)=9 and
    (select stock_decremented and paid_at is not null from public.orders where id=a),
    'first approval debits once');
  perform public.apply_order_payment(a,'approved','processed','accredited','ORDVALID',null,'PAYVALID');
  perform public.finalize_mp_order(a,'ORDVALID','PAYVALID',10,'approved','processed','accredited');
  perform pg_temp.orders_v3_assert(
    (select stock from public.products where id=p)=9 and
    (select count(*) from public.order_items where order_id=a)=1,'approved retries are idempotent');
  perform public.finalize_mp_order(a,'ORDVALID','PAYVALID',10,
    'pending','action_required','waiting_transfer');
  perform pg_temp.orders_v3_assert(
    (select payment_status from public.orders where id=a)='approved' and
    (select stock from public.products where id=p)=9,'late pending does not regress approval');

  -- 6: refund remains possible after the stock flag is true.
  perform public.apply_order_payment(a,'refunded','refunded','refunded','ORDVALID',null,'PAYVALID');
  perform pg_temp.orders_v3_assert(
    (select payment_status='refunded' and stock_decremented from public.orders where id=a) and
    (select stock from public.products where id=p)=9,'refund not blocked by stock flag');

  -- 7: count actual session UPDATE events, not just its final status.
  perform pg_temp.orders_v3_assert(
    (select status='converted' and converted_order_id=a from public.checkout_sessions where session_id=a::text) and
    (select count(*) from pg_temp.orders_v3_session_updates where session_id=a::text)=1,
    'checkout session converted exactly once');

  -- 8: legacy Payments ID remains independent; neither ORD nor PAY is invented.
  insert into public.orders(id,order_number,customer_id,email,shipping_address,
    subtotal,total,payment_method,idempotency_key,mercado_pago_payment_id)
    values(legacy,'LEGACY-'||legacy,u,'legacy-'||u||'@example.invalid','{}',10,10,
      'pix',legacy::text,null);
  perform public.apply_order_payment(legacy,'pending','pending',null,null,'123456789',null);
  perform public.apply_order_payment(legacy,'pending','pending',null,null,'123456789',null);
  perform pg_temp.orders_v3_assert(
    (select mercado_pago_payment_id='123456789' and mercado_pago_order_id is null and
      mercado_pago_transaction_id is null from public.orders where id=legacy),
    'legacy first association and retry preserve Payments identifier');
  caught := false;
  begin
    perform public.apply_order_payment(legacy,'pending','pending',null,null,'987654321',null);
  exception when sqlstate 'P0001' then
    get stacked diagnostics msg = message_text;
    if msg <> 'Legacy payment association mismatch' then raise; end if;
    caught := true;
  end;
  perform pg_temp.orders_v3_assert(caught,'legacy reassociation rejected');
  -- Actual GET path selection is additionally tested offline in the TS suite.

  -- 9: effective privileges include grants inherited through PUBLIC/other roles.
  perform pg_temp.orders_v3_assert(
    not has_function_privilege('authenticated',
      'public.finalize_mp_order(uuid,text,text,numeric,text,text,text,jsonb)','execute') and
    not has_function_privilege('authenticated',
      'public.apply_order_payment(uuid,text,text,text,text,text,text)','execute'),
    'authenticated cannot execute either payment RPC');
end $$;
select 'PASS: all Orders v3 assertions completed' as tests;
