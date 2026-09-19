// Official Orders contract: /developers/pt/docs/checkout-api-orders/.
export type PaymentStatus = "approved" | "pending" | "rejected" | "cancelled" | "refunded" | "charged_back";

export function mapOrdersStatus(status: string, detail: string | null): PaymentStatus {
  switch (status) {
    case "processed":
      return detail === "accredited" || detail === "partially_refunded" ? "approved" : "pending";
    case "failed": return "rejected";
    case "canceled":
    case "expired": return "cancelled";
    case "refunded": return "refunded";
    case "charged_back": return "charged_back";
    default: return "pending";
  }
}

export function mapLegacyStatus(status: string): PaymentStatus {
  if (["approved", "rejected", "cancelled", "refunded", "charged_back"].includes(status)) return status as PaymentStatus;
  return status === "canceled" ? "cancelled" : "pending";
}

export function cents(value: number): number {
  const result = Math.round((value + Number.EPSILON) * 100);
  if (!Number.isFinite(value) || value < 0 || !Number.isSafeInteger(result)) throw new Error("Invalid monetary amount");
  return result;
}

export function money(value: number): string {
  const amount = cents(value);
  return `${Math.floor(amount / 100)}.${String(amount % 100).padStart(2, "0")}`;
}

// Desconto PIX exibido no checkout (mesmo percentual usado pelo frontend:
// packages/shared/src/lib/checkout.ts -> PIX_DISCOUNT_PERCENT). O backend é a
// fonte da verdade: ele aplica este percentual sobre o total REAL do pedido,
// nunca sobre um valor vindo do navegador.
export const PIX_DISCOUNT_PERCENT = 5;

// Aplica um desconto percentual sobre o total base usando aritmética inteira
// em centavos (sem erro de ponto flutuante). Retorna o total reduzido e o
// valor do desconto, ambos arredondados para a casa de centavos.
// Ex.: applyPercentDiscount(99.89, 5) -> { total: 94.9, discount: 4.99 }.
export function applyPercentDiscount(baseTotal: number, percent: number): { total: number; discount: number } {
  const safePercent = Math.max(0, Math.min(100, Number(percent) || 0));
  const baseCents = cents(baseTotal);
  const totalCents = Math.round((baseCents * (100 - safePercent)) / 100);
  return { total: totalCents / 100, discount: (baseCents - totalCents) / 100 };
}

type CheckoutItem = {
  product_id: string; variant_id?: string | null; product_name: string;
  sku?: string | null; ean?: string | null; external_code?: string | null;
  quantity: number; unit_price: number;
};
type CheckoutAddress = {
  street: string; number: string; zipCode: string; city: string; state: string;
  district?: string; complement?: string;
};
type CheckoutPayment = {
  kind: "pix" | "boleto" | "credit_card" | "debit_card";
  id?: string; token?: string; installments?: number;
  payer?: { email?: string; identification?: { type?: string; number?: string } };
};

export function payerName(name: string): { first_name: string; last_name?: string } {
  const parts = name.trim().split(/\s+/u).filter(Boolean);
  if (!parts.length) throw new Error("Payer name is required");
  return { first_name: parts[0], ...(parts.length > 1 ? { last_name: parts.slice(1).join(" ") } : {}) };
}

// Official Orders industry-data examples use a dotted key, not a nested payer.
export function registrationInfo(createdAt?: string) {
  if (!createdAt || !/^\d{4}-\d{2}-\d{2}T/.test(createdAt) || !Number.isFinite(Date.parse(createdAt))) return {};
  return { additional_info: { "payer.registration_date": new Date(createdAt).toISOString() } };
}

// Header only: never add this identifier to the payload, draft or persisted response.
export function deviceSessionHeaders(value: unknown): Record<string, string> {
  if (typeof value !== "string") return {};
  const id = value.trim();
  return id.length > 0 && id.length <= 1024 && /^[\x21-\x7e]+$/.test(id)
    ? { "X-meli-session-id": id } : {};
}

