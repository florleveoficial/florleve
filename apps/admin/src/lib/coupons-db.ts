import { supabase } from "@florleve/shared/integrations/supabase/client";

// Cupons Flor Leve — acesso a dados (admin) + validação no backend (checkout).
// O desconto exibido no checkout SEMPRE vem da Edge Function coupons-validate,
// que recalcula o subtotal com preços reais do banco. O frontend nunca calcula.

export type CouponType = "percentual" | "valor_fixo";

export type Coupon = {
  id: string;
  code: string;
  type: CouponType;
  value: number;
  min_purchase: number;
  max_discount: number | null;
  starts_at: string | null;
  expires_at: string | null;
  usage_limit_total: number | null;
  usage_limit_per_customer: number | null;
  active: boolean;
  usage_count: number;
  created_at: string;
  updated_at: string;
};

export type CouponFormData = {
  code: string;
  type: CouponType;
  value: string;
  min_purchase: string;
  max_discount: string;
  starts_at: string;
  expires_at: string;
  usage_limit_total: string;
  usage_limit_per_customer: string;
  active: boolean;
};

export function emptyCouponForm(): CouponFormData {
  return {
    code: "",
    type: "percentual",
    value: "",
    min_purchase: "",
    max_discount: "",
    starts_at: "",
    expires_at: "",
    usage_limit_total: "",
    usage_limit_per_customer: "",
    active: true,
  };
}

export function couponFromRow(row: Coupon): CouponFormData {
  return {
    code: row.code,
    type: row.type,
    value: String(row.value),
    min_purchase: row.min_purchase ? String(row.min_purchase) : "",
    max_discount: row.max_discount != null ? String(row.max_discount) : "",
    starts_at: row.starts_at ? toLocalInputValue(row.starts_at) : "",
    expires_at: row.expires_at ? toLocalInputValue(row.expires_at) : "",
    usage_limit_total: row.usage_limit_total != null ? String(row.usage_limit_total) : "",
    usage_limit_per_customer:
      row.usage_limit_per_customer != null ? String(row.usage_limit_per_customer) : "",
    active: row.active,
  };
}

function toLocalInputValue(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

// Código: maiúsculo, sem espaços. Ex.: " bemvindo10 " -> "BEMVINDO10".
export function normalizeCouponCodeLocal(code: string): string {
  return code.trim().replace(/\s+/g, "").toUpperCase();
}

export function validateCouponForm(form: CouponFormData): string | null {
  const code = normalizeCouponCodeLocal(form.code);
  if (!code) return "Informe o código do cupom.";
  if (!/^[A-Z0-9_-]{3,32}$/.test(code)) {
    return "O código deve ter 3 a 32 caracteres (letras, números, - ou _).";
  }
  const value = Number(form.value);
  if (!Number.isFinite(value) || value <= 0) return "Informe um valor de desconto maior que zero.";
  if (form.type === "percentual" && value > 100) {
    return "O percentual de desconto não pode passar de 100%.";
  }
  const minPurchase = form.min_purchase.trim() === "" ? 0 : Number(form.min_purchase);
  if (!Number.isFinite(minPurchase) || minPurchase < 0) {
    return "Valor mínimo da compra inválido.";
  }
  if (form.max_discount.trim() !== "") {
    const maxDiscount = Number(form.max_discount);
    if (!Number.isFinite(maxDiscount) || maxDiscount <= 0) {
      return "Desconto máximo inválido.";
    }
  }
  for (const field of ["usage_limit_total", "usage_limit_per_customer"] as const) {
    if (form[field].trim() !== "") {
      const limit = Number(form[field]);
      if (!Number.isInteger(limit) || limit <= 0)
        return "Limites de uso devem ser inteiros maiores que zero.";
    }
  }
  if (form.starts_at && form.expires_at && new Date(form.starts_at) > new Date(form.expires_at)) {
    return "A data de início deve ser anterior à validade.";
  }
  return null;
}

function toPayload(form: CouponFormData) {
  const optionalNumber = (raw: string): number | null => (raw.trim() === "" ? null : Number(raw));
  const optionalDate = (raw: string): string | null =>
    raw.trim() === "" ? null : new Date(raw).toISOString();
  return {
    code: normalizeCouponCodeLocal(form.code),
    type: form.type,
    value: Number(form.value),
    min_purchase: form.min_purchase.trim() === "" ? 0 : Number(form.min_purchase),
    max_discount: optionalNumber(form.max_discount),
    starts_at: optionalDate(form.starts_at),
    expires_at: optionalDate(form.expires_at),
    usage_limit_total: optionalNumber(form.usage_limit_total),
    usage_limit_per_customer: optionalNumber(form.usage_limit_per_customer),
    active: form.active,
  };
}

// O schema gerado do Supabase é anterior à migration de cupons.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export async function getAdminCoupons(): Promise<Coupon[]> {
  const { data, error } = await db
    .from("coupons")
    .select(
      "id, code, type, value, min_purchase, max_discount, starts_at, expires_at, usage_limit_total, usage_limit_per_customer, active, usage_count, created_at, updated_at",
    )
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as Coupon[];
}

