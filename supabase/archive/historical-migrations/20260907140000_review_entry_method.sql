-- ============================================================================
-- Importação de avaliações por texto: suporte em public.reviews
-- (projeto principal — fonte oficial de avaliações DE PRODUTO).
-- Aplica-se EXCLUSIVAMENTE em: florleveoficial.public.reviews
--
-- 1) entry_method: COMO a avaliação entrou (NULL = origem incerta em
--    registros históricos; sem backfill inventado).
-- 2) UNIQUE de dedup_hash parcial -> total: ON CONFLICT (dedup_hash) não
--    infere índice parcial (erro 42P10). UNIQUE total aceita múltiplos
--    NULL, preservando históricos sem hash.
--    PRÉ-REQUISITO (esperado: 0 linhas; se houver, reportar antes):
--      SELECT dedup_hash, COUNT(*) FROM public.reviews
--      WHERE dedup_hash IS NOT NULL GROUP BY dedup_hash HAVING COUNT(*) > 1;
-- Nenhum dado é alterado, apagado ou migrado. RLS inalterada.
-- ============================================================================

ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS entry_method TEXT;

DO $$ BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'reviews_entry_method_allowed'
  ) THEN
    ALTER TABLE public.reviews
      ADD CONSTRAINT reviews_entry_method_allowed CHECK (
        entry_method IS NULL
        OR entry_method IN ('customer_form', 'admin_text_import', 'marketplace_import')
      );
  END IF;
END $$;

DROP INDEX IF EXISTS public.reviews_dedup_hash_unique;

CREATE UNIQUE INDEX IF NOT EXISTS reviews_dedup_hash_unique
  ON public.reviews (dedup_hash);

NOTIFY pgrst, 'reload schema';
