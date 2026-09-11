import { assertDescriptionImagePaths } from './description-images';
import { assertCategoryImagePath } from './category-images';
import { supabase } from "../integrations/supabase/client";
import type { Database } from "../integrations/supabase/types";
import type { Category, Product, ProductVariant } from "./catalog";
import { loadProductVariants } from "./product-variants-db";
import { assertPersistableImageUrl, logUnknownError } from "./utils";

const PRODUCT_IMAGES_BUCKET =
  (import.meta.env["VITE_PRODUCT_IMAGES_BUCKET"] as string | undefined) ||
  (import.meta.env["PRODUCT_IMAGES_BUCKET"] as string | undefined) ||
  "product-images";

/**
 * Converte o valor salvo em product_images.storage_path em uma URL utilizável
 * pela tag <img>.
 *
 * - data:*        -> já é o conteúdo da imagem (base64) — usado como está.
 * - http(s)://    -> URL externa completa — usada como está.
 * - blob:         -> URL temporária do navegador (não deve ser persistida).
 *                    Não pode ser recuperada depois da sessão — retorna vazia
 *                    para não renderizar imagem quebrada.
 * - caminho puro  -> apenas convertido para URL pública se existir bucket
 *                    configurado (VITE_PRODUCT_IMAGES_BUCKET). Sem bucket,
 *                    não há storage para consultar.
 */
export function resolveProductImageUrl(value: string | null | undefined): string {
  if (!value) return "";
  const trimmed = value.trim();
  if (!trimmed) return "";

  if (trimmed.startsWith("data:")) {
    return trimmed;
  }

  if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
    return trimmed;
  }

  if (trimmed.startsWith("/")) {
    return trimmed;
  }

  if (trimmed.startsWith("blob:")) {
    return "";
  }

  if (PRODUCT_IMAGES_BUCKET) {
    try {
      return supabase.storage.from(PRODUCT_IMAGES_BUCKET).getPublicUrl(trimmed).data.publicUrl;
    } catch (error) {
      return trimmed;
    }
  }

  return "";
}

export function resolveVariantProductImage(
  product: Product,
  variant: ProductVariant | null | undefined,
): string {
  return (
    resolveProductImageUrl(variant?.imageUrl) ||
    resolveProductImageUrl(product.image) ||
    product.galleryImages?.find(Boolean) ||
    ""
  );
}

export type ProductRow = {
  id: string;
  name: string;
  slug: string;
  sku: string | null;
  short_description: string | null;
  description: string | null;
  description_images: unknown;
  price: number;
  compare_at_price: number | null;
  cost_price: number | null;
  rating: number;
  reviews: number;
  category_id: string | null;
  stock: number | null;
  low_stock_threshold: number | null;
  track_inventory: boolean | null;
  allow_backorder: boolean;
  status: string;
  is_featured: boolean | null;
  is_offer: boolean | null;
  is_new: boolean | null;
  is_best_seller: boolean | null;
  has_variants: boolean | null;
  checkout_url: string | null;
  is_available: boolean | null;
  sold_count: number | null;
  free_shipping: boolean | null;
  video_url: string | null;
  installments: number | null;
  seo_title: string | null;
  seo_description: string | null;
  created_at: string;
  updated_at: string;
  categories?: {
    id: string;
    name: string;
    slug: string;
    image_path: string | null;
    active: boolean;
  } | null;
  product_images?: Array<{
    id: string;
    storage_path: string;
    is_primary: boolean;
    sort_order: number;
  }>;
};

function toPublicProduct(row: ProductRow): Product {
  const categorySlug = row.categories?.slug ?? "geral";
  const sortedImages = [...(row.product_images ?? [])]
    .slice()
    .sort((a, b) => a.sort_order - b.sort_order)
    .map((img) => img.storage_path)
    .map(resolveProductImageUrl)
    .filter((path): path is string => Boolean(path));
  const primaryImage =
    resolveProductImageUrl(row.product_images?.find((img) => img.is_primary)?.storage_path) ||
    sortedImages[0] ||
    null;
  const galleryImages = sortedImages.length ? sortedImages : primaryImage ? [primaryImage] : [];

  const product: Product = {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: categorySlug,
    sku: row.sku,
    image: primaryImage,
    galleryImages,
    price: Number(row.price ?? 0),
    rating: Number(row.rating ?? 5),
    reviews: Number(row.reviews ?? 0),
    bestSeller: !!row.is_best_seller,
    novelty: !!row.is_new,
    featured: !!row.is_featured,
    hasVariants: !!row.has_variants,
    isAvailable: row.is_available ?? true,
    soldCount: row.sold_count ?? 0,
    shortDescription: row.short_description ?? "",
    description: row.description ?? "",
    seoTitle: row.seo_title ?? null,
    seoDescription: row.seo_description ?? null,
    descriptionImages: (Array.isArray(row.description_images)
      ? row.description_images
          .filter((item): item is string => typeof item === "string")
          .map(resolveProductImageUrl)
          .filter(Boolean)
      : []
    ).slice(0, 4),
    details: [],
    howToUse: "",
    galleryCount: Math.max(1, (row.product_images ?? []).length || 1),
    oldPrice: row.compare_at_price != null ? Number(row.compare_at_price) : null,
  };

  return product;
}

