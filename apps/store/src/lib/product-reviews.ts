import { supabase } from "@florleve/shared/integrations/supabase/client";

type ReviewResult = { data: unknown; error: unknown; count?: number | null };
type ReviewQuery = PromiseLike<ReviewResult> & {
  select: (columns?: string, options?: { count?: string; head?: boolean }) => ReviewQuery;
  eq: (column: string, value: unknown) => ReviewQuery;
  order: (column: string, options?: { ascending?: boolean }) => ReviewQuery;
  limit: (count: number) => ReviewQuery;
  range: (from: number, to: number) => ReviewQuery;
  insert: (values: unknown) => ReviewQuery;
  update: (values: unknown) => ReviewQuery;
  single: () => ReviewQuery;
};
const db = supabase as unknown as { from: (table: string) => ReviewQuery };

export type ProductReview = {
  id: string;
  productId: string;
  customerName: string;
  email: string;
  rating: number;
  title: string;
  comment: string;
  photos: string[];
  verified: boolean;
  likes: number;
  createdAt: string;
  source: string;
};

export type ReviewSort = "recent" | "oldest" | "highest" | "lowest" | "photos";

function normalize(row: Record<string, unknown>): ProductReview {
  const photos = Array.isArray(row["photos"])
    ? row["photos"].filter((photo): photo is string => typeof photo === "string")
    : [];
  return {
    id: String(row["id"]),
    productId: String(row["product_id"]),
    customerName: String(row["customer_name"] ?? "Cliente"),
    email: String(row["email"] ?? ""),
    rating: Math.max(1, Math.min(5, Number(row["rating"]) || 1)),
    title: String(row["title"] ?? ""),
    comment: String(row["comment"] ?? ""),
    photos,
    verified: row["verified"] === true,
    likes: Math.max(0, Number(row["likes"]) || 0),
    createdAt: String(row["created_at"]),
    source: typeof row["source"] === "string" && row["source"] ? row["source"] : "customer",
  };
}

