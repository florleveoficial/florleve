import { supabase } from "../integrations/supabase/client";
import { resolveProductImageUrl } from "./catalog-db";
import { logUnknownError } from "./utils";

type LoosableResult = {
  data: unknown;
  error: unknown;
  count?: number | null;
};

type LooseBuilder = PromiseLike<LoosableResult> & {
  select: (columns?: string, opts?: { count?: string; head?: boolean }) => LooseBuilder;
  eq: (column: string, value: unknown) => LooseBuilder;
  in: (column: string, values: unknown[]) => LooseBuilder;
  or: (filter: string) => LooseBuilder;
  order: (column: string, options?: { ascending?: boolean }) => LooseBuilder;
  range: (from: number, to: number) => LooseBuilder;
  limit: (count: number) => LooseBuilder;
  maybeSingle: () => LooseBuilder;
  single: () => LooseBuilder;
  insert: (values: unknown) => LooseBuilder;
  update: (values: unknown) => LooseBuilder;
  delete: () => LooseBuilder;
};

type SupabaseClientLike = {
  from: (table: string) => LooseBuilder;
};
const db = supabase as unknown as SupabaseClientLike;

type ReviewRow = {
  id: string;
  product_id: string | null;
  customer_name: string | null;
  rating: number;
  comment: string | null;
  title?: string | null;
  email?: string | null;
  status?: string | null;
  active: boolean;
  verified?: boolean;
  featured?: boolean;
  photos?: string[] | null;
  likes: number;
  created_at: string;
  source?: string | null;
  is_imported?: boolean | null;
  source_created_at?: string | null;
  product?: {
    name: string | null;
    slug?: string | null;
    product_images?: Array<{
      storage_path: string;
      is_primary: boolean;
      sort_order: number;
    }>;
  } | null;
};

function asArray<T>(data: unknown): T[] {
  if (!Array.isArray(data)) return [];
  return data as T[];
}

