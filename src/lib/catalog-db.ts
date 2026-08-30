import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type { Category, Product } from "@/lib/catalog";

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
    .filter((path): path is string => Boolean(path));
  const fallbackImage = "/banner-01-home.png";
  const primaryImage =
    row.product_images?.find((img) => img.is_primary)?.storage_path ||
    sortedImages[0] ||
    fallbackImage;
  const galleryImages = sortedImages.length ? sortedImages : [primaryImage];

  const product: Product = {
    slug: row.slug,
    name: row.name,
    category: categorySlug,
    sku: row.sku,
    image: primaryImage ?? null,
    galleryImages,
    price: Number(row.price ?? 0),
    rating: Number(row.rating ?? 5),
    reviews: Number(row.reviews ?? 0),
    bestSeller: !!row.is_best_seller,
    novelty: !!row.is_new,
    featured: !!row.is_featured,
    checkoutUrl: row.checkout_url,
    isAvailable: row.is_available ?? true,
    soldCount: row.sold_count ?? 0,
    shortDescription: row.short_description ?? "",
    description: row.description ?? "",
    descriptionImages: (Array.isArray(row.description_images)
      ? row.description_images.filter((item): item is string => typeof item === "string")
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
    image: row.image_path ?? null,
  };

  return category;
}

const PRODUCT_COLUMNS =
  "id, name, slug, sku, short_description, price, compare_at_price, cost_price, rating, reviews, is_featured, is_offer, is_new, is_best_seller, checkout_url, is_available, sold_count, free_shipping, status, created_at, updated_at, categories!category_id(id, name, slug, image_path, active)";

const ADMIN_PRODUCT_COLUMNS =
  "id, name, slug, sku, short_description, price, compare_at_price, cost_price, category_id, stock, low_stock_threshold, status, rating, reviews, is_featured, is_offer, is_new, is_best_seller, checkout_url, is_available, sold_count, free_shipping, created_at, updated_at, categories!category_id(name, slug)";

type ProductImageRecord = {
  id: string;
  storage_path: string;
  is_primary: boolean;
  sort_order: number;
};

const imageCache = new Map<string, { expires: number; data: ProductImageRecord[] }>();
const IMAGE_CACHE_TTL = 60_000;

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
      console.warn("Product images query failed:", error.message);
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
  const images = await Promise.all(rows.map((row) => fetchProductImages(row.id, true)));
  return rows.map((row, i) => toPublicProduct({ ...row, product_images: images[i]! }));
}

export async function getPublicCategories(): Promise<Category[]> {
  try {
    const { data, error } = await supabase
      .from("categories")
      .select("id, name, slug, description, image_path, active")
      .eq("active", true)
      .order("sort_order", { ascending: true });

    if (error) {
      console.warn("Catalog categories query failed:", error.message);
      return [];
    }

    return (data ?? []).map(toPublicCategory);
  } catch (error) {
    console.warn("Catalog categories unavailable:", error);
    return [];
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
      console.warn("Catalog products query failed:", error.message);
      return [];
    }

    return await withPublicProductImages((data ?? []) as ProductRow[]);
  } catch (error) {
    console.warn("Catalog products unavailable:", error);
    return [];
  }
}

export async function getBestSellers(): Promise<Product[]> {
  try {
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .eq("status", "active")
      .eq("is_best_seller", true)
      .order("created_at", { ascending: false });

    if (error) {
      console.warn("Best sellers query failed:", error.message);
      return [];
    }

    return await withPublicProductImages((data ?? []) as ProductRow[]);
  } catch (error) {
    console.warn("Best sellers unavailable:", error);
    return [];
  }
}

export async function getFeaturedProducts(): Promise<Product[]> {
  try {
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .eq("status", "active")
      .eq("is_featured", true)
      .order("created_at", { ascending: false });

    if (error) {
      console.warn("Featured products query failed:", error.message);
      return [];
    }

    return await withPublicProductImages((data ?? []) as ProductRow[]);
  } catch (error) {
    console.warn("Featured products unavailable:", error);
    return [];
  }
}

export async function getProductBySlug(slug: string): Promise<Product | null> {
  try {
    const { data, error } = await supabase
      .from("products")
      .select(
        "id, name, slug, sku, short_description, description, description_images, price, compare_at_price, cost_price, category_id, stock, low_stock_threshold, track_inventory, allow_backorder, status, rating, reviews, is_featured, is_offer, is_new, is_best_seller, checkout_url, is_available, sold_count, free_shipping, video_url, installments, seo_title, seo_description, created_at, updated_at, categories!category_id(id, name, slug, image_path, active), product_images!product_id(id, storage_path, is_primary, sort_order)",
      )
      .eq("slug", slug)
      .eq("status", "active")
      .maybeSingle();

    if (error) {
      console.warn("Product lookup failed:", error.message);
      return null;
    }

    return data ? toPublicProduct(data as ProductRow) : null;
  } catch (error) {
    console.warn("Product lookup unavailable:", error);
    return null;
  }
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
      console.warn("Category lookup failed:", categoryError.message);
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
      console.warn("Products by category query failed:", error.message);
      return [];
    }

    return await withPublicProductImages((data ?? []) as ProductRow[]);
  } catch (error) {
    console.warn("Products by category unavailable:", error);
    return [];
  }
}

