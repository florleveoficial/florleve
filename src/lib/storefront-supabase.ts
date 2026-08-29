import { supabase } from "@/integrations/supabase/client";
import type { Category, Product } from "@/lib/catalog";

const STORAGE_BUCKET = "florleve-assets";

const getSupabaseUrl = () => import.meta.env.VITE_SUPABASE_URL ?? "";

export function getStorageAssetUrl(path?: string | null): string {
  if (!path) return "/banner-01-home.png";
  if (/^https?:\/\//i.test(path)) return path;
  if (!path.startsWith("/")) return path;

  const supabaseUrl = getSupabaseUrl();
  if (!supabaseUrl) return path;

  return `${supabaseUrl.replace(/\/$/, "")}/storage/v1/object/public/${STORAGE_BUCKET}${path}`;
}

export async function loadStorefrontContent() {
  const fallback = {
    categories: [],
    products: [],
    banners: [],
    settings: null,
  };

  try {
    const [categoriesResult, productsResult, bannersResult, settingsResult] = await Promise.all([
      supabase.from("store_categories").select("*").order("sort_order", { ascending: true }),
      supabase.from("store_products").select("*").order("sort_order", { ascending: true }),
      supabase.from("store_banners").select("*").order("sort_order", { ascending: true }),
      supabase.from("site_settings").select("*\').limit(1).maybeSingle(),
    ]);

    const categories = (categoriesResult.data ?? []).map((item) => ({
      slug: item.slug,
      name: item.name,
      description: item.description,
      image: getStorageAssetUrl(item.image_path ?? item.image ?? "/banner-01-home.png"),
    })) as Category[];

    const products = (productsResult.data ?? []).map((item) => ({
      slug: item.slug,
      name: item.name,
      category: item.category,
      price: Number(item.price ?? 0),
      oldPrice: item.old_price ? Number(item.old_price) : undefined,
      rating: Number(item.rating ?? 0),
      reviews: Number(item.reviews ?? 0),
      bestSeller: Boolean(item.best_seller),
      novelty: Boolean(item.is_new),
      shortDescription: item.short_description ?? "",
      description: item.description ?? "",
      details: Array.isArray(item.details) ? item.details : [],
      howToUse: item.how_to_use ?? "",
      galleryCount: Number(item.gallery_count ?? 1),
      image: getStorageAssetUrl(item.featured_image ?? item.image ?? "/banner-01-home.png"),
    })) as Product[];

    const banners = (bannersResult.data ?? []).map((item) => ({
      id: item.id,
      name: item.name,
      image: getStorageAssetUrl(item.image_path ?? "/banner-01-home.png"),
      location: item.location ?? "Home",
      status: item.status ?? "Ativo",
      order: Number(item.sort_order ?? 0),
    }));

    if (!categories.length && !products.length && !banners.length && !settingsResult.data) {
      return fallback;
    }

    return {
      categories,
      products,
      banners,
      settings: settingsResult.data ?? null,
    };
  } catch {
    return fallback;
  }
}