function toNumber(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export type AdminReview = {
  id: string;
  productId: string | null;
  productName: string;
  productImage: string;
  customerName: string;
  rating: number;
  comment: string;
  title: string;
  email: string;
  photos: string[];
  status: string;
  verified: boolean;
  featured: boolean;
  active: boolean;
  likes: number;
  createdAt: string;
  source: string;
  isImported: boolean;
  sourceCreatedAt: string | null;
};

export type AdminReviewPage = {
  reviews: AdminReview[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export async function getAdminReviewsPage(
  page: number,
  pageSize: number,
  filters?: {
    status?: string;
    source?: string;
    productId?: string;
    search?: string;
  },
): Promise<AdminReviewPage> {
  try {
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    // Query 1: paginated reviews with product name only (NO product_images join)
    let query = db
      .from("reviews")
      .select(
        "id, product_id, customer_name, email, rating, title, comment, photos, status, verified, featured, active, likes, created_at, source, is_imported, source_created_at, product:products(name)",
        { count: "exact" },
      )
      .order("created_at", { ascending: false });

    if (filters?.status && filters.status !== "all") {
      query = query.eq("status", filters.status);
    }
    if (filters?.source && filters.source !== "all") {
      query = query.eq("source", filters.source);
    }
    if (filters?.productId && filters.productId !== "all") {
      query = query.eq("product_id", filters.productId);
    }
    if (filters?.search) {
      const term = `%${filters.search}%`;
      query = query.or(
        `customer_name.ilike.${term},email.ilike.${term},comment.ilike.${term}`,
      );
    }

    query = query.range(from, to);

    const result = await query;

    if (result.error) {
      logUnknownError("reviews-admin-page", result.error);
      return { reviews: [], total: 0, page, pageSize, totalPages: 0 };
    }

    const total = typeof result.count === "number" ? result.count : 0;
    const rows = asArray<ReviewRow>(result.data);

    // Collect unique product IDs for batch image load
    const productIds = [
      ...new Set(rows.map((r) => r.product_id).filter((id): id is string => Boolean(id))),
    ];

    // Query 2: batch load primary images for products in this page
    const imageMap = await getPrimaryImagesByProductIds(productIds);

    const reviews = rows.map((row) => ({
      id: row.id,
      productId: row.product_id,
      productName: row.product?.name ?? "Produto removido",
      productImage: row.product_id ? (imageMap.get(row.product_id) ?? "") : "",
      customerName: row.customer_name ?? "Anônimo",
      rating: Math.round(toNumber(row.rating)),
      comment: row.comment ?? "",
      title: row.title ?? "",
      email: row.email ?? "",
      photos: Array.isArray(row.photos) ? row.photos : [],
      status: row.status ?? (row.active ? "approved" : "pending"),
      verified: row.verified === true,
      featured: row.featured === true,
      active: row.active,
      likes: toNumber(row.likes),
      createdAt: row.created_at,
      source: typeof row.source === "string" && row.source ? row.source : "customer",
      isImported: row.is_imported === true,
      sourceCreatedAt: typeof row.source_created_at === "string" ? row.source_created_at : null,
    }));

    return {
      reviews,
      total,
      page,
      pageSize,
      totalPages: Math.ceil(total / pageSize),
    };
  } catch (error) {
    logUnknownError("reviews-admin-page", error);
    return { reviews: [], total: 0, page, pageSize, totalPages: 0 };
  }
}

/**
 * Batch-load primary product images for a set of product IDs.
 * Returns a Map<productId, imageUrl>.
 * Uses a single query with .in() — no N+1.
 */
async function getPrimaryImagesByProductIds(
  productIds: string[],
): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  if (!productIds.length) return map;

  for (let i = 0; i < productIds.length; i += 100) {
    const batch = productIds.slice(i, i + 100);
    const result = await db
      .from("product_images")
      .select("product_id, storage_path, is_primary, sort_order")
      .in("product_id", batch);

    if (result.error) continue;

    const rows = asArray<{
      product_id: string;
      storage_path: string;
      is_primary: boolean;
      sort_order: number;
    }>(result.data);

    // Group by product_id, pick best image per product
    const byProduct = new Map<string, Array<{ storage_path: string; is_primary: boolean; sort_order: number }>>();
    for (const row of rows) {
      const existing = byProduct.get(row.product_id);
      if (existing) existing.push(row);
      else byProduct.set(row.product_id, [row]);
    }

    for (const [productId, images] of byProduct) {
      if (!map.has(productId)) {
        map.set(productId, resolvePrimaryImage(images));
      }
    }
  }

  return map;
}

function resolvePrimaryImage(
  images: Array<{ storage_path: string; is_primary: boolean; sort_order: number }>,
): string {
  const sorted = [...images].sort(
    (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order,
  );
  return sorted[0] ? resolveProductImageUrl(sorted[0].storage_path) : "";
}

export async function getAdminReviews(): Promise<AdminReview[]> {
  const page = await getAdminReviewsPage(1, 1000);
  return page.reviews;
}

export async function setReviewVisibility(reviewId: string, active: boolean): Promise<void> {
  const result = await db
    .from("reviews")
    .update({ active, status: active ? "approved" : "rejected" })
    .eq("id", reviewId);
  if (result.error) {
    logUnknownError("reviews-admin-set-visibility", result.error);
    throw new Error("Não foi possível atualizar a avaliação.");
  }
}

export async function setReviewStatus(
  reviewId: string,
  status: "approved" | "rejected",
  productId?: string | null,
) {
  const result = await db
    .from("reviews")
    .update({ status, active: status === "approved" })
    .eq("id", reviewId);
  if (result.error) {
    logUnknownError("reviews-admin-set-status", result.error);
    throw new Error("Não foi possível atualizar o status da avaliação.");
  }
  if (productId) void updateProductReviewStats(productId);
}

export async function toggleReviewFeatured(reviewId: string, featured: boolean): Promise<void> {
  const result = await db.from("reviews").update({ featured }).eq("id", reviewId);
  if (result.error) throw new Error("Não foi possível destacar a avaliação.");
}

async function productIdsForReviews(ids: string[]): Promise<string[]> {
  const found = new Set<string>();
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    const result = await db.from("reviews").select("product_id").in("id", batch);
    if (result.error) continue;
    for (const row of asArray<{ product_id: string | null }>(result.data)) {
      if (row.product_id) found.add(row.product_id);
    }
  }
  return [...found];
}

async function refreshStatsForProducts(productIds: string[]): Promise<void> {
  await Promise.all(productIds.map((productId) => updateProductReviewStats(productId)));
}

// Aprova/rejeita em massa com UMA query (sem request por review). Afeta
// somente status/active — source/is_imported/verified nunca mudam aqui.
// Estatísticas recalculadas uma única vez por produto afetado.
export async function bulkUpdateReviewStatus(
  ids: string[],
  status: "approved" | "rejected",
): Promise<void> {
  const uniqueIds = [...new Set(ids.filter(Boolean))];
  if (!uniqueIds.length) return;
  const productIds = await productIdsForReviews(uniqueIds);
  for (let i = 0; i < uniqueIds.length; i += 100) {
    const result = await db
      .from("reviews")
      .update({ status, active: status === "approved" })
      .in("id", uniqueIds.slice(i, i + 100));
    if (result.error) {
      logUnknownError("reviews-admin-bulk-status", result.error);
      throw new Error("Não foi possível atualizar as avaliações selecionadas.");
    }
  }
  await refreshStatsForProducts(productIds);
}

// Exclui em massa em lotes de 100. Remove do Storage somente imagens do nosso
// bucket; confirmação é responsabilidade da UI (nunca exclui sozinha).
export async function bulkDeleteReviews(ids: string[]): Promise<number> {
  const uniqueIds = [...new Set(ids.filter(Boolean))];
  if (!uniqueIds.length) return 0;
  const productIds = await productIdsForReviews(uniqueIds);
  const photoPaths: string[] = [];
  for (let i = 0; i < uniqueIds.length; i += 100) {
    const batch = uniqueIds.slice(i, i + 100);
    const existing = await db.from("reviews").select("photos").in("id", batch);
    if (!existing.error) {
      for (const row of asArray<{ photos?: unknown }>(existing.data)) {
        if (!Array.isArray(row.photos)) continue;
        for (const photo of row.photos) {
          const path = getReviewPhotoPath(photo);
          if (path) photoPaths.push(path);
        }
      }
    }
    const result = await db.from("reviews").delete().in("id", batch);
    if (result.error) {
      logUnknownError("reviews-admin-bulk-delete", result.error);
      throw new Error("Não foi possível excluir as avaliações selecionadas.");
    }
  }
  if (photoPaths.length) {
    const storageResult = await supabase.storage.from("review-images").remove(photoPaths);
    if (storageResult.error) logUnknownError("reviews-images-delete", storageResult.error);
  }
  await refreshStatsForProducts(productIds);
  return uniqueIds.length;
}

export type AdminReviewChanges = {
  customer_name?: string;
  rating?: number;
  comment?: string;
  photos?: string[];
  status?: "pending" | "approved" | "rejected";
  source_created_at?: string | null;
  created_at?: string | null;
};

// Atualização administrativa com allowlist explícita. Qualquer campo fora da
// lista (id, product_id, source, source_review_id, source_product_id,
// is_imported, verified, dedup_hash...) é ignorado e nunca chega
// ao banco — review importada jamais vira review real por edição.
export async function updateAdminReview(
  reviewId: string,
  changes: AdminReviewChanges,
  productId?: string | null,
): Promise<void> {
  type ReviewPatch = {
    customer_name?: string;
    rating?: number;
    comment?: string;
    photos?: string[];
    status?: string;
    active?: boolean;
    source_created_at?: string | null;
    created_at?: string;
  };
  const patch: ReviewPatch = {};
  if (typeof changes.customer_name === "string" && changes.customer_name.trim()) {
    patch.customer_name = changes.customer_name.trim().slice(0, 120);
  }
  if (Number.isInteger(changes.rating)) {
    patch.rating = Math.max(1, Math.min(5, Number(changes.rating)));
  }
  if (typeof changes.comment === "string") {
    patch.comment = changes.comment.trim().slice(0, 2000);
  }
  if (Array.isArray(changes.photos)) {
    patch.photos = changes.photos
      .filter((photo): photo is string => typeof photo === "string" && Boolean(photo.trim()))
      .map((photo) => photo.trim())
      .slice(0, 5);
  }
  if (
    changes.status === "pending" ||
    changes.status === "approved" ||
    changes.status === "rejected"
  ) {
    patch.status = changes.status;
    patch.active = changes.status === "approved";
  }
  if (changes.source_created_at !== undefined) {
    if (changes.source_created_at === null) {
      patch.source_created_at = null;
    } else {
      const time = new Date(changes.source_created_at).getTime();
      if (!Number.isFinite(time)) throw new Error("Data inválida.");
      patch.source_created_at = new Date(time).toISOString();
    }
  }
  // created_at (data exibida de avaliações de clientes) é NOT NULL no banco:
  // string vazia/nula significa "não alterar".
  if (
    changes.created_at !== undefined &&
    changes.created_at !== null &&
    changes.created_at !== ""
  ) {
    const time = new Date(changes.created_at).getTime();
    if (!Number.isFinite(time)) throw new Error("Data inválida.");
    patch.created_at = new Date(time).toISOString();
  }
  if (!Object.keys(patch).length) throw new Error("Nenhuma alteração válida para salvar.");
  const result = await db.from("reviews").update(patch).eq("id", reviewId);
  if (result.error) {
    logUnknownError("reviews-admin-update", result.error);
    throw new Error("Não foi possível salvar as alterações.");
  }
  if (productId) void updateProductReviewStats(productId);
}

// Remove do Storage somente caminhos do nosso bucket (nunca URLs externas).
export async function deleteReviewImages(paths: string[]): Promise<void> {
  const relative = paths
    .map((path) => getReviewPhotoPath(path))
    .filter((path): path is string => Boolean(path));
  if (!relative.length) return;
  const storageResult = await supabase.storage.from("review-images").remove(relative);
  if (storageResult.error) logUnknownError("reviews-images-delete", storageResult.error);
}

export async function deleteReview(reviewId: string, productId?: string | null): Promise<void> {
  const existing = await db.from("reviews").select("photos").eq("id", reviewId).maybeSingle();
  const result = await db.from("reviews").delete().eq("id", reviewId);
  if (result.error) {
    logUnknownError("reviews-admin-delete", result.error);
    throw new Error("Não foi possível excluir a avaliação.");
  }
  if (productId) void updateProductReviewStats(productId);
  const photos =
    existing.data && typeof existing.data === "object" && "photos" in existing.data
      ? (existing.data as { photos?: unknown }).photos
      : [];
  const paths = Array.isArray(photos)
    ? photos
        .map((photo) => getReviewPhotoPath(photo))
        .filter((path): path is string => Boolean(path))
    : [];
  if (paths.length) {
    const storageResult = await supabase.storage.from("review-images").remove(paths);
    if (storageResult.error) logUnknownError("reviews-images-delete", storageResult.error);
  }
}

export async function getPendingReviewsCount(): Promise<number> {
  try {
    const result = await db
      .from("reviews")
      .select("id", { count: "exact", head: true })
      .eq("status", "pending");
    if (result.error) return 0;
    return typeof result.count === "number" ? result.count : 0;
  } catch (error) {
    logUnknownError("reviews-pending-count", error);
    return 0;
  }
}

function mapAdminReview(row: ReviewRow): AdminReview {
  return {
    id: row.id,
    productId: row.product_id,
    productName: row.product?.name ?? "Produto removido",
    productImage: getProductImage(row.product?.product_images),
    customerName: row.customer_name ?? "Anônimo",
    rating: Math.round(toNumber(row.rating)),
    comment: row.comment ?? "",
    title: row.title ?? "",
    email: row.email ?? "",
    photos: Array.isArray(row.photos) ? row.photos : [],
    status: row.status ?? "approved",
    verified: row.verified === true,
    featured: row.featured === true,
    active: true,
    likes: toNumber(row.likes),
    createdAt: row.created_at,
    source: typeof row.source === "string" && row.source ? row.source : "customer",
    isImported: row.is_imported === true,
    sourceCreatedAt: null,
  };
}

export type PublishedReviewsResult = {
  reviews: AdminReview[];
  total: number;
  totalPages: number;
};

export type PublishedReviewsSummary = {
  total: number;
  average: number;
};

const REVIEWS_PUBLIC_SELECT =
  "id, product_id, customer_name, rating, comment, active, likes, created_at, product:products(name, slug, product_images(storage_path, is_primary, sort_order))";

export async function getPublishedReviewsPage(
  page: number,
  pageSize: number,
): Promise<PublishedReviewsResult> {
  try {
    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;

    const runPageQuery = (start: number, end: number) =>
      db
        .from("reviews")
        .select(REVIEWS_PUBLIC_SELECT, { count: "exact" })
        .eq("active", true)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(start, end);

    const result = await runPageQuery(from, to);

    // PostgREST responde 416 (PGRST103) quando o offset ultrapassa o fim dos dados.
    // Nesse caso recuperamos o total e entregamos a última página válida para que o
    // loader redirecione, em vez de renderizar uma lista vazia.
    if (result.error) {
      const err = result.error as { code?: string; message?: string };
      const isRangeError =
        err.code === "PGRST103" ||
        /range not satisfiable/i.test(err.message ?? "");
      if (isRangeError) {
        const countResult = await db
          .from("reviews")
          .select("id", { count: "exact" })
          .eq("active", true);
        const total = typeof countResult.count === "number" ? countResult.count : 0;
        const totalPages = Math.max(1, Math.ceil(total / pageSize));
        const lastFrom = (totalPages - 1) * pageSize;
        const lastTo = lastFrom + pageSize - 1;
        const lastResult = await runPageQuery(lastFrom, lastTo);
        if (!lastResult.error && totalPages > 0) {
          return {
            reviews: asArray<ReviewRow>(lastResult.data).map(mapAdminReview),
            total,
            totalPages,
          };
        }
      }
      logUnknownError("reviews-public-page-load", result.error);
      return { reviews: [], total: 0, totalPages: 0 };
    }

    const total = typeof result.count === "number" ? result.count : 0;
    return {
      reviews: asArray<ReviewRow>(result.data).map(mapAdminReview),
      total,
      totalPages: Math.ceil(total / pageSize),
    };
  } catch (error) {
    logUnknownError("reviews-public-page-load", error);
    return { reviews: [], total: 0, totalPages: 0 };
  }
}

export async function getPublishedReviewsSummary(): Promise<PublishedReviewsSummary> {
  try {
    const result = await db.from("reviews").select("rating").eq("active", true);
    if (result.error) return { total: 0, average: 0 };
    const rows = asArray<{ rating: number }>(result.data);
    const total = rows.length;
    const average = total
      ? rows.reduce((s, r) => s + toNumber(r.rating), 0) / total
      : 0;
    return { total, average };
  } catch (error) {
    logUnknownError("reviews-public-summary-load", error);
    return { total: 0, average: 0 };
  }
}

export async function getPublishedReviews(limit = 120): Promise<AdminReview[]> {
  try {
    const result = await db
      .from("reviews")
      .select(
        "id, product_id, customer_name, rating, comment, active, likes, created_at, product:products(name, slug, product_images(storage_path, is_primary, sort_order))",
      )
      .eq("active", true)
      .order("created_at", { ascending: false })
      .limit(limit);

    if (result.error) {
      logUnknownError("reviews-public-load", result.error);
      return [];
    }

    return asArray<ReviewRow>(result.data).map(mapAdminReview);
  } catch (error) {
    logUnknownError("reviews-public-load", error);
    return [];
  }
}

export type AdminProductOption = {
  id: string;
  name: string;
  image: string;
  active: boolean;
};

export async function getAdminProductOptions(): Promise<AdminProductOption[]> {
  const result = await db
    .from("products")
    .select("id, name, status")
    .order("name", { ascending: true });
  if (result.error) {
    logUnknownError("reviews-admin-products-load", result.error);
    return [];
  }
  return asArray<{
    id: string;
    name: string;
    status: string;
  }>(result.data).map((product) => ({
    id: product.id,
    name: product.name,
    image: "",
    active: product.status === "active",
  }));
}

function getProductImage(
  images:
    Array<{ storage_path: string; is_primary: boolean; sort_order: number }> | null | undefined,
) {
  const image = [...(images ?? [])].sort(
    (a, b) => Number(b.is_primary) - Number(a.is_primary) || a.sort_order - b.sort_order,
  )[0];
  return image ? resolveProductImageUrl(image.storage_path) : "";
}

export type ReviewInput = {
  productId: string;
  customerName: string;
  rating: number;
  comment: string;
  active?: boolean;
};

export async function createReview(input: ReviewInput): Promise<void> {
  const result = await db.from("reviews").insert({
    product_id: input.productId,
    customer_name: input.customerName,
    rating: Math.max(1, Math.min(5, Math.round(input.rating))),
    comment: input.comment,
    active: input.active ?? false,
  });
  if (result.error) {
    logUnknownError("reviews-create", result.error);
    throw new Error("Não foi possível salvar a avaliação.");
  }
  void updateProductReviewStats(input.productId);
}

export async function updateProductReviewStats(productId: string): Promise<void> {
  try {
    const result = await db
      .from("reviews")
      .select("rating, active, status")
      .eq("product_id", productId);
    if (result.error) return;
    const rows = asArray<{ rating: number; active: boolean; status?: string }>(result.data).filter(
      (r) => r.active && (r.status === "approved" || !r.status),
    );
    // Sem aprovadas: volta ao estado de produto novo (nunca deixa média velha).
    const stats =
      rows.length === 0
        ? { rating: 5.0, reviews: 0 }
        : {
            rating: Number(
              (rows.reduce((s, r) => s + toNumber(r.rating), 0) / rows.length).toFixed(1),
            ),
            reviews: rows.length,
          };
    const productResult = await db.from("products").update(stats).eq("id", productId);
    if (productResult.error) logUnknownError("reviews-product-stats", productResult.error);
  } catch (error) {
    logUnknownError("reviews-product-stats", error);
  }
}

function getReviewPhotoPath(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  // Remove do Storage somente caminhos do nosso bucket. URLs externas
  // (ex.: CDN do marketplace em avaliações importadas) não são tocadas.
  const marker = "/storage/v1/object/public/review-images/";
  const index = value.indexOf(marker);
  if (index < 0) return null;
  return decodeURIComponent(value.slice(index + marker.length)) || null;
}
