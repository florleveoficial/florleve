alter table public.orders
  add column if not exists boleto_barcode text,
  add column if not exists boleto_url text,
  add column if not exists boleto_expiration timestamptz;
