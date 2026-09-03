alter table public.orders
  add column if not exists payment_method_id text,
  add column if not exists card_last_four text,
  add column if not exists card_installments integer;
