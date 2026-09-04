-- Order Bumps use existing catalog products and are validated server-side.
create table if not exists public.order_bumps (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete restrict,
  title text not null,
  headline text not null default '',
  description text not null default '',
  custom_image text,
  discount_type text not null default 'percentage' check (discount_type in ('percentage', 'fixed', 'custom')),
  discount_value numeric(12,2) not null default 0 check (discount_value >= 0),
  sale_price numeric(12,2) not null check (sale_price >= 0),
  button_text text not null default 'APROVEITAR OFERTA',
  badge_text text,
  show_discount boolean not null default true,
  position integer not null default 1 check (position > 0),
  active boolean not null default false,
  payment_methods text[] not null default array['pix']::text[],
  audience_type text not null default 'all' check (audience_type in ('all', 'products', 'categories', 'minimum_cart_value')),
  minimum_cart_value numeric(12,2) not null default 0 check (minimum_cart_value >= 0),
  hide_if_in_cart boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.order_bump_products (
  id uuid primary key default gen_random_uuid(),
  order_bump_id uuid not null references public.order_bumps(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  unique (order_bump_id, product_id)
);

alter table public.order_items
  add column if not exists source text not null default 'regular',
  add column if not exists order_bump_id uuid references public.order_bumps(id) on delete set null;

create index if not exists idx_order_bumps_active_position
  on public.order_bumps(active, position);
create index if not exists idx_order_bumps_product_id
  on public.order_bumps(product_id);
create index if not exists idx_order_bump_products_product_id
  on public.order_bump_products(product_id);
create index if not exists idx_order_items_order_bump_id
  on public.order_items(order_bump_id);

alter table public.order_bumps enable row level security;
alter table public.order_bump_products enable row level security;

drop policy if exists "Public can view active order bumps" on public.order_bumps;
create policy "Public can view active order bumps" on public.order_bumps
  for select using (active = true);

drop policy if exists "Admins can manage order bumps" on public.order_bumps;
create policy "Admins can manage order bumps" on public.order_bumps
  for all using ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  with check ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

drop policy if exists "Public can view order bump conditions" on public.order_bump_products;
create policy "Public can view order bump conditions" on public.order_bump_products
  for select using (
    exists (select 1 from public.order_bumps b where b.id = order_bump_id and b.active = true)
  );

drop policy if exists "Admins can manage order bump conditions" on public.order_bump_products;
create policy "Admins can manage order bump conditions" on public.order_bump_products
  for all using ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  with check ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

create or replace function public.set_order_bump_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists set_order_bumps_updated_at on public.order_bumps;
create trigger set_order_bumps_updated_at
  before update on public.order_bumps
  for each row execute function public.set_order_bump_updated_at();