export async function createCoupon(form: CouponFormData): Promise<Coupon> {
  const validation = validateCouponForm(form);
  if (validation) throw new Error(validation);
  const { data, error } = await db.from("coupons").insert(toPayload(form)).select("*").single();
  if (error) {
    if (String(error.code) === "23505" || /duplicate/i.test(String(error.message))) {
      throw new Error("Já existe um cupom com este código.");
    }
    throw error;
  }
  return data as Coupon;
}

export async function updateCoupon(id: string, form: CouponFormData): Promise<Coupon> {
  const validation = validateCouponForm(form);
  if (validation) throw new Error(validation);
  const { data, error } = await db
    .from("coupons")
    .update(toPayload(form))
    .eq("id", id)
    .select("*")
    .single();
  if (error) {
    if (String(error.code) === "23505" || /duplicate/i.test(String(error.message))) {
      throw new Error("Já existe um cupom com este código.");
    }
    throw error;
  }
  return data as Coupon;
}

export async function deleteCoupon(id: string): Promise<void> {
  const { error } = await db.from("coupons").delete().eq("id", id);
  if (error) throw error;
}

export async function setCouponActive(id: string, active: boolean): Promise<void> {
  const { error } = await db.from("coupons").update({ active }).eq("id", id);
  if (error) throw error;
}

/* -------------------------------------------------------------------------- */
/* Validação no checkout (backend)                                            */
/* -------------------------------------------------------------------------- */

export type CheckoutCouponItem = {
  productId: string;
  variantId?: string | null;
  quantity: number;
  orderBumpId?: string | null;
};

export type CouponValidation =
  | {
      valid: true;
      code: string;
      discountAmount: number;
      subtotal: number;
      shipping: number;
      total: number;
    }
  | { valid: false; message: string };

export async function validateCouponCheckout(
  code: string,
  items: CheckoutCouponItem[],
  shippingCost: number,
): Promise<CouponValidation> {
  const normalized = normalizeCouponCodeLocal(code);
  if (!normalized) return { valid: false, message: "Digite seu cupom." };
  const {
    data: { session },
  } = await supabase.auth.getSession();
  if (!session?.access_token) {
    return { valid: false, message: "Entre na sua conta para usar o cupom." };
  }
  const response = await fetch(
    `${import.meta.env["VITE_SUPABASE_URL"]}/functions/v1/coupons-validate`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({ code: normalized, items, shippingCost }),
    },
  );
  const data = (await response.json()) as CouponValidation & { error?: string };
  if (!response.ok) return { valid: false, message: "Não foi possível validar o cupom." };
  if (!data.valid) return { valid: false, message: data.message || "Cupom inválido." };
  return data;
}
