import { supabase } from "@florleve/shared/integrations/supabase/client";

// The generated Supabase schema predates the dropshipping tables.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type SupplierType = "aliexpress" | "cjdropshipping" | "national" | "custom";
export type SupplierStatus = "connected" | "disconnected" | "error";

export type Supplier = {
  id: string;
  slug: string;
  name: string;
  type: SupplierType;
  status: SupplierStatus;
  store_url: string | null;
  last_sync_at: string | null;
  last_error: string | null;
};

export type SupplierCapabilities = {
  /** Real API integration available (credentials + supported endpoints). */
  api: boolean;
  searchProduct: boolean;
  getProduct: boolean;
  syncStock: boolean;
  syncPrice: boolean;
  createOrder: boolean;
  getTracking: boolean;
};

/**
 * Supplier adapter. Each supplier implements its own integration.
 * Methods that depend on an unavailable official API must throw
 * SupplierNotAvailableError instead of returning invented data.
 */
export interface SupplierProvider {
  readonly slug: string;
  readonly name: string;
  capabilities(): SupplierCapabilities;
  /** Public product URL on the supplier (manual/assisted purchase). */
  buyUrl(supplierProductId: string): string;
}

export class SupplierNotAvailableError extends Error {
  constructor(feature: string) {
    super(
      `Integração por API não configurada: ${feature}. Use o fluxo manual assistido no painel.`,
    );
    this.name = "SupplierNotAvailableError";
  }
}

/** AliExpress: manual/assisted operation — no API credentials configured. */
class AliExpressManualProvider implements SupplierProvider {
  readonly slug = "aliexpress";
  readonly name = "AliExpress";

  capabilities(): SupplierCapabilities {
    return {
      api: false,
      searchProduct: false,
      getProduct: false,
      syncStock: false,
      syncPrice: false,
      createOrder: false,
      getTracking: false,
    };
  }

  buyUrl(supplierProductId: string): string {
    if (/^\d+$/.test(supplierProductId)) {
      return `https://www.aliexpress.com/item/${supplierProductId}.html`;
    }
    return supplierProductId;
  }
}

const providers: SupplierProvider[] = [new AliExpressManualProvider()];

export function getSupplierProvider(slug: string): SupplierProvider | undefined {
  return providers.find((provider) => provider.slug === slug);
}

/** Extracts an AliExpress numeric product id from a URL or raw id. */
export function parseAliExpressInput(input: string): { productId: string } | { error: string } {
  const trimmed = input.trim();
  if (!trimmed) return { error: "Informe a URL ou o ID do produto." };
  if (/^\d{5,}$/.test(trimmed)) return { productId: trimmed };
  const match =
    trimmed.match(/aliexpress\.[a-z.]+\/item\/(\d+)/i) ?? trimmed.match(/\/(\d{5,})\.html/);
  if (match?.[1]) return { productId: match[1] };
  return { error: "Não foi possível identificar o ID do produto. Use a URL completa do item." };
}

export async function getSuppliers(): Promise<Supplier[]> {
  const { data, error } = await db
    .from("suppliers")
    .select("id, slug, name, type, status, store_url, last_sync_at, last_error")
    .order("name");
  if (error) throw error;
  return (data ?? []) as Supplier[];
}

export async function updateSupplier(
  id: string,
  payload: Partial<Pick<Supplier, "name" | "status" | "store_url" | "last_error">>,
) {
  const { error } = await db.from("suppliers").update(payload).eq("id", id);
  if (error) throw error;
}

// ---------------- Price rules ----------------

export type PriceRule = {
  id: string;
  name: string;
  min_cost: number;
  max_cost: number | null;
  multiplier: number;
  rounding: "none" | "to_90" | "to_99";
  min_price: number | null;
  min_margin_percent: number | null;
  active: boolean;
};

export type PriceSimulation = {
  cost: number;
  rule: PriceRule | null;
  basePrice: number;
  finalPrice: number;
  profit: number;
  marginPercent: number;
  markup: number;
  belowMinMargin: boolean;
};

export function applyRounding(value: number, rounding: PriceRule["rounding"]): number {
  if (rounding === "none") return Math.round(value * 100) / 100;
  const integer = Math.floor(value);
  const cents = rounding === "to_90" ? 0.9 : 0.99;
  const candidate = integer + cents;
  return (candidate < value ? candidate + 1 : candidate) * 1;
}

export function simulatePrice(cost: number, rules: PriceRule[]): PriceSimulation {
  const active = rules.filter((rule) => rule.active);
  const rule =
    active.find(
      (item) =>
        cost >= Number(item.min_cost) && (item.max_cost == null || cost <= Number(item.max_cost)),
    ) ?? null;
  const basePrice = rule ? cost * Number(rule.multiplier) : cost * 2;
  let finalPrice = rule
    ? applyRounding(basePrice, rule.rounding)
    : Math.round(basePrice * 100) / 100;
  if (rule?.min_price != null && finalPrice < Number(rule.min_price)) {
    finalPrice = Number(rule.min_price);
  }
  const profit = finalPrice - cost;
  const marginPercent = finalPrice > 0 ? (profit / finalPrice) * 100 : 0;
  const belowMinMargin =
    rule?.min_margin_percent != null && marginPercent < Number(rule.min_margin_percent);
  return {
    cost,
    rule,
    basePrice: Math.round(basePrice * 100) / 100,
    finalPrice: Math.round(finalPrice * 100) / 100,
    profit: Math.round(profit * 100) / 100,
    marginPercent: Math.round(marginPercent * 100) / 100,
    markup: cost > 0 ? Math.round((finalPrice / cost) * 100) / 100 : 0,
    belowMinMargin,
  };
}

export async function getPriceRules(): Promise<PriceRule[]> {
  const { data, error } = await db
    .from("price_rules")
    .select("id, name, min_cost, max_cost, multiplier, rounding, min_price, min_margin_percent, active")
    .order("min_cost", { ascending: true });
  if (error) throw error;
  return (data ?? []) as PriceRule[];
}

// ---------------- Sync / webhook logs (read-only in admin) ----------------

export type WebhookEvent = {
  id: string;
  provider: string;
  event_id: string;
  event_type: string | null;
  order_id: string | null;
  payment_id: string | null;
  status: string;
  error: string | null;
  created_at: string;
};

export type SyncLog = {
  id: string;
  kind: string;
  action: string;
  entity: string | null;
  entity_id: string | null;
  success: boolean;
  message: string | null;
  error: string | null;
  created_at: string;
};

export async function getWebhookEvents(limit = 50): Promise<WebhookEvent[]> {
  const { data, error } = await db
    .from("webhook_events")
    .select("id, provider, event_id, event_type, order_id, payment_id, status, error, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as WebhookEvent[];
}

export async function getSyncLogs(limit = 100): Promise<SyncLog[]> {
  const { data, error } = await db
    .from("sync_logs")
    .select("id, kind, action, entity, entity_id, success, message, error, created_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as SyncLog[];
}
