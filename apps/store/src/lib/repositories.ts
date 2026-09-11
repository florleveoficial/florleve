import { createCategoryScope, getScopedPublicCategories, getScopedWorkerCategories, type CategoryScope } from "./category-scope";
// Repositories da vitrine com fallback controlado (ETAPAS 3-4).
//
// Regra (FASE 3):
// - flag OFF -> Supabase direto (comportamento atual, zero mudança);
// - flag ON  -> tenta Cloudflare; em falha CONTROLADA (timeout, 4xx/5xx,
//   envelope inválido, env ausente) usa Supabase e registra em dev.
// - NUNCA dual-write; somente leitura. Sem fallback inseguro.

import type { Category, Product } from "@florleve/shared/lib/catalog";
import { supabase } from "@florleve/shared/integrations/supabase/client";
import {
  getProductsByCategorySlugPaginated,
  getProductsByIds,
  getProductBySlug,
  getPublicProductsPaginated,
  getRelatedProducts,
  searchCatalogProductsPaginated,
  type PaginatedProducts,
} from "@florleve/shared/lib/catalog-db";
import {
  USE_CLOUDFLARE_CATEGORIES,
  USE_CLOUDFLARE_PRODUCTS,
  USE_CLOUDFLARE_REVIEWS,
  USE_R2_STORAGE,
  logDataSource,
} from "./feature-flags";
import { mapWorkerCategory, mapWorkerProduct, mapWorkerReview } from "./mappers";
import {
  fetchWorkerProduct,
  fetchWorkerProducts,
  fetchWorkerReviews,
} from "./worker-api";
import {
  getProductReviews as getSupabaseReviews,
  type ProductReview,
  type ReviewSort,
} from "./product-reviews";

/**
 * Categorias públicas (FASE A). Mesma assinatura/retorno de
 * getPublicCategories — troca direta nos call sites.
 */
export async function getCategories(scope: CategoryScope = createCategoryScope()): Promise<Category[]> {
  if (!USE_CLOUDFLARE_CATEGORIES) {
    return getScopedPublicCategories(scope);
  }
  try {
    const res = await getScopedWorkerCategories(scope);
    if (!res || res.ok !== true || !Array.isArray(res.data)) {
      throw new Error("Resposta inválida do Worker");
    }
    logDataSource("cloudflare", "categories");
    const mapped = res.data.map(mapWorkerCategory);
    return await withCategoryImages(mapped, scope);
  } catch (error) {
    logDataSource("supabase-fallback", "categories");
    console.error("[categories] Cloudflare falhou, usando Supabase:", error);
    return getScopedPublicCategories(scope);
  }
}

/**
 * Imagens de categoria (ETAPA 12/16): com USE_R2_STORAGE=false, o D1 contém
 * URLs do CDN futuro (sem DNS) — substitui pelas URLs atuais do Supabase.
 * Com R2 ligado, mantém as URLs do Worker.
 */
async function withCategoryImages(categories: Category[], scope: CategoryScope): Promise<Category[]> {
  if (USE_R2_STORAGE) return categories;
  let supabase: Category[];
  try {
    supabase = await getScopedPublicCategories(scope);
  } catch {
    return categories;
  }
  const bySlug = new Map(supabase.map((c) => [c.slug, c.image ?? null] as const));
  return categories.map((c) => ({ ...c, image: bySlug.get(c.slug) ?? c.image ?? null }));
}

/**
 * Avaliações de um produto (FASE B). Mesma assinatura/retorno de
 * getProductReviews(productId, sort?, limit?) — troca direta nos call sites.
 * Ordenação idêntica à original (recentes/antigas/maior/menor/fotos).
 */