function toPublicCategory(row: {
  id?: string;
  name: string;
  slug: string;
  description: string | null;
  image_path: string | null;
  active: boolean;
}): Category {
  const category: Category = {
    slug: row.slug,
    name: row.name,
    description: row.description ?? "",
    image: resolveProductImageUrl(row.image_path) || null,
  };

  return category;
}

const PRODUCT_COLUMNS =
  "id, name, slug, sku, short_description, price, compare_at_price, rating, reviews, is_featured, is_offer, is_new, is_best_seller, has_variants, checkout_url, is_available, sold_count, free_shipping, status, created_at, updated_at, categories!category_id(id, name, slug, image_path, active)";

const ADMIN_PRODUCT_COLUMNS =
  "id, name, slug, sku, short_description, price, compare_at_price, cost_price, category_id, stock, low_stock_threshold, status, rating, reviews, is_featured, is_offer, is_new, is_best_seller, has_variants, checkout_url, is_available, sold_count, free_shipping, created_at, updated_at, categories!category_id(name, slug)";

type ProductImageRecord = {
  id: string;
  storage_path: string;
  is_primary: boolean;
  sort_order: number;
};

const imageCache = new Map<string, { expires: number; data: ProductImageRecord[] }>();
const IMAGE_CACHE_TTL = 60_000;

function invalidateProductImageCache(productId?: string) {
  if (!productId) {
    imageCache.clear();
    return;
  }
  imageCache.delete(`${productId}::p`);
  imageCache.delete(`${productId}::f`);
}

async function fetchProductImages(
  productId: string,
  primaryOnly = false,
): Promise<ProductImageRecord[]> {
  const key = `${productId}::${primaryOnly ? "p" : "f"}`;
  const cached = imageCache.get(key);
  if (cached && cached.expires > Date.now()) return cached.data;

  try {
    let query = supabase
      .from("product_images")
      .select("id, storage_path, is_primary, sort_order")
      .eq("product_id", productId)
      .order("is_primary", { ascending: false })
      .order("sort_order", { ascending: true });

    if (primaryOnly) query = query.limit(1);

    const { data, error } = await query;

    if (error) {
      return [];
    }

    const rows = (data ?? []) as ProductImageRecord[];
    imageCache.set(key, { expires: Date.now() + IMAGE_CACHE_TTL, data: rows });
    return rows;
  } catch {
    return [];
  }
}

async function withPublicProductImages(rows: ProductRow[]): Promise<Product[]> {
  if (rows.length === 0) return [];

  try {
    return await withPublicPrimaryProductImage(rows);
  } catch {
    // Fallback: the previous full-gallery path remains available so the UI does
    // not break if metadata lookup fails for any reason.
    const productIds = rows.map((r) => r.id);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: allImages } = await (supabase as any)
      .from("product_images")
      .select("product_id, storage_path, is_primary, sort_order")
      .in("product_id", productIds)
      .order("is_primary", { ascending: false })
      .order("sort_order", { ascending: true });

    const byProduct = new Map<string, ProductImageRecord[]>();
    for (const img of (allImages ?? []) as Array<{
      product_id: string;
      storage_path: string;
      is_primary: boolean;
      sort_order: number;
    }>) {
      const list = byProduct.get(img.product_id) ?? [];
      list.push({ id: "", storage_path: img.storage_path, is_primary: img.is_primary, sort_order: img.sort_order });
      byProduct.set(img.product_id, list);
    }

    return rows.map((row) => ({ ...row, product_images: byProduct.get(row.id) ?? [] })).map(toPublicProduct);
  }
}

/**
 * Query A: fetch only metadata for all product_images of the rows being listed.
 * Query B: fetch storage_path only for the selected image IDs.
 *
 * This avoids moving large `storage_path` blobs for products whose card only needs
 * one image. It preserves the current rule: prefer is_primary, otherwise lowest
 * sort_order; if no images exist, keep previous fallback behavior.
 */
