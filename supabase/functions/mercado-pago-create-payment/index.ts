import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import {
  cents,
  buildOrdersPayload,
  applyPercentDiscount,
  PIX_DISCOUNT_PERCENT,
} from "../_shared/mercado-pago-orders.ts";
import { checkoutReference, executeCheckout } from "../_shared/orders-checkout.ts";
import {
  getCorsHeaders,
  jsonResponse,
  createSupabaseClient,
  verifyAuth,
  generateIdempotencyKey,
} from "../_shared/utils.ts";
import {
  isValidCouponCodeFormat,
  normalizeCouponCode,
  normalizeShippingCost,
  validateCoupon,
} from "../_shared/coupons.ts";

interface CartItemInput {
  productId: string;
  variantId?: string | null;
  quantity: number;
  orderBumpId?: string | null;
}

interface CreatePaymentRequest {
  items: CartItemInput[];
  customer: {
    email: string;
    cpf: string;
    name: string;
    phone: string;
  };
  shipping: {
    recipient: string;
    zipCode: string;
    street: string;
    number: string;
    complement: string;
    district: string;
    city: string;
    state: string;
  };
  paymentMethod: "pix" | "credit_card" | "debit_card";
  deviceId?: string;
  cardToken?: string; // For credit card payments
  cardPayer?: { email?: string; identification?: { type?: string; number?: string } };
  paymentMethodId?: string;
  issuerId?: string;
  installments?: number;
  // Cupom de desconto: somente o código. Valores são recalculados no servidor.
  couponCode?: string | null;
  // Frete escolhido no checkout. Somente valores permitidos (0 ou 15.32) são aceitos.
  shippingCost?: number;
  checkoutSessionId?: string;
  utm_source?: string | null;
  utm_medium?: string | null;
  utm_campaign?: string | null;
  utm_content?: string | null;
  utm_term?: string | null;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function fetchProductDetails(supabase: any, productId: string, variantId?: string | null) {
  const query = supabase
    .from("products")
    .select(
      `
       id, name, slug, sku, price, cost_price, stock, track_inventory, allow_backorder, status,
       product_variants(id, title, sku, price, cost, stock, is_active, option_values, image_url)
    `,
    )
    .eq("id", productId)
    .eq("status", "active")
    .single();

  const { data: product, error } = await query;
  if (error) {
    console.error("[payment-product-load]", {
      productId,
      code: error.code,
      message: error.message,
      details: error.details,
      hint: error.hint,
    });
    throw new Error(`PRODUCT_LOAD_FAILED: ${productId} (${error.code})`);
  }
  if (!product) {
    console.error("[payment-product-not-found]", { productId });
    throw new Error(`PRODUCT_NOT_FOUND: ${productId}`);
  }

  let variant = null;
  let unitPrice = Number(product.price);
  let availableStock = product.stock ?? 0;

  if (variantId && product.product_variants) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    variant = product.product_variants.find((v: any) => v.id === variantId && v.is_active);
    if (!variant) {
      console.error("[payment-variant-not-found]", { productId, variantId });
      throw new Error(`VARIANT_NOT_FOUND: ${variantId} for product ${productId}`);
    }
    unitPrice = variant.price != null && variant.price > 0 ? Number(variant.price) : unitPrice;
    availableStock = variant.stock ?? 0;
  }

  return { product, variant, unitPrice, availableStock };
}

async function calculateShipping(subtotal: number): Promise<number> {
  void subtotal;
  return 0;
}

function formatCpf(cpf: string): string {
  return cpf.replace(/\D/g, "");
}

function formatPhone(phone: string): string {
  return phone.replace(/\D/g, "");
}

const BRAZILIAN_UFS = new Set([
  "AC",
  "AL",
  "AP",
  "AM",
  "BA",
  "CE",
  "DF",
  "ES",
  "GO",
  "MA",
  "MT",
  "MS",
  "MG",
  "PA",
  "PB",
  "PR",
  "PE",
  "PI",
  "RJ",
  "RN",
  "RS",
  "RO",
  "RR",
  "SC",
  "SP",
  "SE",
  "TO",
]);

