import type { MediaItem } from "@/components/admin/MediaGallery";
import type { VariantSectionData } from "@florleve/shared/lib/product-variants-db";

export const NEW_PRODUCT_DRAFT_KEY = "florleve:new-product-draft";
export const NEW_PRODUCT_DRAFT_VERSION = 1;
const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export type NewProductDraftForm = {
  name: string;
  sku: string;
  categoryId: string;
  price: string;
  compareAtPrice: string;
  supplierCost: string;
  rating: string;
  reviews: string;
  soldCount: string;
  stock: string;
  lowStockThreshold: string;
  status: string;
  slug: string;
  shortDescription: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  seoTitleTouched: boolean;
  seoDescriptionTouched: boolean;
  installments: string;
  isFeatured: boolean;
  isOffer: boolean;
  isNew: boolean;
  isBestSeller: boolean;
  isAvailable: boolean;
};

export type NewProductDraftData = {
  form: NewProductDraftForm;
  descriptionImages: string[];
  mediaImages: MediaItem[];
  variantsData: VariantSectionData;
};

type NewProductDraft = {
  version: number;
  draftId: string;
  savedAt: string;
  data: NewProductDraftData;
};

function generateDraftId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `draft-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function withoutTemporaryVariantImages(data: VariantSectionData): VariantSectionData {
  return {
    ...data,
    variants: data.variants.map((variant) => ({
      ...variant,
      imageUrl: variant.imageUrl?.startsWith("blob:") ? "" : variant.imageUrl,
    })),
  };
}

export function loadNewProductDraft(): NewProductDraftData | null {
  try {
    const raw = localStorage.getItem(NEW_PRODUCT_DRAFT_KEY);
    if (!raw) return null;

    const parsed = JSON.parse(raw) as Partial<NewProductDraft>;
    if (!parsed || typeof parsed !== "object") return null;
    if (parsed.version !== NEW_PRODUCT_DRAFT_VERSION) {
      console.warn(
        `[draft] versão "${parsed.version}" incompatível, ignorando rascunho do produto.`,
      );
      return null;
    }

    const savedAt = parsed.savedAt ? Date.parse(parsed.savedAt) : NaN;
    if (Number.isFinite(savedAt) && Date.now() - savedAt > DRAFT_MAX_AGE_MS) {
      localStorage.removeItem(NEW_PRODUCT_DRAFT_KEY);
      return null;
    }

    const data = parsed.data;
    if (!data || typeof data !== "object") return null;

    const f = (data as { form?: unknown }).form;
    const storedForm = (f && typeof f === "object" ? f : {}) as Record<string, unknown>;
    const str = (v: unknown) => (typeof v === "string" ? v : v != null ? String(v) : "");
    const bool = (v: unknown, fallback: boolean) => (typeof v === "boolean" ? v : fallback);

    const form: NewProductDraftForm = {
      name: str(storedForm["name"]),
      sku: str(storedForm["sku"]),
      categoryId: str(storedForm["categoryId"]),
      price: str(storedForm["price"]) || "129.90",
      compareAtPrice: str(storedForm["compareAtPrice"]),
      supplierCost: str(storedForm["supplierCost"]),
      rating: str(storedForm["rating"]) || "5.0",
      reviews: str(storedForm["reviews"]),
      soldCount: str(storedForm["soldCount"]),
      stock: str(storedForm["stock"]) || "25",
      lowStockThreshold: str(storedForm["lowStockThreshold"]) || "8",
      status: str(storedForm["status"]) || "active",
      slug: str(storedForm["slug"]),
      shortDescription: str(storedForm["shortDescription"]),
      description: str(storedForm["description"]),
      seoTitle: str(storedForm["seoTitle"]),
      seoDescription: str(storedForm["seoDescription"]),
      seoTitleTouched: bool(storedForm["seoTitleTouched"], false),
      seoDescriptionTouched: bool(storedForm["seoDescriptionTouched"], false),
      installments: str(storedForm["installments"]),
      isFeatured: bool(storedForm["isFeatured"], false),
      isOffer: bool(storedForm["isOffer"], false),
      isNew: bool(storedForm["isNew"], false),
      isBestSeller: bool(storedForm["isBestSeller"], false),
      isAvailable: bool(storedForm["isAvailable"], true),
    };

    return {
      form,
      descriptionImages: Array.isArray(data.descriptionImages)
        ? data.descriptionImages.filter((item): item is string => typeof item === "string")
        : [],
      mediaImages: Array.isArray(data.mediaImages)
        ? data.mediaImages.filter(
            (item): item is MediaItem =>
              !!item &&
              typeof item === "object" &&
              typeof item.uid === "string" &&
              typeof item.url === "string" &&
              !item.url.startsWith("blob:"),
          )
        : [],
      variantsData:
        data.variantsData && typeof data.variantsData === "object"
          ? withoutTemporaryVariantImages(data.variantsData)
          : { enabled: false, options: [], variants: [] },
    };
  } catch (error) {
    console.warn("[draft] falha ao ler rascunho:", error);
    return null;
  }
}

export function hasNewProductDraft(): boolean {
  return loadNewProductDraft() !== null;
}

export function getActiveDraftId(): string | null {
  try {
    const raw = localStorage.getItem(NEW_PRODUCT_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NewProductDraft>;
    if (!parsed || parsed.version !== NEW_PRODUCT_DRAFT_VERSION) return null;
    return typeof parsed.draftId === "string" && parsed.draftId ? parsed.draftId : null;
  } catch {
    return null;
  }
}

export function saveNewProductDraft(data: NewProductDraftData): void {
  const activeDraftId = getActiveDraftId() ?? generateDraftId();
  const normalized: NewProductDraft = {
    version: NEW_PRODUCT_DRAFT_VERSION,
    draftId: activeDraftId,
    savedAt: new Date().toISOString(),
    data: {
      form: data.form,
      descriptionImages: data.descriptionImages,
      mediaImages: data.mediaImages
        .filter((item) => !item.loading && !item.url.startsWith("blob:"))
        .map((item) => ({
          id: item.id,
          uid: item.uid,
          url: item.url,
          isPrimary: item.isPrimary,
          sortOrder: item.sortOrder,
          loading: false,
        })),
      variantsData: withoutTemporaryVariantImages(data.variantsData),
    },
  };
  localStorage.setItem(NEW_PRODUCT_DRAFT_KEY, JSON.stringify(normalized));
}

export function clearNewProductDraft(): void {
  try {
    localStorage.removeItem(NEW_PRODUCT_DRAFT_KEY);
  } catch {
    // ignore
  }
}
