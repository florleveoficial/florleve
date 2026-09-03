import { supabase } from "@/integrations/supabase/client";
import {
  DEFAULT_PAYMENT_FEE_SETTINGS,
  getOrderStatusLabel,
  getPaymentFee,
  getPaymentMethodLabel,
  type Order,
} from "@/lib/admin-orders";

export type DashboardPeriod = "yesterday" | "today" | "month" | "30days" | "lastmonth" | "all";

export type DashboardOrder = Pick<
  Order,
  | "id"
  | "order_number"
  | "total"
  | "payment_method"
  | "payment_status"
  | "fulfillment_status"
  | "created_at"
  | "card_installments"
> & {
  order_items?: Array<{
    id: string;
    product_id: string;
    variant_id: string | null;
    product_name: string;
    quantity: number;
    supplier_cost_total_snapshot: number | null;
    total_price: number;
  }>;
};

export type DashboardMetrics = {
  orders: DashboardOrder[];
  previousOrders: DashboardOrder[];
  checkoutSessions: CheckoutSession[];
  rangeLabel: string;
};

export type CheckoutSession = {
  status: "active" | "abandoned" | "converted";
  created_at: string;
  updated_at: string;
  converted_order_id: string | null;
};

export function getDashboardRange(period: DashboardPeriod, date: string, dateTo = date) {
  if (date) {
    const from = new Date(`${date}T00:00:00`);
    const to = new Date(`${dateTo || date}T23:59:59.999`);
    return {
      from: from.toISOString(),
      to: to.toISOString(),
      label: from.toLocaleDateString("pt-BR"),
    };
  }
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (period === "today") return range(today, today, "Hoje");
  if (period === "yesterday") {
    const day = new Date(today.getTime() - 86400000);
    return range(day, day, "Ontem");
  }
  if (period === "month")
    return range(new Date(now.getFullYear(), now.getMonth(), 1), now, "Mês atual");
  if (period === "30days")
    return range(new Date(now.getTime() - 30 * 86400000), now, "Últimos 30 dias");
  if (period === "lastmonth") {
    const from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return range(from, new Date(now.getFullYear(), now.getMonth(), 0), "Último mês");
  }
  return { from: undefined, to: undefined, label: "Todo o período" };
}

function range(from: Date, to: Date, label: string) {
  const end = new Date(to);
  end.setHours(23, 59, 59, 999);
  return { from: from.toISOString(), to: end.toISOString(), label };
}

export async function getDashboardMetrics(
  period: DashboardPeriod,
  date: string,
  dateTo = date,
): Promise<DashboardMetrics> {
  const current = getDashboardRange(period, date, dateTo);
  const orders = await queryOrders(current.from, current.to);
  const checkoutSessions = await queryCheckoutSessions(current.from, current.to);
  const refunded = orders.filter((order) => order.payment_status === "refunded");
  const chargebacks = orders.filter((order) =>
    ["charged_back", "chargeback", "disputed"].includes(order.payment_status),
  );
  console.info("[DASHBOARD REFUNDS]", { count: refunded.length });
  console.info("[DASHBOARD CHARGEBACKS]", { count: chargebacks.length });
  if (!current.from || period === "all")
    return { orders, previousOrders: [], checkoutSessions, rangeLabel: current.label };

  const start = new Date(current.from).getTime();
  const end = new Date(current.to!).getTime();
  let previous: DashboardOrder[] = [];
  try {
    previous = await queryOrders(
      new Date(start - (end - start + 1)).toISOString(),
      new Date(start - 1).toISOString(),
    );
  } catch (error) {
    console.error("[DASHBOARD OPTIONAL ERROR] previous period query", error);
  }
  return { orders, previousOrders: previous, checkoutSessions, rangeLabel: current.label };
}