export async function withPublicPrimaryProductImage(rows: ProductRow[]): Promise<Product[]> {
  if (rows.length === 0) return [];

  const productIds = rows.map((r) => r.id);

  // Query A: metadata only; do not request storage_path here.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { data: imageMetadata, error: metadataError } = await (supabase as any)
    .from("product_images")
    .select("id, product_id, is_primary, sort_order")
    .in("product_id", productIds)
    .order("is_primary", { ascending: false })
    .order("sort_order", { ascending: true });

  if (metadataError) throw metadataError;

  const metadataByProduct = new Map<string, Array<{ id: string; product_id: string; is_primary: boolean; sort_order: number }>>();
  for (const img of (imageMetadata ?? []) as Array<{
    id: string;
    product_id: string;
    is_primary: boolean;
    sort_order: number;
  }>) {
    const current = metadataByProduct.get(img.product_id) ?? [];
    current.push(img);
    metadataByProduct.set(img.product_id, current);
  }

  const selectedImageIds = new Map<string, string>();
  for (const productId of productIds) {
    const list = metadataByProduct.get(productId) ?? [];
    if (!list.length) continue;
    const chosen =
      list.find((img) => img.is_primary) ??
      [...list].sort((a, b) => a.sort_order - b.sort_order)[0] ??
      null;
    if (chosen) selectedImageIds.set(productId, chosen.id);
  }

  const selectedIds = Array.from(selectedImageIds.values());
  const storageById = new Map<string, string>();

  if (selectedIds.length > 0) {
    // Query B: fetch storage_path only for the selected IDs.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: selectedStorage, error: storageError } = await (supabase as any)
      .from("product_images")
      .select("id, product_id, storage_path")
      .in("id", selectedIds);

    if (storageError) throw storageError;

    for (const img of (selectedStorage ?? []) as Array<{
      id: string;
      product_id: string;
      storage_path: string;
    }>) {
      storageById.set(img.id, img.storage_path);
    }
  }

  return rows.map((row) => {
    const selectedId = selectedImageIds.get(row.id);
    const selectedStoragePath = selectedId ? storageById.get(selectedId) ?? null : null;
    const list = selectedStoragePath
      ? [
          {
            id: selectedId!,
            storage_path: selectedStoragePath,
            is_primary: !!(metadataByProduct.get(row.id) ?? []).find((img) => img.id === selectedId && img.is_primary),
            sort_order: (metadataByProduct.get(row.id) ?? []).find((img) => img.id === selectedId)?.sort_order ?? 0,
          },
        ]
      : [];

    return toPublicProduct({ ...row, product_images: list });
  });
}

export async function getPublicCategories(): Promise<Category[]> {
  try {
    const { data, error } = await supabase
      .from("categories")
      .select("id, name, slug, description, image_path, active")
      .eq("active", true)
      .order("sort_order", { ascending: true });

    if (error) {
      return [];
    }

    return (data ?? []).map(toPublicCategory);
  } catch (error) {
    return [];
  }
}

export type PaginatedProducts = { products: Product[]; count: number };

const DEFAULT_PAGE_SIZE = 24;

export async function getPublicProductsPaginated(
  page = 1,
  pageSize = DEFAULT_PAGE_SIZE,
): Promise<PaginatedProducts> {
  try {
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    const { data, error, count } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS, { count: "exact" })
      .eq("status", "active")
      .order("created_at", { ascending: false })
      .range(from, to);

    if (error) return { products: [], count: 0 };
    const products = await withPublicProductImages((data ?? []) as ProductRow[]);
    return { products, count: count ?? 0 };
  } catch {
    return { products: [], count: 0 };
  }
}

export async function getProductsByCategorySlugPaginated(
  slug: string,
  page = 1,
  pageSize = DEFAULT_PAGE_SIZE,
): Promise<PaginatedProducts> {
  try {
    const { data: category, error: categoryError } = await supabase
      .from("categories")
      .select("id")
      .eq("slug", slug)
      .eq("active", true)
      .maybeSingle();

    if (categoryError || !category) return { products: [], count: 0 };

    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    const { data, error, count } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS, { count: "exact" })
      .eq("status", "active")
      .eq("category_id", category.id)
      .order("created_at", { ascending: false })
      .range(from, to);

    if (error) return { products: [], count: 0 };
    const products = await withPublicProductImages((data ?? []) as ProductRow[]);
    return { products, count: count ?? 0 };
  } catch {
    return { products: [], count: 0 };
  }
}

export async function searchCatalogProductsPaginated(
  term: string,
  page = 1,
  pageSize = DEFAULT_PAGE_SIZE,
): Promise<PaginatedProducts> {
  if (!term.trim()) return { products: [], count: 0 };
  try {
    const pattern = `%${term.trim()}%`;
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    const { data, error, count } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS, { count: "exact" })
      .eq("status", "active")
      .or(`name.ilike.${pattern},sku.ilike.${pattern},short_description.ilike.${pattern}`)
      .order("created_at", { ascending: false })
      .range(from, to);

    if (error) return { products: [], count: 0 };
    const products = await withPublicProductImages((data ?? []) as ProductRow[]);
    return { products, count: count ?? 0 };
  } catch {
    return { products: [], count: 0 };
  }
}

export async function getPublicProducts(): Promise<Product[]> {
  try {
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .eq("status", "active")
      .order("created_at", { ascending: false });

    if (error) {
      return [];
    }

    return await withPublicProductImages((data ?? []) as ProductRow[]);
  } catch (error) {
    return [];
  }
}

const PRODUCT_COUNT_CACHE_TTL_MS = 60_000;
let publicProductsCountCache: { value: number; expiresAt: number } | null = null;

export async function getPublicProductsCount(): Promise<number> {
  const now = Date.now();
  const cached = publicProductsCountCache;
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }

  try {
    const { count, error } = await supabase
      .from("products")
      .select("id", { count: "exact", head: true })
      .eq("status", "active");

    const nextCount = error ? cached?.value ?? 0 : count ?? 0;
    publicProductsCountCache = { value: nextCount, expiresAt: Date.now() + PRODUCT_COUNT_CACHE_TTL_MS };
    return nextCount;
  } catch {
    const fallbackCount = cached?.value ?? 0;
    publicProductsCountCache = { value: fallbackCount, expiresAt: Date.now() + PRODUCT_COUNT_CACHE_TTL_MS };
    return fallbackCount;
  }
}