// Converte centavos inteiros na string decimal exigida pela Orders API.
function moneyCents(centsValue: number): string {
  if (!Number.isSafeInteger(centsValue) || centsValue < 0) throw new Error("Invalid monetary amount");
  return `${Math.floor(centsValue / 100)}.${String(centsValue % 100).padStart(2, "0")}`;
}

// Rateia um desconto (em centavos inteiros) entre as linhas de produto usando o
// método do maior resto: determinístico, não acumula erro de arredondamento e
// a soma das partes devolvidas é sempre exatamente `targetCents`.
function allocateDiscountedLineTargets(lineCents: number[], targetCents: number): number[] {
  const subtotalCents = lineCents.reduce((sum, value) => sum + value, 0);
  if (lineCents.length === 0) return [];
  if (targetCents >= subtotalCents) return lineCents.slice();
  const shares = lineCents.map((value) => Math.floor((value * targetCents) / subtotalCents));
  let leftover = targetCents - shares.reduce((sum, value) => sum + value, 0);
  const order = lineCents
    .map((value, index) => ({ index, remainder: (value * targetCents) % subtotalCents }))
    .sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (const { index } of order) {
    if (leftover <= 0) break;
    shares[index] += 1;
    leftover -= 1;
  }
  if (leftover !== 0) throw new Error("Orders discount allocation failed");
  return shares;
}

