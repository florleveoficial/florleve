import { cents, buildOrdersPayload } from "../_shared/mercado-pago-orders.ts";
import { checkoutReference, executeCheckout } from "../_shared/orders-checkout.ts";
import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import {
  createSupabaseClient,
  getCorsHeaders,
  jsonResponse,
  generateIdempotencyKey,
  verifyAuth,
} from "../_shared/utils.ts";
import {
  isValidCouponCodeFormat,
  normalizeCouponCode,
  normalizeShippingCost,
  validateCoupon,
} from "../_shared/coupons.ts";

type ItemInput = {
  productId: string;
  variantId?: string | null;
  quantity: number;
  orderBumpId?: string | null;
};
type CustomerInput = { email: string; cpf: string; name: string; phone: string };
type ShippingInput = {
  recipient: string;
  zipCode: string;
  street: string;
  number: string;
  complement?: string;
  district: string;
  city: string;
  state: string;
};
type BoletoRequest = {
  deviceId?: string;
  items: ItemInput[];
  customer: CustomerInput;
  shipping: ShippingInput;
  shippingCost?: number;
  // Cupom de desconto: somente o código. Valores são recalculados no servidor.
  couponCode?: string | null;
  checkoutSessionId?: string;
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  utm_content?: string | null;
  utm_term?: string | null;
};

function digits(value: string): string {
  return value.replace(/\D/g, "");
}

async function loadProduct(supabase: ReturnType<typeof createSupabaseClient>, input: ItemInput) {
  const { data, error } = await supabase
    .from("products")
    .select(
      "id, name, price, cost_price, stock, track_inventory, allow_backorder, product_variants(id, title, sku, price, cost, stock, is_active, option_values)",
    )
    .eq("id", input.productId)
    .eq("status", "active")
    .single();
  if (error || !data) throw new Error(`Produto ${input.productId} não encontrado.`);
  const variant = input.variantId
    ? data.product_variants?.find(
        (item: { id: string; is_active: boolean }) => item.id === input.variantId && item.is_active,
      )
    : null;
  if (input.variantId && !variant) throw new Error("Variação do produto não encontrada.");
  const unitPrice =
    variant?.price != null && variant.price > 0 ? Number(variant.price) : Number(data.price);
  const stock = variant?.stock ?? data.stock ?? 0;
  if (!Number.isSafeInteger(input.quantity) || input.quantity < 1 || (!data.allow_backorder && input.quantity > stock)) {
    throw new Error(`Estoque insuficiente para ${data.name}.`);
  }
  return { data, variant, unitPrice, stock };
}

function validateRequest(body: BoletoRequest): string | null {
  if (!body.items?.length) return "Carrinho vazio.";
  if (!body.customer?.email || !body.customer.name || digits(body.customer.cpf).length !== 11) {
    return "Dados do cliente incompletos.";
  }
  const shipping = body.shipping;
  if (
    !shipping ||
    digits(shipping.zipCode).length !== 8 ||
    !shipping.street ||
    !shipping.number ||
    !shipping.city ||
    !shipping.state
  ) {
    return "Endereço de entrega incompleto.";
  }
  return null;
}

