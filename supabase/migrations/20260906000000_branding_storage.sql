-- Branding da loja (logo/favicon do Admin): arquivo real no Storage + URL
-- pública estável em settings.logo/settings.favicon (sem base64 no banco).
-- Somente o admin escreve; leitura pública (favicon de loja pública não
-- pode depender de sessão autenticada).

INSERT INTO storage.buckets (id, name, public)
VALUES ('branding', 'branding', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Branding images are publicly readable" ON storage.objects;
DROP POLICY IF EXISTS "Admins can upload branding images" ON storage.objects;
DROP POLICY IF EXISTS "Admins can update branding images" ON storage.objects;
DROP POLICY IF EXISTS "Admins can delete branding images" ON storage.objects;

CREATE POLICY "Branding images are publicly readable"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'branding');

CREATE POLICY "Admins can upload branding images"
  ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'branding'
    AND (select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com'
  );

CREATE POLICY "Admins can update branding images"
  ON storage.objects FOR UPDATE TO authenticated
  USING (
    bucket_id = 'branding'
    AND (select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com'
  )
  WITH CHECK (bucket_id = 'branding');

CREATE POLICY "Admins can delete branding images"
  ON storage.objects FOR DELETE TO authenticated
  USING (
    bucket_id = 'branding'
    AND (select email from auth.users where id = auth.uid()) = 'florleveoficial@gmail.com'
  );
