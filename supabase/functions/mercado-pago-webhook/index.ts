import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { getCorsHeaders, jsonResponse, createSupabaseClient } from "../_shared/utils.ts";
import { recordCouponUsage } from "../_shared/coupons.ts";
import { verifySignature } from "../_shared/webhook-verify.ts";

const MERCADO_PAGO_WEBHOOK_SECRET = Deno.env.get("MERCADO_PAGO_WEBHOOK_SECRET")?.trim() || "";
const MERCADO_PAGO_ACCESS_TOKEN =
  Deno.env
    .get("MERCADO_PAGO_ACCESS_TOKEN")
    ?.trim()
    .replace(/^Bearer\s+/i, "") || "";
const MERCADO_PAGO_API_URL = Deno.env.get("MERCADO_PAGO_API_URL") || "https://api.mercadopago.com";

async function fetchPaymentFromMP(paymentId: string) {
  const response = await fetch(`${MERCADO_PAGO_API_URL}/v1/payments/${paymentId}`, {
    headers: {
      Authorization: `Bearer ${MERCADO_PAGO_ACCESS_TOKEN}`,
    },
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch payment ${paymentId}: ${response.status}`);
  }

  return response.json();
}

function mapMPStatus(mpStatus: string): { paymentStatus: string } {
  switch (mpStatus) {
    case "approved":
      return { paymentStatus: "approved" };
    case "pending":
    case "in_process":
      return { paymentStatus: "pending" };
    case "rejected":
      return { paymentStatus: "rejected" };
    case "cancelled":
    case "canceled":
      return { paymentStatus: "cancelled" };
    case "refunded":
      return { paymentStatus: "refunded" };
    case "charged_back":
      return { paymentStatus: "charged_back" };
    default:
      return { paymentStatus: "pending" };
  }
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

    // --- Headers ---
    const signature = req.headers.get("x-signature");
    const requestId = req.headers.get("x-request-id");

    if (!signature) {
      return new Response("Missing x-signature header", { status: 400, headers: cors });
    }
    if (!requestId) {
      return new Response("Missing x-request-id header", { status: 400, headers: cors });
    }

    // --- data.id from QUERY PARAMS ONLY (official spec) ---
    const url = new URL(req.url);
    const queryDataId = url.searchParams.get("data.id") ?? url.searchParams.get("data_id") ?? "";

    // --- Body (for consistency check only — NOT used in manifest) ---
    const body = await req.text();
    const notification = JSON.parse(body);
    const bodyDataId = notification.data?.id != null ? String(notification.data.id) : null;

    // data.id is REQUIRED from query params for signature verification
    if (!queryDataId) {
      console.error("No data.id in query params");
      return new Response("No data.id in query params", { status: 400, headers: cors });
    }

    // If body also has data.id and it differs from query, reject
    if (bodyDataId && queryDataId !== bodyDataId) {
      console.error("data.id mismatch between query and body");
      return new Response("data.id mismatch", { status: 400, headers: cors });
    }

    // --- Signature verification — data.id from query only ---
    const isValid = await verifySignature(signature, requestId, queryDataId, MERCADO_PAGO_WEBHOOK_SECRET);
    if (!isValid) {
      console.error("Invalid webhook signature", {
        signaturePresent: true,
        requestIdPresent: true,
        dataIdPresent: Boolean(queryDataId),
        signatureValid: false,
      });
      return new Response("Invalid signature", { status: 401, headers: cors });
    }

    // Signature valid — log safely (no secrets)
    console.log("Webhook signature verified", {
      signaturePresent: true,
      requestIdPresent: true,
      dataIdPresent: Boolean(queryDataId),
      signatureValid: true,
    });

    // Fetch payment directly from MP to get authoritative status
    const payment = await fetchPaymentFromMP(queryDataId);
    const externalReference = payment.external_reference; // Our order ID

    if (!externalReference) {
      console.error("No external reference in payment");
      return new Response("No external reference", { status: 400, headers: cors });
    }

    const supabase = createSupabaseClient();
    const { paymentStatus } = mapMPStatus(payment.status);
    console.log("Payment notification received", {
      dataId: queryDataId,
      status: payment.status,
      externalReference,
    });

    // Check if order exists and get current status
    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select("id, payment_status, fulfillment_status, paid_at, stock_decremented")
      .eq("id", externalReference)
      .single();

    if (orderError || !order) {
      console.error("Order not found:", externalReference);
      return new Response("Order not found", { status: 404, headers: cors });
    }

    // Audit log (best-effort: never breaks payment processing).
    try {
      await supabase.from("webhook_events").upsert(
        {
          provider: "mercado_pago",
          event_id: `${queryDataId}:${payment.status}`,
          event_type: notification.type ?? "payment",
          order_id: externalReference,
          payment_id: queryDataId,
          status: "received",
        },
        { onConflict: "provider,event_id" },
      );
    } catch (logError) {
      console.error("Webhook event log failed:", logError);
    }

    // Idempotency: only update if status actually changes
    // Uso do cupom: confirmado somente com pagamento aprovado. Idempotente via
    // unique (coupon_id, order_id) — webhooks duplicados nunca contabilizam 2x.
    if (paymentStatus === "approved") {
      await recordCouponUsage(supabase, externalReference);
    }
    if (
      order.payment_status === paymentStatus &&
      !(paymentStatus === "approved" && !order.stock_decremented)
    ) {
      console.log("Status unchanged, skipping update");
      return new Response("OK", { status: 200, headers: cors });
    }

    const updateData: Record<string, unknown> = {
      payment_status: paymentStatus,
      mercado_pago_status: payment.status,
      mercado_pago_status_detail: payment.status_detail,
    };

    if (paymentStatus === "approved" && !order.paid_at) {
      updateData.paid_at = new Date().toISOString();
    }
    if (paymentStatus === "approved") updateData.stock_decremented = true;

    let updateQuery = supabase.from("orders").update(updateData).eq("id", externalReference);
    if (paymentStatus === "approved") updateQuery = updateQuery.eq("stock_decremented", false);
    const { data: updatedOrder, error: updateError } = await updateQuery.select("id").maybeSingle();

    if (updateError) {
      console.error("Order update error:", updateError);
      throw updateError;
    }

    // If payment approved, decrement stock
    if (paymentStatus === "approved" && updatedOrder && order.payment_status !== "approved") {
      const { data: items } = await supabase
        .from("order_items")
        .select("product_id, variant_id, quantity")
        .eq("order_id", externalReference);

      if (items) {
        for (const item of items) {
          if (item.variant_id) {
            await supabase.rpc("decrement_variant_stock", {
              variant_id: item.variant_id,
              qty: item.quantity,
            });
          } else {
            await supabase.rpc("decrement_product_stock", {
              product_id: item.product_id,
              qty: item.quantity,
            });
          }
        }
      }
    }

    console.log("Order payment status updated", {
      orderId: externalReference,
      paymentStatus,
      fulfillmentStatus: order.fulfillment_status,
      changed: Boolean(updatedOrder),
    });

    try {
      await supabase
        .from("webhook_events")
        .update({ status: "processed" })
        .eq("provider", "mercado_pago")
        .eq("event_id", `${queryDataId}:${payment.status}`);
    } catch (logError) {
      console.error("Webhook event status update failed:", logError);
    }

    return new Response("OK", { status: 200, headers: cors });
  } catch (error: unknown) {
    console.error("Webhook error:", error);
    const message = error instanceof Error ? error.message : "Unknown error";
    return jsonResponse({ error: message }, 500, cors);
  }
});