serve(async (req) => {
  const cors = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  try {
    const { user, error: authError } = await verifyAuth(req);
    if (authError) return authError;
    const body = (await req.json()) as BoletoRequest;
    const validationError = validateRequest(body);
    if (validationError) {
      return jsonResponse({ error: validationError }, 400, cors);
    }

    const accessToken = Deno.env
      .get("MERCADO_PAGO_ACCESS_TOKEN")
      ?.trim()
      .replace(/^Bearer\s+/i, "");
    if (!accessToken) throw new Error("Payment provider not configured");
    const apiUrl = Deno.env.get("MERCADO_PAGO_API_URL") || "https://api.mercadopago.com";
    const idempotencyKey = req.headers.get("x-idempotency-key") || generateIdempotencyKey();
    const supabase = createSupabaseClient();
    const loadedItems = await Promise.all(body.items.map((item) => loadProduct(supabase, item)));
    await Promise.all(
      body.items.map(async (item, index) => {
        if (!item.orderBumpId) return;
        const { data: bump, error: bumpError } = await supabase
          .from("order_bumps")
          .select("id, product_id, sale_price, active, payment_methods")
          .eq("id", item.orderBumpId)
          .eq("active", true)
          .maybeSingle();
        if (
          bumpError ||
          !bump ||
          bump.product_id !== loadedItems[index].data.id ||
          !Array.isArray(bump.payment_methods) ||
          !bump.payment_methods.includes("boleto")
        ) {
          throw new Error("Oferta adicional inválida ou indisponível.");
        }
        loadedItems[index].unitPrice = Number(bump.sale_price);
      }),
    );
    const subtotal = loadedItems.reduce(
      (sum, item, index) => sum + cents(item.unitPrice) * body.items[index].quantity,
      0,
    ) / 100;
    const shipping = {
      ...body.shipping,
      zipCode: digits(body.shipping.zipCode),
      street: body.shipping.street.trim(),
      number: body.shipping.number.trim(),
      complement: body.shipping.complement?.trim() || "",
      district: body.shipping.district.trim(),
      city: body.shipping.city.trim(),
      state: body.shipping.state.trim().toUpperCase(),
    };
    const shippingCost = normalizeShippingCost(body.shippingCost ?? 0);

    // Cupom: validado novamente no banco com o subtotal REAL.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let coupon: any = null;
    let discount = 0;
    const couponCode = normalizeCouponCode(String(body.couponCode ?? ""));
    if (couponCode) {
      if (!isValidCouponCodeFormat(couponCode)) throw new Error("Cupom inválido.");
      const { data: foundCoupon } = await supabase
        .from("coupons")
        .select("*")
        .eq("code", couponCode)
        .maybeSingle();
      const { data: couponUsages } = await supabase
        .from("coupon_usages")
        .select("id, coupon_id, order_id, customer_id, customer_email")
        .eq("coupon_id", foundCoupon?.id ?? "00000000-0000-0000-0000-000000000000");
      const authUser = user as { id: string; email?: string };
      const validation = validateCoupon(foundCoupon ?? null, subtotal, {
        customerId: authUser.id,
        // E-mail do JWT verificado tem prioridade: o do body vem do navegador.
        customerEmail: authUser.email ?? body.customer.email ?? null,
        usages: couponUsages ?? [],
      });
      if (!validation.valid) throw new Error(validation.message);
      coupon = validation.coupon;
      discount = validation.discountAmount;
    }
    const total = (Math.max(0, cents(subtotal) - cents(discount)) + cents(shippingCost)) / 100;
    const email = body.customer.email.trim().toLowerCase();
    const customerId = (user as { id: string }).id;
    const reference = await checkoutReference(customerId, idempotencyKey);
    const orderDraft = {
        customer_id: customerId,
        email,
        cpf: digits(body.customer.cpf),
        phone: digits(body.customer.phone),
        full_name: body.customer.name.trim(),
        shipping_address: shipping,
        subtotal,
        discount,
        shipping_cost: shippingCost,
        total,
        coupon_id: coupon?.id ?? null,
        coupon_code: coupon?.code ?? null,
        coupon_type: coupon?.type ?? null,
        coupon_value: coupon?.value != null ? Number(coupon.value) : null,
        payment_method: "boleto",
        payment_fee_rate_snapshot: null,
        payment_fee_amount_snapshot: null,
        payment_fee_label_snapshot: null,
        utm_source: body.utm_source ?? null,
        utm_medium: body.utm_medium ?? null,
        utm_campaign: body.utm_campaign ?? null,
        utm_content: body.utm_content ?? null,
        utm_term: body.utm_term ?? null,
        payment_status: "pending",
        fulfillment_status: "processing",
        idempotency_key: reference,
      };
    const orderItems = loadedItems.map((item, index) => ({
      order_id: reference,
      product_id: item.data.id,
      variant_id: item.variant?.id ?? null,
      product_name: item.data.name,
      variant_name: item.variant?.title ?? null,
      sku: item.variant?.sku ?? null,
      quantity: body.items[index].quantity,
      unit_price: item.unitPrice,
      total_price: item.unitPrice * body.items[index].quantity,
      original_price: item.unitPrice,
      line_total: item.unitPrice * body.items[index].quantity,
      variant_options: item.variant?.option_values ?? null,
      supplier_cost_unit_snapshot:
        item.variant?.cost != null
          ? Number(item.variant.cost)
          : item.data.cost_price != null
            ? Number(item.data.cost_price)
            : null,
      supplier_cost_total_snapshot:
        item.variant?.cost != null || item.data.cost_price != null
          ? Number(
              (
                (item.variant?.cost != null
                  ? Number(item.variant.cost)
                  : Number(item.data.cost_price)) * body.items[index].quantity
              ).toFixed(2),
            )
          : null,
      source: body.items[index].orderBumpId ? "order_bump" : "regular",
      order_bump_id: body.items[index].orderBumpId ?? null,
    }));
    // Orders documentation requires the literal id "boleto". The legacy
    // /v1/payment_methods lookup returns IDs for Payments (e.g. bolbradesco),
    // so it cannot select the Orders identifier. No .find on an API response.
    const payload = buildOrdersPayload({ reference, total, subtotal, discount, shippingCost,
      customer: body.customer, shipping, items: orderItems,
      registeredAt: (user as { created_at?: string }).created_at, payment: { kind: "boleto" } });
    const result = await executeCheckout({ supabase, userId: customerId, reference,
      draft: { order: orderDraft, items: orderItems, checkoutSessionId: body.checkoutSessionId },
      payload, accessToken, apiUrl, deviceId: body.deviceId });
    return jsonResponse(result.body, result.status, cors);
  } catch (error) {
    console.error("Boleto creation error", { message: error instanceof Error ? error.message : "Unknown error" });
    return jsonResponse({ error: error instanceof Error ? error.message : "Erro ao gerar boleto." }, 400, cors);
  }
});