export async function getBestSellersRows(limit = 8): Promise<ProductRow[]> {
  try {
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .eq("status", "active")
      .eq("is_best_seller", true)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      return [];
    }

    return (data ?? []) as ProductRow[];
  } catch {
    return [];
  }
}

export async function getNoveltiesRows(limit = 4): Promise<ProductRow[]> {
  try {
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .eq("status", "active")
      .eq("is_new", true)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      return [];
    }

    return (data ?? []) as ProductRow[];
  } catch {
    return [];
  }
}

export async function getOffersRows(limit = 4): Promise<ProductRow[]> {
  try {
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .eq("status", "active")
      .eq("is_offer", true)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      return [];
    }

    return (data ?? []) as ProductRow[];
  } catch {
    return [];
  }
}

export async function getFeaturedProductsRows(limit = 8): Promise<ProductRow[]> {
  try {
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .eq("status", "active")
      .eq("is_featured", true)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      return [];
    }

    return (data ?? []) as ProductRow[];
  } catch {
    return [];
  }
}

export async function getBestSellers(limit = 8): Promise<Product[]> {
  try {
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .eq("status", "active")
      .eq("is_best_seller", true)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      return [];
    }

    return await withPublicProductImages((data ?? []) as ProductRow[]);
  } catch (error) {
    return [];
  }
}

export async function getNovelties(limit = 4): Promise<Product[]> {
  try {
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .eq("status", "active")
      .eq("is_new", true)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      return [];
    }

    return await withPublicProductImages((data ?? []) as ProductRow[]);
  } catch (error) {
    return [];
  }
}

export async function getOffers(limit = 4): Promise<Product[]> {
  try {
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .eq("status", "active")
      .eq("is_offer", true)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      return [];
    }

    return await withPublicProductImages((data ?? []) as ProductRow[]);
  } catch (error) {
    return [];
  }
}

export async function getFeaturedProducts(limit = 8): Promise<Product[]> {
  try {
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .eq("status", "active")
      .eq("is_featured", true)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) {
      return [];
    }

    return await withPublicProductImages((data ?? []) as ProductRow[]);
  } catch (error) {
    return [];
  }
}

export async function getProductBySlug(slug: string): Promise<Product | null> {
  try {
    const { data, error } = await supabase
      .from("products")
      .select(
        "id, name, slug, sku, short_description, description, description_images, price, compare_at_price, category_id, stock, low_stock_threshold, track_inventory, allow_backorder, status, rating, reviews, is_featured, is_offer, is_new, is_best_seller, has_variants, checkout_url, is_available, sold_count, free_shipping, video_url, installments, seo_title, seo_description, created_at, updated_at, categories!category_id(id, name, slug, image_path, active)",
      )
      .eq("slug", slug)
      .eq("status", "active")
      .maybeSingle();

    if (error) {
      return null;
    }

    // Keep the full PDP gallery separate from the product JSON aggregation:
    // embedding large image payloads can time out an otherwise valid product.
    const images = data ? await fetchProductImages(data.id) : [];
    const product = data ? toPublicProduct({ ...data, product_images: images } as ProductRow) : null;

    if (product && data?.has_variants) {
      product.variants = await loadProductVariants(data.id);
    }

    return product;
  } catch (error) {
    return null;
  }
}

export async function getProductsByIds(ids: string[]): Promise<Product[]> {
  if (ids.length === 0) return [];
  try {
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .in("id", ids)
      .eq("status", "active");

    if (error) return [];
    return await withPublicProductImages((data ?? []) as ProductRow[]);
  } catch {
    return [];
  }
}

export async function getProductsBySlugs(slugs: string[]): Promise<Product[]> {
  if (slugs.length === 0) return [];
  try {
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .in("slug", slugs)
      .eq("status", "active");

    if (error) return [];
    return await withPublicProductImages((data ?? []) as ProductRow[]);
  } catch {
    return [];
  }
}

export async function getRelatedProducts(
  categoryId: string,
  currentProductId: string,
  limit = 8,
): Promise<Product[]> {
  try {
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .eq("status", "active")
      .eq("category_id", categoryId)
      .neq("id", currentProductId)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (error) return [];
    return await withPublicProductImages((data ?? []) as ProductRow[]);
  } catch {
    return [];
  }
}

/**
 * Recommended products for the cart ("Você também pode gostar").
 *
 * Prioridade:
 *  1. produtos ativos nas categorias da sacola (best-sellers primeiro);
 *  2. best-sellers gerais como fallback;
 *  3. destaque (featured) e novidades como último recurso.
 *
 * NUNCA inclui os produtos já presentes na sacola (excludeSlugs) e nunca
 * produtos inativos. Cada camada só é consultada se a anterior não preencheu
 * o limite, evitando chamadas desnecessárias ao Supabase.
 */
