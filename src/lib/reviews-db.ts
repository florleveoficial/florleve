import { supabase } from "@/integrations/supabase/client";
import { resolveProductImageUrl } from "@/lib/catalog-db";
import { logUnknownError } from "@/lib/utils";

type LoosableResult = {
  data: unknown;
  error: unknown;
};

type LooseBuilder = PromiseLike<LoosableResult> & {
  select: (columns?: string) => LooseBuilder;
  eq: (column: string, value: unknown) => LooseBuilder;
  order: (column: string, options?: { ascending?: boolean }) => LooseBuilder;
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
};

export async function getAdminReviews(): Promise<AdminReview[]> {
  try {
    const result = await db
      .from("reviews")
      .select(
        "id, product_id, customer_name, email, rating, title, comment, photos, status, verified, featured, active, likes, created_at, product:products(name, product_images(storage_path, is_primary, sort_order))",
      )
      .order("created_at", { ascending: false });

    if (result.error) {
      logUnknownError("reviews-admin-load", result.error);
      return [];
    }

    return asArray<ReviewRow>(result.data).map((row) => ({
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
      status: row.status ?? (row.active ? "approved" : "pending"),
      verified: row.verified === true,
      featured: row.featured === true,
      active: row.active,
      likes: toNumber(row.likes),
      createdAt: row.created_at,
    }));
  } catch (error) {
    logUnknownError("reviews-admin-load", error);
    return [];
  }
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

export async function setReviewStatus(reviewId: string, status: "approved" | "rejected") {
  const result = await db
    .from("reviews")
    .update({ status, active: status === "approved" })
    .eq("id", reviewId);
  if (result.error) {
    logUnknownError("reviews-admin-set-status", result.error);
    throw new Error("Não foi possível atualizar o status da avaliação.");
  }
}

export async function toggleReviewFeatured(reviewId: string, featured: boolean): Promise<void> {
  const result = await db.from("reviews").update({ featured }).eq("id", reviewId);
  if (result.error) throw new Error("Não foi possível destacar a avaliação.");
}

export async function deleteReview(reviewId: string): Promise<void> {
  const existing = await db.from("reviews").select("photos").eq("id", reviewId).maybeSingle();
  const result = await db.from("reviews").delete().eq("id", reviewId);
  if (result.error) {
    logUnknownError("reviews-admin-delete", result.error);
    throw new Error("Não foi possível excluir a avaliação.");
  }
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
    const result = await db.from("reviews").select("id").eq("status", "pending");
    if (result.error) return 0;
    return asArray<{ id: string }>(result.data).length;
  } catch (error) {
    logUnknownError("reviews-pending-count", error);
    return 0;
  }
}

export async function getPublishedReviews(): Promise<AdminReview[]> {
  try {
    const result = await db
      .from("reviews")
      .select(
        "id, product_id, customer_name, rating, comment, active, likes, created_at, product:products(name, slug, product_images(storage_path, is_primary, sort_order))",
      )
      .eq("active", true)
      .order("created_at", { ascending: false });

    if (result.error) {
      logUnknownError("reviews-public-load", result.error);
      return [];
    }

    return asArray<ReviewRow>(result.data).map((row) => ({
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
    }));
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
    .select("id, name, status, product_images(storage_path, is_primary, sort_order)")
    .order("name", { ascending: true });
  if (result.error) {
    logUnknownError("reviews-admin-products-load", result.error);
    return [];
  }
  return asArray<{
    id: string;
    name: string;
    status: string;
    product_images?: Array<{ storage_path: string; is_primary: boolean; sort_order: number }>;
  }>(result.data).map((product) => ({
    id: product.id,
    name: product.name,
    image: getProductImage(product.product_images),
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
    if (!rows.length) return;
    const avg = rows.reduce((s, r) => s + toNumber(r.rating), 0) / rows.length;
    const productResult = await db
      .from("products")
      .update({ rating: Number(avg.toFixed(1)), reviews: rows.length })
      .eq("id", productId);
    if (productResult.error) logUnknownError("reviews-product-stats", productResult.error);
  } catch (error) {
    logUnknownError("reviews-product-stats", error);
  }
}

function getReviewPhotoPath(value: unknown): string | null {
  if (typeof value !== "string" || !value) return null;
  const marker = "/storage/v1/object/public/review-images/";
  const index = value.indexOf(marker);
  return index >= 0 ? decodeURIComponent(value.slice(index + marker.length)) : value;
}
