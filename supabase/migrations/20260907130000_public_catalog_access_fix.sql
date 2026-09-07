-- ============================================================================
-- FIX: acesso público (anon) ao catálogo + acesso a order_bumps.
-- ============================================================================
-- Contexto: várias tabelas têm policies permissivas ("... viewable by
-- everyone" USING (true)), mas NUNCA receberam GRANT para a role anon.
-- Sem GRANT, visitante deslogado recebe 42501 mesmo com a policy aberta.
-- Pior: order_bumps / order_bump_products têm RLS ativado e policies, mas
-- NENHUM grant (nem para authenticated) — o checkout logado quebrava com
-- 42501 ao carregar as ofertas (getAllActiveOrderBumps).
--
-- Este arquivo só adiciona GRANTs (idempotentes, sem IF necessário — GRANT
-- pode ser repetido com segurança). As policies existentes continuam
-- valendo: RLS segue restringindo linhas (ex.: só bumps ativos).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. Vitrine pública: visitante deslogado (role anon) precisa ler o catálogo.
--    Cobre: Home, /produtos, /categoria, /busca, PDP e banners da home.
-- ----------------------------------------------------------------------------
GRANT SELECT ON public.products TO anon;
GRANT SELECT ON public.categories TO anon;
GRANT SELECT ON public.product_images TO anon;
GRANT SELECT ON public.product_variants TO anon;
GRANT SELECT ON public.collections TO anon;
GRANT SELECT ON public.collection_products TO anon;
GRANT SELECT ON public.banners TO anon;

-- ----------------------------------------------------------------------------
-- 2. Order bumps: leitura pública (só linhas ativas, pela policy) + gestão
--    autenticada (a policy "Admins can manage ..." restringe ao admin via
--    is_admin(); o GRANT apenas permite chegar até o RLS).
-- ----------------------------------------------------------------------------
GRANT SELECT ON public.order_bumps TO anon, authenticated;
GRANT SELECT ON public.order_bump_products TO anon, authenticated;
GRANT INSERT, UPDATE, DELETE ON public.order_bumps TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.order_bump_products TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Recarrega o cache do PostgREST para os GRANTs valerem de imediato.
-- ----------------------------------------------------------------------------
NOTIFY pgrst, 'reload schema';
