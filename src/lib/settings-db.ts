import { supabase } from "@/integrations/supabase/client";
import { assertPersistableImageUrl, logUnknownError } from "@/lib/utils";

type LoosableResult = {
  data: unknown;
  error: unknown;
};

type LooseBuilder = PromiseLike<LoosableResult> & {
  select: (columns?: string) => LooseBuilder;
  eq: (column: string, value: unknown) => LooseBuilder;
  maybeSingle: () => LooseBuilder;
  single: () => LooseBuilder;
  insert: (values: unknown) => LooseBuilder;
  update: (values: unknown) => LooseBuilder;
  upsert: (values: unknown) => LooseBuilder;
};

type SupabaseClientLike = {
  from: (table: string) => LooseBuilder;
};
const db = supabase as unknown as SupabaseClientLike;

function asObject<T>(data: unknown): T | null {
  if (!data || typeof data !== "object") return null;
  return data as T;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export type StoreSettings = {
  id: number;
  logo: string;
  favicon: string;
  storeName: string;
  whatsapp: string;
  email: string;
  instagram: string;
  tiktok: string;
  facebook: string;
  aboutText: string;
};

type SettingsRow = {
  id: number;
  logo: string | null;
  favicon: string | null;
  store_name: string | null;
  whatsapp: string | null;
  email: string | null;
  instagram: string | null;
  tiktok: string | null;
  facebook: string | null;
  about_text: string | null;
};

function mapRow(row: SettingsRow): StoreSettings {
  return {
    id: row.id,
    logo: asString(row.logo),
    favicon: asString(row.favicon),
    storeName: asString(row.store_name),
    whatsapp: asString(row.whatsapp),
    email: asString(row.email),
    instagram: asString(row.instagram),
    tiktok: asString(row.tiktok),
    facebook: asString(row.facebook),
    aboutText: asString(row.about_text),
  };
}

export const DEFAULT_SETTINGS: StoreSettings = {
  id: 1,
  logo: "",
  favicon: "",
  storeName: "Flor Leve",
  whatsapp: "",
  email: "",
  instagram: "",
  tiktok: "",
  facebook: "",
  aboutText: "",
};

export async function getStoreSettings(): Promise<StoreSettings> {
  try {
    const result = await db.from("settings").select("*").eq("id", 1).maybeSingle();
    if (result.error || !result.data) return DEFAULT_SETTINGS;
    return mapRow(asObject<SettingsRow>(result.data)!);
  } catch (error) {
    logUnknownError("settings-load", error);
    return DEFAULT_SETTINGS;
  }
}

export type StoreSettingsInput = {
  logo: string;
  favicon: string;
  storeName: string;
  whatsapp: string;
  email: string;
  instagram: string;
  tiktok: string;
  facebook: string;
  aboutText: string;
};

export async function saveStoreSettings(input: StoreSettingsInput): Promise<void> {
  const result = await db.from("settings").upsert({
    id: 1,
    logo: input.logo ? assertPersistableImageUrl(input.logo) : null,
    favicon: input.favicon ? assertPersistableImageUrl(input.favicon) : null,
    store_name: input.storeName.trim() || "Flor Leve",
    whatsapp: input.whatsapp.trim() || null,
    email: input.email.trim() || null,
    instagram: input.instagram.trim() || null,
    tiktok: input.tiktok.trim() || null,
    facebook: input.facebook.trim() || null,
    about_text: input.aboutText.trim() || null,
  });
  if (result.error) {
    logUnknownError("settings-save", result.error);
    throw new Error("Não foi possível salvar as configurações.");
  }
}