export function buildOrdersPayload(input: {
  reference: string; total: number; subtotal: number; discount: number; shippingCost: number;
  // Desconto de pagamento adicional (ex.: PIX 5%). O `total` já chega aplicado;
  // este campo apenas permite reconciliar a soma dos items === total.
  paymentDiscount?: number;
  customer: { name: string; email: string; cpf: string }; shipping: CheckoutAddress;
  items: CheckoutItem[]; registeredAt?: string; payment: CheckoutPayment;
}) {
  const { customer, shipping, payment, paymentDiscount = 0 } = input;
  if (!input.items.length) throw new Error("Order must contain items");
  for (const item of input.items) {
    if (!Number.isSafeInteger(item.quantity) || item.quantity < 1 || !item.product_name.trim()) throw new Error("Invalid checkout item");
  }

  // A Orders API exige que total_amount seja EXATAMENTE igual à soma de
  // items[].unit_price × items[].quantity. Como cupom, PIX e frete mudam o
  // total, os descontos são refletidos nos preços dos itens e o frete entra
  // como linha própria — nunca deixamos items no preço de catálogo com um total
  // menor, pois isso rejeita a order (order_items_total_amount_mismatch).
  // Toda aritmética monetária é feita em CENTAVOS inteiros.
  const subtotalCents = cents(input.subtotal);
  const couponDiscountCents = cents(input.discount);
  const pixDiscountCents = cents(paymentDiscount);
  const shippingCents = cents(input.shippingCost);
  const totalCents = cents(input.total);

  const productsSubtotalCents = input.items.reduce((sum, item) => sum + cents(item.unit_price) * item.quantity, 0);
  if (!Number.isSafeInteger(productsSubtotalCents) || productsSubtotalCents !== subtotalCents) {
    throw new Error("Orders items do not reconcile with subtotal");
  }
  const beforePaymentCents = Math.max(0, subtotalCents - couponDiscountCents) + shippingCents;
  if (beforePaymentCents - pixDiscountCents !== totalCents) {
    throw new Error("Orders discount, shipping and total do not reconcile");
  }

  // Desconto total (cupom + PIX) rateado entre as linhas de produto; o frete é
  // representado por uma linha própria ("Frete") com quantity 1.
  const productsTargetCents = Math.max(0, subtotalCents - couponDiscountCents - pixDiscountCents);
  const lineCents = input.items.map((item) => cents(item.unit_price) * item.quantity);
  const lineTargets = allocateDiscountedLineTargets(lineCents, productsTargetCents);

  const payloadItems: Array<{ quantity: number; unit_price: string; title: string; external_code?: string }> = [];
  input.items.forEach((item, index) => {
    const base = Math.floor(lineTargets[index] / item.quantity);
    const remainder = lineTargets[index] - base * item.quantity;
    const externalCode = [item.external_code, item.sku, item.ean]
      .find(code => typeof code === "string" && code.trim().length > 0 && code.length <= 30);
    if (base <= 0) throw new Error("Orders item discounted unit price must be positive");
    const title = item.product_name.trim();
    if (remainder === 0) {
      payloadItems.push({ quantity: item.quantity, unit_price: moneyCents(base), title,
        ...(externalCode ? { external_code: externalCode } : {}) });
    } else {
      // Quantidade > 1 com centavo quebrado: expande em linhas de 1 unidade,
      // com o centavo extra distribuído deterministicamente, preservando a
      // soma exata em centavos sem falsificar o valor cobrado.
      for (let unit = 0; unit < item.quantity; unit++) {
        const unitCents = base + (unit < remainder ? 1 : 0);
        payloadItems.push({ quantity: 1, unit_price: moneyCents(unitCents), title,
          ...(externalCode ? { external_code: externalCode } : {}) });
      }
    }
  });
  if (shippingCents > 0) {
    payloadItems.push({ quantity: 1, unit_price: moneyCents(shippingCents), title: "Frete" });
  }

  // Validação defensiva: os valores enviados ao Mercado Pago são seguros —
  // somente cifras, sem token, cartão, documento completo ou segredos.
  const itemsTotalCents = payloadItems.reduce((sum, item) => sum + cents(Number(item.unit_price)) * item.quantity, 0);
  const priceLog = {
    subtotalCents,
    couponDiscountCents,
    pixDiscountCents,
    shippingCents,
    itemsTotalCents,
    paymentTotalCents: totalCents,
    method: payment.kind,
  };
  if (itemsTotalCents !== totalCents) {
    console.error("[ORDERS] price reconciliation FAILED", priceLog);
    throw new Error("Orders items, discount, shipping and total do not reconcile");
  }
  console.log("[ORDERS] price reconciliation", priceLog);

  const amount = moneyCents(totalCents);
  const card = payment.kind === "credit_card" || payment.kind === "debit_card";
  const transaction = card
    ? { amount, payment_method: { id: payment.id, type: payment.kind, token: payment.token,
        installments: payment.kind === "debit_card" ? 1 : payment.installments,
        statement_descriptor: "FLOR LEVE" } }
    : { amount, payment_method: { id: payment.kind === "pix" ? "pix" : "boleto",
        type: payment.kind === "pix" ? "bank_transfer" : "ticket" }, expiration_time: payment.kind === "pix" ? "P1D" : "P3D" };
  const payload = {
    type: "online", total_amount: amount, external_reference: input.reference, processing_mode: "automatic",
    items: payloadItems, transactions: { payments: [transaction] },
    payer: {
      email: (card && payment.payer?.email ? payment.payer.email : customer.email).trim().toLowerCase(),
      ...payerName(customer.name),
      identification: card && payment.payer?.identification?.number
        ? payment.payer.identification : { type: "CPF", number: customer.cpf.replace(/\D/g, "") },
      address: { street_name: shipping.street.trim(), street_number: shipping.number.trim(),
        zip_code: shipping.zipCode.replace(/\D/g, ""), city: shipping.city.trim(), state: shipping.state.trim().toUpperCase(),
        ...(shipping.district?.trim() ? { neighborhood: shipping.district.trim() } : {}),
        ...(shipping.complement?.trim() ? { complement: shipping.complement.trim() } : {}) },
    },
    ...registrationInfo(input.registeredAt),
  };
  assertOrderAmounts(payload);
  return payload;
}

export function assertOrderAmounts(payload: { total_amount: string; transactions: { payments: { amount: string }[] } }): void {
  const parse = (amount: string) => {
    if (!/^\d+\.\d{2}$/.test(amount)) throw new Error("Invalid Orders decimal string");
    return BigInt(amount.replace(".", ""));
  };
  const total = parse(payload.total_amount);
  if (total <= 0n || payload.transactions.payments.reduce((sum, p) => sum + parse(p.amount), 0n) !== total) {
    throw new Error("Orders transaction amounts do not match total_amount");
  }
}