async function queryCheckoutSessions(from?: string, to?: string): Promise<CheckoutSession[]> {
  try {
    // Checkout sessions are optional until the migration is applied remotely.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let query = (supabase as any)
      .from("checkout_sessions")
      .select("status, created_at, updated_at, converted_order_id")
      .order("created_at", { ascending: true });
    if (from) query = query.gte("created_at", from);
    if (to) query = query.lte("created_at", to);
    const { data, error } = await query;
    if (error) throw error;
    console.info("[DASHBOARD CARTS]", { status: "ok", count: data?.length ?? 0 });
    return (data as CheckoutSession[]) ?? [];
  } catch (error) {
    console.error("[DASHBOARD CARTS]", safeSupabaseError(error));
    return [];
  }
}

async function queryOrders(from?: string, to?: string) {
  // Orders are essential; item snapshots are optional for older records.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let query = (supabase as any)
    .from("orders")
    .select(
      "id, order_number, total, payment_method, payment_status, fulfillment_status, created_at",
    )
    .order("created_at", { ascending: true });
  if (from) query = query.gte("created_at", from);
  if (to) query = query.lte("created_at", to);
  const { data, error } = await query;
  if (error) {
    console.error("[DASHBOARD ORDERS ERROR]", {
      message: error?.message,
      code: error?.code,
      details: error?.details,
      hint: error?.hint,
    });
    throw error;
  }
  const orders = (data as DashboardOrder[]) ?? [];
  console.info("[DASHBOARD ORDERS]", { status: "ok", count: orders.length });
  if (!orders.length) return orders;
  await queryOrderUtm(orders);

  try {
    // The base item columns are available in the original orders migration.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: items, error: itemsError } = await (supabase as any)
      .from("order_items")
      .select("id, order_id, product_id, variant_id, product_name, quantity, total_price")
      .in(
        "order_id",
        orders.map((order) => order.id),
      );
    if (itemsError) throw itemsError;
    const byOrder = new Map<string, NonNullable<DashboardOrder["order_items"]>>();
    for (const item of items ?? []) {
      const current = byOrder.get(item.order_id) ?? [];
      current.push(item);
      byOrder.set(item.order_id, current);
    }
    const result = orders.map((order) => ({ ...order, order_items: byOrder.get(order.id) ?? [] }));
    await enrichFinancialFields(result);
    console.info("[DASHBOARD FINANCIAL]", { status: "ok" });
    return result;
  } catch (optionalError) {
    console.error("[DASHBOARD OPTIONAL ERROR] order_items query", optionalError);
    return orders;
  }
}

async function queryOrderUtm(orders: DashboardOrder[]) {
  try {
    // Attribution is optional and never blocks the order metrics.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any)
      .from("orders")
      .select("id, utm_source, utm_medium, utm_campaign, utm_content, utm_term")
      .in(
        "id",
        orders.map((order) => order.id),
      );
    if (error) throw error;
    console.info("[DASHBOARD UTM]", { status: "ok" });
  } catch (error) {
    console.error("[DASHBOARD UTM]", safeSupabaseError(error));
  }
}

