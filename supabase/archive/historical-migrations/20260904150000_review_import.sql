-- Importação de avaliações (AliExpress/Shopee): somente ADIÇÕES, nenhum dado
-- atual é apagado ou alterado. Mídia reaproveita reviews.photos (JSONB).
-- Avaliações manuais existentes continuam intactas (source='customer').

-- 1. Colunas de origem em reviews -------------------------------------------
alter table public.reviews
  add column if not exists source text not null default 'customer'
    check (source in ('customer', 'aliexpress', 'shopee')),
  add column if not exists source_url text,
  add column if not exists source_product_id text,
  add column if not exists source_review_id text,
  add column if not exists source_created_at timestamptz,
  add column if not exists country text,
  add column if not exists language text,
  add column if not exists is_imported boolean not null default false,
  add column if not exists has_media boolean not null default false,
  add column if not exists dedup_hash text;

-- Identidade forte quando a fonte dá ID: (source, produto, review).
create unique index if not exists reviews_source_identity_unique
  on public.reviews (source, source_product_id, source_review_id)
  where source_review_id is not null;

-- Fingerprint quando a fonte não dá ID confiável.
create unique index if not exists reviews_dedup_hash_unique
  on public.reviews (dedup_hash)
  where dedup_hash is not null;

create index if not exists idx_reviews_product_status
  on public.reviews (product_id, status);
create index if not exists idx_reviews_source_product
  on public.reviews (source, source_product_id);

-- Endurece o INSERT público: anônimos/autenticados comuns nunca criam
-- avaliações importadas (só o backend service_role importa).
drop policy if exists "Customers can submit pending product reviews" on public.reviews;
create policy "Customers can submit pending product reviews" on public.reviews
  for insert to anon, authenticated
  with check (
    status = 'pending'
    and active = false
    and verified = false
    and featured = false
    and customer_id is null
    and order_id is null
    and (source is null or source = 'customer')
    and coalesce(is_imported, false) = false
  );

-- 2. Vínculo produto interno <-> produto externo -----------------------------
create table if not exists public.product_review_sources (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  marketplace text not null check (marketplace in ('aliexpress', 'shopee')),
  source_product_id text not null,
  source_url text not null,
  auto_sync_enabled boolean not null default false,
  sync_interval_hours integer,
  last_import_at timestamptz,
  last_sync_at timestamptz,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (product_id, marketplace, source_product_id)
);

create index if not exists idx_product_review_sources_product
  on public.product_review_sources (product_id);

-- 3. Jobs de importação (assíncrono + progresso + rate limit) -----------------
create table if not exists public.review_import_jobs (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  marketplace text not null check (marketplace in ('aliexpress', 'shopee')),
  source_url text not null,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'completed', 'failed')),
  requested_limit integer not null default 50,
  found_count integer not null default 0,
  imported_count integer not null default 0,
  duplicate_count integer not null default 0,
  ignored_count integer not null default 0,
  error_message text,
  requested_by uuid,
  started_at timestamptz,
  finished_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_review_import_jobs_product_status
  on public.review_import_jobs (product_id, status);
create index if not exists idx_review_import_jobs_created
  on public.review_import_jobs (created_at desc);

-- 4. RLS: tabelas novas são admin-only (nunca USING (true)) -------------------
alter table public.product_review_sources enable row level security;
alter table public.review_import_jobs enable row level security;

drop policy if exists "Admins can manage product review sources"
  on public.product_review_sources;
create policy "Admins can manage product review sources"
  on public.product_review_sources for all to authenticated
  using ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  with check ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

drop policy if exists "Admins can manage review import jobs"
  on public.review_import_jobs;
create policy "Admins can manage review import jobs"
  on public.review_import_jobs for all to authenticated
  using ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  with check ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

-- updated_at automático do vínculo (updated_at de reviews já tem trigger).
create or replace function public.set_review_source_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists set_product_review_sources_updated_at
  on public.product_review_sources;
create trigger set_product_review_sources_updated_at
  before update on public.product_review_sources
  for each row execute function public.set_review_source_updated_at();
