-- Sistema de cupons Flor Leve: desconto real aplicado no backend e cobrado no Mercado Pago.
-- O frontend nunca define valores: subtotal é recalculado do banco e o desconto é
-- validado nas Edge Functions antes de criar a cobrança.

create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  type text not null check (type in ('percentual', 'valor_fixo')),
  value numeric(12,2) not null check (value > 0),
  min_purchase numeric(12,2) not null default 0 check (min_purchase >= 0),
  max_discount numeric(12,2) check (max_discount is null or max_discount > 0),
  starts_at timestamptz,
  expires_at timestamptz,
  usage_limit_total integer check (usage_limit_total is null or usage_limit_total > 0),
  usage_limit_per_customer integer check (usage_limit_per_customer is null or usage_limit_per_customer > 0),
  active boolean not null default true,
  usage_count integer not null default 0 check (usage_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (code)
);

-- Normaliza o código: maiúsculo e sem espaços (internos ou nas bordas).
create or replace function public.normalize_coupon_code()
returns trigger language plpgsql as $$
begin
  new.code := upper(regexp_replace(trim(new.code), '\s+', '', 'g'));
  if new.code = '' then
    raise exception 'Coupon code must not be empty';
  end if;
  return new;
end $$;

drop trigger if exists normalize_coupons_code on public.coupons;
create trigger normalize_coupons_code
  before insert or update of code on public.coupons
  for each row execute function public.normalize_coupon_code();

create or replace function public.set_coupon_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists set_coupons_updated_at on public.coupons;
create trigger set_coupons_updated_at
  before update on public.coupons
  for each row execute function public.set_coupon_updated_at();

-- Utilizações confirmadas (somente quando o pagamento é aprovado).
-- unique (coupon_id, order_id) garante idempotência do webhook.
create table if not exists public.coupon_usages (
  id uuid primary key default gen_random_uuid(),
  coupon_id uuid not null references public.coupons(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  customer_id uuid,
  customer_email text,
  used_at timestamptz not null default now(),
  unique (coupon_id, order_id)
);

create index if not exists idx_coupon_usages_coupon_id on public.coupon_usages(coupon_id);
create index if not exists idx_coupon_usages_customer on public.coupon_usages(coupon_id, customer_id);
create index if not exists idx_coupons_code on public.coupons(code);
create index if not exists idx_coupons_active on public.coupons(active);

-- Snapshot do cupom no pedido: mesmo que o cupom seja alterado/excluído depois,
-- o desconto usado naquele pedido continua registrado.
alter table public.orders
  add column if not exists coupon_id uuid references public.coupons(id) on delete set null,
  add column if not exists coupon_code text,
  add column if not exists coupon_type text,
  add column if not exists coupon_value numeric(12,2);

create index if not exists idx_orders_coupon_id on public.orders(coupon_id);

alter table public.coupons enable row level security;
alter table public.coupon_usages enable row level security;

-- Nenhum acesso público: a validação acontece nas Edge Functions (service role).
-- O código do cupom nunca é exposto em listagem pública.
drop policy if exists "Admins can manage coupons" on public.coupons;
create policy "Admins can manage coupons" on public.coupons
  for all to authenticated
  using ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  with check ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

drop policy if exists "Admins can view coupon usages" on public.coupon_usages;
create policy "Admins can view coupon usages" on public.coupon_usages
  for select to authenticated
  using ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');
