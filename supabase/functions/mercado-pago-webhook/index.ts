import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { corsHeaders, createSupabaseClient } from "../_shared/utils.ts";
import { recordCouponUsage } from "../_shared/coupons.ts";

const MERCADO_PAGO_WEBHOOK_SECRET = Deno.env.get("MERCADO_PAGO_WEBHOOK_SECRET")?.trim() || "";
const MERCADO_PAGO_ACCESS_TOKEN =
  Deno.env
    .get("MERCADO_PAGO_ACCESS_TOKEN")
    ?.trim()
    .replace(/^Bearer\s+/i, "") || "";
const MERCADO_PAGO_API_URL = Deno.env.get("MERCADO_PAGO_API_URL") || "https://api.mercadopago.com";

async function verifySignature(
  signature: string,
  requestId: string,
  paymentId: string,
): Promise<boolean> {
  try {
    // Mercado Pago signature format: ts=timestamp,v1=hash
    const parts = signature.split(",");
    const tsPart = parts.find((p) => p.startsWith("ts="));
    const v1Part = parts.find((p) => p.startsWith("v1="));

    if (!tsPart || !v1Part) return false;

    const timestamp = tsPart.split("=")[1];
    const hash = v1Part.split("=")[1];

    const manifest = `id:${paymentId};request-id:${requestId};ts:${timestamp};`;

    const encoder = new TextEncoder();
    const keyData = encoder.encode(MERCADO_PAGO_WEBHOOK_SECRET);
    const messageData = encoder.encode(manifest);

    const cryptoKey = await crypto.subtle.importKey(
      "raw",
      keyData,
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["sign"],
    );

    const signatureBuffer = await crypto.subtle.sign("HMAC", cryptoKey, messageData);
    const expectedHash = Array.from(new Uint8Array(signatureBuffer))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");

    return expectedHash === hash;
  } catch (error) {
    console.error("Signature verification error:", error);
    return false;
  }
}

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
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });
  }

  try {
    if (!MERCADO_PAGO_ACCESS_TOKEN) {
      console.error("MERCADO_PAGO_ACCESS_TOKEN is not configured");
      return new Response("Payment provider is not configured", {
        status: 503,
        headers: corsHeaders,
      });
    }
    const signature = req.headers.get("x-signature");
    const requestId = req.headers.get("x-request-id");
    const body = await req.text();

    if (!signature || !requestId) {
      console.error("Missing signature headers");
      return new Response("Missing signature headers", { status: 400, headers: corsHeaders });
    }

    const notification = JSON.parse(body);
    const paymentId = notification.data?.id;

    if (!paymentId) {
      console.error("No payment ID in notification");
      return new Response("No payment ID", { status: 400, headers: corsHeaders });
    }

    if (MERCADO_PAGO_WEBHOOK_SECRET) {
      const isValid = await verifySignature(signature, requestId, paymentId.toString());
      if (!isValid) {
        console.error("Invalid signature");
        return new Response("Invalid signature", { status: 401, headers: corsHeaders });
      }
    }

    // Fetch payment directly from MP to get authoritative status
    const payment = await fetchPaymentFromMP(paymentId.toString());
    const externalReference = payment.external_reference; // Our order ID

    if (!externalReference) {
      console.error("No external reference in payment");
      return new Response("No external reference", { status: 400, headers: corsHeaders });
    }

    const supabase = createSupabaseClient();
    const { paymentStatus } = mapMPStatus(payment.status);
    console.log("Payment notification received", {
      paymentId,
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
      return new Response("Order not found", { status: 404, headers: corsHeaders });
    }

    // Audit log (best-effort: never breaks payment processing).
    try {
      await supabase.from("webhook_events").upsert(
        {
          provider: "mercado_pago",
          event_id: `${paymentId}:${payment.status}`,
          event_type: notification.type ?? "payment",
          order_id: externalReference,
          payment_id: paymentId.toString(),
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
      return new Response("OK", { status: 200, headers: corsHeaders });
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
        .eq("event_id", `${paymentId}:${payment.status}`);
    } catch (logError) {
      console.error("Webhook event status update failed:", logError);
    }

    return new Response("OK", { status: 200, headers: corsHeaders });
  } catch (error) {
    console.error("Webhook error:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