export async function getRecommendedProducts(
  categorySlugs: string[],
  excludeSlugs: string[],
  limit = 8,
): Promise<Product[]> {
  const excluded = [...new Set(excludeSlugs)];
  const result: Product[] = [];

  const collect = async (pool: Product[]): Promise<void> => {
    const seen = new Set(result.map((p) => p.slug));
    for (const product of pool) {
      if (result.length >= limit) return;
      if (excluded.includes(product.slug) || seen.has(product.slug)) continue;
      if (product.isAvailable === false) continue;
      result.push(product);
    }
  };

  const categories = [...new Set(categorySlugs.filter(Boolean))];

  if (categories.length) {
    try {
      const { data: categoryRows, error: categoryError } = await supabase
        .from("categories")
        .select("id")
        .in("slug", categories)
        .eq("active", true);
      const categoryIds = (categoryRows ?? []).map((row) => row.id);

      if (!categoryError && categoryIds.length) {
        let query = supabase
          .from("products")
          .select(PRODUCT_COLUMNS)
          .in("category_id", categoryIds)
          .eq("status", "active")
          .order("is_best_seller", { ascending: false, nullsFirst: false })
          .order("sold_count", { ascending: false, nullsFirst: false })
          .order("is_featured", { ascending: false, nullsFirst: false })
          .order("created_at", { ascending: false })
          .limit(limit + excluded.length);

        if (excluded.length) {
          query = query.not("slug", "in", `(${excluded.join(",")})`);
        }

        const { data, error } = await query;
        if (!error) {
          await collect(await withPublicProductImages((data ?? []) as ProductRow[]));
        }
      }
    } catch {
      // cai para os fallbacks abaixo
    }
  }

  if (result.length < limit) {
    await collect(await getBestSellers(limit * 2));
  }
  if (result.length < limit) {
    await collect(await getFeaturedProducts(limit * 2));
  }
  if (result.length < limit) {
    await collect(await getNovelties(limit * 2));
  }

  return result.slice(0, limit);
}

export async function getProductsByCategorySlug(slug: string): Promise<Product[]> {
  try {
    const { data: category, error: categoryError } = await supabase
      .from("categories")
      .select("id")
      .eq("slug", slug)
      .eq("active", true)
      .maybeSingle();

    if (categoryError) {
      return [];
    }

    if (!category) return [];

    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .eq("category_id", category.id)
      .eq("status", "active")
      .order("created_at", { ascending: false });

    if (error) {
      return [];
    }

    return await withPublicProductImages((data ?? []) as ProductRow[]);
  } catch (error) {
    return [];
  }
}

export async function searchCatalogProducts(term: string, limit = 24): Promise<Product[]> {
  const q = term.trim();
  if (!q) return [];

  try {
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .eq("status", "active")
      .or(`name.ilike.%${q}%,sku.ilike.%${q}%,description.ilike.%${q}%`)
      .limit(limit);

    if (error) {
      return [];
    }

    return await withPublicProductImages((data ?? []) as ProductRow[]);
  } catch (error) {
    return [];
  }
}

export async function getAdminProducts() {
  try {
    const { data, error } = await supabase
      .from("products")
      .select(ADMIN_PRODUCT_COLUMNS)
      .order("updated_at", { ascending: false });

    if (error) {
      return [];
    }

    const rows = (data ?? []) as ProductRow[];
    if (!rows.length) return [];

    // Uma única query em lote em vez de N requests (uma por produto).
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: allImages } = await (supabase as any)
      .from("product_images")
      .select("product_id, storage_path, is_primary, sort_order")
      .in(
        "product_id",
        rows.map((row) => row.id),
      )
      .order("is_primary", { ascending: false })
      .order("sort_order", { ascending: true });

    const byProduct = new Map<string, ProductImageRecord[]>();
    for (const img of (allImages ?? []) as Array<{
      product_id: string;
      storage_path: string;
      is_primary: boolean;
      sort_order: number;
    }>) {
      const list = byProduct.get(img.product_id) ?? [];
      list.push({
        id: "",
        storage_path: img.storage_path,
        is_primary: img.is_primary,
        sort_order: img.sort_order,
      });
      byProduct.set(img.product_id, list);
    }

    return rows.map((row) => ({ ...row, product_images: byProduct.get(row.id) ?? [] }));
  } catch (error) {
    return [];
  }
}

export async function getAdminCategories() {
  try {
    const { data, error } = await supabase
      .from("categories")
      .select("id, name, slug, description, image_path, sort_order, active, created_at, updated_at")
      .order("sort_order", { ascending: true });

    if (error) {
      return [];
    }

    return data ?? [];
  } catch (error) {
    return [];
  }
}

export async function getAdminProductImages(productId: string): Promise<ProductImageRecord[]> {
  return fetchProductImages(productId);
}

export async function getAdminProductById(productId: string) {
  try {
    const { data, error } = await supabase
      .from("products")
      .select(
        "id, name, slug, sku, short_description, description, description_images, price, compare_at_price, cost_price, category_id, stock, low_stock_threshold, track_inventory, allow_backorder, status, rating, reviews, is_featured, is_offer, is_new, is_best_seller, has_variants, checkout_url, is_available, sold_count, free_shipping, video_url, installments, seo_title, seo_description, created_at, updated_at, categories!category_id(id, name, slug, image_path, active), product_images!product_id(id, storage_path, is_primary, sort_order)",
      )
      .eq("id", productId)
      .maybeSingle();

    if (error) {
      return null;
    }

    return data ?? null;
  } catch (error) {
    return null;
  }
}

