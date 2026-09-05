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
  roundCurrency,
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

function nameParts(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return { first_name: parts[0] || "Cliente", last_name: parts.slice(1).join(" ") || "Flor Leve" };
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
  if (input.quantity < 1 || (!data.allow_backorder && input.quantity > stock)) {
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
      (sum, item, index) => sum + item.unitPrice * body.items[index].quantity,
      0,
    );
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
    const total = roundCurrency(Math.max(0, subtotal - discount) + shippingCost);
    const email = body.customer.email.trim().toLowerCase();
    const customerId = user.id;
    await supabase.from("customers").upsert(
      {
        id: customerId,
        email,
        cpf: digits(body.customer.cpf),
        phone: digits(body.customer.phone),
        full_name: body.customer.name.trim(),
      },
      { onConflict: "id" },
    );

    const { data: order, error: orderError } = await supabase
      .from("orders")
      .insert({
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
        idempotency_key: idempotencyKey,
      })
      .select("id, order_number, created_at")
      .single();
    if (orderError || !order) throw orderError || new Error("Não foi possível criar o pedido.");
    if (body.checkoutSessionId) {
      const { error: sessionError } = await supabase
        .from("checkout_sessions")
        .update({ status: "converted", converted_order_id: order.id })
        .eq("session_id", body.checkoutSessionId)
        .eq("user_id", customerId);
      if (sessionError) console.error("[CHECKOUT SESSION CONVERSION ERROR]", sessionError);
    }

    const orderItems = loadedItems.map((item, index) => ({
      order_id: order.id,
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
    const { error: itemsError } = await supabase.from("order_items").insert(orderItems);
    if (itemsError) {
      await supabase.from("orders").delete().eq("id", order.id);
      throw itemsError;
    }

    const expiration = new Date(Date.now() + 3 * 24 * 60 * 60 * 1000).toISOString();
    const parts = nameParts(body.customer.name);
    const paymentMethodsResponse = await fetch(`${apiUrl}/v1/payment_methods`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const paymentMethods = (await paymentMethodsResponse.json()) as Array<{
      id?: string;
      payment_type_id?: string;
    }>;
    const boletoMethod = paymentMethods.find(
      (item) => item.payment_type_id === "ticket" && item.id,
    )?.id;
    if (!paymentMethodsResponse.ok || !boletoMethod) {
      await supabase.from("orders").delete().eq("id", order.id);
      throw new Error("Boleto bancário não está disponível para esta conta do Mercado Pago.");
    }
    const payload = {
      transaction_amount: total,
      description: `Pedido ${order.order_number} - Flor Leve`,
      payment_method_id: boletoMethod,
      date_of_expiration: expiration,
      payer: {
        email,
        ...parts,
        identification: { type: "CPF", number: digits(body.customer.cpf) },
        address: {
          zip_code: shipping.zipCode,
          street_name: shipping.street,
          street_number: shipping.number,
          neighborhood: shipping.district,
          city: shipping.city,
          state: shipping.state,
        },
      },
      external_reference: order.id,
      notification_url:
        Deno.env.get("MERCADO_PAGO_WEBHOOK_URL") ||
        `${Deno.env.get("SUPABASE_URL")}/functions/v1/mercado-pago-webhook`,
    };
    console.log("[MP-BOLETO] Payload summary", {
      amount: total,
      hasEmail: Boolean(email),
      identificationType: "CPF",
      hasIdentificationNumber: Boolean(digits(body.customer.cpf)),
      hasZipCode: Boolean(shipping.zipCode),
      hasStreetName: Boolean(shipping.street),
      hasStreetNumber: Boolean(shipping.number),
      hasNeighborhood: Boolean(shipping.district),
      hasCity: Boolean(shipping.city),
      state: shipping.state,
      paymentMethod: boletoMethod,
    });
    const mpResponse = await fetch(`${apiUrl}/v1/payments`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        "X-Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(payload),
    });
    const payment = await mpResponse.json();
    if (!mpResponse.ok) {
      await supabase.from("orders").delete().eq("id", order.id);
      console.error("[MP-BOLETO] Response", {
        httpStatus: mpResponse.status,
        error: payment.error,
        message: payment.message,
        status: payment.status,
        statusDetail: payment.status_detail,
        cause: payment.cause,
      });
      throw new Error(payment.message || "Mercado Pago não aceitou o boleto.");
    }

    const boletoUrl = payment.transaction_details?.external_resource_url || null;
    const barcode =
      payment.barcode?.content || payment.transaction_details?.barcode?.content || null;
    await supabase
      .from("orders")
      .update({
        mercado_pago_payment_id: String(payment.id),
        mercado_pago_status: payment.status,
        mercado_pago_status_detail: payment.status_detail,
        payment_status: "pending",
        boleto_barcode: barcode,
        boleto_url: boletoUrl,
        boleto_expiration: payment.date_of_expiration || expiration,
      })
      .eq("id", order.id);

    return jsonResponse({
      orderId: order.id,
      orderNumber: order.order_number,
      paymentId: String(payment.id),
      total,
      expirationDate: payment.date_of_expiration || expiration,
      barcode,
      boletoUrl,
      status: payment.status,
    }, 200, cors);
  } catch (error) {
    console.error("Boleto creation error", error);
    return jsonResponse({ error: error instanceof Error ? error.message : "Erro ao gerar boleto." }, 400, cors);
  }
});
