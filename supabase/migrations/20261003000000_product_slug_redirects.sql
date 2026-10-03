create table if not exists public.product_slug_redirects (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  old_slug text not null,
  new_slug text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint product_slug_redirects_old_slug_not_empty check (length(trim(old_slug)) > 0),
  constraint product_slug_redirects_new_slug_not_empty check (length(trim(new_slug)) > 0),
  constraint product_slug_redirects_old_slug_unique unique (old_slug)
);

create unique index if not exists product_slug_redirects_old_slug_unique_idx
  on public.product_slug_redirects (old_slug);

create index if not exists product_slug_redirects_active_old_slug_idx
  on public.product_slug_redirects (active, old_slug);

create index if not exists product_slug_redirects_product_id_idx
  on public.product_slug_redirects (product_id);

alter table public.product_slug_redirects enable row level security;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_policies
    WHERE schemaname = 'public'
      AND tablename = 'product_slug_redirects'
      AND policyname = 'product_slug_redirects_select_active_policy'
  ) THEN
    CREATE POLICY product_slug_redirects_select_active_policy
      ON public.product_slug_redirects
      FOR SELECT
      TO anon, authenticated
      USING (active = true);
  END IF;
END $$;

revoke all on table public.product_slug_redirects from public;
revoke insert, update, delete on table public.product_slug_redirects from anon, authenticated;
grant select on table public.product_slug_redirects to anon, authenticated;
grant select on table public.product_slug_redirects to service_role;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.products
    WHERE slug = 'brushpro-12-kit-de-pinceis-com-necessaire'
    LIMIT 1
  ) THEN
    RAISE EXCEPTION 'Produto alvo ausente para redirect Macrilan: brushpro-12-kit-de-pinceis-com-necessaire';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.products
    WHERE slug = 'sculptface-ems-massageador-facial-pescoco'
    LIMIT 1
  ) THEN
    RAISE EXCEPTION 'Produto alvo ausente para redirect Glowrenew: sculptface-ems-massageador-facial-pescoco';
  END IF;
END $$;

insert into public.product_slug_redirects (product_id, old_slug, new_slug, active)
values
  (
    (select id from public.products where slug = 'brushpro-12-kit-de-pinceis-com-necessaire' limit 1),
    'kit-pinceis-para-maquiagem-profissional-com-necessaire---12-pecas---macrilan',
    'brushpro-12-kit-de-pinceis-com-necessaire',
    true
  ),
  (
    (select id from public.products where slug = 'sculptface-ems-massageador-facial-pescoco' limit 1),
    'massageador-facial-e-de-pescoco-multifuncional-com-fototerapia-led-e-tecnologia-ems-glowrenew',
    'sculptface-ems-massageador-facial-pescoco',
    true
  )
on conflict (old_slug) do update
set
  product_id = excluded.product_id,
  new_slug = excluded.new_slug,
  active = excluded.active,
  updated_at = now();
