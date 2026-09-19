import { readMercadoPagoDeviceId } from "../../../apps/store/src/lib/mercado-pago-device.ts";
import { deepStrictEqual as assertEquals, throws as assertThrows } from "node:assert/strict";
import { buildOrdersPayload, payerName, registrationInfo, deviceSessionHeaders, assertOrderAmounts, mapOrdersStatus, mapLegacyStatus, money, readOrder, orderStatus, orderLookupPath, applyPercentDiscount, PIX_DISCOUNT_PERCENT } from "./mercado-pago-orders.ts";
import { checkoutReference, executeCheckout, finalizeOrder } from "./orders-checkout.ts";

Deno.test("Orders status contract never approves failed or uncaptured payments", () => {
  for (const [status, detail, expected] of [
    ["processed","accredited","approved"], ["processed","partially_refunded","approved"],
    ["processed","waiting_capture","pending"], ["processing","in_process","pending"],
    ["created","created","pending"], ["action_required","waiting_payment","pending"],
    ["action_required","waiting_transfer","pending"], ["failed","accredited","rejected"],
    ["canceled","canceled","cancelled"], ["expired","expired","cancelled"],
    ["refunded","refunded","refunded"], ["charged_back","settled","charged_back"],
  ]) assertEquals(mapOrdersStatus(status, detail), expected);
  assertEquals(mapLegacyStatus("approved"), "approved");
  assertEquals(mapLegacyStatus("in_process"), "pending");
});

Deno.test("Orders monetary strings and sums are exact", () => {
  assertEquals(money(0.1 + 0.2), "0.30");
  assertEquals(money(10), "10.00");
  assertOrderAmounts({ total_amount: "10.00", transactions: { payments: [{ amount: "3.33" }, { amount: "6.67" }] } });
  assertThrows(() => assertOrderAmounts({ total_amount: "10.00", transactions: { payments: [{ amount: "9.99" }] } }));
  assertThrows(() => money(NaN));
  assertThrows(() => money(-1));
});

const responseOrder = {
  id: "ORDTEST", external_reference: "test-reference", total_amount: "10.00", status: "action_required", status_detail: "waiting_transfer",
  transactions: { payments: [{ id: "PAYTEST", amount: "10.00", status: "action_required", status_detail: "waiting_transfer",
    payment_method: { id: "pix", type: "bank_transfer", qr_code: "test-qr", qr_code_base64: "", token: "must-not-persist" } }] },
};
Deno.test("Response validation checks association and discards card tokens", () => {
  const order = readOrder(responseOrder, "test-reference", 10);
  assertEquals(JSON.stringify(order).includes("must-not-persist"), false);
  assertEquals(orderStatus(order).paymentStatus, "pending");
  assertThrows(() => readOrder(responseOrder, "wrong-reference", 10));
  assertThrows(() => readOrder(responseOrder, "test-reference", 20));
  assertEquals(orderStatus({ ...order, status: "failed", transactions: { payments: [{ ...order.transactions.payments[0], status: "processed", status_detail: "accredited" }] } }).paymentStatus, "rejected");
});

