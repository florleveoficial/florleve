ALTER TABLE public.reviews
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS title TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'pending',
  ADD COLUMN IF NOT EXISTS featured BOOLEAN NOT NULL DEFAULT false;

UPDATE public.reviews
SET status = CASE WHEN active THEN 'approved' ELSE 'pending' END
WHERE status = 'pending';

ALTER TABLE public.reviews
  DROP CONSTRAINT IF EXISTS reviews_status_check;

ALTER TABLE public.reviews
  ADD CONSTRAINT reviews_status_check CHECK (status IN ('pending', 'approved', 'rejected'));

CREATE INDEX IF NOT EXISTS reviews_product_status_created_at
  ON public.reviews(product_id, status, created_at DESC);

DROP POLICY IF EXISTS "Reviews are viewable by everyone" ON public.reviews;
DROP POLICY IF EXISTS "Reviews are manageable by authenticated users" ON public.reviews;
DROP POLICY IF EXISTS "Users can view own product reviews" ON public.reviews;
DROP POLICY IF EXISTS "Published product reviews are viewable by everyone" ON public.reviews;
DROP POLICY IF EXISTS "Customers can submit pending product reviews" ON public.reviews;
DROP POLICY IF EXISTS "Admins can manage product reviews" ON public.reviews;

CREATE POLICY "Published product reviews are viewable by everyone"
  ON public.reviews FOR SELECT
  USING (status = 'approved' AND active = true);

CREATE POLICY "Customers can submit pending product reviews"
  ON public.reviews FOR INSERT TO anon, authenticated
  WITH CHECK (status = 'pending' AND active = false AND verified = false AND featured = false);

CREATE POLICY "Admins can manage product reviews"
  ON public.reviews FOR ALL TO authenticated
  USING ((SELECT email FROM auth.users WHERE id = auth.uid()) = 'florleveoficial@gmail.com')
  WITH CHECK ((SELECT email FROM auth.users WHERE id = auth.uid()) = 'florleveoficial@gmail.com');

INSERT INTO storage.buckets (id, name, public)
VALUES ('review-images', 'review-images', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Review images are publicly readable" ON storage.objects;
DROP POLICY IF EXISTS "Anyone can upload review images" ON storage.objects;

CREATE POLICY "Review images are publicly readable"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'review-images');

CREATE POLICY "Anyone can upload review images"
  ON storage.objects FOR INSERT TO anon, authenticated
  WITH CHECK (bucket_id = 'review-images');
