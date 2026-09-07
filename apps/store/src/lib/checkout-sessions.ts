import { supabase } from "@florleve/shared/integrations/supabase/client";

export type CheckoutAttribution = {
  utm_source: string | null;
  utm_medium: string | null;
  utm_campaign: string | null;
  utm_content: string | null;
  utm_term: string | null;
};

const SESSION_KEY = "florleve.checkout-session-id";
const ATTRIBUTION_KEY = "florleve.checkout-attribution";

export function getCheckoutSessionId() {
  if (typeof window === "undefined") return "";
  let id = window.sessionStorage.getItem(SESSION_KEY);
  if (!id) {
    id = crypto.randomUUID();
    window.sessionStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

export function captureCheckoutAttribution(): CheckoutAttribution {
  const empty: CheckoutAttribution = {
    utm_source: null,
    utm_medium: null,
    utm_campaign: null,
    utm_content: null,
    utm_term: null,
  };
  if (typeof window === "undefined") return empty;
  const params = new URLSearchParams(window.location.search);
  const stored = JSON.parse(
    window.sessionStorage.getItem(ATTRIBUTION_KEY) || "null",
  ) as CheckoutAttribution | null;
  const attribution = { ...empty, ...stored };
  for (const key of Object.keys(empty) as Array<keyof CheckoutAttribution>) {
    const value = params.get(key)?.trim();
    if (value) attribution[key] = value.slice(0, 255);
  }
  window.sessionStorage.setItem(ATTRIBUTION_KEY, JSON.stringify(attribution));
  return attribution;
}

export async function upsertCheckoutSession(input: {
  cartItems: unknown[];
  cartTotal: number;
  step: string;
  email?: string;
  phone?: string;
}) {
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return;
  const attribution = captureCheckoutAttribution();
  const { error } = await supabase.from("checkout_sessions" as never).upsert(
    {
      session_id: getCheckoutSessionId(),
      user_id: auth.user.id,
      customer_email: input.email?.trim().toLowerCase() || null,
      customer_phone: input.phone || null,
      cart_items: input.cartItems,
      cart_total: Number(input.cartTotal || 0),
      checkout_step: input.step,
      status: "active",
      ...attribution,
    } as never,
    { onConflict: "session_id" },
  );
  if (error) console.error("[CHECKOUT SESSION ERROR]", safeError(error));
}

export async function markCheckoutConverted(orderId: string) {
  const sessionId = getCheckoutSessionId();
  if (!sessionId) return;
  const { error } = await supabase
    .from("checkout_sessions" as never)
    .update({
      status: "converted",
      converted_order_id: orderId,
    } as never)
    .eq("session_id" as never, sessionId);
  if (error) console.error("[CHECKOUT SESSION CONVERSION ERROR]", safeError(error));
}

export function getCheckoutAttribution() {
  return captureCheckoutAttribution();
}

function safeError(error: unknown) {
  const value = error as { message?: string; code?: string; details?: string; hint?: string };
  return { message: value?.message, code: value?.code, details: value?.details, hint: value?.hint };
}
