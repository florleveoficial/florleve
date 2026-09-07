import { supabase } from "@florleve/shared/integrations/supabase/client";
import { isSessionOnline } from "@florleve/shared/lib/analytics";

// Leitura de analytics (somente ADMIN via RLS). Agregações no cliente sobre
// janelas limitadas; realtime atualiza por evento (sem polling agressivo).

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type LivePeriod = "today" | "7d" | "30d" | "90d";

export type AnalyticsSession = {
  id: string;
  session_id: string;
  visitor_id: string;
  user_id: string | null;
  country: string | null;
  state: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
  device: string | null;
  browser: string | null;
  current_page: string | null;
  product_id: string | null;
  status: string;
  started_at: string;
  last_seen: string;
};

export type LiveOrder = {
  id: string;
  total: number;
  payment_status: string;
  email: string | null;
  customer_id: string | null;
  created_at: string;
  shipping_state: string | null;
  shipping_city: string | null;
};

export type LiveOrderItem = {
  order_id: string;
  product_id: string | null;
  product_name: string;
  quantity: number;
  total_price: number;
};

export function periodStart(period: LivePeriod): Date {
  const now = new Date();
  if (period === "today") {
    const start = new Date(now);
    start.setHours(0, 0, 0, 0);
    return start;
  }
  const days = period === "7d" ? 7 : period === "30d" ? 30 : 90;
  return new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
}

export function periodLabel(period: LivePeriod): string {
  if (period === "today") return "Hoje";
  if (period === "7d") return "Últimos 7 dias";
  if (period === "30d") return "Últimos 30 dias";
  return "Últimos 90 dias";
}

export function locationLabel(
  session: Pick<AnalyticsSession, "country" | "state" | "city">,
): string {
  const parts = [session.country, session.state, session.city].filter((part): part is string =>
    Boolean(part && part.trim()),
  );
  return parts.length ? parts.join(" · ") : "Local desconhecido";
}

async function fetchSessions(from: Date): Promise<AnalyticsSession[]> {
  const { data, error } = await db
    .from("analytics_sessions")
    .select(
      "id, session_id, visitor_id, user_id, country, state, city, latitude, longitude, device, browser, current_page, product_id, status, started_at, last_seen",
    )
    .gte("created_at", from.toISOString())
    .order("last_seen", { ascending: false })
    .limit(500);
  if (error) throw error;
  return (data ?? []) as AnalyticsSession[];
}

async function fetchOrders(from: Date): Promise<LiveOrder[]> {
  const { data, error } = await db
    .from("orders")
    .select("id, total, payment_status, email, customer_id, created_at, shipping_address")
    .gte("created_at", from.toISOString())
    .order("created_at", { ascending: false })
    .limit(500);
  if (error) throw error;
  return ((data ?? []) as Array<LiveOrder & { shipping_address?: unknown }>).map((order) => {
    const address =
      order.shipping_address && typeof order.shipping_address === "object"
        ? (order.shipping_address as Record<string, unknown>)
        : {};
    const state = typeof address["state"] === "string" ? (address["state"] as string) : null;
    const city = typeof address["city"] === "string" ? (address["city"] as string) : null;
    return {
      id: order.id,
      total: Number(order.total) || 0,
      payment_status: order.payment_status,
      email: order.email,
      customer_id: order.customer_id,
      created_at: order.created_at,
      shipping_state: state,
      shipping_city: city,
    };
  });
}

async function fetchOrderItems(orderIds: string[]): Promise<LiveOrderItem[]> {
  const out: LiveOrderItem[] = [];
  for (let i = 0; i < orderIds.length; i += 100) {
    const batch = orderIds.slice(i, i + 100);
    const { data, error } = await db
      .from("order_items")
      .select("order_id, product_id, product_name, quantity, total_price")
      .in("order_id", batch);
    if (error) throw error;
    for (const row of (data ?? []) as LiveOrderItem[]) {
      out.push({
        ...row,
        quantity: Number(row.quantity) || 0,
        total_price: Number(row.total_price) || 0,
      });
    }
  }
  return out;
}

export type LiveData = {
  visitorsNow: AnalyticsSession[];
  sessions: AnalyticsSession[];
  orders: LiveOrder[];
  approvedOrders: LiveOrder[];
  salesTotal: number;
  funnel: { cart: number; checkout: number; purchased: number };
  byLocation: { label: string; count: number; lat: number | null; lng: number | null }[];
  newCustomers: number;
  returningCustomers: number;
  byProduct: { name: string; qty: number; total: number; share: number }[];
  sessionsSeries: { label: string; value: number }[];
  ordersSeries: { label: string; value: number }[];
};