export async function getProductReviews(
  productId: string,
  sort: ReviewSort = "recent",
  limit = 100,
) {
  const order = sort === "highest" ? "rating" : sort === "lowest" ? "rating" : "created_at";
  const ascending = sort === "oldest" || sort === "lowest";
  // Fonte oficial: public.reviews do projeto principal (fotos, likes,
  // verified preservados). Sempre filtrado no banco, nunca no React.
  const result = await db
    .from("reviews")
    .select(
      "id, product_id, customer_name, rating, title, comment, photos, verified, likes, created_at, source",
    )
    .eq("product_id", productId)
    .eq("status", "approved")
    .eq("active", true)
    .order(order, { ascending })
    .limit(limit);
  if (result.error) throw result.error;
  const list = Array.isArray(result.data)
    ? result.data.map((row) => normalize(row as Record<string, unknown>))
    : [];
  // "Com fotos primeiro": ordenação no cliente (photos é JSONB).
  if (sort === "photos") {
    return [...list].sort(
      (a, b) =>
        b.photos.length - a.photos.length ||
        new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }
  return list;
}

export async function submitProductReview(input: {
  productId: string;
  name: string;
  email: string;
  rating: number;
  title: string;
  comment: string;
  files: File[];
}) {
  if (!input.name.trim()) throw new Error("Informe seu nome.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    throw new Error("Informe um e-mail válido.");
  }
  if (!Number.isInteger(input.rating) || input.rating < 1 || input.rating > 5) {
    throw new Error("Escolha uma nota de 1 a 5.");
  }
  if (!input.comment.trim()) throw new Error("Informe sua avaliação.");
  if (
    input.files.length > 5 ||
    input.files.some((file) => !file.type.startsWith("image/") || file.size > 5 * 1024 * 1024)
  ) {
    throw new Error("Envie até 5 imagens de no máximo 5 MB cada.");
  }
  const reviewId = crypto.randomUUID();
  const photos: string[] = [];
  const uploadedPaths: string[] = [];
  try {
    for (const file of input.files) {
      const extension = file.type.split("/")[1]?.replace(/[^a-z0-9]/gi, "") || "jpg";
      const path = `${reviewId}/${crypto.randomUUID()}.${extension}`;
      const upload = await supabase.storage.from("review-images").upload(path, file, {
        contentType: file.type,
        upsert: false,
      });
      if (upload.error) throw upload.error;
      uploadedPaths.push(path);
      photos.push(supabase.storage.from("review-images").getPublicUrl(path).data.publicUrl);
    }
  } catch (error) {
    if (uploadedPaths.length) await supabase.storage.from("review-images").remove(uploadedPaths);
    throw error;
  }
  const result = await db.from("reviews").insert({
    id: reviewId,
    product_id: input.productId,
    customer_name: input.name.trim(),
    email: input.email.trim(),
    rating: Math.max(1, Math.min(5, Math.round(input.rating))),
    title: input.title.trim() || null,
    comment: input.comment.trim(),
    photos,
    status: "pending",
    active: false,
    verified: false,
    featured: false,
  });
  if (result.error) {
    if (uploadedPaths.length) await supabase.storage.from("review-images").remove(uploadedPaths);
    throw result.error;
  }
}

/* -------------------------------------------------------------------------- */
/*  Paginated product reviews (supabase .range + count)                        */
/* -------------------------------------------------------------------------- */

export const REVIEWS_PER_PAGE = 5;

export type ProductReviewPage = {
  reviews: ProductReview[];
  total: number;
  totalPages: number;
};

export type ProductReviewSummary = {
  total: number;
  average: number;
  distribution: Array<{ rating: number; count: number }>;
};

function reviewOrder(sort: ReviewSort): { column: "rating" | "created_at"; ascending: boolean } {
  if (sort === "highest") return { column: "rating", ascending: false };
  if (sort === "lowest") return { column: "rating", ascending: true };
  if (sort === "oldest") return { column: "created_at", ascending: true };
  // recent / photos: server order by date. Photos-first global sort
  // is infeasible with server-side pagination without a DB change.
  return { column: "created_at", ascending: false };
}

const REVIEW_SELECT_COLUMNS =
  "id, product_id, customer_name, rating, title, comment, photos, verified, likes, created_at, source";

export async function getProductReviewsPage(
  productId: string,
  page: number,
  pageSize = REVIEWS_PER_PAGE,
  sort: ReviewSort = "recent",
): Promise<ProductReviewPage> {
  const { column, ascending } = reviewOrder(sort);
  const from = Math.max(0, (page - 1) * pageSize);
  const to = from + pageSize - 1;
  const result = await db
    .from("reviews")
    .select(REVIEW_SELECT_COLUMNS, { count: "exact" })
    .eq("product_id", productId)
    .eq("status", "approved")
    .eq("active", true)
    .order(column, { ascending })
    .order("id", { ascending: false })
    .range(from, to);
  if (result.error) throw result.error;
  const total = typeof result.count === "number" ? result.count : 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const list = Array.isArray(result.data)
    ? result.data.map((row) => normalize(row as Record<string, unknown>))
    : [];
  return { reviews: list, total, totalPages };
}

export async function getProductReviewsSummary(productId: string): Promise<ProductReviewSummary> {
  const result = await db
    .from("reviews")
    .select("rating")
    .eq("product_id", productId)
    .eq("status", "approved")
    .eq("active", true);
  if (result.error) throw result.error;
  const rows = Array.isArray(result.data) ? (result.data as Array<Record<string, unknown>>) : [];
  const distribution = [5, 4, 3, 2, 1].map((rating) => ({
    rating,
    count: rows.filter((r) => Number(r["rating"]) === rating).length,
  }));
  const total = rows.length;
  const average = total
    ? rows.reduce((sum, r) => sum + (Number(r["rating"]) || 0), 0) / total
    : 0;
  return { total, average, distribution };
}
