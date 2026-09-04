-- Dropshipping core: suppliers, product links, price rules, event/log tables.
-- Reuses existing structure: orders/request state stays on orders columns
-- (supplier_status, supplier_order_id, supplier_cost from 20260904090000;
-- item cost snapshots from 20260902140000). No destructive changes.

-- Separated supplier-side state on orders (§21: payment / fulfillment /
-- supplier order / supplier payment / shipping stay independent).
alter table public.orders
  add column if not exists supplier_payment_status text not null default 'pending'
    check (supplier_payment_status in ('pending', 'paid', 'refunded', 'cancelled')),
  add column if not exists supplier_created_at timestamptz;

-- Suppliers (aliexpress first, expandable: cjdropshipping, national, custom).
create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  name text not null,
  type text not null default 'custom'
    check (type in ('aliexpress', 'cjdropshipping', 'national', 'custom')),
  status text not null default 'disconnected'
    check (status in ('connected', 'disconnected', 'error')),
  store_url text,
  last_sync_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

insert into public.suppliers (slug, name, type, status)
values ('aliexpress', 'AliExpress', 'aliexpress', 'disconnected')
on conflict (slug) do nothing;

-- Link between catalog products and supplier products (import/sync state).
create table if not exists public.supplier_products (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references public.products(id) on delete set null,
  supplier_id uuid not null references public.suppliers(id) on delete cascade,
  supplier_product_id text not null,
  supplier_url text,
  last_cost numeric(12,2),
  last_sync_at timestamptz,
  sync_status text not null default 'pending'
    check (sync_status in ('pending', 'ok', 'error')),
  sync_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (supplier_id, supplier_product_id)
);

create index if not exists idx_supplier_products_product
  on public.supplier_products(product_id);

-- Price rules (automatic markup bands).
create table if not exists public.price_rules (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  min_cost numeric(12,2) not null default 0,
  max_cost numeric(12,2),
  multiplier numeric(8,4) not null default 2,
  rounding text not null default 'none'
    check (rounding in ('none', 'to_90', 'to_99')),
  min_price numeric(12,2),
  min_margin_percent numeric(8,4),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Webhook events (Mercado Pago notifications, idempotency log).
create table if not exists public.webhook_events (
  id uuid primary key default gen_random_uuid(),
  provider text not null default 'mercado_pago',
  event_id text not null,
  event_type text,
  order_id uuid references public.orders(id) on delete set null,
  payment_id text,
  status text not null default 'received'
    check (status in ('received', 'processed', 'ignored', 'error')),
  error text,
  payload jsonb,
  created_at timestamptz not null default now(),
  unique (provider, event_id)
);

create index if not exists idx_webhook_events_order
  on public.webhook_events(order_id);

-- Tracking history per order.
create table if not exists public.tracking_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  code text,
  carrier text,
  url text,
  status text not null default 'registered',
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_tracking_events_order
  on public.tracking_events(order_id, occurred_at desc);

-- Generic sync/audit log (imports, syncs, supplier ops, errors).
create table if not exists public.sync_logs (
  id uuid primary key default gen_random_uuid(),
  kind text not null
    check (kind in ('import', 'sync', 'supplier_order', 'supplier_payment', 'tracking', 'price', 'webhook', 'other')),
  action text not null,
  entity text,
  entity_id text,
  success boolean not null default true,
  message text,
  error text,
  created_at timestamptz not null default now()
);

create index if not exists idx_sync_logs_kind_created
  on public.sync_logs(kind, created_at desc);

-- RLS: admin-only. Service role (Edge Functions) bypasses RLS.
alter table public.suppliers enable row level security;
alter table public.supplier_products enable row level security;
alter table public.price_rules enable row level security;
alter table public.webhook_events enable row level security;
alter table public.tracking_events enable row level security;
alter table public.sync_logs enable row level security;

drop policy if exists "Admins can manage suppliers" on public.suppliers;
create policy "Admins can manage suppliers" on public.suppliers
  for all to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  with check (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

drop policy if exists "Admins can manage supplier products" on public.supplier_products;
create policy "Admins can manage supplier products" on public.supplier_products
  for all to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  with check (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

drop policy if exists "Admins can manage price rules" on public.price_rules;
create policy "Admins can manage price rules" on public.price_rules
  for all to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  with check (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

drop policy if exists "Admins can view webhook events" on public.webhook_events;
create policy "Admins can view webhook events" on public.webhook_events
  for select to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

drop policy if exists "Admins can view tracking events" on public.tracking_events;
create policy "Admins can view tracking events" on public.tracking_events
  for select to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

drop policy if exists "Admins can view sync logs" on public.sync_logs;
create policy "Admins can view sync logs" on public.sync_logs
  for select to authenticated
  using (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');