async function enrichFinancialFields(orders: DashboardOrder[]) {
  try {
    // Financial snapshots are optional while older deployments finish migrations.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any)
      .from("orders")
      .select("id, payment_fee_amount_snapshot, card_installments")
      .in(
        "id",
        orders.map((order) => order.id),
      );
    if (error) throw error;
    const fields = new Map(
      (data ?? []).map((row: DashboardOrder & { id: string }) => [row.id, row]),
    );
    for (const order of orders) Object.assign(order, fields.get(order.id) ?? {});
  } catch (error) {
    console.error("[DASHBOARD FINANCIAL]", safeSupabaseError(error));
  }

  const items = orders.flatMap((order) => order.order_items ?? []);
  try {
    // Snapshot columns are optional. Current catalog costs cover older orders.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any)
      .from("order_items")
      .select("id, supplier_cost_total_snapshot")
      .in(
        "order_id",
        orders.map((order) => order.id),
      );
    if (error) throw error;
    const snapshots = new Map<string, number | null>(
      (data ?? []).map((row: { id: string; supplier_cost_total_snapshot: number | null }) => [
        row.id,
        row.supplier_cost_total_snapshot,
      ]),
    );
    for (const order of orders) {
      order.order_items = (order.order_items ?? []).map((item) => ({
        ...item,
        supplier_cost_total_snapshot: snapshots.get(item.id) ?? null,
      }));
    }
  } catch (error) {
    console.error("[DASHBOARD FINANCIAL] order item snapshots", safeSupabaseError(error));
  }

  const productIds = [...new Set(items.map((item) => item.product_id))];
  const variantIds = [
    ...new Set(items.map((item) => item.variant_id).filter((id): id is string => Boolean(id))),
  ];
  if (!productIds.length && !variantIds.length) return;
  try {
    type OptionalCostQuery = {
      select: (columns: string) => {
        in: (
          column: string,
          values: string[],
        ) => Promise<{
          data: unknown[] | null;
          error: unknown;
        }>;
      };
    };
    const fromOptionalTable = (table: string) =>
      (supabase.from as unknown as (table: string) => OptionalCostQuery)(table);
    const [{ data: products, error: productsError }, { data: variants, error: variantsError }] =
      await Promise.all([
        fromOptionalTable("products").select("id, cost_price").in("id", productIds),
        fromOptionalTable("product_variants").select("id, cost").in("id", variantIds),
      ]);
    if (productsError) throw productsError;
    if (variantsError) throw variantsError;
    const productCosts = new Map(
      ((products as Array<{ id: string; cost_price: number | null }> | null) ?? []).map((row) => [
        row.id,
        row.cost_price,
      ]),
    );
    const variantCosts = new Map(
      ((variants as Array<{ id: string; cost: number | null }> | null) ?? []).map((row) => [
        row.id,
        row.cost,
      ]),
    );
    for (const order of orders) {
      order.order_items = (order.order_items ?? []).map((item) => {
        const unitCost =
          variantCosts.get(item.variant_id ?? "") ?? productCosts.get(item.product_id);
        return {
          ...item,
          supplier_cost_total_snapshot:
            item.supplier_cost_total_snapshot ??
            (unitCost == null ? null : Number(unitCost) * Number(item.quantity)),
        };
      });
    }
  } catch (error) {
    console.error("[DASHBOARD FINANCIAL] current catalog costs", safeSupabaseError(error));
  }
}

function safeSupabaseError(error: unknown) {
  const value = error as { message?: string; code?: string; details?: string; hint?: string };
  return {
    message: value?.message,
    code: value?.code,
    details: value?.details,
    hint: value?.hint,
  };
}

export function isApprovedOrder(order: DashboardOrder) {
  return order.payment_status === "approved" && order.fulfillment_status !== "cancelled";
}

export function orderRevenue(order: DashboardOrder) {
  const total = Number(order.total || 0);
  return isApprovedOrder(order) && Number.isFinite(total) && total > 0 ? total : 0;
}

export function orderFee(order: DashboardOrder) {
  if (!isApprovedOrder(order)) return 0;
  const snapshot = Number(
    (order as DashboardOrder & { payment_fee_amount_snapshot?: number })
      .payment_fee_amount_snapshot ?? NaN,
  );
  if (Number.isFinite(snapshot)) return snapshot;
  const fee = getPaymentFee(order, DEFAULT_PAYMENT_FEE_SETTINGS);
  return fee ? Number(((Number(order.total || 0) * fee.rate) / 100).toFixed(2)) : 0;
}

export function orderCost(order: DashboardOrder) {
  return isApprovedOrder(order)
    ? (order.order_items ?? []).reduce(
        (sum, item) => sum + Number(item.supplier_cost_total_snapshot || 0),
        0,
      )
    : 0;
}

