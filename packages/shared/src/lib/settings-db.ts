import { supabase } from "../integrations/supabase/client";
import { logUnknownError } from "./utils";
import { assertBrandingImageUrl } from "./branding-images";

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
  upsert: (values: unknown, options?: { onConflict?: string }) => LooseBuilder;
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
  paymentFeeCreditOneTime: number;
  paymentFeeCreditInstallments: number;
  paymentFeeDebit: number;
  // updated_at da linha (trigger automático): versionamento de cache do favicon.
  updatedAt: string;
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
  payment_fee_credit_one_time: number | null;
  payment_fee_credit_installments: number | null;
  payment_fee_debit: number | null;
  updated_at: string | null;
};

function mapRow(row: SettingsRow): StoreSettings {
  return {
    id: row.id,
    logo: asString(row.logo),
    favicon: asString(row.favicon),
    storeName: asString(row.store_name),
    whatsapp: asString(row.whatsapp) || DEFAULT_SETTINGS.whatsapp,
    email: asString(row.email) || DEFAULT_SETTINGS.email,
    instagram: asString(row.instagram),
    tiktok: asString(row.tiktok),
    facebook: asString(row.facebook),
    aboutText: asString(row.about_text),
    paymentFeeCreditOneTime: Number(row.payment_fee_credit_one_time ?? 4.98),
    paymentFeeCreditInstallments: Number(row.payment_fee_credit_installments ?? 5.31),
    paymentFeeDebit: Number(row.payment_fee_debit ?? 1.99),
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : "",
  };
}

export const DEFAULT_SETTINGS: StoreSettings = {
  id: 1,
  logo: "",
  favicon: "",
  storeName: "Flor Leve",
  whatsapp: "(61) 99912-8290",
  email: "contato@florleve.com.br",
  instagram: "",
  tiktok: "",
  facebook: "",
  aboutText: "",
  paymentFeeCreditOneTime: 4.98,
  paymentFeeCreditInstallments: 5.31,
  paymentFeeDebit: 1.99,
  updatedAt: "",
};

export async function getStoreSettings(): Promise<StoreSettings> {
  try {
    const result = await db.from("settings").select("*").eq("id", 1).maybeSingle();
    if (result.error) {
      logUnknownError("settings-load", result.error);
      return DEFAULT_SETTINGS;
    }
    if (!result.data) return DEFAULT_SETTINGS;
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
  paymentFeeCreditOneTime: number;
  paymentFeeCreditInstallments: number;
  paymentFeeDebit: number;
};

export async function saveStoreSettings(input: StoreSettingsInput): Promise<void> {
  const result = await db.from("settings").upsert(
    {
      id: 1,
      logo: input.logo ? assertBrandingImageUrl(input.logo) : null,
      favicon: input.favicon ? assertBrandingImageUrl(input.favicon) : null,
      store_name: input.storeName.trim() || "Flor Leve",
      whatsapp: input.whatsapp.trim() || null,
      email: input.email.trim() || null,
      instagram: input.instagram.trim() || null,
      tiktok: input.tiktok.trim() || null,
      facebook: input.facebook.trim() || null,
      about_text: input.aboutText.trim() || null,
      payment_fee_credit_one_time: input.paymentFeeCreditOneTime,
      payment_fee_credit_installments: input.paymentFeeCreditInstallments,
      payment_fee_debit: input.paymentFeeDebit,
    },
    { onConflict: "id" },
  );
  if (result.error) {
    logUnknownError("settings-save", result.error);
    throw new Error("Não foi possível salvar as configurações.");
  }
}

export function getWhatsAppUrl(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (!digits) return "";
  const number = digits.length <= 11 ? `55${digits}` : digits;
  return `https://wa.me/${number}`;
}

export function getSocialUrl(value: string, network: "instagram" | "facebook" | "tiktok"): string {
  const normalized = value.trim();
  if (!normalized) return "";
  if (/^https?:\/\//i.test(normalized)) return normalized;

  const domains = {
    instagram: "instagram.com",
    facebook: "facebook.com",
    tiktok: "tiktok.com",
  };
  const handle = normalized.replace(/^@+/, "").replace(/^\/+/, "");
  return network === "tiktok"
    ? `https://${domains[network]}/@${handle}`
    : `https://${domains[network]}/${handle}`;
}
