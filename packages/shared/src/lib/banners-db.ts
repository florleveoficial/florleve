import { supabase } from "../integrations/supabase/client";
import { resolveProductImageUrl } from "./catalog-db";
import { logUnknownError } from "./utils";
import { assertBannerImagePaths } from "./banner-images";

type LoosableResult = {
  data: unknown;
  error: unknown;
  count?: number | null;
};

type LooseBuilder = PromiseLike<LoosableResult> & {
  select: (columns?: string, opts?: { count?: string; head?: boolean }) => LooseBuilder;
  eq: (column: string, value: unknown) => LooseBuilder;
  order: (column: string, options?: { ascending?: boolean }) => LooseBuilder;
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

function asArray<T>(data: unknown): T[] {
  if (!Array.isArray(data)) return [];
  return data as T[];
}

function toNumber(value: unknown): number {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

type BannerRow = {
  id: string;
  name: string | null;
  desktop_image: string | null;
  mobile_image: string | null;
  title: string | null;
  subtitle: string | null;
  link: string | null;
  sort_order: number;
  active: boolean;
  image?: string | null;
};

export type AdminBanner = {
  id: string;
  name: string;
  image: string;
  desktopImage: string;
  mobileImage: string;
  title: string;
  link: string;
  sortOrder: number;
  active: boolean;
};

function mapRow(row: BannerRow): AdminBanner {
  const desktopImage = resolveProductImageUrl(row.desktop_image ?? row.image);
  const mobileImage = resolveProductImageUrl(row.mobile_image) || desktopImage;
  const image = desktopImage || mobileImage;
  return {
    id: row.id,
    name: row.name ?? "",
    image,
    desktopImage,
    mobileImage,
    title: row.title ?? "",
    link: row.link ?? "",
    sortOrder: toNumber(row.sort_order),
    active: row.active,
  };
}

export async function getAdminBanners(): Promise<AdminBanner[]> {
  try {
    const result = await db
      .from("banners")
      .select("id, name, desktop_image, mobile_image, title, subtitle, link, sort_order, active")
      .order("sort_order", { ascending: true });

    if (result.error) {
      logUnknownError("banners-admin-load", result.error);
      return [];
    }

    return asArray<BannerRow>(result.data).map(mapRow);
  } catch (error) {
    logUnknownError("banners-admin-load", error);
    return [];
  }
}

export async function getPublishedBanners(limit = 6): Promise<AdminBanner[]> {
  try {
    const builder = db
      .from("banners")
      .select("id, name, desktop_image, mobile_image, title, subtitle, link, sort_order, active")
      .eq("active", true)
      .order("sort_order", { ascending: true });

    const result = await (limit > 0 ? builder.limit(limit) : builder);
    if (result.error) {
      logUnknownError("banners-public-load", result.error);
      return [];
    }

    return asArray<BannerRow>(result.data).map(mapRow);
  } catch (error) {
    logUnknownError("banners-public-load", error);
    return [];
  }
}

export type BannerInput = {
  name: string;
  image: string;
  mobileImage?: string;
  title: string;
  link: string;
  active: boolean;
};

export async function createBanner(input: BannerInput): Promise<void> {
  const image = input.image ? assertBannerImagePaths([input.image])[0]! : null;
  const mobileImage = input.mobileImage ? assertBannerImagePaths([input.mobileImage])[0]! : image;
  const result = await db.from("banners").insert({
    name: input.name,
    desktop_image: image,
    mobile_image: mobileImage,
    title: input.title || null,
    link: input.link || null,
    active: input.active,
  });
  if (result.error) {
    logUnknownError("banners-create", result.error);
    throw new Error("Não foi possível criar o banner.");
  }
  await normalizeBannersOrder();
}

export async function updateBanner(bannerId: string, input: BannerInput): Promise<void> {
  const image = input.image ? assertBannerImagePaths([input.image])[0]! : null;
  const mobileImage = input.mobileImage ? assertBannerImagePaths([input.mobileImage])[0]! : image;
  const result = await db
    .from("banners")
    .update({
      name: input.name,
      desktop_image: image,
      mobile_image: mobileImage,
      title: input.title || null,
      link: input.link || null,
      active: input.active,
    })
    .eq("id", bannerId);
  if (result.error) {
    logUnknownError("banners-update", result.error);
    throw new Error("Não foi possível atualizar o banner.");
  }
}

export async function deleteBanner(bannerId: string): Promise<void> {
  const result = await db.from("banners").delete().eq("id", bannerId);
  if (result.error) {
    logUnknownError("banners-delete", result.error);
    throw new Error("Não foi possível excluir o banner.");
  }
  await normalizeBannersOrder();
}

export async function reorderBanner(bannerId: string, toIndex: number): Promise<void> {
  const { data, error } = await db
    .from("banners")
    .select("id, sort_order")
    .order("sort_order", { ascending: true });
  if (error) {
    logUnknownError("banners-reorder-load", error);
    throw new Error("Não foi possível reordenar os banners.");
  }

  const ids = asArray<{ id: string }>(data).map((row) => row.id);
  const fromIndex = ids.indexOf(bannerId);
  if (fromIndex === -1) return;
  const clamped = Math.max(0, Math.min(Math.round(toIndex), ids.length - 1));
  ids.splice(fromIndex, 1);
  ids.splice(clamped, 0, bannerId);

  for (let i = 0; i < ids.length; i++) {
    const { error: updateError } = await db
      .from("banners")
      .update({ sort_order: i })
      .eq("id", ids[i]!);
    if (updateError) {
      logUnknownError("banners-reorder-update", updateError);
      throw new Error("Não foi possível reordenar os banners.");
    }
  }
}

async function normalizeBannersOrder(): Promise<void> {
  const { data, error } = await db
    .from("banners")
    .select("id, sort_order")
    .order("sort_order", { ascending: true });
  if (error) return;
  const rows = asArray<{ id: string; sort_order: number }>(data);
  for (let i = 0; i < rows.length; i++) {
    if (toNumber(rows[i]!.sort_order) !== i) {
      await db.from("banners").update({ sort_order: i }).eq("id", rows[i]!.id);
    }
  }
}

export async function getBannersCount(activeOnly = false): Promise<number> {
  try {
    let builder = db.from("banners").select("id", { count: "exact", head: true });
    if (activeOnly) builder = builder.eq("active", true);
    const result = await builder;
    if (result.error) return 0;
    return typeof result.count === "number" ? result.count : 0;
  } catch (error) {
    logUnknownError("banners-count", error);
    return 0;
  }
}
