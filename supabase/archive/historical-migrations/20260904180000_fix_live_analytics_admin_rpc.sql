-- Live View: admin via is_admin() SECURITY DEFINER + heartbeat via RPC.
-- NÃO expõe auth.users (sem GRANT SELECT nele), NÃO usa service_role no
-- navegador, RLS continua ativo em tudo. Somente ADIÇÕES/substituições de
-- policies; nenhum dado é tocado.

-- 1. Helper admin: mesma regra real do projeto (e-mail do admin), sem
-- consultar auth.users com privilégios do chamador.
create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    where u.id = auth.uid()
      and lower(trim(u.email)) = 'florleveoficial@gmail.com'
  );
$$;

revoke all on function public.is_admin() from public;
revoke all on function public.is_admin() from anon;
grant execute on function public.is_admin() to authenticated;

-- 2. Leitura admin (antes quebrava com 42501 permission denied for table
-- users, pois a policy consultava auth.users direto).
alter table public.analytics_sessions enable row level security;
alter table public.analytics_events enable row level security;

grant select on public.analytics_sessions to authenticated;
grant select on public.analytics_events to authenticated;

drop policy if exists "Admins can manage analytics sessions" on public.analytics_sessions;
drop policy if exists "Admins can view analytics sessions" on public.analytics_sessions;
create policy "Admins can view analytics sessions" on public.analytics_sessions
  for select to authenticated using (public.is_admin());

drop policy if exists "Admins can manage analytics events" on public.analytics_events;
drop policy if exists "Admins can view analytics events" on public.analytics_events;
create policy "Admins can view analytics events" on public.analytics_events
  for select to authenticated using (public.is_admin());

-- 3. Heartbeat seguro via RPC: o visitante atualiza SOMENTE last_seen,
-- current_page e status da PRÓPRIA sessão (por session_id). user_id vem
-- sempre de auth.uid() (NULL p/ anon) — nunca do navegador. PATCH direto
-- continua permitido mas o app passa a usar a RPC.
create or replace function public.analytics_heartbeat(
  p_session_id text,
  p_current_page text,
  p_status text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_session_id is null or length(trim(p_session_id)) = 0 then
    raise exception 'invalid session';
  end if;
  if p_status not in ('browsing', 'cart', 'checkout', 'purchased') then
    raise exception 'invalid status';
  end if;
  update public.analytics_sessions
  set last_seen = now(),
      current_page = left(p_current_page, 255),
      status = p_status,
      user_id = auth.uid()
  where session_id = trim(p_session_id);
end;
$$;

revoke all on function public.analytics_heartbeat(text, text, text) from public;
grant execute on function public.analytics_heartbeat(text, text, text) to anon, authenticated;
