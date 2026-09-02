import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { corsHeaders, createSupabaseClient, verifyAuth } from "../_shared/utils.ts";

const MP_API_URL = Deno.env.get("MERCADO_PAGO_API_URL") || "https://api.mercadopago.com";
const MP_ACCESS_TOKEN =
  Deno.env
    .get("MERCADO_PAGO_ACCESS_TOKEN")
    ?.trim()
    .replace(/^Bearer\s+/i, "") || "";

function statusMapping(status: string) {
  if (status === "approved") return { payment_status: "approved" };
  if (status === "rejected") return { payment_status: "rejected" };
  if (status === "cancelled" || status === "canceled") return { payment_status: "cancelled" };
  if (status === "refunded") return { payment_status: "refunded" };
  return { payment_status: "pending" };
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "GET")
    return new Response("Method not allowed", { status: 405, headers: corsHeaders });

  try {
    const { user, error: authError } = await verifyAuth(req);
    if (authError) return authError;
    if (!MP_ACCESS_TOKEN) return json({ error: "Payment provider not configured" }, 503);

    const params = new URL(req.url).searchParams;
    let paymentId = params.get("paymentId")?.trim() || "";
    const orderId = params.get("orderId")?.trim();
    if (!paymentId && !orderId) return json({ error: "paymentId or orderId is required" }, 400);

    const supabase = createSupabaseClient();
    let orderQuery = supabase
      .from("orders")
      .select(
        "id, customer_id, mercado_pago_payment_id, payment_status, fulfillment_status, paid_at, stock_decremented",
      )
      .eq("customer_id", (user as { id: string }).id);
    orderQuery = paymentId
      ? orderQuery.eq("mercado_pago_payment_id", paymentId)
      : orderQuery.eq("id", orderId!);
    const { data: order, error: orderError } = await orderQuery.maybeSingle();
    if (orderError) throw orderError;
    if (!order) return json({ error: "Payment order not found" }, 404);
    paymentId = paymentId || order.mercado_pago_payment_id;
    if (!paymentId) return json({ error: "Payment ID not associated with order" }, 409);

    const mpResponse = await fetch(`${MP_API_URL}/v1/payments/${encodeURIComponent(paymentId)}`, {
      headers: { Authorization: `Bearer ${MP_ACCESS_TOKEN}` },
    });
    const payment = await mpResponse.json();
    if (!mpResponse.ok) {
      console.error("Payment status lookup failed", { paymentId, status: mpResponse.status });
      return json({ error: "Could not verify payment status" }, 502);
    }

    const mapping = statusMapping(payment.status);
    const changedToApproved =
      mapping.payment_status === "approved" && order.payment_status !== "approved";
    if (order.payment_status !== mapping.payment_status) {
      const updateData: Record<string, unknown> = {
        ...mapping,
        mercado_pago_status: payment.status,
        mercado_pago_status_detail: payment.status_detail,
      };
      if (changedToApproved && !order.paid_at) updateData.paid_at = new Date().toISOString();
      if (mapping.payment_status === "approved") updateData.stock_decremented = true;

      const { data: updated } = await supabase
        .from("orders")
        .update(updateData)
        .eq("id", order.id)
        .eq("stock_decremented", false)
        .select("id")
        .maybeSingle();

      if (changedToApproved && updated) {
        const { data: items } = await supabase
          .from("order_items")
          .select("product_id, variant_id, quantity")
          .eq("order_id", order.id);
        for (const item of items ?? []) {
          await supabase.rpc(
            item.variant_id ? "decrement_variant_stock" : "decrement_product_stock",
            item.variant_id
              ? { variant_id: item.variant_id, qty: item.quantity }
              : { product_id: item.product_id, qty: item.quantity },
          );
        }
      }
    }

    console.log("Payment status checked", {
      paymentId,
      orderId: order.id,
      mercadoPagoStatus: payment.status,
    });
    return json({
      paymentId,
      orderId: order.id,
      status: payment.status,
      statusDetail: payment.status_detail,
    });
  } catch (error) {
    console.error("Payment status error", error);
    return json({ error: error instanceof Error ? error.message : "Internal server error" }, 500);
  }
});

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