Deno.test("Provider HTTP 400 creates no local order; retry never repeats POST", async () => {
  let attempt: Record<string, unknown> | undefined;
  let posts = 0;
  let rpcCalls = 0;
  const client = {
    from(table: string) {
      assertEquals(table, "payment_attempts");
      return {
        insert(value: Record<string, unknown>) { if (attempt) return { error: { code: "23505" } }; attempt = value; return { error: null }; },
        update(value: Record<string, unknown>) { return { eq() { Object.assign(attempt!, value); return { error: null }; } }; },
        select() { const query = { eq() { return query; }, single() { return { data: attempt, error: null }; } }; return query; },
      };
    },
    rpc() { rpcCalls++; throw new Error("Must not finalize a failed POST"); },
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (_url, init) => {
    posts++;
    assertEquals(new Headers(init?.headers).get("X-meli-session-id"), "unit-device");
    const payload = JSON.parse(String(init?.body));
    assertEquals(payload.total_amount, "10.00");
    assertEquals(payload.transactions.payments[0].payment_method.type, "bank_transfer");
    return Promise.resolve(new Response(JSON.stringify({ errors: [{ code: "required_properties", details: ["test"] }] }), { status: 400 }));
  };
  try {
    const reference = await checkoutReference("user", "key");
    // Browser SDK global -> serialized Edge request -> provider header.
    const edgeBody = JSON.parse(JSON.stringify({
      deviceId: readMercadoPagoDeviceId({ MP_DEVICE_SESSION_ID: "unit-device" }),
    }));
    const input = { supabase: client as never, userId: "user", reference,
      draft: { order: { total: 10 }, items: [] }, payload: { type: "online", total_amount: "10.00", external_reference: reference,
        transactions: { payments: [{ amount: "10.00", payment_method: { id: "pix", type: "bank_transfer" } }] } },
      deviceId: edgeBody.deviceId, accessToken: "not-a-real-token", apiUrl: "https://mp.invalid" };
    const first = await executeCheckout(input);
    const second = await executeCheckout(input);
    assertEquals(first.status, 400);
    assertEquals(second, first);
    assertEquals(posts, 1);
    assertEquals(rpcCalls, 0);
    assertEquals(attempt?.state, "failed");
    assertEquals(JSON.stringify(attempt).includes("unit-device"), false);
  } finally { globalThis.fetch = originalFetch; }
});

Deno.test("Timeout retains attempt and retry cannot charge twice", async () => {
  let attempt: Record<string, unknown> | undefined;
  let posts = 0;
  const client = {
    from(table: string) {
      assertEquals(table, "payment_attempts");
      return {
        insert(value: Record<string, unknown>) { if (attempt) return { error: { code: "23505" } }; attempt = value; return { error: null }; },
        select() { const q = { eq() { return q; }, single() { return { data: attempt, error: null }; } }; return q; },
      };
    },
    rpc() { throw new Error("Must not finalize an uncertain payment"); },
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => { posts++; return Promise.reject(new Error("timeout")); };
  try {
    const input = { supabase: client as never, userId: "user", reference: "reference",
      draft: { order: { total: 10 }, items: [] }, payload: { total_amount: "10.00",
        transactions: { payments: [{ amount: "10.00" }] } }, accessToken: "not-real", apiUrl: "https://mp.invalid" };
    assertEquals((await executeCheckout(input)).body.error, "PAYMENT_RECONCILIATION_REQUIRED");
    assertEquals((await executeCheckout(input)).status, 409);
    assertEquals(posts, 1);
    assertEquals((await executeCheckout({ ...input, draft: { order: { total: 10 }, items: [{ product_id: "different" }] } })).body.error, "IDEMPOTENCY_CONFLICT");
    assertEquals(posts, 1);
  } finally { globalThis.fetch = originalFetch; }
});

Deno.test("Valid MP response finalizes only after POST and returns PIX through existing contract", async () => {
  let posted = false;
  let saved: Record<string, unknown> = {};
  let finalized = 0;
  const client = {
    from(table: string) {
      assertEquals(table, "payment_attempts");
      return {
        insert() { assertEquals(posted, false); return { error: null }; },
        update(value: Record<string, unknown>) { return { eq() { saved = value; return { error: null }; } }; },
      };
    },
    rpc(name: string, args: Record<string, unknown>) {
      assertEquals(posted, true);
      assertEquals(name, "finalize_mp_order");
      assertEquals(args.p_mp_order_id, "ORDTEST");
      assertEquals(args.p_mp_transaction_id, "PAYTEST");
      assertEquals(args.p_mp_payment_id, undefined);
      finalized++;
      return { data: { id: "test-reference", order_number: "FLTEST", payment_status: "pending" }, error: null };
    },
  };
  const originalFetch = globalThis.fetch;
  globalThis.fetch = () => { posted = true; return Promise.resolve(new Response(JSON.stringify(responseOrder), { status: 201 })); };
  try {
    const result = await executeCheckout({ supabase: client as never, userId: "user", reference: "test-reference",
      draft: { order: { total: 10, payment_method: "pix" }, items: [] }, payload: { total_amount: "10.00",
        transactions: { payments: [{ amount: "10.00" }] } }, accessToken: "not-real", apiUrl: "https://mp.invalid" });
    assertEquals(result.body.provider_status, 201);
    assertEquals(result.body.orderIdMp, "ORDTEST");
    assertEquals(result.body.paymentId, null);
    assertEquals(result.body.transactionId, "PAYTEST");
    assertEquals(result.body.pix, { qrCode: "test-qr", qrCodeBase64: "", ticketUrl: null });
    assertEquals(finalized, 1);
    assertEquals(saved.state, "completed");
    assertEquals(JSON.stringify(saved).includes("must-not-persist"), false);
  } finally { globalThis.fetch = originalFetch; }
});

Deno.test("Processing accepts absent transactions; PAY and reference_id stay distinct", () => {
  const initial = { id: "ORDASYNC", external_reference: "async", total_amount: "10.00", status: "processing" };
  for (const raw of [initial, { ...initial, transactions: null }, { ...initial, transactions: { payments: [] } },
    { ...initial, transactions: { payments: [{ id: null }] } }]) {
    const parsed = readOrder(raw, "async", 10);
    assertEquals(orderStatus(parsed).paymentStatus, "pending");
    assertEquals(parsed.transactions.payments[0]?.id ?? null, null);
  }
  const completed = readOrder({ ...responseOrder, transactions: { payments: [{
    ...responseOrder.transactions.payments[0], reference_id: "separate-reference",
  }] } }, "test-reference", 10);
  assertEquals(completed.transactions.payments[0].id, "PAYTEST");
  assertEquals(completed.transactions.payments[0].reference_id, "separate-reference");
  assertThrows(() => readOrder({ ...initial, transactions: { payments: [{ id: "BAD" }] } }, "async"));
});

Deno.test("Status lookup preserves legacy Payments GET and never sends PAY to Payments", () => {
  assertEquals(orderLookupPath({ mercado_pago_order_id: "ORDASYNC", mercado_pago_payment_id: null }), "/v1/orders/ORDASYNC");
  assertEquals(orderLookupPath({ mercado_pago_order_id: null, mercado_pago_payment_id: "123456789" }), "/v1/payments/123456789");
  assertThrows(() => orderLookupPath({ mercado_pago_order_id: null, mercado_pago_payment_id: "PAYTEST" }));
});

Deno.test("Async finalization sends ORD and nullable transaction, never legacy payment ID", async () => {
  const order = readOrder({ id: "ORDASYNC", external_reference: "async", total_amount: "10.00", status: "processing" }, "async");
  let called = false;
  const client = { rpc(name: string, args: Record<string, unknown>) {
    called = true;
    assertEquals(name, "finalize_mp_order");
    assertEquals(args.p_mp_order_id, "ORDASYNC");
    assertEquals(args.p_mp_transaction_id, null);
    assertEquals(args.p_mp_payment_id, undefined);
    assertEquals(args.p_status, "pending");
    return { data: { id: "async", payment_status: "pending" }, error: null };
  } };
  await finalizeOrder(client as never, order);
  assertEquals(called, true);
});

Deno.test("Shared builder sends real item prices, names, payer address and registration date", () => {
  const payload = buildOrdersPayload(qualityInput());
  assertEquals(payload.total_amount, "58.82");
  assertEquals(payload.transactions.payments[0].amount, "58.82");
  assertEquals(payload.items, [{ quantity: 2, unit_price: "24.50", title: "Vestido Linho" }]);
  assertEquals(payload.payer.first_name, "Maria");
  assertEquals(payload.payer.last_name, "Clara de Souza");
  assertEquals(payload.payer.identification, { type: "CPF", number: "12345678909" });
  assertEquals(payload.payer.address, { street_name: "Rua das Flores", street_number: "12 A", zip_code: "01001000", city: "São Paulo", state: "SP", neighborhood: "Sé" });
  assertEquals(payload.additional_info, { "payer.registration_date": "2024-01-02T13:00:00.000Z" });
  assertEquals("category_id" in payload.items[0], false);
  assertThrows(() => buildOrdersPayload({ ...qualityInput(), subtotal: 48 }));
  assertThrows(() => buildOrdersPayload({ ...qualityInput(), total: 50 }));
  assertThrows(() => buildOrdersPayload({ ...qualityInput(), items: [{ ...qualityInput().items[0], quantity: 0 }] }));
});

Deno.test("PIX 5% discount is exact and reconciles with the Orders payload", () => {
  // 99.89 * 0.95 = 94.8955 -> arredondado para 94.90 (nunca 94.89 ou 94.8955).
  assertEquals(applyPercentDiscount(99.89, PIX_DISCOUNT_PERCENT), { total: 94.9, discount: 4.99 });
  assertEquals(applyPercentDiscount(0, PIX_DISCOUNT_PERCENT), { total: 0, discount: 0 });
  assertEquals(applyPercentDiscount(105.21, PIX_DISCOUNT_PERCENT), { total: 99.95, discount: 5.26 });

  const base = qualityInput();
  const single = { product_id: "p", product_name: "Produto teste", quantity: 1, unit_price: 99.89 };
  const pix = buildOrdersPayload({ ...base, subtotal: 99.89, discount: 0, shippingCost: 0,
    paymentDiscount: 4.99, total: 94.9, customer: base.customer, shipping: base.shipping,
    payment: { kind: "pix" }, items: [single] });
  assertEquals(pix.total_amount, "94.90");
  assertEquals(pix.transactions.payments[0].amount, "94.90");
  // Cart line items keep the catalog price; only total_amount carries the discount.
  assertEquals(pix.items, [{ quantity: 1, unit_price: "99.89", title: "Produto teste" }]);

  // Sem o paymentDiscount o payload não reconcilia (previne cobrança errada).
  assertThrows(() => buildOrdersPayload({ ...base, subtotal: 99.89, discount: 0, shippingCost: 0,
    paymentDiscount: 0, total: 94.9, customer: base.customer, shipping: base.shipping,
    payment: { kind: "pix" }, items: [single] }));

  // Cupom + frete + PIX: subtotal 99.89 - cupom 10 + frete 15.32 = base 105.21;
  // 5% -> 99.95 cobrado, desconto PIX 5.26.
  const withCoupon = buildOrdersPayload({ ...base, subtotal: 99.89, discount: 10, shippingCost: 15.32,
    paymentDiscount: 5.26, total: 99.95, customer: base.customer, shipping: base.shipping,
    payment: { kind: "pix" }, items: [single] });
  assertEquals(withCoupon.total_amount, "99.95");
  assertEquals(withCoupon.transactions.payments[0].amount, "99.95");

  // Cartão e boleto não recebem o desconto PIX (paymentDiscount implícito 0).
  const cardBase = { ...base, subtotal: 99.89, discount: 0, shippingCost: 0, total: 99.89,
    customer: base.customer, shipping: base.shipping, items: [single] };
  assertEquals(buildOrdersPayload({ ...cardBase, payment: { kind: "credit_card", id: "visa", token: "fake-unit-token", installments: 1 } }).total_amount, "99.89");
  assertEquals(buildOrdersPayload({ ...cardBase, payment: { kind: "boleto" } }).total_amount, "99.89");
});

function qualityInput() {
  return { reference: "test-ref", total: 58.82, subtotal: 49, discount: 5.5, shippingCost: 15.32,
    customer: { name: "  Maria   Clara de Souza  ", email: "MARIA@example.invalid", cpf: "123.456.789-09" },
    shipping: { street: " Rua das Flores ", number: "12 A", zipCode: "01001-000", city: "São Paulo", state: "sp", district: "Sé" },
    items: [{ product_id: "product-1", variant_id: "variant-1", product_name: "Vestido Linho", quantity: 2, unit_price: 24.5 }],
    registeredAt: "2024-01-02T10:00:00-03:00", payment: { kind: "pix" as const } };
}

Deno.test("Orders external_code accepts real catalog codes up to 30 chars, never internal IDs", () => {
  const uuid = "f11558f7-7736-43be-ac47-2e42b7252e19";
  for (const [codes, expected] of [
    [{ sku: "FL-LINHO-001" }, "FL-LINHO-001"],
    [{ sku: "S".repeat(30) }, "S".repeat(30)],
    [{ sku: "S".repeat(31) }, undefined],
    [{}, undefined],
    [{ sku: "" }, undefined],
    [{ ean: "7891234567890" }, "7891234567890"],
    [{ external_code: "CATALOG-01" }, "CATALOG-01"],
  ] as const) {
    const input = qualityInput();
    const payload = buildOrdersPayload({ ...input, items: [{ ...input.items[0], product_id: uuid, variant_id: uuid, ...codes }] });
    const item = payload.items[0];
    assertEquals(item.external_code, expected);
    assertEquals(Object.hasOwn(item, "external_code"), expected !== undefined);
    assertEquals(item.quantity, 2);
    assertEquals(item.unit_price, "24.50");
    assertEquals(item.title, "Vestido Linho");
    assertEquals(payload.total_amount, "58.82");
    assertEquals(payload.transactions.payments[0].amount, "58.82");
  }
});

Deno.test("Names and dates are not fabricated; PIX/card/boleto preserve their contracts", () => {
  assertEquals(payerName("APRO"), { first_name: "APRO" });
  assertEquals(payerName("Ana\u00a0D'Ávila"), { first_name: "Ana", last_name: "D'Ávila" });
  assertThrows(() => payerName("   "));
  assertEquals(registrationInfo(undefined), {});
  assertEquals(registrationInfo("not-a-date"), {});
  const base = { ...qualityInput(), total: 50, subtotal: 50, discount: 0, shippingCost: 0,
    customer: { name: "APRO", email: "test_user_br@testuser.com", cpf: "12345678909" },
    items: [{ product_id: "p", variant_id: "", product_name: "Produto teste", quantity: 1, unit_price: 50 }] };
  const pix = buildOrdersPayload(base);
  assertEquals(pix.total_amount, "50.00");
  assertEquals(pix.payer.email, "test_user_br@testuser.com");
  assertEquals(pix.payer.first_name, "APRO");
  assertEquals("last_name" in pix.payer, false);
  assertEquals(pix.transactions.payments[0], { amount: "50.00", payment_method: { id: "pix", type: "bank_transfer" }, expiration_time: "P1D" });
  const boleto = buildOrdersPayload({ ...base, payment: { kind: "boleto" } });
  assertEquals(boleto.transactions.payments[0], { amount: "50.00", payment_method: { id: "boleto", type: "ticket" }, expiration_time: "P3D" });
  for (const kind of ["credit_card", "debit_card"] as const) {
    const card = buildOrdersPayload({ ...base, payment: { kind, id: "visa", token: "fake-unit-token", installments: 3 } });
    assertEquals(card.transactions.payments[0].payment_method, { id: "visa", type: kind, token: "fake-unit-token", installments: kind === "debit_card" ? 1 : 3, statement_descriptor: "FLOR LEVE" });
  }
});

Deno.test("Device ID uses only the official header, missing or invalid values are omitted", () => {
  assertEquals(deviceSessionHeaders(" device-123 "), { "X-meli-session-id": "device-123" });
  for (const id of [undefined, null, "", "a\r\nb", "a b", "x".repeat(1025), 42]) assertEquals(deviceSessionHeaders(id), {});
  assertEquals(readMercadoPagoDeviceId({ MP_DEVICE_SESSION_ID: "device-123" }), "device-123");
  assertEquals(readMercadoPagoDeviceId({}), undefined);
  assertEquals(readMercadoPagoDeviceId({ MP_DEVICE_SESSION_ID: "a\r\nb" }), undefined);
});

Deno.test("Concurrent duplicate attempts POST once; failed conflict is sanitized and recoverable", async () => {
  let attempt: Record<string, unknown> | undefined;
  let posts = 0;
  const client = { from() { return {
    insert(value: Record<string,unknown>) { if (attempt) return {error:{code:"23505"}}; attempt={...value,state:"created"}; return {error:null}; },
    select() { const q={eq(){return q;},single(){return {data:attempt,error:null};}}; return q; },
    update(value: Record<string,unknown>) { const q={eq(){return q;},then(resolve: (v:unknown)=>unknown){Object.assign(attempt!,value);return Promise.resolve(resolve({error:null}));}};return q; },
  }; },rpc(){throw new Error("Failed provider must not finalize");} };
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async()=>{posts++;await new Promise(r=>setTimeout(r,10));return new Response('{}',{status:400});};
  const input={supabase:client as never,userId:"user",reference:"test-concurrent",draft:{order:{total:10},items:[]},payload:{total_amount:"10.00",transactions:{payments:[{amount:"10.00"}]}},accessToken:"fake",apiUrl:"https://invalid.example"};
  try {
    const results=await Promise.all([executeCheckout(input),executeCheckout(input)]);
    assertEquals(posts,1);
    assertEquals(results.map(r=>r.status).sort(),[400,409]);
    const conflict=await executeCheckout({...input,draft:{...input.draft,items:[{quantity:2}]}});
    assertEquals(conflict.body.retryAllowed,true);
    assertEquals(attempt?.state,"failed");
    assertEquals(attempt?.http_status,409);
    assertEquals((attempt?.response as Record<string,unknown>).error,"IDEMPOTENCY_CONFLICT");
    assertEquals(posts,1);
  } finally {globalThis.fetch=originalFetch;}
});
