import type { createSupabaseClient } from "./utils.ts";
import { assertOrderAmounts, deviceSessionHeaders, orderStatus, readOrder, safeProviderError, type MPOrder } from "./mercado-pago-orders.ts";
import { recordCouponUsage } from "./coupons.ts";

type Client = ReturnType<typeof createSupabaseClient>;
type Draft = { order: Record<string, unknown>; items: Record<string, unknown>[]; checkoutSessionId?: string };
type Result = { body: Record<string, unknown>; status: number };

async function digest(value: string): Promise<string> {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))))
    .map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function checkoutReference(userId: string, key: string): Promise<string> {
  const hex = await digest(`${userId}:${key}`);
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-4${hex.slice(13,16)}-a${hex.slice(17,20)}-${hex.slice(20,32)}`;
}

export async function finalizeOrder(supabase: Client, order: MPOrder) {
  const mapped = orderStatus(order);
  const payment = order.transactions.payments[0];
  const method = payment?.payment_method ?? {};
  const { data, error } = await supabase.rpc("finalize_mp_order", {
    p_attempt_id: order.external_reference, p_mp_order_id: order.id, p_mp_transaction_id: payment?.id ?? null,
    p_total: Number(order.total_amount), p_status: mapped.paymentStatus,
    p_mp_status: mapped.status, p_detail: mapped.detail,
    p_payment_fields: { payment_method_id: method.id ?? null, card_installments: method.installments ?? null,
      boleto_url: method.type === "ticket" ? method.ticket_url ?? null : null,
      boleto_barcode: method.type === "ticket" ? method.digitable_line ?? method.barcode_content ?? null : null },
  });
  if (error) throw error;
  if (data?.id && mapped.paymentStatus === "approved") await recordCouponUsage(supabase, data.id);
  return data;
}

export async function applyPayment(supabase: Client, localId: string, status: string, detail: string | null,
  paymentStatus: string, mpOrderId: string | null, paymentId: string | null, transactionId: string | null = null) {
  const { data, error } = await supabase.rpc("apply_order_payment", {
    p_order_id: localId, p_status: paymentStatus, p_mp_status: status, p_detail: detail,
    p_mp_order_id: mpOrderId, p_mp_payment_id: paymentId,
    p_mp_transaction_id: transactionId,
  });
  if (error) throw error;
  if (data?.payment_status === "approved") await recordCouponUsage(supabase, localId);
  return data;
}

export async function executeCheckout(input: {
  supabase: Client; userId: string; reference: string; draft: Draft;
  payload: { total_amount: string; transactions: { payments: { amount: string }[] }; [key: string]: unknown };
  accessToken: string; apiUrl: string; deviceId?: unknown;
}): Promise<Result> {
  const { supabase, userId, reference, draft, payload, accessToken, apiUrl } = input;
  assertOrderAmounts(payload);
  // Store only a fingerprint of the request. The payload may contain a one-use
  // card token, so it must never be persisted or logged.
  const requestHash = await digest(JSON.stringify({ payload, draft }));
  const { error: insertError } = await supabase.from("payment_attempts").insert({
    id: reference, customer_id: userId, idempotency_key: reference, request_hash: requestHash, draft,
  });
  if (insertError) {
    if (insertError.code !== "23505") throw insertError;
    const { data: previous, error } = await supabase.from("payment_attempts")
      .select("request_hash,response,http_status,state").eq("id", reference).eq("customer_id", userId).single();
    if (error) throw error;
    if (previous.request_hash !== requestHash) {
      // A conflict cannot invalidate a payment already accepted or in flight.
      const retryAllowed = previous.state === "failed" && previous.http_status >= 400 && previous.http_status < 500;
      const result = { status: 409, body: { error: "IDEMPOTENCY_CONFLICT", message: "Esta tentativa já foi usada com outros dados.", retryAllowed } };
      if (retryAllowed) {
        const { error: updateError } = await supabase.from("payment_attempts")
          .update({ state: "failed", http_status: 409, response: result.body })
          .eq("id", reference).eq("customer_id", userId).eq("state", "failed");
        if (updateError) throw updateError;
      }
      return result;
    }
    if (previous.response) return { status: previous.http_status, body: previous.response };
    // No blind second charge after timeout or crash; the durable reference lets
    // the authoritative webhook reconcile an Order that was accepted by MP.
    return { status: 409, body: { error: "PAYMENT_RECONCILIATION_REQUIRED", message: "Pagamento em verificação. Não refaça a compra.", reference } };
  }
  let response: Response;
  let raw: unknown;
  try {
    response = await fetch(`${apiUrl}/v1/orders`, {
      method: "POST", headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", "X-Idempotency-Key": reference, ...deviceSessionHeaders(input.deviceId) },
      body: JSON.stringify(payload), signal: AbortSignal.timeout(25000),
    });
    const text = await response.text();
    try { raw = JSON.parse(text); } catch { raw = { message: text }; }
  } catch {
    return { status: 502, body: { error: "PAYMENT_RECONCILIATION_REQUIRED", message: "Resposta do pagamento indisponível. Não refaça a compra.", reference } };
  }
  const save = async (result: Result, state: string) => {
    const { error } = await supabase.from("payment_attempts").update({ response: result.body, http_status: result.status, state }).eq("id", reference);
    if (error) console.error("Payment attempt response persistence failed", { reference, code: error.code });
    return result;
  };
  if (!response.ok) {
    const cardToken = (payload.transactions.payments[0] as { payment_method?: { token?: string } }).payment_method?.token;
    let redacted = JSON.stringify(safeProviderError(raw));
    for (const secret of [accessToken, cardToken]) if (secret) redacted = redacted.split(secret).join("[REDACTED]");
    const safe = JSON.parse(redacted) as Record<string, unknown>;
    return save({ status: response.status >= 400 && response.status < 500 ? response.status : 502,
      body: { error: "PAYMENT_PROVIDER_ERROR", message: "Mercado Pago não aceitou o pagamento.",
        provider_status: response.status, provider_response: safe, reference } }, "failed");
  }
  let order: MPOrder;
  try { order = readOrder(raw as MPOrder, reference, Number(draft.order.total)); }
  catch { return { status: 502, body: { error: "PAYMENT_RECONCILIATION_REQUIRED", reference, provider_status: response.status } }; }
  const mapped = orderStatus(order);
  const payment = order.transactions.payments[0];
  const method = payment?.payment_method ?? {};
  if (["rejected", "cancelled", "refunded", "charged_back"].includes(mapped.paymentStatus)) {
    return save({ status: 422, body: { error: "PAYMENT_NOT_ACCEPTED", paymentStatus: mapped.paymentStatus,
      statusDetail: mapped.detail, orderIdMp: order.id, provider_status: response.status, reference } }, "failed");
  }
  let localOrder;
  try { localOrder = await finalizeOrder(supabase, order); }
  catch (error) {
    console.error("Order reconciliation required", { reference, mpOrderId: order.id, code: (error as { code?: string }).code });
    return { status: 503, body: { error: "PAYMENT_RECONCILIATION_REQUIRED", reference, orderIdMp: order.id, provider_status: response.status } };
  }
  const body: Record<string, unknown> = {
    orderId: localOrder.id, orderNumber: localOrder.order_number, createdAt: localOrder.created_at,
    orderIdMp: order.id, paymentId: null, transactionId: localOrder.mercado_pago_transaction_id ?? payment?.id ?? null,
    total: Number(order.total_amount),
    paymentMethod: draft.order.payment_method, paymentStatus: localOrder.payment_status,
    status: localOrder.payment_status, statusDetail: mapped.detail, provider_status: response.status,
    mpStatus: order.status, mpStatusDetail: order.status_detail, liveMode: order.live_mode ?? null,
  };
  if (draft.order.payment_method === "pix") body.pix = {
    qrCode: method.qr_code ?? null, qrCodeBase64: method.qr_code_base64 ?? null, ticketUrl: method.ticket_url ?? null,
  };
  if (draft.order.payment_method === "boleto") Object.assign(body, {
    boletoUrl: method.ticket_url ?? null, barcode: method.digitable_line ?? method.barcode_content ?? null, expirationDate: null,
  });
  return save({ status: 200, body }, "completed");
}
