-- ============================================================================
-- FASE 2: Infraestrutura para migração de imagens base64 → Storage
-- ============================================================================

-- ── FASE 1: Inventário (executar no SQL Editor para ver resultados) ──────
-- Execute estas queries manualmente no SQL Editor para obter estatísticas:
--
-- SELECT count(*) AS total FROM public.product_images;
--
-- SELECT count(*) AS base64_count
-- FROM public.product_images
-- WHERE storage_path LIKE 'data:image/%';
--
-- SELECT count(*) AS storage_count
-- FROM public.product_images
-- WHERE storage_path NOT LIKE 'data:image/%'
--   AND storage_path NOT LIKE 'http%'
--   AND storage_path NOT LIKE '/%';
--
-- SELECT count(*) AS http_count
-- FROM public.product_images
-- WHERE storage_path LIKE 'http%';
--
-- SELECT
--   pg_size_pretty(sum(octet_length(storage_path))) AS total_size,
--   pg_size_pretty(max(octet_length(storage_path))) AS largest,
--   pg_size_pretty(avg(octet_length(storage_path)))::numeric(10,0) AS average
-- FROM public.product_images
-- WHERE storage_path LIKE 'data:image/%';
--
-- SELECT
--   CASE
--     WHEN storage_path LIKE 'data:image/jpeg%' THEN 'image/jpeg'
--     WHEN storage_path LIKE 'data:image/png%' THEN 'image/png'
--     WHEN storage_path LIKE 'data:image/webp%' THEN 'image/webp'
--     WHEN storage_path LIKE 'data:image/gif%' THEN 'image/gif'
--     ELSE 'other'
--   END AS mime_type,
--   count(*) AS qty
-- FROM public.product_images
-- WHERE storage_path LIKE 'data:image/%'
-- GROUP BY 1
-- ORDER BY 2 DESC;

-- ── FASE 15: Tabela de backup ────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS public.product_images_legacy_backup (
  image_id UUID PRIMARY KEY REFERENCES public.product_images(id) ON DELETE CASCADE,
  original_storage_path TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  migrated_at TIMESTAMPTZ
);

-- Proteger backup de acesso público
ALTER TABLE public.product_images_legacy_backup ENABLE ROW LEVEL SECURITY;

-- Sem policies = sem acesso via PostgREST (somente service_role)
-- Isso garante que o frontend NUNCA leia esta tabela

-- ── FASE 3: Bucket product-images ────────────────────────────────────────
-- Criar bucket via Supabase Dashboard:
--   Storage → Buckets → New bucket
--   Name: product-images
--   Public: ON (leitura pública)
--   File size limit: 5 MB
--   Allowed MIME types: image/jpeg, image/png, image/webp, image/gif
--
-- OU via SQL (se suportado):
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'product-images',
  'product-images',
  true,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- ── FASE 4: Storage Policies ─────────────────────────────────────────────

-- Leitura pública: qualquer pessoa pode ler objetos do bucket product-images
CREATE POLICY "Public read for product images"
ON storage.objects
FOR SELECT
USING (bucket_id = 'product-images');

-- Escrita: somente admin autenticado pode fazer upload
CREATE POLICY "Admin insert product images"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'product-images'
  AND public.is_admin()
);

-- Update: somente admin
CREATE POLICY "Admin update product images"
ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'product-images'
  AND public.is_admin()
)
WITH CHECK (
  bucket_id = 'product-images'
  AND public.is_admin()
);

-- Delete: somente admin
CREATE POLICY "Admin delete product images"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'product-images'
  AND public.is_admin()
);