export async function searchCatalogProducts(term: string): Promise<Product[]> {
  const q = term.trim();
  if (!q) return getPublicProducts();

  try {
    const { data, error } = await supabase
      .from("products")
      .select(PRODUCT_COLUMNS)
      .eq("status", "active")
      .or(`name.ilike.%${q}%,sku.ilike.%${q}%,description.ilike.%${q}%`);

    if (error) {
      console.warn("Search query failed:", error.message);
      return [];
    }

    return await withPublicProductImages((data ?? []) as ProductRow[]);
  } catch (error) {
    console.warn("Search catalog unavailable:", error);
    return [];
  }
}

export async function getAdminProducts() {
  try {
    const { data, error } = await supabase
      .from("products")
      .select(ADMIN_PRODUCT_COLUMNS)
      .order("created_at", { ascending: false });

    if (error) {
      console.warn("Admin products query failed:", error.message);
      return [];
    }

    const rows = (data ?? []) as ProductRow[];
    const images = await Promise.all(rows.map((row) => fetchProductImages(row.id, true)));
    return rows.map((row, i) => ({ ...row, product_images: images[i] }));
  } catch (error) {
    console.warn("Admin products unavailable:", error);
    return [];
  }
}

export async function getAdminCategories() {
  try {
    const { data, error } = await supabase
      .from("categories")
      .select("*")
      .order("sort_order", { ascending: true });

    if (error) {
      console.warn("Admin categories query failed:", error.message);
      return [];
    }

    return data ?? [];
  } catch (error) {
    console.warn("Admin categories unavailable:", error);
    return [];
  }
}

export async function getAdminProductById(productId: string) {
  try {
    const { data, error } = await supabase
      .from("products")
      .select(
        "id, name, slug, sku, short_description, description, description_images, price, compare_at_price, cost_price, category_id, stock, low_stock_threshold, track_inventory, allow_backorder, status, rating, reviews, is_featured, is_offer, is_new, is_best_seller, checkout_url, is_available, sold_count, free_shipping, video_url, installments, seo_title, seo_description, created_at, updated_at, categories!category_id(id, name, slug, image_path, active), product_images!product_id(id, storage_path, is_primary, sort_order)",
      )
      .eq("id", productId)
      .maybeSingle();

    if (error) {
      console.warn("Admin product lookup failed:", error.message);
      return null;
    }

    return data ?? null;
  } catch (error) {
    console.warn("Admin product lookup unavailable:", error);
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
      image_path: payload.image_path ?? null,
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
  const { data, error } = await supabase
    .from("categories")
    .update(updates)
    .eq("id", categoryId)
    .select()
    .single();

  if (error) throw error;
  return data;
}

export async function isProductSlugTaken(slug: string): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from("products")
      .select("id")
      .eq("slug", slug)
      .maybeSingle();

    if (error) {
      console.warn("Slug check failed:", error.message);
      return false;
    }

    return !!data;
  } catch (error) {
    console.warn("Slug check unavailable:", error);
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
  checkout_url?: string | null;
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
      description_images: payload.description_images ?? [],
      price: payload.price,
      compare_at_price: payload.compare_at_price ?? null,
      cost_price: payload.cost_price ?? null,
      rating: payload.rating ?? 5,
      reviews: payload.reviews ?? 0,
      sold_count: payload.sold_count ?? null,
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
      checkout_url: payload.checkout_url ?? null,
      is_available: payload.is_available ?? true,
      installments: payload.installments ?? null,
      seo_title: payload.seo_title ?? payload.name,
      seo_description:
        payload.seo_description ?? payload.short_description ?? payload.description ?? "",
    })
    .select()
    .single();

  if (error) throw error;
  return data;
}

const MAX_IMAGE_DIMENSION = 1000;
const IMAGE_QUALITY = 0.8;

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
        resolve(await compressImageDataUrl(raw));
      } catch {
        resolve(raw);
      }
    };
    reader.onerror = () => reject(new Error("Não foi possível ler a imagem."));
    reader.readAsDataURL(file);
  });
}

async function compressImageDataUrl(dataUrl: string): Promise<string> {
  if (dataUrl.startsWith("data:image/gif") || dataUrl.startsWith("data:image/svg")) {
    return dataUrl;
  }

  const image = await loadImage(dataUrl);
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
  context.drawImage(image, 0, 0, width, height);

  const webp = canvas.toDataURL("image/webp", IMAGE_QUALITY);
  const compressed = webp.startsWith("data:image/webp")
    ? webp
    : canvas.toDataURL("image/jpeg", IMAGE_QUALITY);

  return compressed.length < dataUrl.length ? compressed : dataUrl;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Imagem inválida."));
    image.src = src;
  });
}

export async function addProductImage(
  productId: string,
  storagePath: string,
  isPrimary = false,
  sortOrder = 0,
) {
  const payload: Database["public"]["Tables"]["product_images"]["Insert"] = {
    product_id: productId,
    storage_path: storagePath,
    is_primary: isPrimary,
    sort_order: sortOrder,
  };

  const { data, error } = await supabase.from("product_images").insert(payload).select().single();

  if (error) throw error;
  return data;
}

export async function updateProductImage(productImageId: string, storagePath: string) {
  const { data, error } = await supabase
    .from("product_images")
    .update({ storage_path: storagePath, is_primary: true })
    .eq("id", productImageId)
    .select()
    .single();

  if (error) throw error;
  return data;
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
  sold_count: number | null;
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
  checkout_url: string | null;
  is_available: boolean | null;
  installments: number | null;
  seo_title: string | null;
  seo_description: string | null;
}>;

export async function updateProduct(productId: string, updates: ProductUpdateInput) {
  const { data, error } = await supabase
    .from("products")
    .update(updates)
    .eq("id", productId)
    .select()
    .single();

  if (error) throw error;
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
