import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import { corsHeaders, createSupabaseClient } from "../_shared/utils.ts";

const MERCADO_PAGO_WEBHOOK_SECRET = Deno.env.get("MERCADO_PAGO_WEBHOOK_SECRET")!;
const MERCADO_PAGO_ACCESS_TOKEN = Deno.env.get("MERCADO_PAGO_ACCESS_TOKEN")!;
const MERCADO_PAGO_API_URL = Deno.env.get("MERCADO_PAGO_API_URL") || "https://api.mercadopago.com";

function verifySignature(payload: string, signature: string, requestId: string): boolean {
  try {
    // Mercado Pago signature format: ts=timestamp,v1=hash
    const parts = signature.split(",");
    const tsPart = parts.find((p) => p.startsWith("ts="));
    const v1Part = parts.find((p) => p.startsWith("v1="));

    if (!tsPart || !v1Part) return false;

    const timestamp = tsPart.split("=")[1];
    const hash = v1Part.split("=")[1];

    const manifest = `id:${requestId};request-id:${requestId};ts:${timestamp};`;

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

function mapMPStatus(
  mpStatus: string,
  mpStatusDetail: string,
): { paymentStatus: string; fulfillmentStatus: string } {
  switch (mpStatus) {
    case "approved":
      return { paymentStatus: "approved", fulfillmentStatus: "processing" };
    case "pending":
    case "in_process":
      return { paymentStatus: "pending", fulfillmentStatus: "pending" };
    case "rejected":
      return { paymentStatus: "rejected", fulfillmentStatus: "cancelled" };
    case "cancelled":
      return { paymentStatus: "cancelled", fulfillmentStatus: "cancelled" };
    case "refunded":
      return { paymentStatus: "refunded", fulfillmentStatus: "cancelled" };
    case "charged_back":
      return { paymentStatus: "charged_back", fulfillmentStatus: "cancelled" };
    default:
      return { paymentStatus: "pending", fulfillmentStatus: "pending" };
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
    const signature = req.headers.get("x-signature");
    const requestId = req.headers.get("x-request-id");
    const body = await req.text();

    if (!signature || !requestId) {
      console.error("Missing signature headers");
      return new Response("Missing signature headers", { status: 400, headers: corsHeaders });
    }

    const isValid = await verifySignature(body, signature, requestId);
    if (!isValid) {
      console.error("Invalid signature");
      return new Response("Invalid signature", { status: 401, headers: corsHeaders });
    }

    const notification = JSON.parse(body);
    const paymentId = notification.data?.id;

    if (!paymentId) {
      console.error("No payment ID in notification");
      return new Response("No payment ID", { status: 400, headers: corsHeaders });
    }

    // Fetch payment directly from MP to get authoritative status
    const payment = await fetchPaymentFromMP(paymentId.toString());
    const externalReference = payment.external_reference; // Our order ID

    if (!externalReference) {
      console.error("No external reference in payment");
      return new Response("No external reference", { status: 400, headers: corsHeaders });
    }

    const supabase = createSupabaseClient();
    const { paymentStatus, fulfillmentStatus } = mapMPStatus(payment.status, payment.status_detail);

    // Check if order exists and get current status
    const { data: order, error: orderError } = await supabase
      .from("orders")
      .select("id, payment_status, fulfillment_status")
      .eq("id", externalReference)
      .single();

    if (orderError || !order) {
      console.error("Order not found:", externalReference);
      return new Response("Order not found", { status: 404, headers: corsHeaders });
    }

    // Idempotency: only update if status actually changes
    if (order.payment_status === paymentStatus && order.fulfillment_status === fulfillmentStatus) {
      console.log("Status unchanged, skipping update");
      return new Response("OK", { status: 200, headers: corsHeaders });
    }

    const updateData: Record<string, unknown> = {
      payment_status: paymentStatus,
      fulfillment_status: fulfillmentStatus,
      mercado_pago_status: payment.status,
      mercado_pago_status_detail: payment.status_detail,
    };

    if (paymentStatus === "approved" && !order.paid_at) {
      updateData.paid_at = new Date().toISOString();
    }

    const { error: updateError } = await supabase
      .from("orders")
      .update(updateData)
      .eq("id", externalReference);

    if (updateError) {
      console.error("Order update error:", updateError);
      throw updateError;
    }

    // If payment approved, decrement stock
    if (paymentStatus === "approved" && order.payment_status !== "approved") {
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

    return new Response("OK", { status: 200, headers: corsHeaders });
  } catch (error) {
    console.error("Webhook error:", error);
    return new Response(JSON.stringify({ error: error.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