function comparableText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("pt-BR");
}

async function validateShippingAddress(
  shipping: CreatePaymentRequest["shipping"] | undefined,
): Promise<string | null> {
  if (!shipping) return "Shipping address is required";
  const zipCode = shipping.zipCode.replace(/\D/g, "");
  const state = shipping.state.trim().toUpperCase();
  const requiredFields = [
    shipping.recipient,
    shipping.street,
    shipping.number,
    shipping.district,
    shipping.city,
  ];

  if (zipCode.length !== 8) return "Invalid ZIP code";
  if (!BRAZILIAN_UFS.has(state)) return "Invalid state";
  if (requiredFields.some((value) => !value?.trim())) return "Incomplete shipping address";

  try {
    const response = await fetch(`https://viacep.com.br/ws/${zipCode}/json/`);
    if (response.ok) {
      const data = (await response.json()) as {
        erro?: boolean;
        localidade?: string;
        uf?: string;
      };
      if (data.erro) return "ZIP code not found";
      if (data.uf && data.uf.toUpperCase() !== state) return "State does not match ZIP code";
      if (data.localidade && comparableText(data.localidade) !== comparableText(shipping.city)) {
        return "City does not match ZIP code";
      }
    }
  } catch {
    // The frontend may use the manual-address path when ViaCEP is unavailable.
  }

  return null;
}

