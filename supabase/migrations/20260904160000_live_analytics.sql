-- Live View analytics: sessões de visitantes + eventos de funil.
-- Somente ADIÇÕES. checkout_sessions continua existindo (exige login);
-- estas tabelas cobrem visitantes anônimos (sem PII sensível: sem CPF,
-- sem endereço, sem dados de pagamento — só cidade/região aproximada).

create table if not exists public.analytics_sessions (
  id uuid primary key default gen_random_uuid(),
  session_id text not null unique,
  visitor_id text not null,
  user_id uuid references auth.users(id) on delete set null,
  country text,
  state text,
  city text,
  latitude double precision,
  longitude double precision,
  device text,
  browser text,
  referrer text,
  current_page text,
  product_id uuid references public.products(id) on delete set null,
  status text not null default 'browsing'
    check (status in ('browsing', 'cart', 'checkout', 'purchased')),
  started_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index if not exists idx_analytics_sessions_last_seen
  on public.analytics_sessions (last_seen desc);
create index if not exists idx_analytics_sessions_visitor
  on public.analytics_sessions (visitor_id);
create index if not exists idx_analytics_sessions_status
  on public.analytics_sessions (status);
create index if not exists idx_analytics_sessions_created
  on public.analytics_sessions (created_at desc);

create table if not exists public.analytics_events (
  id uuid primary key default gen_random_uuid(),
  session_id text not null,
  event_type text not null
    check (event_type in (
      'page_view', 'product_view', 'add_to_cart', 'remove_from_cart',
      'checkout_started', 'payment_started', 'purchase', 'session_end'
    )),
  product_id uuid references public.products(id) on delete set null,
  order_id uuid references public.orders(id) on delete set null,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_analytics_events_session
  on public.analytics_events (session_id);
create index if not exists idx_analytics_events_type_created
  on public.analytics_events (event_type, created_at desc);
create index if not exists idx_analytics_events_product
  on public.analytics_events (product_id);

alter table public.analytics_sessions enable row level security;
alter table public.analytics_events enable row level security;

-- Visitante anônimo: pode registrar e atualizar sessões/eventos (heartbeat).
-- Sem SELECT/DELETE: nada de leitura cruzada. user_id é opcional e só
-- preenchido quando logado (nunca email/CPF/endereço).
drop policy if exists "Visitors can register sessions" on public.analytics_sessions;
create policy "Visitors can register sessions" on public.analytics_sessions
  for insert to anon, authenticated with check (true);

drop policy if exists "Visitors can heartbeat sessions" on public.analytics_sessions;
create policy "Visitors can heartbeat sessions" on public.analytics_sessions
  for update to anon, authenticated using (true) with check (true);

drop policy if exists "Visitors can track events" on public.analytics_events;
create policy "Visitors can track events" on public.analytics_events
  for insert to anon, authenticated with check (true);

drop policy if exists "Admins can manage analytics sessions" on public.analytics_sessions;
create policy "Admins can manage analytics sessions" on public.analytics_sessions
  for all to authenticated
  using ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  with check ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');

drop policy if exists "Admins can manage analytics events" on public.analytics_events;
create policy "Admins can manage analytics events" on public.analytics_events
  for all to authenticated
  using ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com')
  with check ((select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com');
