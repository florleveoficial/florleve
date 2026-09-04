-- Supplier payment audit: who confirmed and when (manual flow only).
-- Incremental only: new nullable columns, no data changes.

alter table public.orders
  add column if not exists supplier_paid_at timestamptz,
  add column if not exists supplier_paid_by uuid references auth.users(id) on delete set null;