// Only documented response fields, never card token, PAN or CVV.
export interface MPOrder {
  id: string;
  external_reference: string;
  total_amount: string;
  status: string;
  status_detail?: string;
  created_date?: string;
  live_mode?: boolean;
  transactions: { payments: Array<{
    id?: string | null; reference_id?: string; amount?: string; status?: string; status_detail?: string;
    expiration_time?: string;
    payment_method?: { id?: string; type?: string; installments?: number; ticket_url?: string; qr_code?: string; qr_code_base64?: string; barcode_content?: string; digitable_line?: string };
  }> };
}

export function readOrder(raw: unknown, reference: string, total?: number): MPOrder {
  const value = raw as MPOrder;
  if (!/^ORD[A-Z0-9]+$/i.test(value?.id ?? "") || value.external_reference !== reference ||
      typeof value.total_amount !== "string" || !/^\d+\.\d{2}$/.test(value.total_amount) ||
      Number(value.total_amount) <= 0 || typeof value.status !== "string") throw new Error("Invalid Mercado Pago Order response");
  if (total !== undefined && value.total_amount !== money(total)) throw new Error("Mercado Pago Order total mismatch");
  const payments = value.transactions?.payments ?? [];
  if (!Array.isArray(payments) || payments.length > 1) throw new Error("Unexpected Orders transactions");
  const incomplete = ["processing", "created"].includes(value.status);
  const terminal = ["failed", "canceled", "expired", "refunded", "charged_back"].includes(value.status);
  if (!payments.length && !incomplete && !terminal) throw new Error("Missing Orders transaction");
  const normalized = payments.map((p) => {
    if (!p || (p.id != null && !/^PAY[A-Z0-9]+$/i.test(p.id))) throw new Error("Invalid Orders transaction ID");
    if (!incomplete && !terminal && (!p.id || !p.amount)) throw new Error("Incomplete Orders transaction");
    if (p.amount !== undefined) assertOrderAmounts({ total_amount: value.total_amount, transactions: { payments: [{ amount: p.amount }] } });
    const method = p.payment_method ?? {};
    return {
      id: p.id ?? null, reference_id: p.reference_id, amount: p.amount, status: p.status,
      status_detail: p.status_detail, expiration_time: p.expiration_time,
      payment_method: { id: method.id, type: method.type, installments: method.installments,
        ticket_url: method.ticket_url, qr_code: method.qr_code, qr_code_base64: method.qr_code_base64,
        barcode_content: method.barcode_content, digitable_line: method.digitable_line },
    };
  });
  return {
    id: value.id, external_reference: value.external_reference, total_amount: value.total_amount,
    status: value.status, status_detail: value.status_detail, created_date: value.created_date,
    live_mode: value.live_mode, transactions: { payments: normalized },
  };
}

export function orderLookupPath(order: { mercado_pago_order_id: string | null; mercado_pago_payment_id: string | null }): string {
  if (order.mercado_pago_order_id) return "/v1/orders/" + encodeURIComponent(order.mercado_pago_order_id);
  if (order.mercado_pago_payment_id && /^\d+$/.test(order.mercado_pago_payment_id)) return "/v1/payments/" + encodeURIComponent(order.mercado_pago_payment_id);
  throw new Error("Legacy payment ID not associated with order");
}

export function orderStatus(order: MPOrder) {
  const payment = order.transactions.payments[0];
  // Terminal order states take precedence over a stale payment status.
  const terminal = ["failed", "canceled", "expired", "refunded", "charged_back"].includes(order.status);
  const status = terminal ? order.status : payment?.status ?? order.status;
  const detail = (terminal ? order.status_detail : payment?.status_detail ?? order.status_detail) ?? null;
  return { status, detail, paymentStatus: mapOrdersStatus(status, detail) };
}

export function safeProviderError(body: unknown): unknown {
  if (Array.isArray(body)) return body.map(safeProviderError);
  if (body && typeof body === "object") return Object.fromEntries(Object.entries(body)
    .filter(([key]) => !/token|authorization|secret|card_number|security_code|cvv/i.test(key))
    .map(([key, value]) => [key, safeProviderError(value)]));
  if (typeof body === "string") return body.replace(/(?:APP_USR-|TEST-|sb_secret_|sbp_)[\w-]+/g, "[REDACTED]");
  return body;
}