export function summarize(orders: DashboardOrder[]) {
  const approved = orders.filter(isApprovedOrder);
  const revenue = approved.reduce((sum, order) => sum + orderRevenue(order), 0);
  const fees = approved.reduce((sum, order) => sum + orderFee(order), 0);
  const costs = approved.reduce((sum, order) => sum + orderCost(order), 0);
  const refundedOrders = orders.filter((order) => order.payment_status === "refunded");
  const chargebackOrders = orders.filter((order) =>
    ["charged_back", "chargeback", "disputed"].includes(order.payment_status),
  );
  return {
    approved: approved.length,
    revenue,
    net: revenue - fees,
    margin: revenue - fees - costs,
    supplierCosts: costs,
    paymentFees: fees,
    marginPercentage: revenue ? ((revenue - fees - costs) / revenue) * 100 : 0,
    pending: orders.filter((order) => ["pending", "in_process"].includes(order.payment_status))
      .length,
    refunded: refundedOrders.length,
    chargebacks: chargebackOrders.length,
    refundedAmount: orders
      .filter((order) => order.payment_status === "refunded")
      .reduce((sum, order) => sum + Number(order.total || 0), 0),
    chargebackAmount: chargebackOrders.reduce((sum, order) => sum + Number(order.total || 0), 0),
    cancelled: orders.filter((order) => order.payment_status === "cancelled").length,
    fulfillment: {
      preparing: orders.filter((order) =>
        ["pending", "processing", "preparing"].includes(order.fulfillment_status),
      ).length,
      shipped: orders.filter((order) => ["shipping", "shipped"].includes(order.fulfillment_status))
        .length,
      delivered: orders.filter((order) => order.fulfillment_status === "delivered").length,
      returned: orders.filter((order) =>
        ["returned", "refunded", "devolvido"].includes(order.fulfillment_status),
      ).length,
    },
    averageTicket: approved.length ? revenue / approved.length : 0,
  };
}

export function abandonedSessionCount(sessions: CheckoutSession[]) {
  const cutoff = Date.now() - 60 * 60 * 1000;
  return sessions.filter(
    (session) =>
      session.status === "abandoned" ||
      (session.status === "active" && new Date(session.updated_at).getTime() < cutoff),
  ).length;
}

export function groupRevenue(
  orders: DashboardOrder[],
  period?: DashboardPeriod,
  date?: string,
  dateTo?: string,
) {
  const groups = new Map<string, { label: string; revenue: number; orders: number }>();
  const selectedRange = period ? getDashboardRange(period, date ?? "", dateTo) : undefined;
  const hourly = Boolean(date) || period === "today" || period === "yesterday";
  if (selectedRange?.from && selectedRange.to) {
    const from = new Date(selectedRange.from).getTime();
    const to = new Date(selectedRange.to).getTime();
    const step = hourly ? 3600000 : 86400000;
    for (let time = from; time <= to; time += step) {
      const point = new Date(time);
      const key = hourly ? point.toISOString().slice(0, 13) : point.toISOString().slice(0, 10);
      groups.set(key, {
        label: hourly
          ? point.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
          : point.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
        revenue: 0,
        orders: 0,
      });
    }
  }
  for (const order of orders) {
    const createdAt = new Date(order.created_at);
    const key = hourly
      ? createdAt.toISOString().slice(0, 13)
      : createdAt.toISOString().slice(0, 10);
    const current = groups.get(key) ?? {
      label: hourly
        ? createdAt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
        : createdAt.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
      revenue: 0,
      orders: 0,
    };
    current.revenue += orderRevenue(order);
    current.orders += isApprovedOrder(order) ? 1 : 0;
    groups.set(key, current);
  }
  return [...groups.values()];
}

export function groupCounts(
  orders: DashboardOrder[],
  key: "payment_method" | "payment_status" | "fulfillment_status",
) {
  const counts = new Map<string, number>();
  for (const order of orders) counts.set(order[key], (counts.get(order[key]) ?? 0) + 1);
  return [...counts.entries()].map(([value, count]) => ({
    value:
      key === "payment_method"
        ? getPaymentMethodLabel(value)
        : key === "payment_status"
          ? getOrderStatusLabel(value)
          : value,
    count,
  }));
}
