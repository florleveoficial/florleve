import { supabase } from "@florleve/shared/integrations/supabase/client";

// Tracking de visitantes (Live View). Sessão anônima por aba + visitante
// persistente. Sem PII sensível: nunca CPF, endereço, cartão ou token.
// Geolocalização aproximada (cidade/região) via ipapi.co com fallback offline.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type FunnelStatus = "browsing" | "cart" | "checkout" | "purchased";

const VISITOR_KEY = "florleve.analytics.visitor";
const SESSION_KEY = "florleve.analytics.session";
const GEO_KEY = "florleve.analytics.geo";
const HEARTBEAT_MS = 30000;
const ONLINE_WINDOW_MIN = 5;

function randomId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function storageGet(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key) ?? window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function getVisitorId(): string {
  if (typeof window === "undefined") return "server";
  try {
    let id = window.localStorage.getItem(VISITOR_KEY);
    if (!id) {
      id = randomId();
      window.localStorage.setItem(VISITOR_KEY, id);
    }
    return id;
  } catch {
    return randomId();
  }
}

export function getAnalyticsSessionId(): string {
  if (typeof window === "undefined") return "server";
  try {
    let id = window.sessionStorage.getItem(SESSION_KEY);
    if (!id) {
      id = randomId();
      window.sessionStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return randomId();
  }
}

export function isSessionOnline(
  lastSeen: string | null | undefined,
  minutes = ONLINE_WINDOW_MIN,
): boolean {
  if (!lastSeen) return false;
  const time = new Date(lastSeen).getTime();
  if (!Number.isFinite(time)) return false;
  return Date.now() - time <= minutes * 60 * 1000;
}

function detectDevice(): string {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  if (/Mobile|Android|iPhone|iPad/i.test(ua)) return "mobile";
  if (/Tablet/i.test(ua)) return "tablet";
  return "desktop";
}

function detectBrowser(): string {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  if (/Edg\//i.test(ua)) return "Edge";
  if (/Chrome\//i.test(ua)) return "Chrome";
  if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) return "Safari";
  if (/Firefox\//i.test(ua)) return "Firefox";
  if (/OPR\//i.test(ua)) return "Opera";
  return "other";
}

type GeoInfo = {
  country: string | null;
  state: string | null;
  city: string | null;
  latitude: number | null;
  longitude: number | null;
};

// Centroides aproximados (fallback offline quando o geo-IP falha).
const STATE_CENTROIDS: Record<
  string,
  { lat: number; lng: number; state: string; country: string }
> = {
  AC: { lat: -8.77, lng: -70.55, state: "Acre", country: "Brasil" },
  AL: { lat: -9.57, lng: -35.73, state: "Alagoas", country: "Brasil" },
  AP: { lat: 1.41, lng: -51.77, state: "Amapá", country: "Brasil" },
  AM: { lat: -3.07, lng: -60.02, state: "Amazonas", country: "Brasil" },
  BA: { lat: -12.96, lng: -38.5, state: "Bahia", country: "Brasil" },
  CE: { lat: -3.71, lng: -38.54, state: "Ceará", country: "Brasil" },
  DF: { lat: -15.78, lng: -47.93, state: "Distrito Federal", country: "Brasil" },
  ES: { lat: -20.31, lng: -40.33, state: "Espírito Santo", country: "Brasil" },
  GO: { lat: -16.64, lng: -49.31, state: "Goiás", country: "Brasil" },
  MA: { lat: -2.55, lng: -44.31, state: "Maranhão", country: "Brasil" },
  MT: { lat: -12.64, lng: -55.42, state: "Mato Grosso", country: "Brasil" },
  MS: { lat: -20.51, lng: -54.54, state: "Mato Grosso do Sul", country: "Brasil" },
  MG: { lat: -19.91, lng: -43.93, state: "Minas Gerais", country: "Brasil" },
  PA: { lat: -1.3, lng: -48.48, state: "Pará", country: "Brasil" },
  PB: { lat: -7.06, lng: -34.84, state: "Paraíba", country: "Brasil" },
  PR: { lat: -25.42, lng: -49.32, state: "Paraná", country: "Brasil" },
  PE: { lat: -8.05, lng: -34.9, state: "Pernambuco", country: "Brasil" },
  PI: { lat: -5.09, lng: -42.8, state: "Piauí", country: "Brasil" },
  RJ: { lat: -22.91, lng: -43.17, state: "Rio de Janeiro", country: "Brasil" },
  RN: { lat: -5.79, lng: -35.2, state: "Rio Grande do Norte", country: "Brasil" },
  RS: { lat: -30.03, lng: -51.2, state: "Rio Grande do Sul", country: "Brasil" },
  RO: { lat: -8.72, lng: -63.85, state: "Rondônia", country: "Brasil" },
  RR: { lat: 2.82, lng: -60.67, state: "Roraima", country: "Brasil" },
  SC: { lat: -27.59, lng: -48.55, state: "Santa Catarina", country: "Brasil" },
  SP: { lat: -23.55, lng: -46.63, state: "São Paulo", country: "Brasil" },
  SE: { lat: -10.98, lng: -37.07, state: "Sergipe", country: "Brasil" },
  TO: { lat: -10.24, lng: -48.35, state: "Tocantins", country: "Brasil" },
};

async function resolveGeo(): Promise<GeoInfo> {
  const empty: GeoInfo = {
    country: null,
    state: null,
    city: null,
    latitude: null,
    longitude: null,
  };
  if (typeof window === "undefined") return empty;
  try {
    const cached = window.sessionStorage.getItem(GEO_KEY);
    if (cached) return { ...empty, ...(JSON.parse(cached) as Partial<GeoInfo>) };
  } catch {
    // Ignora cache inválido.
  }
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4000);
    const response = await fetch("https://ipapi.co/json/", { signal: controller.signal });
    window.clearTimeout(timer);
    if (!response.ok) return empty;
    const data = (await response.json()) as {
      country_name?: string;
      region?: string;
      city?: string;
      latitude?: number;
      longitude?: number;
    };
    const geo: GeoInfo = {
      country: typeof data.country_name === "string" ? data.country_name.slice(0, 80) : null,
      state: typeof data.region === "string" ? data.region.slice(0, 80) : null,
      city: typeof data.city === "string" ? data.city.slice(0, 80) : null,
      latitude: Number.isFinite(Number(data.latitude)) ? Number(data.latitude) : null,
      longitude: Number.isFinite(Number(data.longitude)) ? Number(data.longitude) : null,
    };
    try {
      window.sessionStorage.setItem(GEO_KEY, JSON.stringify(geo));
    } catch {
      // Ignora.
    }
    return geo;
  } catch {
    return empty;
  }
}

export function stateCentroid(state: string | null): { lat: number; lng: number } | null {
  if (!state) return null;
  const key = state.trim().toUpperCase();
  const hit = STATE_CENTROIDS[key];
  return hit ? { lat: hit.lat, lng: hit.lng } : null;
}

export type SessionUpdate = {
  status: FunnelStatus;
  currentPage: string;
  productId?: string | null;
  userId?: string | null;
};

export async function upsertAnalyticsSession(update: SessionUpdate): Promise<void> {
  if (typeof window === "undefined") return;
  // Mutex no window (não no módulo): o mesmo arquivo pode ser avaliado mais
  // de uma vez (splits/HMR com URLs distintas) e cada cópia teria seu mutex.
  // Serializa chamadas da mesma aba; entre abas, o 409 cai no fallback abaixo.
  const key = "__florleve_analytics_upsert__";
  const globalScope = window as unknown as Record<string, Promise<void> | undefined>;
  const previous = globalScope[key] ?? Promise.resolve();
  let release: () => void = () => undefined;
  const ours = new Promise<void>((resolve) => (release = resolve));
  globalScope[key] = ours;
  try {
    await previous;
    await upsertAnalyticsSessionInner(update);
  } finally {
    if (globalScope[key] === ours) delete globalScope[key];
    release();
  }
}

async function upsertAnalyticsSessionInner(update: SessionUpdate): Promise<void> {
  try {
    const sessionId = getAnalyticsSessionId();
    const visitorId = getVisitorId();
    const geo = await resolveGeo();
    const referrer = (() => {
      try {
        const ref = document.referrer;
        if (!ref) return null;
        return new URL(ref).hostname.slice(0, 120);
      } catch {
        return null;
      }
    })();
    const row = {
      session_id: sessionId,
      visitor_id: visitorId,
      user_id: update.userId ?? null,
      country: geo.country,
      state: geo.state,
      city: geo.city,
      latitude: geo.latitude,
      longitude: geo.longitude,
      device: detectDevice(),
      browser: detectBrowser(),
      referrer,
      current_page: update.currentPage.slice(0, 255),
      product_id: update.productId ?? null,
      status: update.status,
      last_seen: new Date().toISOString(),
    };
    // Sem SELECT (anon não pode ler a tabela, por privacidade): a existência
    // da linha é lembrada em sessionStorage (mesmo ciclo de vida da sessão).
    // INSERT primeiro (caso comum: aba nova), 409 => linha existe => UPDATE.
    let rowExists = false;
    try {
      rowExists = window.sessionStorage.getItem(`${SESSION_KEY}:${sessionId}:row`) === "1";
    } catch {
      rowExists = false;
    }
    if (rowExists) {
      await heartbeatAnalyticsSession(update);
      return;
    }
    const markRowExists = () => {
      try {
        window.sessionStorage.setItem(`${SESSION_KEY}:${sessionId}:row`, "1");
      } catch {
        // Sem persistência: segue com fallback abaixo.
      }
    };
    const inserted = await db.from("analytics_sessions").insert(row);
    if (!inserted.error) {
      markRowExists();
      return;
    }
    const code = String((inserted.error as { code?: unknown })?.code ?? inserted.error);
    if (code.includes("23505") || code.includes("409")) {
      // Linha já existe (reload/HMR/corrida): marca e atualiza por cima.
      markRowExists();
      await heartbeatAnalyticsSession(update);
      return;
    }
    throw inserted.error;
  } catch {
    // Tracking nunca quebra a loja.
  }
}

export async function heartbeatAnalyticsSession(update: SessionUpdate): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    // RPC segura (nunca PATCH direto): atualiza só last_seen/current_page/
    // status da própria sessão; user_id vem de auth.uid() no servidor.
    const { error } = await db.rpc("analytics_heartbeat", {
      p_session_id: getAnalyticsSessionId(),
      p_current_page: update.currentPage,
      p_status: update.status,
    });
    if (error) throw error;
  } catch {
    // Silencioso.
  }
}

export async function trackAnalyticsEvent(input: {
  type:
    | "page_view"
    | "product_view"
    | "add_to_cart"
    | "remove_from_cart"
    | "checkout_started"
    | "payment_started"
    | "purchase"
    | "session_end";
  productId?: string | null;
  orderId?: string | null;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  if (typeof window === "undefined") return;
  try {
    const safeMetadata: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(input.metadata ?? {})) {
      if (["string", "number", "boolean"].includes(typeof value)) safeMetadata[key] = value;
    }
    const { error } = await db.from("analytics_events").insert({
      session_id: getAnalyticsSessionId(),
      event_type: input.type,
      product_id: input.productId ?? null,
      order_id: input.orderId ?? null,
      metadata: safeMetadata,
    });
    if (error) throw error;
  } catch {
    // Silencioso.
  }
}

export { HEARTBEAT_MS, storageGet };

export async function trackProductView(productId: string): Promise<void> {
  await trackAnalyticsEvent({ type: "product_view", productId });
}

export async function trackPurchase(orderId: string): Promise<void> {
  await trackAnalyticsEvent({ type: "purchase", orderId });
}
