-- ============================================================================
-- FIX DEFINITIVO: is_admin() via auth.jwt() + coupons RLS + GRANTs
-- ============================================================================
-- Causa do 42501 "permission denied for table users":
--
-- A funcao public.is_admin() faz SELECT FROM auth.users. Embora seja
-- SECURITY DEFINER, em algumas versoes do Supabase/PostgreSQL o planner
-- pode fazer inline da subquery na policy, executando-a como a role
-- chamadora (authenticated) que NAO tem SELECT em auth.users.
--
-- Solucao: reescrever is_admin() para ler o email do JWT
-- (auth.jwt() ->> 'email') em vez de consultar auth.users.
-- Nenhuma tabela sensivel e acessada pela role chamadora.
-- ============================================================================

-- ── 1. Recriar is_admin() via auth.jwt() ─────────────────────────────
-- Remove dependencia total de auth.users.
-- Mantem: mesmo email admin, mesma interface ( retorna boolean ),
-- mesma permissao (grant execute to authenticated).
-- ============================================================================

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (auth.jwt() ->> 'email') = 'florleveoficial@gmail.com',
    false
  );
$$;

revoke all on function public.is_admin() from public;
revoke all on function public.is_admin() from anon;
grant execute on function public.is_admin() to authenticated;

-- ── 2. Coupons: drop + recreate policies ──────────────────────────────
-- Garante que a policy final USA is_admin() (ja reescrito acima).
-- QUALQUER policy anterior com auth.users e descartada.
-- ============================================================================

-- coupons
drop policy if exists "Admins can manage coupons" on public.coupons;
create policy "Admins can manage coupons" on public.coupons
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- coupon_usages
drop policy if exists "Admins can view coupon usages" on public.coupon_usages;
create policy "Admins can view coupon usages" on public.coupon_usages
  for select to authenticated
  using (public.is_admin());

-- ── 3. Storage branding: drop + recreate policies ─────────────────────
-- Policies anteriores (20260906000000) usavam auth.users direto.
-- Agora usam is_admin() que le do JWT.
-- ============================================================================

drop policy if exists "Admins can upload branding images" on storage.objects;
drop policy if exists "Admins can update branding images" on storage.objects;
drop policy if exists "Admins can delete branding images" on storage.objects;

create policy "Admins can upload branding images"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'branding'
    and public.is_admin()
  );

create policy "Admins can update branding images"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'branding'
    and public.is_admin()
  )
  with check (bucket_id = 'branding');

create policy "Admins can delete branding images"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'branding'
    and public.is_admin()
  );

-- ── 4. GRANTs para authenticated ──────────────────────────────────────
-- RLS decide SE pode; GRANT decide PODE CHEGAR ATE a policy.
-- Sem esses GRANTs, PostgREST retorna 403 antes de avaliar RLS.
-- ============================================================================

-- coupons (admin CRUD completo)
grant select, insert, update, delete on public.coupons to authenticated;

-- coupon_usages (admin leitura)
grant select on public.coupon_usages to authenticated;

-- coupons-validate Edge Function usa service_role (bypassa RLS) —
-- fluxo de checkout NAO e afetado por esses GRANTs.
