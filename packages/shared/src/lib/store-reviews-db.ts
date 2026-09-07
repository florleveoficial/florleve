import { supabase } from "../integrations/supabase/client";
import { logUnknownError } from "./utils";

type LooseResult = {
  data: unknown;
  error: unknown;
};

type LooseBuilder = PromiseLike<LooseResult> & {
  select: (columns?: string) => LooseBuilder;
  eq: (column: string, value: unknown) => LooseBuilder;
  order: (column: string, options?: { ascending?: boolean }) => LooseBuilder;
  insert: (values: unknown) => LooseBuilder;
  update: (values: unknown) => LooseBuilder;
  delete: () => LooseBuilder;
  limit: (count: number) => LooseBuilder;
  range: (from: number, to: number) => LooseBuilder;
};

type SupabaseClientLike = {
  from: (table: string) => LooseBuilder;
};

const db = supabase as unknown as SupabaseClientLike;

type StoreReviewRow = {
  id: string;
  customer_name: string;
  rating: number;
  comment: string;
  email: string | null;
  status: "pending" | "approved" | "rejected";
  featured: boolean;
  source: "customer" | "admin" | "demo";
  created_at: string;
  updated_at: string;
};

export type StoreReview = {
  id: string;
  customerName: string;
  rating: number;
  comment: string;
  email: string;
  status: StoreReviewRow["status"];
  featured: boolean;
  source: StoreReviewRow["source"];
  createdAt: string;
  updatedAt: string;
};

export type StoreReviewInput = {
  customerName: string;
  rating: number;
  comment: string;
  email?: string;
};

function asArray<T>(data: unknown): T[] {
  return Array.isArray(data) ? (data as T[]) : [];
}

function toStoreReview(row: StoreReviewRow): StoreReview {
  return {
    id: row.id,
    customerName: row.customer_name,
    rating: row.rating,
    comment: row.comment,
    email: row.email ?? "",
    status: row.status,
    featured: row.featured,
    source: row.source,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

const reviewColumns =
  "id, customer_name, rating, comment, email, status, featured, source, created_at, updated_at";

export async function getPublishedStoreReviews(limit = 4): Promise<StoreReview[]> {
  try {
    const result = await db
      .from("store_reviews")
      .select(reviewColumns)
      .eq("status", "approved")
      .order("featured", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(limit);
    if (result.error) {
      logUnknownError("store-reviews-public-load", result.error);
      return [];
    }
    return asArray<StoreReviewRow>(result.data).map(toStoreReview);
  } catch (error) {
    logUnknownError("store-reviews-public-load", error);
    return [];
  }
}

export async function submitStoreReview(input: StoreReviewInput): Promise<void> {
  const customerName = input.customerName.trim();
  const comment = input.comment.trim();
  const email = input.email?.trim() ?? "";
  const rating = Math.round(input.rating);

  if (customerName.length < 2 || customerName.length > 60) {
    throw new Error("Informe um nome entre 2 e 60 caracteres.");
  }
  if (comment.length < 10 || comment.length > 600) {
    throw new Error("A avaliação deve ter entre 10 e 600 caracteres.");
  }
  if (rating < 1 || rating > 5) {
    throw new Error("Escolha uma nota entre 1 e 5 estrelas.");
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Informe um e-mail válido.");
  }

  const result = await db.from("store_reviews").insert({
    customer_name: customerName,
    rating,
    comment,
    email: email || null,
    status: "pending",
    featured: false,
    source: "customer",
  });
  if (result.error) {
    logUnknownError("store-reviews-submit", result.error);
    throw new Error("Não foi possível enviar sua avaliação.");
  }
}

export async function getAdminStoreReviews(limit = 500): Promise<StoreReview[]> {
  try {
    const result = await db
      .from("store_reviews")
      .select(reviewColumns)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (result.error) {
      logUnknownError("store-reviews-admin-load", result.error);
      return [];
    }
    return asArray<StoreReviewRow>(result.data).map(toStoreReview);
  } catch (error) {
    logUnknownError("store-reviews-admin-load", error);
    return [];
  }
}

async function updateStoreReview(id: string, values: Record<string, unknown>): Promise<void> {
  const result = await db.from("store_reviews").update(values).eq("id", id);
  if (result.error) {
    logUnknownError("store-reviews-update", result.error);
    throw new Error("Não foi possível atualizar a avaliação.");
  }
}

export function approveStoreReview(id: string) {
  return updateStoreReview(id, { status: "approved" });
}

export function rejectStoreReview(id: string) {
  return updateStoreReview(id, { status: "rejected", featured: false });
}

export function toggleFeaturedStoreReview(id: string, featured: boolean) {
  return updateStoreReview(id, { featured });
}

export async function deleteStoreReview(id: string): Promise<void> {
  const result = await db.from("store_reviews").delete().eq("id", id);
  if (result.error) {
    logUnknownError("store-reviews-delete", result.error);
    throw new Error("Não foi possível excluir a avaliação.");
  }
}
