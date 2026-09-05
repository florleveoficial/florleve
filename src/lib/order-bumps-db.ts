import { supabase } from "@/integrations/supabase/client";
import type { Product } from "@/lib/catalog";
import { getPublicProducts } from "@/lib/catalog-db";

export type OrderBumpDiscountType = "percentage" | "fixed" | "custom";
export type OrderBumpAudience = "all" | "products" | "categories" | "minimum_cart_value";

export type OrderBump = {
  id: string;
  product_id: string;
  title: string;
  headline: string;
  description: string;
  custom_image: string | null;
  discount_type: OrderBumpDiscountType;
  discount_value: number;
  sale_price: number;
  button_text: string;
  badge_text: string | null;
  show_discount: boolean;
  position: number;
  active: boolean;
  payment_methods: string[];
  audience_type: OrderBumpAudience;
  minimum_cart_value: number;
  hide_if_in_cart: boolean;
  created_at: string;
  updated_at: string;
  condition_product_ids?: string[];
  product: Product | undefined;
};

type OrderBumpPayload = Omit<
  OrderBump,
  "id" | "created_at" | "updated_at" | "product" | "condition_product_ids"
>;

// The generated Supabase schema predates the Order Bump migration.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export async function getAdminOrderBumps(): Promise<OrderBump[]> {
  const { data, error } = await db
    .from("order_bumps")
    .select("*")
    .order("position", { ascending: true })
    .order("created_at", { ascending: false });
  if (error) throw error;

  const rows = (data ?? []) as OrderBump[];
  if (rows.length) {
    const { data: conditions } = await db
      .from("order_bump_products")
      .select("order_bump_id, product_id")
      .in(
        "order_bump_id",
        rows.map((row) => row.id),
      );
    const conditionMap = new Map<string, string[]>();
    for (const condition of conditions ?? []) {
      const current = conditionMap.get(condition.order_bump_id) ?? [];
      current.push(condition.product_id);
      conditionMap.set(condition.order_bump_id, current);
    }
    rows.forEach((row) => {
      row.condition_product_ids = conditionMap.get(row.id) ?? [];
    });
  }
  const products = await getProductsForBumps(rows);
  return attachProducts(rows, products);
}

export async function getActiveOrderBumps(paymentMethod = "pix"): Promise<OrderBump[]> {
  const { data, error } = await db
    .from("order_bumps")
    .select("*")
    .eq("active", true)
    .contains("payment_methods", [paymentMethod])
    .order("position", { ascending: true });
  if (error) throw error;

  const rows = (data ?? []) as OrderBump[];
  if (!rows.length) return [];
  const { data: conditions } = await db
    .from("order_bump_products")
    .select("order_bump_id, product_id")
    .in(
      "order_bump_id",
      rows.map((row) => row.id),
    );
  const conditionMap = new Map<string, string[]>();
  for (const condition of conditions ?? []) {
    const current = conditionMap.get(condition.order_bump_id) ?? [];
    current.push(condition.product_id);
    conditionMap.set(condition.order_bump_id, current);
  }
  rows.forEach((row) => {
    row.condition_product_ids = conditionMap.get(row.id) ?? [];
  });
  const products = await getProductsForBumps(rows);
  return attachProducts(rows, products);
}

export async function createOrderBump(payload: OrderBumpPayload, conditionProductIds: string[]) {
  const { data, error } = await db.from("order_bumps").insert(payload).select("*").single();
  if (error) throw error;
  await replaceConditions(data.id, conditionProductIds);
  return data as OrderBump;
}

export async function updateOrderBump(
  id: string,
  payload: Partial<OrderBumpPayload>,
  conditionProductIds: string[],
) {
  const { data, error } = await db
    .from("order_bumps")
    .update(payload)
    .eq("id", id)
    .select("*")
    .single();
  if (error) throw error;
  await replaceConditions(id, conditionProductIds);
  return data as OrderBump;
}

export async function deleteOrderBump(id: string) {
  const { error } = await db.from("order_bumps").delete().eq("id", id);
  if (error) throw error;
}

export async function setOrderBumpActive(id: string, active: boolean) {
  const { error } = await db.from("order_bumps").update({ active }).eq("id", id);
  if (error) throw error;
}

async function replaceConditions(orderBumpId: string, productIds: string[]) {
  const { error: deleteError } = await db
    .from("order_bump_products")
    .delete()
    .eq("order_bump_id", orderBumpId);
  if (deleteError) throw deleteError;
  if (!productIds.length) return;

  const { error } = await db
    .from("order_bump_products")
    .insert(productIds.map((productId) => ({ order_bump_id: orderBumpId, product_id: productId })));
  if (error) throw error;
}