export async function createProductCategory(payload: {
  name: string;
  slug: string;
  description?: string | null;
  image_path?: string | null;
  active?: boolean;
  sort_order?: number;
}) {
  const { data, error } = await supabase
    .from("categories")
    .insert({
      name: payload.name,
      slug: payload.slug,
      description: payload.description ?? "",
      image_path: payload.image_path ? assertCategoryImagePath(payload.image_path) : null,
      active: payload.active ?? true,
      sort_order: payload.sort_order ?? 0,
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function updateProductCategory(
  categoryId: string,
  updates: Partial<{
    name: string;
    slug: string;
    description: string | null;
    image_path: string | null;
    active: boolean;
    sort_order: number;
  }>,
) {
  const normalizedUpdates = {
    ...updates,
    ...(updates.image_path !== undefined
      ? {
          image_path: updates.image_path ? assertCategoryImagePath(updates.image_path) : null,
        }
      : {}),
  };
  const { data, error } = await supabase
    .from("categories")
    .update(normalizedUpdates)
    .eq("id", categoryId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

/**
 * Normaliza o sort_order de todas as categorias para 0..n-1, sem buracos
 * nem posições duplicadas. Reutiliza a coluna public.categories.sort_order.
 */
export async function normalizeCategoriesOrder(): Promise<void> {
  const { data, error } = await supabase
    .from("categories")
    .select("id, sort_order")
    .order("sort_order", { ascending: true });

  if (error) throw error;

  const rows = data ?? [];
  for (let i = 0; i < rows.length; i++) {
    if (rows[i]!.sort_order !== i) {
      const { error: updateError } = await supabase
        .from("categories")
        .update({ sort_order: i })
        .eq("id", rows[i]!.id);
      if (updateError) throw updateError;
    }
  }
}

/**
 * Move uma categoria para a posição alvo (0-based), deslocando as demais.
 * Reorganiza toda a sequência com posições únicas e contínuas.
 */
export async function reorderCategory(categoryId: string, toIndex: number): Promise<void> {
  const { data, error } = await supabase
    .from("categories")
    .select("id, sort_order")
    .order("sort_order", { ascending: true });

  if (error) throw error;

  const ids = (data ?? []).map((row) => row.id);
  const fromIndex = ids.indexOf(categoryId);
  if (fromIndex === -1) return;

  const clamped = Math.max(0, Math.min(Math.round(toIndex), ids.length - 1));
  ids.splice(fromIndex, 1);
  ids.splice(clamped, 0, categoryId);

  for (let i = 0; i < ids.length; i++) {
    const { error: updateError } = await supabase
      .from("categories")
      .update({ sort_order: i })
      .eq("id", ids[i]!);
    if (updateError) throw updateError;
  }
}

export async function isProductSlugTaken(slug: string): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from("products")
      .select("id")
      .eq("slug", slug)
      .maybeSingle();

    if (error) {
      return false;
    }

    return !!data;
  } catch (error) {
    return false;
  }
}

export async function createProduct(payload: {
  name: string;
  slug: string;
  sku: string;
  short_description?: string | null;
  description?: string | null;
  description_images?: string[] | null;
  price: number;
  compare_at_price?: number | null;
  cost_price?: number | null;
  rating?: number;
  reviews?: number;
  sold_count?: number | null;
  category_id: string;
  stock?: number;
  low_stock_threshold?: number;
  track_inventory?: boolean;
  allow_backorder?: boolean;
  status?: string;
  is_featured?: boolean;
  is_offer?: boolean;
  is_new?: boolean;
  is_best_seller?: boolean;
  has_variants?: boolean;
  is_available?: boolean;
  installments?: number | null;
  seo_title?: string | null;
  seo_description?: string | null;
}) {
  const { data, error } = await supabase
    .from("products")
    .insert({
      name: payload.name,
      slug: payload.slug,
      sku: payload.sku,
      short_description: payload.short_description ?? "",
      description: payload.description ?? "",
      description_images: assertDescriptionImagePaths(payload.description_images ?? []),
      price: payload.price,
      compare_at_price: payload.compare_at_price ?? null,
      cost_price: payload.cost_price ?? null,
      rating: payload.rating ?? 5,
      reviews: payload.reviews ?? 0,
      sold_count: payload.sold_count ?? 0,
      category_id: payload.category_id,
      stock: payload.stock ?? 0,
      low_stock_threshold: payload.low_stock_threshold ?? 5,
      track_inventory: payload.track_inventory ?? true,
      allow_backorder: payload.allow_backorder ?? false,
      status: payload.status ?? "active",
      is_featured: payload.is_featured ?? false,
      is_offer: payload.is_offer ?? false,
      is_new: payload.is_new ?? false,
      is_best_seller: payload.is_best_seller ?? false,
      has_variants: payload.has_variants ?? false,
      is_available: payload.is_available ?? true,
      installments: payload.installments ?? null,
      seo_title: payload.seo_title ?? payload.name,
      seo_description:
        payload.seo_description ?? payload.short_description ?? payload.description ?? "",
    })
    .select()
    .single();

  if (error) {
    logUnknownError("create-product-insert", error);
    throw error;
  }
  return data;
}

const MAX_IMAGE_DIMENSION = 1800;
const IMAGE_QUALITY = 0.92;

export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = async () => {
      const raw = String(reader.result ?? "");
      if (!raw.startsWith("data:image/")) {
        resolve(raw);
        return;
      }
      try {
        resolve(await compressImageDataUrl(raw, file.type.toLowerCase()));
      } catch {
        resolve(raw);
      }
    };
    reader.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    reader.readAsDataURL(file);
  });
}

