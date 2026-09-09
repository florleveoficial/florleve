// Mappers centrais Supabase/D1 -> modelos da loja (ETAPA 10).
// Conversões de nomes de campos ficam SOMENTE aqui, nunca nos componentes.
//
// D1            <->  Modelo/Supabase
// reviews       <->  reviews_count
// image_path    <->  image
// gallery       <->  gallery_json
// image_urls    <->  image_urls_json
// option values <->  option_values_json

import type {
  Category,
  Product,
  ProductVariant,
  ProductVariantOption,
  ProductVariantsData,
} from "@florleve/shared/lib/catalog";
import type { ProductReview } from "./product-reviews";
import type { WorkerCategory, WorkerProduct, WorkerReview } from "./worker-api";

/** D1 (Worker) -> Category da loja. */
export function mapWorkerCategory(row: WorkerCategory): Category {
  return {
    slug: String(row.slug ?? ""),
    name: String(row.name ?? ""),
    description: String(row.description ?? ""),
    image: row.image ?? null,
  };
}

/**
 * D1 (Worker) -> ProductReview da loja (mesmo formato do Supabase).
 * Campos ausentes no D1 recebem os defaults que a UI já tolera:
 * email "", verified false, likes 0, source "customer".
 */
export function mapWorkerReview(row: WorkerReview, productId: string): ProductReview {  const rating = Number(row.rating);
  return {
    id: String(row.id ?? ""),
    productId,
    customerName: String(row.customer_name ?? "Cliente"),
    email: "",
    rating: Number.isFinite(rating) ? Math.max(1, Math.min(5, Math.round(rating))) : 1,
    title: String(row.title ?? ""),
    comment: String(row.comment ?? ""),
    photos: Array.isArray(row.images)
      ? row.images.filter((p): p is string => typeof p === "string")
      : [],
    verified: false,
    likes: 0,
    createdAt: String(row.created_at ?? ""),
    source: "customer",
  };
}

function toNumberOrNull(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function parseJsonObject(raw: unknown): Record<string, string> {
  let parsed: unknown = raw;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return {};
    }
  }
  if (!parsed || typeof parsed !== "object") return {};
  const result: Record<string, string> = {};
  for (const key of Object.keys(parsed as Record<string, unknown>)) {
    const value = (parsed as Record<string, unknown>)[key];
    if (typeof value === "string") result[key] = value;
  }
  return result;
}

function parseJsonArray(raw: unknown): string[] {
  let parsed: unknown = raw;
  if (typeof parsed === "string") {
    try {
      parsed = JSON.parse(parsed);
    } catch {
      return [];
    }
  }
  return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : [];
}

export type WorkerVariant = {
  id: string;
  title: string | null;
  sku: string | null;
  price: number | null;
  compare_at_price: number | null;
  stock: number | null;
  option_values_json: string | null;
  image_url: string | null;
  is_active: number | null;
};

/**
 * Reconstrói opções/variantes exatamente como o Supabase faz
 * (mesma ordem, mesmos ids sintéticos, mesmos defaults).
 */
