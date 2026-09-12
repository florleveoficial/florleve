-- Internal dropshipping/fulfillment fields for real operation.
-- Buyer/delivery snapshot already exists on orders (full_name, email, cpf, phone,
-- shipping_address jsonb) since 20250101_create_orders.sql, so no snapshot columns needed.
-- These new columns are INTERNAL (admin only, covered by existing orders RLS policies).

alter table public.orders
  add column if not exists supplier_status text not null default 'to_buy'
    check (supplier_status in ('to_buy', 'purchased', 'supplier_shipped', 'delivered', 'cancelled')),
  add column if not exists supplier_order_id text,
  add column if not exists tracking_url text,
  add column if not exists supplier_cost numeric(12,2);

create index if not exists idx_orders_supplier_status
  on public.orders(supplier_status);
