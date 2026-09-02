alter table public.orders
  add column if not exists stock_decremented boolean not null default false;