export async function handleRequest(req: Request) {
  const cors = getCorsHeaders(req, "POST, OPTIONS");

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }

  try {
    const { user, error: authError } = await verifyAuth(req, cors);
    if (authError) return authError;

    const idempotencyKey = req.headers.get("x-idempotency-key") || generateIdempotencyKey();

    const body: CreatePaymentRequest = await req.json();
    const {
      items,
      customer,
      shipping,
      paymentMethod,
      cardToken,
      cardPayer,
      paymentMethodId,
      issuerId,
      installments,
      couponCode: rawCouponCode,
      shippingCost: rawShippingCost,
      checkoutSessionId,
      utm_source,
      utm_medium,
      utm_campaign,
      utm_content,
      utm_term,
    } = body;
    const normalizedCardToken = cardToken?.trim();
    if (!customer?.email || !customer.name || !customer.cpf || !customer.phone) return jsonResponse({ error: "Customer details required" }, 400, cors);

    if (!["pix", "credit_card", "debit_card"].includes(paymentMethod)) return jsonResponse({ error: "Invalid payment method" }, 400, cors);
    if (paymentMethod !== "pix" && (!normalizedCardToken || !paymentMethodId || !Number.isInteger(installments) || installments! < 1)) {
      return jsonResponse({ error: "Card token is required for credit card payments" }, 400, cors);
    }

    console.log("[ORDER] iniciando criação", {
      authUserId: (user as { id: string }).id,
      customerEmail: customer?.email?.trim().toLowerCase(),
      cartItems: items?.map((item) => ({
        productId: item.productId,
        variantId: item.variantId ?? null,
        quantity: item.quantity,
      })),
      paymentMethod,
    });

    if (!items?.length) {
      return jsonResponse({ error: "Cart is empty" }, 400, cors);
    }

    const shippingError = await validateShippingAddress(shipping);
    if (shippingError) {
      return jsonResponse({ error: shippingError }, 400, cors);
    }
    const normalizedShipping = {
      ...shipping,
      zipCode: shipping.zipCode.replace(/\D/g, ""),
      street: shipping.street.trim(),
      number: shipping.number.trim(),
      complement: shipping.complement?.trim() ?? "",
      district: shipping.district.trim(),
      city: shipping.city.trim(),
      state: shipping.state.trim().toUpperCase(),
    };

    const supabase = createSupabaseClient();
    const mpAccessToken = Deno.env
      .get("MERCADO_PAGO_ACCESS_TOKEN")
      ?.trim()
      .replace(/^Bearer\s+/i, "");
    const mpApiUrl = Deno.env.get("MERCADO_PAGO_API_URL") || "https://api.mercadopago.com";

    if (!mpAccessToken) {
      console.error("MERCADO_PAGO_ACCESS_TOKEN not configured");
      return jsonResponse({ error: "Payment provider not configured" }, 500, cors);
    }

    // Validate and recalculate all items from DB
    let subtotal = 0;
    const validatedItems = [];

    for (const item of items) {
      if (!Number.isSafeInteger(item.quantity) || item.quantity < 1) throw new Error("Invalid item quantity");
      const {
        product,
        variant,
        unitPrice: catalogPrice,
        availableStock,
      } = await fetchProductDetails(supabase, item.productId, item.variantId);
      let unitPrice = catalogPrice;
      if (item.orderBumpId) {
        const { data: bump, error: bumpError } = await supabase
          .from("order_bumps")
          .select("id, product_id, sale_price, active, payment_methods")
          .eq("id", item.orderBumpId)
          .eq("active", true)
          .maybeSingle();
        const selectedPaymentMethod = paymentMethod === "credit_card" ? "card" : paymentMethod;
        if (bumpError) {
          console.error("[payment-order-bump-query-error]", {
            orderBumpId: item.orderBumpId,
            code: bumpError.code,
            message: bumpError.message,
          });
          throw new Error(`ORDER_BUMP_QUERY_FAILED: ${item.orderBumpId}`);
        }
        if (!bump) {
          console.error("[payment-order-bump-not-found]", {
            orderBumpId: item.orderBumpId,
          });
          throw new Error(`ORDER_BUMP_NOT_FOUND: ${item.orderBumpId}`);
        }
        if (bump.product_id !== product.id) {
          console.error("[payment-order-bump-product-mismatch]", {
            orderBumpId: item.orderBumpId,
            bumpProductId: bump.product_id,
            receivedProductId: product.id,
          });
          throw new Error(`ORDER_BUMP_PRODUCT_MISMATCH: bump ${item.orderBumpId} expects product ${bump.product_id}, got ${product.id}`);
        }
        if (!Array.isArray(bump.payment_methods) || !bump.payment_methods.includes(selectedPaymentMethod)) {
          console.error("[payment-order-bump-payment-method-not-allowed]", {
            orderBumpId: item.orderBumpId,
            allowedMethods: bump.payment_methods,
            requested: selectedPaymentMethod,
          });
          throw new Error(`ORDER_BUMP_PAYMENT_METHOD_NOT_ALLOWED: ${selectedPaymentMethod}`);
        }
        unitPrice = Number(bump.sale_price);
      }

      if (item.quantity > availableStock && !product.allow_backorder) {
        throw new Error(`Insufficient stock for ${product.name}. Available: ${availableStock}`);
      }

      unitPrice = cents(unitPrice) / 100;
      const totalPrice = cents(unitPrice) * item.quantity / 100;
      subtotal = (cents(subtotal) + cents(totalPrice)) / 100;

      console.log("[ORDER-ITEM]", {
        productId: product.id,
        productName: product.name,
        receivedProductId: item.productId,
        receivedVariantId: item.variantId ?? null,
        catalogPrice: catalogPrice,
        unitPrice: unitPrice,
        quantity: item.quantity,
        totalPrice: totalPrice,
        orderBumpId: item.orderBumpId ?? null,
        source: item.orderBumpId ? "order_bump" : "regular",
        subtotalSoFar: subtotal,
      });

      validatedItems.push({
        productId: product.id,
        variantId: variant?.id ?? null,
        productName: product.name,
        variantName: variant?.title ?? null,
        sku: variant?.sku ?? product.sku,
        quantity: item.quantity,
        unitPrice,
        totalPrice,
        variantOptions: variant?.option_values ?? null,
        supplierCostUnit:
          variant?.cost != null
            ? Number(variant.cost)
            : product.cost_price != null
              ? Number(product.cost_price)
              : null,
        productImage:
          product.product_images?.find((image: { is_primary?: boolean }) => image.is_primary)
            ?.storage_path ??
          product.product_images?.[0]?.storage_path ??
          null,
        variantImage: variant?.image_url ?? null,
        source: item.orderBumpId ? "order_bump" : "regular",
        orderBumpId: item.orderBumpId ?? null,
      });
    }

    const shippingCost = normalizeShippingCost(
      rawShippingCost ?? (await calculateShipping(subtotal)),
    );

    // Cupom: validado novamente no banco com o subtotal REAL. O frontend envia
    // somente o código — preço, desconto e total nunca vêm do navegador.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let coupon: any = null;
    let discount = 0;
    const couponCode = normalizeCouponCode(String(rawCouponCode ?? ""));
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
        customerEmail: authUser.email ?? customer?.email ?? null,
        usages: couponUsages ?? [],
      });
      if (!validation.valid) throw new Error(validation.message);
      coupon = validation.coupon;
      discount = validation.discountAmount;
    }
    let total = (Math.max(0, cents(subtotal) - cents(discount)) + cents(shippingCost)) / 100;
    // Desconto PIX de 5% sobre o total REAL do pedido (subtotal - cupom +
    // frete), calculado no servidor a partir dos preços do banco. O frontend
    // nunca envia o valor final; este é o único ponto que define o que é
    // cobrado no Mercado Pago. Cartão e débito NÃO recebem este desconto.
    let paymentDiscount = 0;
    if (paymentMethod === "pix") {
      const discounted = applyPercentDiscount(total, PIX_DISCOUNT_PERCENT);
      total = discounted.total;
      paymentDiscount = discounted.discount;
    }
    console.log("[ORDER] total calculado", {
      items: validatedItems.map((i) => ({
        name: i.productName,
        unitPrice: i.unitPrice,
        qty: i.quantity,
        total: i.totalPrice,
        source: i.source,
      })),
      subtotal,
      discount,
      paymentDiscount,
      shippingCost,
      total,
      paymentMethod,
      couponCode: coupon?.code ?? null,
      itemCount: validatedItems.length,
      regularItems: validatedItems.filter((i) => i.source === "regular").length,
      bumpItems: validatedItems.filter((i) => i.source === "order_bump").length,
    });

    const { data: feeSettings } = await supabase
      .from("settings")
      .select("payment_fee_credit_one_time, payment_fee_credit_installments, payment_fee_debit")
      .eq("id", 1)
      .maybeSingle();
    const cardFee =
      paymentMethod === "credit_card"
        ? Number(
            installments && installments >= 2
              ? (feeSettings?.payment_fee_credit_installments ?? 5.31)
              : (feeSettings?.payment_fee_credit_one_time ?? 4.98),
          )
        : paymentMethod === "debit_card"
          ? Number(feeSettings?.payment_fee_debit ?? 1.99)
          : null;
    const paymentFeeLabel =
      paymentMethod === "credit_card"
        ? installments && installments >= 2
          ? "Taxa cartão parcelado"
          : "Taxa cartão crédito à vista"
        : paymentMethod === "debit_card"
          ? "Taxa cartão débito"
          : null;

    const customerId = (user as { id: string }).id;
    const normalizedEmail = customer.email.trim().toLowerCase();
    const reference = await checkoutReference(customerId, idempotencyKey);
    const orderDraft = {
        customer_id: customerId,
        email: normalizedEmail,
        cpf: formatCpf(customer.cpf),
        phone: formatPhone(customer.phone),
        full_name: customer.name,
        shipping_address: normalizedShipping,
        subtotal,
        discount,
        pix_discount: paymentDiscount,
        shipping_cost: shippingCost,
        total,
        coupon_id: coupon?.id ?? null,
        coupon_code: coupon?.code ?? null,
        coupon_type: coupon?.type ?? null,
        coupon_value: coupon?.value != null ? Number(coupon.value) : null,
        payment_method: paymentMethod,
        card_installments: paymentMethod === "credit_card" ? (installments ?? 1) : null,
        payment_fee_rate_snapshot: cardFee,
        payment_fee_amount_snapshot:
          cardFee == null ? null : Number(((total * cardFee) / 100).toFixed(2)),
        payment_fee_label_snapshot: paymentFeeLabel,
        utm_source: utm_source ?? null,
        utm_medium: utm_medium ?? null,
        utm_campaign: utm_campaign ?? null,
        utm_content: utm_content ?? null,
        utm_term: utm_term ?? null,
        payment_status: "pending",
        fulfillment_status: "processing",
        idempotency_key: reference,
      };
    const orderItems =       validatedItems.map((item) => ({
        order_id: reference,
        product_id: item.productId,
        variant_id: item.variantId,
        product_name: item.productName,
        variant_name: item.variantName,
        sku: item.sku,
        quantity: item.quantity,
        unit_price: item.unitPrice,
        total_price: item.totalPrice,
        original_price: item.unitPrice,
        line_total: item.totalPrice,
        variant_options: item.variantOptions,
        product_image: item.variantImage || item.productImage,
        supplier_cost_unit_snapshot: item.supplierCostUnit,
        supplier_cost_total_snapshot:
          item.supplierCostUnit == null
            ? null
            : Number((item.supplierCostUnit * item.quantity).toFixed(2)),
        source: item.source,
        order_bump_id: item.orderBumpId,
      }));
    // issuer_id is not part of the Orders payment_method contract.
    void issuerId;
    // Marcador temporário de versão: confirma em produção qual build está rodando.
    console.log("[MP] orders reconciliation version: 2026-09-19-v2");
    const payload = buildOrdersPayload({ reference, total, subtotal, discount, paymentDiscount, shippingCost,
      customer, shipping: normalizedShipping, items: orderItems,
      registeredAt: (user as { created_at?: string }).created_at,
      payment: { kind: paymentMethod, id: paymentMethodId, token: normalizedCardToken,
        installments, payer: cardPayer } });
    const result = await executeCheckout({ supabase, userId: customerId, reference,
      draft: { order: orderDraft, items: orderItems, checkoutSessionId }, payload,
      accessToken: mpAccessToken, apiUrl: mpApiUrl, deviceId: body.deviceId });
    return jsonResponse(result.body, result.status, cors);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Internal server error";
    console.error("[payment-error]", { message, stack: error instanceof Error ? error.stack : undefined });

    if (message.startsWith("PRODUCT_NOT_FOUND") || message.startsWith("PRODUCT_LOAD_FAILED")) {
      return jsonResponse({ error: "INVALID_PRODUCT", message }, 422, cors);
    }
    if (message.startsWith("VARIANT_NOT_FOUND")) {
      return jsonResponse({ error: "INVALID_VARIANT", message }, 422, cors);
    }
    if (message.startsWith("ORDER_BUMP_")) {
      return jsonResponse({ error: "INVALID_ORDER_BUMP", message }, 422, cors);
    }
    if (message === "Cart is empty") {
      return jsonResponse({ error: "EMPTY_CART", message }, 400, cors);
    }
    if (message.startsWith("Insufficient stock")) {
      return jsonResponse({ error: "INSUFFICIENT_STOCK", message }, 422, cors);
    }
    if (message.startsWith("Cupom")) {
      return jsonResponse({ error: "INVALID_COUPON", message }, 422, cors);
    }

    return jsonResponse({ error: "INTERNAL_ERROR", message }, 500, cors);
  }
}

if (import.meta.main) serve(handleRequest);
