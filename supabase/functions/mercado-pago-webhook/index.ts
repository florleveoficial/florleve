import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { mapLegacyStatus, readOrder, orderStatus } from "../_shared/mercado-pago-orders.ts";
import { applyPayment, finalizeOrder } from "../_shared/orders-checkout.ts";
import { getCorsHeaders, jsonResponse, createSupabaseClient } from "../_shared/utils.ts";
import { verifyWebhookNotification } from "../_shared/webhook-verify.ts";
import { webhookDiagnostic } from "../_shared/webhook-diagnostic.ts";

const MERCADO_PAGO_WEBHOOK_SECRET = Deno.env.get("MERCADO_PAGO_WEBHOOK_SECRET")?.trim() || "";
const MERCADO_PAGO_ACCESS_TOKEN =
  Deno.env
    .get("MERCADO_PAGO_ACCESS_TOKEN")
    ?.trim()
    .replace(/^Bearer\s+/i, "") || "";
const MERCADO_PAGO_API_URL = Deno.env.get("MERCADO_PAGO_API_URL") || "https://api.mercadopago.com";

// Temporary read-only context check, once per isolate. No account data is logged.
let credentialOwner: Promise<string | null> | undefined;
async function credentialContextConsistent(userId: unknown): Promise<boolean | null> {
  if (typeof userId !== "string" && typeof userId !== "number") return null;
  credentialOwner ??= (async () => {
    try {
      const response = await fetch("https://api.mercadopago.com/users/me", {
        headers: { Authorization: `Bearer ${MERCADO_PAGO_ACCESS_TOKEN}` },
        signal: AbortSignal.timeout(3000),
      });
      if (!response.ok) return null;
      const account = await response.json();
      return account.id == null ? null : String(account.id);
    } catch { return null; }
  })();
  const owner = await credentialOwner;
  return owner === null ? null : owner === String(userId);
}


async function fetchPaymentFromMP(paymentId: string) {
  const response = await fetch(`${MERCADO_PAGO_API_URL}/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: {
      Authorization: `Bearer ${MERCADO_PAGO_ACCESS_TOKEN}`,
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch payment ${paymentId}: ${response.status}`);
  }

  return response.json();
}

async function fetchOrderFromMP(orderId: string) {
  const response = await fetch(`${MERCADO_PAGO_API_URL}/v1/orders/${encodeURIComponent(orderId)}`, {
    headers: {
      Authorization: `Bearer ${MERCADO_PAGO_ACCESS_TOKEN}`,
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch order ${orderId}: ${response.status}`);
  }

  return response.json();
}

serve(async (req) => {
  const cors = getCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }

  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: cors });
  }

  try {
    if (!MERCADO_PAGO_ACCESS_TOKEN) {
      console.error("MERCADO_PAGO_ACCESS_TOKEN is not configured");
      return new Response("Payment provider is not configured", {
        status: 503,
        headers: cors,
      });
    }

    if (!MERCADO_PAGO_WEBHOOK_SECRET) {
      console.error("MERCADO_PAGO_WEBHOOK_SECRET is not configured — webhook rejected");
      return new Response("Webhook secret not configured", {
        status: 500,
        headers: cors,
      });
    }

    const notification = JSON.parse(await req.text());
    const verification = await verifyWebhookNotification(req, notification, MERCADO_PAGO_WEBHOOK_SECRET);
    // TEMPORARY: observe automatic retries without generating another event.
    console.log(JSON.stringify({
      ...verification.diagnostic,
      ...webhookDiagnostic(req, notification, MERCADO_PAGO_WEBHOOK_SECRET),
      customVerifierValid: verification.valid,
      credentialContextConsistent: await credentialContextConsistent(notification?.user_id),
    }));
    if (!verification.valid) {
      console.warn("Webhook verification rejected");
      return jsonResponse({ error: "Webhook verification failed" }, verification.status, cors);
    }
    const { queryDataId, isOrdersNotification } = verification;
    // Fetch authoritative status from MP (Orders ou Payments legado)
    const payment = isOrdersNotification
      ? await fetchOrderFromMP(queryDataId)
      : await fetchPaymentFromMP(queryDataId);

    const externalReference = payment.external_reference;
    if (!externalReference) return new Response("No external reference", { status: 400, headers: cors });
    const supabase = createSupabaseClient();
    if (isOrdersNotification) {
      const order = readOrder(payment, externalReference);
      if (order.id.toLowerCase() !== queryDataId.toLowerCase()) throw new Error("Order ID mismatch");
      // The durable draft also handles notification-before-create-response races.
      const { data: attempt, error: attemptError } = await supabase.from("payment_attempts")
        .select("id").eq("id", externalReference).maybeSingle();
      if (attemptError) throw attemptError;
      if (attempt) {
        await finalizeOrder(supabase, order);
      } else {
        // Orders created before the durable-attempt migration remain supported.
        const mapped = orderStatus(order);
        await applyPayment(supabase, externalReference, mapped.status, mapped.detail,
          mapped.paymentStatus, order.id, null, order.transactions.payments[0]?.id ?? null);
      }
    } else {
      if (String(payment.id) !== queryDataId) throw new Error("Payment ID mismatch");
      await applyPayment(supabase, externalReference, payment.status, payment.status_detail ?? null,
        mapLegacyStatus(payment.status), null, String(payment.id));
    }
    // Keep the existing audit trail, without persisting the MP body/card token.
    const { data: localOrder } = await supabase.from("orders").select("id").eq("id", externalReference).maybeSingle();
    if (localOrder) {
      const { error: logError } = await supabase.from("webhook_events").upsert({
        provider: "mercado_pago", event_id: `${queryDataId}:${payment.status}:${payment.status_detail ?? ""}`,
        event_type: isOrdersNotification ? "order" : "payment", order_id: localOrder.id,
        payment_id: isOrdersNotification ? null : String(payment.id), status: "processed",
      }, { onConflict: "provider,event_id" });
      if (logError) console.error("Webhook audit failed", { code: logError.code });
    }
    return new Response("OK", { status: 200, headers: cors });
  } catch (error) {
    console.error("Webhook processing failed", { code: (error as { code?: string }).code });
    return jsonResponse({ error: "Webhook processing failed" }, 500, cors);
  }
});