export function mapWorkerVariants(rows: WorkerVariant[]): ProductVariantsData {
  const optionOrder: string[] = [];
  const valuesByOption = new Map<string, Set<string>>();
  const optionValuesByRow: Record<string, Record<string, string>> = {};

  for (const row of rows) {
    const optionValues = parseJsonObject(row.option_values_json);
    optionValuesByRow[row.id] = optionValues;
    for (const name of Object.keys(optionValues)) {
      if (!optionOrder.includes(name)) optionOrder.push(name);
      if (!valuesByOption.has(name)) valuesByOption.set(name, new Set());
      const value = optionValues[name];
      if (value) valuesByOption.get(name)?.add(value);
    }
  }

  const options: ProductVariantOption[] = optionOrder.map((name, index) => ({
    id: `opt-${index}`,
    name,
    values: Array.from(valuesByOption.get(name) ?? [])
      .sort()
      .map((value, valueIndex) => ({ id: `opt-${index}-val-${valueIndex}`, value })),
  }));

  const variants: ProductVariant[] = rows.map((row, index) => {
    const optionValues = optionValuesByRow[row.id] ?? {};
    const orderedValues = options.map((option) => optionValues[option.name] ?? "");
    return {
      id: row.id,
      title: orderedValues.filter(Boolean).join(" / "),
      optionValueIds: Object.keys(optionValues),
      optionValues: orderedValues,
      sku: row.sku,
      barcode: null,
      price: toNumberOrNull(row.price),
      compareAtPrice: toNumberOrNull(row.compare_at_price),
      cost: null,
      stock: toNumberOrNull(row.stock) ?? 0,
      imageUrl:
        typeof row.image_url === "string" && row.image_url.trim() ? row.image_url.trim() : null,
      weight: null,
      length: null,
      width: null,
      height: null,
      isActive: true,
      position: index,
    };
  });

  return { options, variants };
}

export type WorkerProductRow = WorkerProduct & {
  sku?: string | null;
  rating?: number | null;
  reviews_count?: number | null;
  sold_count?: number | null;
  category_id?: string | null;
  status?: string | null;
  short_description?: string | null;
  description?: string | null;
  compare_at_price?: number | null;
  is_featured?: number | null;
  is_offer?: number | null;
  is_new?: number | null;
  is_best_seller?: number | null;
  has_variants?: number | null;
  is_available?: boolean | null;
  free_shipping?: number | null;
  installments?: number | null;
  seo_title?: string | null;
  seo_description?: string | null;
  description_images_json?: string | null;
  variants?: WorkerVariant[];
};

/**
 * D1 (Worker) -> Product da loja. Espelha toPublicProduct do Supabase:
 * mesmos defaults, mesmos tipos. `categorySlug` vem do mapa de categorias
 * (fallback "geral", igual ao original). Galeria: usa `images[]` do detalhe
 * ou `image` + `gallery_json` da listagem.
 */
export function mapWorkerProduct(
  row: WorkerProductRow & { images?: string[]; gallery_json?: string | null; image?: string | null },
  categorySlug: string,
): Product {
  const fromDetail = Array.isArray(row.images)
    ? row.images.filter((v): v is string => typeof v === "string")
    : null;
  const fromList = [
    ...(typeof row.image === "string" && row.image ? [row.image] : []),
    ...parseJsonArray(row.gallery_json),
  ];
  const galleryImages = (fromDetail ?? fromList).filter(Boolean);
  const descriptionImages = parseJsonArray(row.description_images_json).slice(0, 4);
  const variants =
    row.has_variants && row.variants?.length ? mapWorkerVariants(row.variants) : undefined;
  return {
    id: String(row.id ?? ""),
    slug: String(row.slug ?? ""),
    name: String(row.name ?? ""),
    category: categorySlug || "geral",
    sku: row.sku ?? null,
    image: galleryImages[0] ?? null,
    galleryImages,
    price: Number(row.price ?? 0),
    rating: Number(row.rating ?? 5),
    reviews: Number(row.reviews_count ?? 0),
    bestSeller: !!row.is_best_seller,
    novelty: !!row.is_new,
    featured: !!row.is_featured,
    hasVariants: !!row.has_variants,
    isAvailable: row.is_available ?? true,
    soldCount: Number(row.sold_count ?? 0),
    shortDescription: String(row.short_description ?? ""),
    description: String(row.description ?? ""),
    seoTitle: row.seo_title ?? null,
    seoDescription: row.seo_description ?? null,
    descriptionImages,
    details: [],
    howToUse: "",
    galleryCount: Math.max(1, galleryImages.length || 1),
    oldPrice: row.compare_at_price != null ? Number(row.compare_at_price) : null,
    ...(variants ? { variants } : {}),
  };
}