async function getProductsForBumps(bumps: OrderBump[]) {
  const products = await getPublicProducts();
  const ids = new Set(bumps.map((bump) => bump.product_id));
  const matched = products.filter((product) => ids.has(product.id));
  if (bumps.length && matched.length !== bumps.length) {
    const missing = [...ids].filter((id) => !matched.some((p) => p.id === id));
    console.warn("[OrderBumps] Some products not found in catalog", {
      bumpProductIds: [...ids],
      matchedCount: matched.length,
      totalProducts: products.length,
      missingProductIds: missing,
    });
  }
  return matched;
}

function attachProducts(bumps: OrderBump[], products: Product[]) {
  const byId = new Map(products.map((product) => [product.id, product]));
  return bumps.map((bump) => ({ ...bump, product: byId.get(bump.product_id) })) as OrderBump[];
}

// Texto do CTA: preserva personalização do Admin; quando está vazio ou com o
// valor padrão herdado, apresenta a versão de ação ("SIM! QUERO...").
export function bumpCtaText(buttonText: string | null | undefined): string {
  const normalized = (buttonText ?? "").trim();
  if (!normalized || normalized.toUpperCase() === "APROVEITAR OFERTA") {
    return "SIM! QUERO APROVEITAR ESTA OFERTA.";
  }
  return normalized;
}

export type CheckoutPaymentMethod = "pix" | "card" | "boleto";

export type CheckoutCartLine = {
  slug: string;
  productId?: string;
  orderBumpId?: string | null;
};

// Todos os bumps ativos (sem filtro de pagamento) para o checkout filtrar
// por método no cliente. Preços continuam validados no backend.
export async function getAllActiveOrderBumps(): Promise<OrderBump[]> {
  const { data, error } = await db
    .from("order_bumps")
    .select("*")
    .eq("active", true)
    .order("position", { ascending: true });
  if (error) {
    console.error("[OrderBumps] Failed to fetch active bumps:", error.message, error);
    throw error;
  }

  const rows = (data ?? []) as OrderBump[];
  console.debug("[OrderBumps] Fetched active bumps:", rows.length);
  if (!rows.length) return [];
  const { data: conditions, error: condError } = await db
    .from("order_bump_products")
    .select("order_bump_id, product_id")
    .in(
      "order_bump_id",
      rows.map((row) => row.id),
    );
  if (condError) {
    console.error("[OrderBumps] Failed to fetch bump conditions:", condError.message);
  }
  const conditionMap = new Map<string, string[]>();
  for (const condition of conditions ?? []) {
    const current = conditionMap.get(condition.order_bump_id) ?? [];
    current.push(condition.product_id);
    conditionMap.set(condition.order_bump_id, current);
  }
  rows.forEach((row) => {
    row.condition_product_ids = conditionMap.get(row.id) ?? [];
  });
  const products = await getProductsForBumps(rows);
  console.debug("[OrderBumps] Matched products for bumps:", products.length, "of", rows.length);
  return attachProducts(rows, products);
}

// Bumps elegíveis para um método de pagamento. Linhas de bump no carrinho
// NÃO contam como "produto já no carrinho" (senão o bump sumiria ao marcar).
export function getEligibleBumps(
  bumps: OrderBump[],
  cart: CheckoutCartLine[],
  total: number,
  method: CheckoutPaymentMethod,
): OrderBump[] {
  const regularSlugs = new Set(cart.filter((line) => !line.orderBumpId).map((line) => line.slug));
  const cartProductIds = new Set(cart.flatMap((line) => (line.productId ? [line.productId] : [])));
  const result = bumps.filter(
    (bump) =>
      bump.product &&
      Array.isArray(bump.payment_methods) &&
      bump.payment_methods.includes(method) &&
      (!bump.hide_if_in_cart || !regularSlugs.has(bump.product.slug)) &&
      (bump.audience_type !== "minimum_cart_value" || total >= bump.minimum_cart_value) &&
      (bump.audience_type !== "products" ||
        (bump.condition_product_ids ?? []).some((id) => cartProductIds.has(id))),
  );
  if (bumps.length > 0 && result.length === 0) {
    for (const bump of bumps) {
      const reasons: string[] = [];
      if (!bump.product) reasons.push("product_not_found");
      if (!Array.isArray(bump.payment_methods)) reasons.push("payment_methods_not_array");
      else if (!bump.payment_methods.includes(method)) reasons.push(`payment_method_not_match(${method} not in [${bump.payment_methods}])`);
      if (bump.hide_if_in_cart && bump.product && regularSlugs.has(bump.product.slug)) reasons.push("hide_if_in_cart");
      if (bump.audience_type === "minimum_cart_value" && total < bump.minimum_cart_value) reasons.push(`min_cart_value(${total} < ${bump.minimum_cart_value})`);
      if (bump.audience_type === "products" && !(bump.condition_product_ids ?? []).some((id) => cartProductIds.has(id))) reasons.push("condition_products_not_in_cart");
      console.debug("[getEligibleBumps] bump filtered:", bump.id, bump.title, reasons.join(", ") || "unknown");
    }
  }
  return result;
}
