-- Migration aditiva (NÃO-destrutiva) para suportar Checkout Transparente via Orders.
-- orders.mercado_pago_order_id guarda o id da Order Mercado Pago (ex.: ORD…),
-- distinto do id do pagamento/transação (ex.: PAY…) mantido em mercado_pago_payment_id.
-- A coluna é nullable para preservar compatibilidade com pedidos legados
-- (criados via Payments API /v1/payments), que não possuem Order.
alter table public.orders
  add column if not exists mercado_pago_order_id text;

create index if not exists idx_orders_mercado_pago_order_id
  on public.orders (mercado_pago_order_id);