export async function getReviews(
  productId: string,
  sort: ReviewSort = "recent",
  limit = 100,
): Promise<ProductReview[]> {
  if (!USE_CLOUDFLARE_REVIEWS) {
    return getSupabaseReviews(productId, sort, limit);
  }
  try {
    const list = await fetchAllWorkerReviews(productId, limit);
    logDataSource("cloudflare", "reviews");
    const mapped = list.map((row) => mapWorkerReview(row, productId));
    const withImages = await withReviewImages(productId, mapped);
    return sortReviews(withImages, sort);
  } catch (error) {
    logDataSource("supabase-fallback", "reviews");
    console.error("[reviews] Cloudflare falhou, usando Supabase:", error);
    return getSupabaseReviews(productId, sort, limit);
  }
}

async function fetchAllWorkerReviews(
  productId: string,
  limit: number,
): Promise<import("./worker-api").WorkerReview[]> {
  const pageSize = Math.max(1, Math.min(50, limit));
  const first = await fetchWorkerReviews(productId, 1, pageSize);
  if (!first || first.ok !== true || !Array.isArray(first.data)) {
    throw new Error("Resposta inválida do Worker");
  }
  const total = typeof first.total === "number" ? first.total : first.data.length;
  const out = [...first.data];
  let page = 2;
  while (out.length < Math.min(limit, total) && page <= 20) {
    const next = await fetchWorkerReviews(productId, page, pageSize);
    if (!next || next.ok !== true || !Array.isArray(next.data) || next.data.length === 0) break;
    out.push(...next.data);
    page += 1;
  }
  return out.slice(0, limit);
}

/**
 * Fotos das reviews (ETAPA 12/16): com USE_R2_STORAGE=false, o D1 pode conter
 * URLs do CDN futuro — substitui pelas fotos atuais do Supabase (por id).
 */
async function withReviewImages(
  productId: string,
  reviews: ProductReview[],
): Promise<ProductReview[]> {
  if (USE_R2_STORAGE) return reviews;
  let supabase: ProductReview[];
  try {
    supabase = await getSupabaseReviews(productId, "recent", 100);
  } catch {
    return reviews;
  }
  const byId = new Map(supabase.map((r) => [r.id, r]));
  return reviews.map((r) => {
    const current = byId.get(r.id);
    return current ? {
      ...r,
      photos: current.photos,
      verified: current.verified,
      likes: current.likes,
      source: current.source,
    } : r;
  });
}

