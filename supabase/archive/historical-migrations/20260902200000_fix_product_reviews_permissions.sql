-- Keep public review submission independent from private user tables.
GRANT SELECT ON public.reviews TO anon, authenticated;
GRANT INSERT ON public.reviews TO anon, authenticated;
GRANT UPDATE, DELETE ON public.reviews TO authenticated;

DROP POLICY IF EXISTS "Admins can manage product reviews" ON public.reviews;
CREATE POLICY "Admins can manage product reviews"
  ON public.reviews FOR ALL TO authenticated
  USING (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com')
  WITH CHECK (lower(trim(auth.jwt() ->> 'email')) = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Customers can submit pending product reviews" ON public.reviews;
CREATE POLICY "Customers can submit pending product reviews"
  ON public.reviews FOR INSERT TO anon, authenticated
  WITH CHECK (
    status = 'pending'
    AND active = false
    AND verified = false
    AND featured = false
    AND customer_id IS NULL
    AND order_id IS NULL
  );

-- Limit anonymous uploads to image files under a UUID review folder.
DROP POLICY IF EXISTS "Anyone can upload review images" ON storage.objects;
CREATE POLICY "Anyone can upload review images"
  ON storage.objects FOR INSERT TO anon, authenticated
  WITH CHECK (
    bucket_id = 'review-images'
    AND lower(coalesce(metadata ->> 'mimetype', '')) LIKE 'image/%'
    AND name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|gif|webp)$'
    AND coalesce((metadata ->> 'size')::bigint, 0) <= 5242880
  );
