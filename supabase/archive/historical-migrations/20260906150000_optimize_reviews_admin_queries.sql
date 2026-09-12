-- Optimize admin reviews queries
-- Created for: reviews admin page performance fix (statement timeout 57014)

-- Index for admin reviews listing: ORDER BY created_at DESC with optional status filter
-- The existing reviews_product_status_created_at index is (product_id, status, created_at DESC)
-- which doesn't help the general admin listing query.
CREATE INDEX IF NOT EXISTS idx_reviews_created_at_desc
  ON public.reviews (created_at DESC)
  WHERE product_id IS NOT NULL;

-- Index for batch loading primary product images
-- Supports: SELECT ... WHERE product_id IN (...) ORDER BY is_primary DESC, sort_order
CREATE INDEX IF NOT EXISTS idx_product_images_product_primary_sort
  ON public.product_images (product_id, is_primary DESC, sort_order);

-- Index for product listing in admin dropdown (filtered by name)
CREATE INDEX IF NOT EXISTS idx_products_name_asc
  ON public.products (name ASC);
