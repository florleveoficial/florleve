-- Keep the existing singleton settings row and make the public/admin access explicit.
CREATE TABLE IF NOT EXISTS public.settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  logo TEXT,
  favicon TEXT,
  store_name TEXT DEFAULT 'Flor Leve',
  whatsapp TEXT,
  email TEXT,
  instagram TEXT,
  tiktok TEXT,
  facebook TEXT,
  about_text TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.settings
  ADD COLUMN IF NOT EXISTS logo TEXT,
  ADD COLUMN IF NOT EXISTS favicon TEXT,
  ADD COLUMN IF NOT EXISTS store_name TEXT DEFAULT 'Flor Leve',
  ADD COLUMN IF NOT EXISTS whatsapp TEXT,
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS instagram TEXT,
  ADD COLUMN IF NOT EXISTS tiktok TEXT,
  ADD COLUMN IF NOT EXISTS facebook TEXT,
  ADD COLUMN IF NOT EXISTS about_text TEXT,
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

INSERT INTO public.settings (id) VALUES (1) ON CONFLICT (id) DO NOTHING;

GRANT SELECT ON public.settings TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.settings TO authenticated;
GRANT ALL ON public.settings TO service_role;

ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Settings are viewable by everyone" ON public.settings;
DROP POLICY IF EXISTS "Settings are manageable by authenticated users" ON public.settings;
DROP POLICY IF EXISTS "Settings insertable by the admin" ON public.settings;
DROP POLICY IF EXISTS "Settings updatable by the admin" ON public.settings;
DROP POLICY IF EXISTS "Settings deletable by the admin" ON public.settings;

CREATE POLICY "Settings are viewable by everyone"
  ON public.settings FOR SELECT
  USING (true);

CREATE POLICY "Settings insertable by the admin"
  ON public.settings FOR INSERT TO authenticated
  WITH CHECK ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');

CREATE POLICY "Settings updatable by the admin"
  ON public.settings FOR UPDATE TO authenticated
  USING ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com')
  WITH CHECK ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');

CREATE POLICY "Settings deletable by the admin"
  ON public.settings FOR DELETE TO authenticated
  USING ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');