async function compressImageDataUrl(dataUrl: string, mimeType: string): Promise<string> {
  if (
    mimeType === "image/gif" ||
    mimeType === "image/svg+xml" ||
    mimeType === "image/webp" ||
    mimeType === "image/avif" ||
    dataUrl.startsWith("data:image/gif") ||
    dataUrl.includes(";base64,R0lGOD")
  ) {
    return dataUrl;
  }

  const image = await loadImage(dataUrl);
  const largestSide = Math.max(image.naturalWidth, image.naturalHeight);
  if (largestSide <= MAX_IMAGE_DIMENSION) return dataUrl;

  const scale = Math.min(
    1,
    MAX_IMAGE_DIMENSION / Math.max(image.naturalWidth, image.naturalHeight),
  );
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas não disponível.");
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0, width, height);

  if (mimeType === "image/png" && canvasHasTransparency(context, width, height)) {
    return canvas.toDataURL("image/png");
  }

  return canvas.toDataURL(mimeType === "image/png" ? "image/webp" : "image/jpeg", IMAGE_QUALITY);
}

function canvasHasTransparency(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
): boolean {
  const pixels = context.getImageData(0, 0, width, height).data;
  for (let index = 3; index < pixels.length; index += 4) {
    if (pixels[index] !== 255) return true;
  }
  return false;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Imagem inválida."));
    image.src = src;
  });
}

export async function uploadProductImageToStorage(
  productId: string,
  file: Blob,
): Promise<string> {
  if (!PRODUCT_IMAGES_BUCKET) {
    throw new Error("Armazenamento de imagens não está configurado.");
  }

  const extensions: Record<string, string> = {
    "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif",
  };
  const ext = extensions[file.type];
  if (!ext) throw new Error("Formato não suportado. Use JPG, PNG, WebP ou GIF.");
  if (!file.size || file.size > 5 * 1024 * 1024) {
    throw new Error("A imagem deve ter conteúdo e no máximo 5 MB.");
  }
  const objectId = crypto.randomUUID();
  const path = `products/${productId}/${objectId}.${ext}`;

  const { error: uploadError } = await supabase.storage
    .from(PRODUCT_IMAGES_BUCKET)
    .upload(path, file, {
      contentType: file.type,
      upsert: false,
    });

  if (uploadError) {
    throw new Error(`Falha ao enviar imagem para Storage: ${uploadError.message}`);
  }

  return path;
}

async function persistProductImageInput(productId: string, input: string | Blob): Promise<string> {
  if (typeof input !== "string") return uploadProductImageToStorage(productId, input);
  const value = input.trim();
  if (/^data:/i.test(value)) {
    const match = /^data:(image\/(?:jpeg|png|webp|gif));base64,([a-z0-9+/=\s]+)$/i.exec(value);
    if (!match) throw new Error("Imagem inválida. Selecione um arquivo JPG, PNG, WebP ou GIF.");
    let binary: string;
    try { binary = atob(match[2]!.replace(/\s/g, "")); }
    catch { throw new Error("Não foi possível decodificar a imagem selecionada."); }
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return uploadProductImageToStorage(productId, new Blob([bytes], { type: match[1]!.toLowerCase() }));
  }
  const path = assertPersistableImageUrl(value);
  if (path.length > 2048 || /^(?:data|blob):/i.test(path)) {
    throw new Error("Salve a imagem no Storage antes de cadastrar sua referência.");
  }
  return path;
}

export async function removeProductImageFromStorage(path: string): Promise<void> {
  if (!PRODUCT_IMAGES_BUCKET) return;
  if (path.startsWith("data:") || path.startsWith("http")) return;
  try {
    await supabase.storage.from(PRODUCT_IMAGES_BUCKET).remove([path]);
  } catch {
    // Best-effort cleanup
  }
}

export async function addProductImage(
  productId: string,
  storagePath: string | Blob,
  isPrimary = false,
  sortOrder = 0,
) {
  const payload: Database["public"]["Tables"]["product_images"]["Insert"] = {
    product_id: productId,
    storage_path: await persistProductImageInput(productId, storagePath),
    is_primary: isPrimary,
    sort_order: sortOrder,
  };

  const { data, error } = await supabase.from("product_images").insert(payload).select().single();

  if (error) {
    if (typeof storagePath !== "string" || /^data:/i.test(storagePath.trim())) {
      await removeProductImageFromStorage(payload.storage_path);
    }
    logUnknownError("add-product-image", error);
    throw error;
  }
  invalidateProductImageCache(productId);
  return data;
}

