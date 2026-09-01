-- Orders and Order Items tables for Flor Leve
-- Run this migration after review

-- Enable UUID extension if not already enabled
create extension if not exists "uuid-ossp";

-- Customers table (extends auth.users profile info for orders)
create table if not exists public.customers (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  cpf text,
  phone text,
  full_name text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Orders table
create table if not exists public.orders (
  id uuid primary key default uuid_generate_v4(),
  order_number text not null unique,
  customer_id uuid references public.customers(id) on delete set null,
  email text not null,
  cpf text,
  phone text,
  full_name text,
  shipping_address jsonb not null,
  subtotal numeric(12,2) not null,
  discount numeric(12,2) not null default 0,
  shipping_cost numeric(12,2) not null default 0,
  total numeric(12,2) not null,
  payment_method text not null, -- 'pix' | 'credit_card'
  payment_status text not null default 'pending', -- 'pending' | 'approved' | 'rejected' | 'cancelled' | 'refunded' | 'in_process'
  fulfillment_status text not null default 'pending', -- 'pending' | 'processing' | 'shipped' | 'delivered' | 'cancelled'
  mercado_pago_payment_id text,
  mercado_pago_preference_id text,
  mercado_pago_status text,
  mercado_pago_status_detail text,
  idempotency_key text not null unique,
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  paid_at timestamptz,
  shipped_at timestamptz,
  delivered_at timestamptz
);

-- Order items table
create table if not exists public.order_items (
  id uuid primary key default uuid_generate_v4(),
  order_id uuid not null references public.orders(id) on delete cascade,
  product_id uuid not null,
  variant_id uuid,
  product_name text not null,
  variant_name text,
  sku text,
  quantity int not null default 1,
  unit_price numeric(12,2) not null,
  total_price numeric(12,2) not null,
  created_at timestamptz default now()
);

-- Indexes
create index if not exists idx_orders_customer_id on public.orders(customer_id);
create index if not exists idx_orders_payment_status on public.orders(payment_status);
create index if not exists idx_orders_fulfillment_status on public.orders(fulfillment_status);
create index if not exists idx_orders_mercado_pago_payment_id on public.orders(mercado_pago_payment_id);
create index if not exists idx_orders_idempotency_key on public.orders(idempotency_key);
create index if not exists idx_order_items_order_id on public.order_items(order_id);
create index if not exists idx_order_items_product_id on public.order_items(product_id);

-- RLS Policies
alter table public.customers enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;

-- Customers: users can see their own data, admins see all
create policy "Customers can view own data" on public.customers
  for select using (auth.uid() = id);

create policy "Customers can insert own data" on public.customers
  for insert with check (auth.uid() = id);

create policy "Customers can update own data" on public.customers
  for update using (auth.uid() = id);

-- Orders: users can see their own orders (by email match or customer_id)
create policy "Users can view own orders" on public.orders
  for select using (
    auth.uid() = customer_id
    or email = (select email from auth.users where id = auth.uid())
  );

-- Admins can view all orders (using admin email check)
create policy "Admins can view all orders" on public.orders
  for select using (
    (select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com'
  );

-- Order items: users can see items of their orders
create policy "Users can view own order items" on public.order_items
  for select using (
    exists (
      select 1 from public.orders o
      where o.id = order_items.order_id
      and (o.customer_id = auth.uid() or o.email = (select email from auth.users where id = auth.uid()))
    )
  );

create policy "Admins can view all order items" on public.order_items
  for select using (
    (select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com'
  );

-- Updated_at triggers
create or replace function public.handle_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger set_customers_updated_at
  before update on public.customers
  for each row execute function public.handle_updated_at();

create trigger set_orders_updated_at
  before update on public.orders
  for each row execute function public.handle_updated_at();

-- Function to generate order number
create or replace function public.generate_order_number()
returns text language sql as $$
  select 'FL' || to_char(now(), 'YYYYMMDD') || '-' || lpad(floor(random() * 10000)::text, 4, '0');
$$;

-- Trigger to set order_number on insert
create or replace function public.set_order_number()
returns trigger language plpgsql as $$
begin
  if new.order_number is null then
    new.order_number = public.generate_order_number();
  end if;
  return new;
end $$;

create trigger trigger_set_order_number
  before insert on public.orders
  for each row execute function public.set_order_number();

-- Stock decrement functions (used by webhook)
create or replace function public.decrement_variant_stock(variant_id uuid, qty int)
returns void language plpgsql as $$
begin
  update public.product_variants
  set stock = greatest(stock - qty, 0)
  where id = variant_id;
end $$;

create or replace function public.decrement_product_stock(product_id uuid, qty int)
returns void language plpgsql as $$
begin
  update public.products
  set stock = greatest(stock - qty, 0)
  where id = product_id;
end $$;