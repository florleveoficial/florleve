CREATE TABLE IF NOT EXISTS public.store_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name TEXT NOT NULL CHECK (char_length(trim(customer_name)) BETWEEN 2 AND 60),
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment TEXT NOT NULL CHECK (char_length(trim(comment)) BETWEEN 10 AND 600),
  email TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  featured BOOLEAN NOT NULL DEFAULT false,
  source TEXT NOT NULL DEFAULT 'customer' CHECK (source IN ('customer', 'admin', 'demo')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.store_reviews TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.store_reviews TO authenticated;
GRANT ALL ON public.store_reviews TO service_role;

ALTER TABLE public.store_reviews ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Published store reviews are viewable by everyone" ON public.store_reviews;
CREATE POLICY "Published store reviews are viewable by everyone"
  ON public.store_reviews FOR SELECT
  USING (status = 'approved');

DROP POLICY IF EXISTS "Store reviews are manageable by the admin" ON public.store_reviews;
CREATE POLICY "Store reviews are manageable by the admin"
  ON public.store_reviews FOR SELECT TO authenticated
  USING ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Customers can submit pending store reviews" ON public.store_reviews;
CREATE POLICY "Customers can submit pending store reviews"
  ON public.store_reviews FOR INSERT TO anon, authenticated
  WITH CHECK (status = 'pending' AND featured = false AND source = 'customer');

DROP POLICY IF EXISTS "Admin can update store reviews" ON public.store_reviews;
CREATE POLICY "Admin can update store reviews"
  ON public.store_reviews FOR UPDATE TO authenticated
  USING ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com')
  WITH CHECK ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');

DROP POLICY IF EXISTS "Admin can delete store reviews" ON public.store_reviews;
CREATE POLICY "Admin can delete store reviews"
  ON public.store_reviews FOR DELETE TO authenticated
  USING ((select auth.jwt() ->> 'email') = 'florleveoficial@gmail.com');

CREATE OR REPLACE FUNCTION public.set_store_review_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS store_reviews_set_updated_at ON public.store_reviews;
CREATE TRIGGER store_reviews_set_updated_at
BEFORE UPDATE ON public.store_reviews
FOR EACH ROW EXECUTE FUNCTION public.set_store_review_updated_at();