export async function updateProductImage(productImageId: string, storagePath: string | Blob) {
  const { data: existing, error: lookupError } = await supabase.from("product_images")
    .select("product_id").eq("id", productImageId).single();
  if (lookupError) throw lookupError;
  const path = await persistProductImageInput(existing.product_id, storagePath);
  const { data, error } = await supabase
    .from("product_images")
    .update({ storage_path: path, is_primary: true })
    .eq("id", productImageId)
    .select()
    .single();

  if (error) {
    if (typeof storagePath !== "string" || /^data:/i.test(storagePath.trim())) {
      await removeProductImageFromStorage(path);
    }
    logUnknownError("update-product-image", error);
    throw error;
  }
  invalidateProductImageCache();
  return data;
}

export async function deleteProductImage(productImageId: string) {
  const { data: img } = await supabase
    .from("product_images")
    .select("storage_path")
    .eq("id", productImageId)
    .single();

  const storagePath = img?.storage_path ?? null;

  const { error } = await supabase.from("product_images").delete().eq("id", productImageId);
  if (error) {
    logUnknownError("delete-product-image", error);
    throw error;
  }

  if (
    PRODUCT_IMAGES_BUCKET &&
    storagePath &&
    !storagePath.startsWith("data:") &&
    !storagePath.startsWith("http")
  ) {
    try {
      await supabase.storage.from(PRODUCT_IMAGES_BUCKET).remove([storagePath]);
    } catch {
      // Best-effort cleanup — DB already deleted, orphan is harmless
    }
  }

  invalidateProductImageCache();
}

export async function saveProductImageOrder(
  productId: string,
  orderedIds: string[],
  primaryId?: string,
) {
  const updates = orderedIds.map((id, index) =>
    supabase
      .from("product_images")
      .update({
        sort_order: index,
        is_primary: primaryId ? id === primaryId : index === 0,
      })
      .eq("id", id)
      .eq("product_id", productId),
  );
  const results = await Promise.all(updates);
  for (const result of results) {
    if (result.error) {
      logUnknownError("save-product-image-order", result.error);
      throw result.error;
    }
  }
  invalidateProductImageCache(productId);
}

type ProductUpdateInput = Partial<{
  name: string;
  slug: string;
  sku: string | null;
  short_description: string | null;
  description: string | null;
  description_images?: string[] | null;
  price: number;
  compare_at_price: number | null;
  cost_price: number | null;
  rating: number;
  reviews: number;
  sold_count: number;
  category_id: string | null;
  stock: number | null;
  low_stock_threshold: number | null;
  track_inventory: boolean | null;
  allow_backorder: boolean;
  status: string;
  is_featured: boolean | null;
  is_offer: boolean | null;
  is_new: boolean | null;
  is_best_seller: boolean | null;
  has_variants: boolean;
  checkout_url: string | null;
  is_available: boolean | null;
  installments: number | null;
  seo_title: string | null;
  seo_description: string | null;
}>;

export async function updateProduct(productId: string, updates: ProductUpdateInput) {
  const normalizedUpdates = {
    ...updates,
    ...(updates.description_images !== undefined
      ? {
          description_images: assertDescriptionImagePaths(updates.description_images ?? []),
        }
      : {}),
  };
  const { data, error } = await supabase
    .from("products")
    .update(normalizedUpdates)
    .eq("id", productId)
    .select()
    .single();

  if (error) {
    logUnknownError("update-product-update", error);
    throw error;
  }
  return data;
}

export async function updateProductStock(
  productId: string,
  stock: number,
  lowStockThreshold?: number | null,
) {
  return updateProduct(productId, {
    stock,
    low_stock_threshold: lowStockThreshold ?? 0,
    status: stock > 0 ? "active" : "inactive",
  });
}

export async function deleteOrDeactivateProduct(productId: string) {
  const { data: current } = await supabase
    .from("products")
    .select("status")
    .eq("id", productId)
    .single();

  if (current?.status === "active") {
    return updateProduct(productId, { status: "inactive" });
  }

  const { error } = await supabase.from("products").delete().eq("id", productId);
  if (error) throw error;
  return true;
}

/**
 * Exclui permanentemente um produto do Supabase.
 *
 * As tabelas relacionadas product_images e product_variants possuem FK
 * `ON DELETE CASCADE` apontando para products(id), então o DELETE no produto
 * remove automaticamente imagens e variantes. Nenhum storage é usado no
 * projeto (as imagens são data URLs armazenadas em product_images.storage_path;
 * não existem buckets Supabase), portanto não há arquivo físico a remover.
 */
export async function deleteProduct(productId: string): Promise<void> {
  const { error } = await supabase.from("products").delete().eq("id", productId);
  if (error) {
    logUnknownError("delete-product", error);
    throw error;
  }
}

export async function deleteOrDeactivateCategory(categoryId: string) {
  const { data: current } = await supabase
    .from("categories")
    .select("active")
    .eq("id", categoryId)
    .single();

  if (current?.active) {
    const { data, error } = await supabase
      .from("categories")
      .update({ active: false })
      .eq("id", categoryId)
      .select()
      .single();

    if (error) throw error;
    return data;
  }

  const { error } = await supabase.from("categories").delete().eq("id", categoryId);
  if (error) throw error;
  return true;
}

export async function deleteCategory(categoryId: string) {
  const { error } = await supabase.from("categories").delete().eq("id", categoryId);
  if (error) throw error;
  return true;
}
