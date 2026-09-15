import { mapLegacyStatus, orderStatus, readOrder, orderLookupPath } from "../_shared/mercado-pago-orders.ts";
import { applyPayment } from "../_shared/orders-checkout.ts";
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { getCorsHeaders, jsonResponse, createSupabaseClient, verifyAuth } from "../_shared/utils.ts";

const MP_API_URL = Deno.env.get("MERCADO_PAGO_API_URL") || "https://api.mercadopago.com";
const MP_ACCESS_TOKEN =
  Deno.env
    .get("MERCADO_PAGO_ACCESS_TOKEN")
    ?.trim()
    .replace(/^Bearer\s+/i, "") || "";

serve(async (req) => {
  const cors = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "GET")
    return new Response("Method not allowed", { status: 405, headers: cors });

  try {
    const { user, error: authError } = await verifyAuth(req);
    if (authError) return authError;
    if (!MP_ACCESS_TOKEN) return jsonResponse({ error: "Payment provider not configured" }, 503, cors);

    const params = new URL(req.url).searchParams;
    let paymentId = params.get("paymentId")?.trim() || "";
    const orderId = params.get("orderId")?.trim();
    if (!paymentId && !orderId) return jsonResponse({ error: "paymentId or orderId is required" }, 400, cors);

    const supabase = createSupabaseClient();
    let orderQuery = supabase
      .from("orders")
      .select(
        "id, customer_id, mercado_pago_payment_id, mercado_pago_order_id, mercado_pago_transaction_id, payment_status, fulfillment_status, paid_at, stock_decremented",
      )
      .eq("customer_id", (user as { id: string }).id);
    orderQuery = orderId ? orderQuery.eq("id", orderId) : orderQuery.eq("mercado_pago_payment_id", paymentId);
    const { data: order, error: orderError } = await orderQuery.maybeSingle();
    if (orderError) throw orderError;
    if (!order) return jsonResponse({ error: "Payment order not found" }, 404, cors);

    const mpOrderId: string | null = order.mercado_pago_order_id ?? null;
    const associatedPaymentId: string | null = order.mercado_pago_payment_id;
    let transactionId: string | null = null;
    let pix: Record<string, unknown> | null = null;
    const lookupPath = orderLookupPath(order);

    let paymentStatus = "pending";
    let sourceStatus = "";
    let sourceDetail: string | null = null;

    if (mpOrderId) {
      // Pedido novo (Orders API): consulta a Order e deriva da transação.
      const mpOrderResponse = await fetch(
        `${MP_API_URL}${lookupPath}`,
        { headers: { Authorization: `Bearer ${MP_ACCESS_TOKEN}` } },
      );
      const orderInfo = await mpOrderResponse.json();
      if (!mpOrderResponse.ok) {
        console.error("Order status lookup failed", {
          mpOrderId,
          status: mpOrderResponse.status,
          message: orderInfo?.message,
        });
        return jsonResponse({ error: "Could not verify order status" }, 502, cors);
      }
      const verifiedOrder = readOrder(orderInfo, order.id);
      if (verifiedOrder.id !== mpOrderId) throw new Error("Order ID mismatch");
      const transaction = verifiedOrder.transactions.payments[0];
      transactionId = transaction?.id ?? null;
      const method = transaction?.payment_method;
      if (method?.id === "pix") pix = { qrCode: method.qr_code ?? null,
        qrCodeBase64: method.qr_code_base64 ?? null, ticketUrl: method.ticket_url ?? null };
      const mapped = orderStatus(verifiedOrder);
      sourceStatus = mapped.status;
      sourceDetail = mapped.detail;
      paymentStatus = mapped.paymentStatus;
    } else {
      // Pedido legado (Payments API): mantém fallback.
      if (!associatedPaymentId) {
        return jsonResponse({ error: "Payment ID not associated with order" }, 409, cors);
      }
      const mpResponse = await fetch(
        `${MP_API_URL}${lookupPath}`,
        { headers: { Authorization: `Bearer ${MP_ACCESS_TOKEN}` } },
      );
      const payment = await mpResponse.json();
      if (!mpResponse.ok) {
        console.error("Payment status lookup failed", {
          paymentId: associatedPaymentId,
          status: mpResponse.status,
        });
        return jsonResponse({ error: "Could not verify payment status" }, 502, cors);
      }
      if (String(payment.id) !== associatedPaymentId || payment.external_reference !== order.id) throw new Error("Payment association mismatch");
      paymentStatus = mapLegacyStatus(payment.status);
      sourceStatus = payment.status;
      sourceDetail = payment.status_detail ?? null;
    }

    const updatedOrder = await applyPayment(supabase, order.id, sourceStatus, sourceDetail,
      paymentStatus, mpOrderId, mpOrderId ? null : associatedPaymentId, transactionId);

    console.log("Payment status checked", {
      mpOrderId: mpOrderId ?? null,
      paymentId: associatedPaymentId ?? null,
      orderId: order.id,
      mercadoPagoStatus: sourceStatus,
    });
    return jsonResponse({
      paymentId: associatedPaymentId ?? null,
      transactionId: updatedOrder.mercado_pago_transaction_id ?? null,
      orderIdMp: updatedOrder.mercado_pago_order_id ?? null,
      pix,
      orderId: order.id,
      status: updatedOrder.payment_status,
      mpStatus: sourceStatus,
      statusDetail: sourceDetail,
    }, 200, cors);
  } catch (error) {
    console.error("Payment status error", error);
    return jsonResponse({ error: error instanceof Error ? error.message : "Internal server error" }, 500, cors);
  }
});