function identityOf(order: LiveOrder): string | null {
  if (order.customer_id) return `id:${order.customer_id}`;
  const email = (order.email ?? "").trim().toLowerCase();
  return email ? `email:${email}` : null;
}

function bucketize(
  dates: Date[],
  from: Date,
  period: LivePeriod,
): { label: string; value: number }[] {
  const buckets = period === "today" ? 8 : period === "7d" ? 7 : 10;
  const now = Date.now();
  const span = Math.max(1, now - from.getTime());
  const counts = new Array<number>(buckets).fill(0);
  for (const date of dates) {
    const ratio = (date.getTime() - from.getTime()) / span;
    const index = Math.min(buckets - 1, Math.max(0, Math.floor(ratio * buckets)));
    counts[index] = (counts[index] ?? 0) + 1;
  }
  return counts.map((value, index) => {
    const time = new Date(from.getTime() + (span / buckets) * (index + 1));
    const label =
      period === "today"
        ? `${String(time.getHours()).padStart(2, "0")}h`
        : time.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
    return { label, value };
  });
}

export async function getLiveData(period: LivePeriod): Promise<LiveData> {
  const from = periodStart(period);
  const [sessions, orders] = await Promise.all([fetchSessions(from), fetchOrders(from)]);
  const visitorsNow = sessions.filter((session) => isSessionOnline(session.last_seen));
  const approvedOrders = orders.filter((order) => order.payment_status === "approved");
  const salesTotal = approvedOrders.reduce((sum, order) => sum + order.total, 0);

  const funnel = {
    cart: sessions.filter((s) => s.status === "cart" && isSessionOnline(s.last_seen)).length,
    checkout: sessions.filter((s) => s.status === "checkout" && isSessionOnline(s.last_seen))
      .length,
    purchased: approvedOrders.length,
  };

  const locationMap = new Map<string, { count: number; lat: number | null; lng: number | null }>();
  for (const session of sessions) {
    const label = locationLabel(session);
    const current = locationMap.get(label) ?? { count: 0, lat: null, lng: null };
    current.count += 1;
    if (current.lat == null && typeof session.latitude === "number") {
      current.lat = session.latitude;
      current.lng = typeof session.longitude === "number" ? session.longitude : null;
    }
    locationMap.set(label, current);
  }
  const byLocation = [...locationMap.entries()]
    .map(([label, info]) => ({ label, ...info }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  // Novo x recorrente: identidade (customer_id ou email) com pedido anterior.
  const seenIdentities = new Set<string>();
  let returningCustomers = 0;
  let newCustomers = 0;
  const sorted = [...approvedOrders].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  );
  for (const order of sorted) {
    const identity = identityOf(order);
    if (!identity) {
      newCustomers += 1;
      continue;
    }
    if (seenIdentities.has(identity)) returningCustomers += 1;
    else {
      seenIdentities.add(identity);
      newCustomers += 1;
    }
  }

  const approvedIds = new Set(approvedOrders.map((order) => order.id));
  const items = (await fetchOrderItems([...approvedIds])).filter((item) =>
    approvedIds.has(item.order_id),
  );
  const productMap = new Map<string, { name: string; qty: number; total: number }>();
  for (const item of items) {
    const key = item.product_id ?? item.product_name;
    const current = productMap.get(key) ?? { name: item.product_name, qty: 0, total: 0 };
    current.qty += item.quantity;
    current.total += item.total_price;
    productMap.set(key, current);
  }
  const byProduct = [...productMap.values()]
    .sort((a, b) => b.total - a.total)
    .slice(0, 8)
    .map((row) => ({ ...row, share: salesTotal > 0 ? (row.total / salesTotal) * 100 : 0 }));

  return {
    visitorsNow,
    sessions,
    orders,
    approvedOrders,
    salesTotal,
    funnel,
    byLocation,
    newCustomers,
    returningCustomers,
    byProduct,
    sessionsSeries: bucketize(
      sessions.map((s) => new Date(s.started_at)).filter((d) => Number.isFinite(d.getTime())),
      from,
      period,
    ),
    ordersSeries: bucketize(
      approvedOrders.map((o) => new Date(o.created_at)).filter((d) => Number.isFinite(d.getTime())),
      from,
      period,
    ),
  };
}
