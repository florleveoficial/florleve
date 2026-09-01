import { supabase } from "@/integrations/supabase/client";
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
  product_id: string;
  customer_name: string | null;
  rating: number;
  comment: string | null;
  active: boolean;
  likes: number;
  created_at: string;
  product?: {
    name: string | null;
    slug?: string | null;
    image?: string | null;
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
  productId: string;
  productName: string;
  customerName: string;
  rating: number;
  comment: string;
  active: boolean;
  likes: number;
  createdAt: string;
};

export async function getAdminReviews(): Promise<AdminReview[]> {
  try {
    const result = await db
      .from("reviews")
      .select(
        "id, product_id, customer_name, rating, comment, active, likes, created_at, product:products(name)",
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
      customerName: row.customer_name ?? "Anônimo",
      rating: Math.round(toNumber(row.rating)),
      comment: row.comment ?? "",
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
  const result = await db.from("reviews").update({ active }).eq("id", reviewId);
  if (result.error) {
    logUnknownError("reviews-admin-set-visibility", result.error);
    throw new Error("Não foi possível atualizar a avaliação.");
  }
}

export async function deleteReview(reviewId: string): Promise<void> {
  const result = await db.from("reviews").delete().eq("id", reviewId);
  if (result.error) {
    logUnknownError("reviews-admin-delete", result.error);
    throw new Error("Não foi possível excluir a avaliação.");
  }
}

export async function getPendingReviewsCount(): Promise<number> {
  try {
    const result = await db.from("reviews").select("id").eq("active", false);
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
        "id, product_id, customer_name, rating, comment, active, likes, created_at, product:products(name, slug)",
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
      customerName: row.customer_name ?? "Anônimo",
      rating: Math.round(toNumber(row.rating)),
      comment: row.comment ?? "",
      active: true,
      likes: toNumber(row.likes),
      createdAt: row.created_at,
    }));
  } catch (error) {
    logUnknownError("reviews-public-load", error);
    return [];
  }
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
    const result = await db.from("reviews").select("rating, active").eq("product_id", productId);
    if (result.error) return;
    const rows = asArray<{ rating: number; active: boolean }>(result.data).filter((r) => r.active);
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