function sortReviews(reviews: ProductReview[], sort: ReviewSort): ProductReview[] {
  const list = [...reviews];
  if (sort === "oldest") {
    return list.sort(
      (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
    );
  }
  if (sort === "highest") {
    return list.sort(
      (a, b) =>
        b.rating - a.rating || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }
  if (sort === "lowest") {
    return list.sort(
      (a, b) =>
        a.rating - b.rating || new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }
  if (sort === "photos") {
    return list.sort(
      (a, b) =>
        b.photos.length - a.photos.length ||
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }
  return list.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

type CategorySlugMap = Map<string, string>;

async function categorySlugById(scope: CategoryScope): Promise<CategorySlugMap> {
  const [supabase, worker] = await Promise.all([
    getScopedPublicCategories(scope).catch(() => [] as Category[]),
    USE_CLOUDFLARE_CATEGORIES
      ? getScopedWorkerCategories(scope)
          .then((r) => (r.ok === true && Array.isArray(r.data) ? r.data : []))
          .catch(() => [])
      : Promise.resolve([] as { id: string; slug: string }[]),
  ]);
  const map: CategorySlugMap = new Map();
  for (const c of supabase as { id?: string; slug: string }[]) {
    if (c.id) map.set(c.id, c.slug);
  }
  for (const c of worker) {
    if (c.id && !map.has(c.id)) map.set(c.id, c.slug);
  }
  return map;
}

/**
 * Imagens com R2 OFF (ETAPA 12/16): o D1 contém URLs do CDN futuro (sem
 * DNS) — substitui por image/gallery/descriptionImages atuais do Supabase
 * (1 query em lote por ids). Com R2 ligado, mantém as URLs do Worker.
 */
async function withProductImages(products: Product[], fullGallery = false): Promise<Product[]> {
  if (USE_R2_STORAGE || products.length === 0) return products;
  let supabase: Product[];
  try {
    supabase = fullGallery
      ? (await Promise.all(products.map((p) => getProductBySlug(p.slug))))
          .filter((p): p is Product => p !== null)
      : await getProductsByIds(products.map((p) => p.id));
  } catch {
    return products;
  }
  const byId = new Map(supabase.map((p) => [p.id, p]));
  return products.map((p) => {
    const s = byId.get(p.id);
    if (!s) return p;
    const variants = p.variants
      ? {
          ...p.variants,
          variants: p.variants.variants.map((v) => ({
            ...v,
            imageUrl:
              v.imageUrl && v.imageUrl.includes("cdn.florleve.com.br") ? null : v.imageUrl,
          })),
        }
      : p.variants;
    return {
      ...p,
      image: s.image ?? null,
      galleryImages: s.galleryImages ?? [],
      descriptionImages: s.descriptionImages ?? [],
      galleryCount: s.galleryCount,
      ...(variants ? { variants } : {}),
    };
  });
}

/**
 * Lista paginada do catálogo (/produtos). Mesma forma de PaginatedProducts.
 */
export async function getProductsPaginated(
  page = 1,
  pageSize = 24,
  scope: CategoryScope = createCategoryScope(),
): Promise<PaginatedProducts> {
  if (!USE_CLOUDFLARE_PRODUCTS) {
    return getPublicProductsPaginated(page, pageSize);
  }
  try {
    const res = await fetchWorkerProducts(page, pageSize);
    if (!res || res.ok !== true || !Array.isArray(res.data)) {
      throw new Error("Resposta inválida do Worker");
    }
    logDataSource("cloudflare", "products");
    const slugs = await categorySlugById(scope);
    const mapped = res.data.map((row) =>
      mapWorkerProduct(row, slugs.get(String(row["category_id"] ?? "")) ?? "geral"),
    );
    return {
      products: await withProductImages(mapped),
      count: typeof res.total === "number" ? res.total : mapped.length,
    };
  } catch (error) {
    logDataSource("supabase-fallback", "products");
    console.error("[products] Cloudflare falhou, usando Supabase:", error);
    return getPublicProductsPaginated(page, pageSize);
  }
}

/**
 * Lista paginada por categoria real (/categoria/$slug).
 * Pseudo-categorias (mais-vendidos/novidades/ofertas) continuam no Supabase
 * (queries pequenas com flags, fora do escopo desta fase).
 */
export async function getProductsByCategory(
  slug: string,
  page = 1,
  pageSize = 24,
  scope: CategoryScope = createCategoryScope(),
): Promise<PaginatedProducts> {
  if (!USE_CLOUDFLARE_PRODUCTS) {
    return getProductsByCategorySlugPaginated(slug, page, pageSize);
  }
  try {
    const list = await fetchWorkerCategoryPage(slug, page, pageSize, scope);
    logDataSource("cloudflare", "products-category");
    return list;
  } catch (error) {
    logDataSource("supabase-fallback", "products-category");
    console.error("[products-category] Cloudflare falhou, usando Supabase:", error);
    return getProductsByCategorySlugPaginated(slug, page, pageSize);
  }
}

async function fetchWorkerCategoryPage(
  slug: string,
  page: number,
  pageSize: number,
  scope: CategoryScope,
): Promise<PaginatedProducts> {
  const res = await fetchWorkerProducts(page, pageSize, slug);
  if (!res || res.ok !== true || !Array.isArray(res.data)) {
    throw new Error("Resposta inválida do Worker");
  }
  const slugs = await categorySlugById(scope);
  const mapped = res.data.map((row) =>
    mapWorkerProduct(row, slugs.get(String(row["category_id"] ?? "")) ?? slug),
  );
  return {
    products: await withProductImages(mapped),
    count: typeof res.total === "number" ? res.total : mapped.length,
  };
}

/**
 * Busca textual (/busca). Mesma forma de PaginatedProducts.
 */
export async function searchProducts(
  term: string,
  page = 1,
  pageSize = 24,
  scope: CategoryScope = createCategoryScope(),
): Promise<PaginatedProducts> {
  if (!USE_CLOUDFLARE_PRODUCTS) {
    return searchCatalogProductsPaginated(term, page, pageSize);
  }
  try {
    const res = await fetchWorkerSearch(term, page, pageSize, scope);
    logDataSource("cloudflare", "products-search");
    return res;
  } catch (error) {
    logDataSource("supabase-fallback", "products-search");
    console.error("[products-search] Cloudflare falhou, usando Supabase:", error);
    return searchCatalogProductsPaginated(term, page, pageSize);
  }
}

async function fetchWorkerSearch(
  term: string,
  page: number,
  pageSize: number,
  scope: CategoryScope,
): Promise<PaginatedProducts> {
  const res = await fetchWorkerProducts(page, pageSize, undefined, term);
  if (!res || res.ok !== true || !Array.isArray(res.data)) {
    throw new Error("Resposta inválida do Worker");
  }
  const slugs = await categorySlugById(scope);
  const mapped = res.data.map((row) =>
    mapWorkerProduct(row, slugs.get(String(row["category_id"] ?? "")) ?? "geral"),
  );
  return {
    products: await withProductImages(mapped),
    count: typeof res.total === "number" ? res.total : mapped.length,
  };
}

/**
 * Detalhe do produto (/produto/$slug). Retorna null se inexistente
 * (o loader converte em notFound, igual ao original).
 */
export async function getProductDetail(slug: string, scope: CategoryScope = createCategoryScope()): Promise<Product | null> {
  if (!USE_CLOUDFLARE_PRODUCTS) {
    return getProductBySlug(slug);
  }
  try {
    const res = await fetchWorkerProduct(slug);
    if (!res || res.ok !== true || !res.data || typeof res.data !== "object") {
      throw new Error("Resposta inválida do Worker");
    }
    logDataSource("cloudflare", "product-detail");
    const slugs = await categorySlugById(scope);
    const row = res.data;
    const mapped = mapWorkerProduct(
      row,
      slugs.get(String(row["category_id"] ?? "")) ?? "geral",
    );
    const [withImages] = await withProductImages([mapped], true);
    return withImages ?? mapped;
  } catch (error) {
    logDataSource("supabase-fallback", "product-detail");
    console.error("[product-detail] Cloudflare falhou, usando Supabase:", error);
    return getProductBySlug(slug);
  }
}

/**
 * Relacionados da PDP (mesma categoria, exceto o atual, até `limit`).
 * Usa slug da categoria (o loader já o possui em product.category).
 */
export async function getRelated(
  categorySlug: string,
  currentProductId: string,
  limit = 8,
  scope: CategoryScope = createCategoryScope(),
): Promise<Product[]> {
  if (!USE_CLOUDFLARE_PRODUCTS) {
    return getRelatedBySlugSupabase(categorySlug, currentProductId, limit);
  }
  try {
    const page = await getProductsByCategory(categorySlug, 1, limit + 1, scope);
    logDataSource("cloudflare", "products-related");
    return page.products.filter((p) => p.id !== currentProductId).slice(0, limit);
  } catch (error) {
    logDataSource("supabase-fallback", "products-related");
    console.error("[products-related] Cloudflare falhou, usando Supabase:", error);
    return getRelatedBySlugSupabase(categorySlug, currentProductId, limit);
  }
}

async function getRelatedBySlugSupabase(
  categorySlug: string,
  currentProductId: string,
  limit: number,
): Promise<Product[]> {
  // getRelatedProducts original espera categoryId: mesma busca que a PDP faz hoje.
  let categoryId = "";
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data } = await (supabase as any)
      .from("categories")
      .select("id")
      .eq("slug", categorySlug)
      .maybeSingle();
    categoryId = (data as { id?: string } | null)?.id ?? "";
  } catch {
    categoryId = "";
  }
  return getRelatedProducts(categoryId, currentProductId, limit);
}
