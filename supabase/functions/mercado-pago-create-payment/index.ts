import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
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
  recordCouponUsage,
  roundCurrency,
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
  cardToken?: string; // For credit card payments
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
       id, name, slug, price, cost_price, stock, track_inventory, allow_backorder, status,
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

serve(async (req) => {
  const cors = getCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }

  try {
    const { user, error: authError } = await verifyAuth(req);
    if (authError) return authError;

    const idempotencyKey = req.headers.get("x-idempotency-key") || generateIdempotencyKey();

    const body: CreatePaymentRequest = await req.json();
    const {
      items,
      customer,
      shipping,
      paymentMethod,
      cardToken,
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

    if (paymentMethod === "credit_card" && !normalizedCardToken) {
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

      const totalPrice = unitPrice * item.quantity;
      subtotal += totalPrice;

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
    const total = roundCurrency(Math.max(0, subtotal - discount) + shippingCost);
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
      shippingCost,
      total,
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

    // Upsert customer
    const customerId = user.id;
    const normalizedEmail = customer.email.trim().toLowerCase();
    const { error: customerError } = await supabase.from("customers").upsert(
      {
        id: user.id,
        email: normalizedEmail,
        cpf: formatCpf(customer.cpf),
        phone: formatPhone(customer.phone),
        full_name: customer.name,
      },
      { onConflict: "id" },
    );

    if (customerError) {
      console.error("[ORDER CREATE ERROR] customer upsert", {
        message: customerError.message,
        code: customerError.code,
        details: customerError.details,
        hint: customerError.hint,
      });
      // Don't fail - continue with order creation
    }

    // Create order in DB with pending status
    console.log("[ORDER] inserindo orders...");
    const { data: order, error: orderError } = await supabase
      .from("orders")
      .insert({
        customer_id: customerId,
        email: normalizedEmail,
        cpf: formatCpf(customer.cpf),
        phone: formatPhone(customer.phone),
        full_name: customer.name,
        shipping_address: normalizedShipping,
        subtotal,
        discount,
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
        idempotency_key: idempotencyKey,
      })
      .select()
      .single();

    if (orderError) {
      console.error("[ORDER CREATE ERROR]", {
        message: orderError.message,
        code: orderError.code,
        details: orderError.details,
        hint: orderError.hint,
      });
      throw orderError;
    }
    console.log("[ORDER] order criado", {
      orderId: order.id,
      orderNumber: order.order_number,
      customerId: order.customer_id,
      authUserId: (user as { id: string }).id,
    });
    if (checkoutSessionId) {
      const { error: sessionError } = await supabase
        .from("checkout_sessions")
        .update({ status: "converted", converted_order_id: order.id })
        .eq("session_id", checkoutSessionId)
        .eq("user_id", customerId);
      if (sessionError) console.error("[CHECKOUT SESSION CONVERSION ERROR]", sessionError);
    }

    const mercadoPagoOrderInfo = {
      order_id: order.id,
      customer_name: customer.name,
      customer_email: customer.email,
      customer_cpf: formatCpf(customer.cpf),
      customer_phone: formatPhone(customer.phone),
      shipping_address: JSON.stringify(normalizedShipping),
    };

    // Insert order items
    console.log("[ORDER] inserindo order_items", {
      orderId: order.id,
      count: validatedItems.length,
    });
    const { error: itemsError } = await supabase.from("order_items").insert(
      validatedItems.map((item) => ({
        order_id: order.id,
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
      })),
    );

    if (itemsError) {
      console.error("[ORDER CREATE ERROR]", {
        message: itemsError.message,
        code: itemsError.code,
        details: itemsError.details,
        hint: itemsError.hint,
      });
      await supabase.from("orders").delete().eq("id", order.id);
      throw itemsError;
    }
    const { data: persistedItems, error: persistedItemsError } = await supabase
      .from("order_items")
      .select("id")
      .eq("order_id", order.id);
    if (persistedItemsError || persistedItems?.length !== validatedItems.length) {
      console.error("[ORDER CREATE ERROR] order_items persistence check", {
        message: persistedItemsError?.message ?? "Unexpected item count",
        code: persistedItemsError?.code,
        details: persistedItemsError?.details,
        hint: persistedItemsError?.hint,
        expected: validatedItems.length,
        actual: persistedItems?.length ?? 0,
      });
      await supabase.from("orders").delete().eq("id", order.id);
      throw persistedItemsError ?? new Error("Order items persistence check failed");
    }
    console.log("[ORDER] order_items criados", { orderId: order.id, count: persistedItems.length });

    // Create Mercado Pago payment
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let mpResponse: any = {};

    if (paymentMethod === "pix") {
      const mpPayload = {
        transaction_amount: total,
        description: `Pedido ${order.order_number} - Flor Leve`,
        payment_method_id: "pix",
        payer: {
          email: customer.email,
          first_name: customer.name.split(" ")[0],
          last_name: customer.name.split(" ").slice(1).join(" ") || "Sobrenome",
          identification: {
            type: "CPF",
            number: formatCpf(customer.cpf),
          },
          phone: {
            area_code: formatPhone(customer.phone).slice(0, 2),
            number: formatPhone(customer.phone).slice(2),
          },
          address: {
            zip_code: normalizedShipping.zipCode,
            street_name: normalizedShipping.street,
            street_number: normalizedShipping.number,
          },
        },
        additional_info: {
          items: validatedItems.map((item) => ({
            id: item.productId,
            title: item.productName,
            description: item.variantName || item.productName,
            quantity: item.quantity,
            unit_price: item.unitPrice,
          })),
        },
        metadata: mercadoPagoOrderInfo,
        notification_url:
          Deno.env.get("MERCADO_PAGO_WEBHOOK_URL") ||
          `${Deno.env.get("SUPABASE_URL")}/functions/v1/mercado-pago-webhook`,
        external_reference: order.id,
      };

      const response = await fetch(`${mpApiUrl}/v1/payments`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${mpAccessToken}`,
          "Content-Type": "application/json",
          "X-Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(mpPayload),
      });

      mpResponse = await response.json();

      if (!response.ok) {
        console.error("MP Pix error:", mpResponse);
        throw new Error(mpResponse.message || "Failed to create PIX payment");
      }
    } else if (paymentMethod === "credit_card" || paymentMethod === "debit_card") {
      if (!normalizedCardToken) {
        throw new Error("Card token is required for credit card payments");
      }
      if (!paymentMethodId) {
        throw new Error("Payment method is required for card payments");
      }

      const installmentsValue = paymentMethod === "debit_card" ? 1 : installments || 1;

      console.log("[MP-Card] Payload summary:", {
        hasToken: Boolean(normalizedCardToken),
        tokenLength: normalizedCardToken?.length,
        installments: installmentsValue,
        paymentMethodId,
        hasIssuerId: Boolean(issuerId),
        issuerId: issuerId || null,
        transactionAmount: total,
        itemCount: validatedItems.length,
        payerEmail: customer.email ? "present" : "missing",
        identificationType: "CPF",
        hasIdentificationNumber: Boolean(customer.cpf),
        idempotencyKey,
      });

      const mpPayload = {
        transaction_amount: total,
        token: normalizedCardToken,
        description: `Pedido ${order.order_number} - Flor Leve`,
        payment_method_id: paymentMethodId,
        issuer_id: issuerId || undefined,
        payer: {
          email: customer.email,
          first_name: customer.name.split(" ")[0],
          last_name: customer.name.split(" ").slice(1).join(" ") || "Sobrenome",
          identification: {
            type: "CPF",
            number: formatCpf(customer.cpf),
          },
          address: {
            zip_code: normalizedShipping.zipCode,
            street_name: normalizedShipping.street,
            street_number: normalizedShipping.number,
          },
        },
        additional_info: {
          items: validatedItems.map((item) => ({
            id: item.productId,
            title: item.productName,
            description: item.variantName || item.productName,
            quantity: item.quantity,
            unit_price: item.unitPrice,
          })),
        },
        metadata: mercadoPagoOrderInfo,
        installments: installmentsValue,
        notification_url:
          Deno.env.get("MERCADO_PAGO_WEBHOOK_URL") ||
          `${Deno.env.get("SUPABASE_URL")}/functions/v1/mercado-pago-webhook`,
        external_reference: order.id,
      };

      const response = await fetch(`${mpApiUrl}/v1/payments`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${mpAccessToken}`,
          "Content-Type": "application/json",
          "X-Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify(mpPayload),
      });

      mpResponse = await response.json();

      console.log("[MP-Card] Response:", {
        httpStatus: response.status,
        id: mpResponse.id,
        status: mpResponse.status,
        status_detail: mpResponse.status_detail,
        error: mpResponse.error,
        message: mpResponse.message,
        cause: mpResponse.cause,
        payment_method_id: mpResponse.payment_method_id,
        payment_type_id: mpResponse.payment_type_id,
      });

      if (!response.ok) {
        const mpError = mpResponse.error || "unknown";
        const mpMessage = mpResponse.message || "Sem mensagem";
        const mpStatusDetail = mpResponse.status_detail || null;
        const mpCause = mpResponse.cause?.[0]?.code || mpResponse.cause || null;

        console.error("[MP-Card] Provider error:", {
          httpStatus: response.status,
          error: mpError,
          message: mpMessage,
          status_detail: mpStatusDetail,
          cause: mpCause,
          payment_method_id: mpResponse.payment_method_id,
        });

        let friendlyMessage = "Não foi possível processar o cartão.";
        if (mpStatusDetail) {
          if (mpStatusDetail.includes("insufficient_amount")) {
            friendlyMessage = "Saldo ou limite insuficiente.";
          } else if (mpStatusDetail.includes("bad_filled")) {
            friendlyMessage = "Confira os dados do cartão.";
          } else if (mpStatusDetail.includes("call_for_authorize")) {
            friendlyMessage = "Entre em contato com o banco emissor para autorizar a compra.";
          } else if (mpStatusDetail.includes("card_disabled")) {
            friendlyMessage = "Cartão desabilitado. Use outro cartão.";
          } else if (mpStatusDetail.includes("high_risk")) {
            friendlyMessage = "Pagamento não autorizado pelo processador.";
          } else if (mpStatusDetail.includes("max_attempts")) {
            friendlyMessage = "Número máximo de tentativas atingido. Tente mais tarde.";
          } else if (mpStatusDetail.includes("expired")) {
            friendlyMessage = "Cartão expirado.";
          } else if (mpStatusDetail.includes("rejected")) {
            friendlyMessage = "Pagamento recusado. Use outro cartão ou meio de pagamento.";
          }
        } else if (mpError === "invalid_card") {
          friendlyMessage = "Dados do cartão inválidos.";
        } else if (mpError === "invalid_amount") {
          friendlyMessage = "Valor inválido.";
        }

        return jsonResponse(
          {
            error: "CARD_PAYMENT_FAILED",
            message: friendlyMessage,
            provider_status: response.status,
            provider_error: mpError,
            provider_message: mpMessage,
            provider_status_detail: mpStatusDetail,
            provider_cause: mpCause,
          },
          response.status >= 400 && response.status < 500 ? response.status : 502,
          cors,
        );
      }
    }

    // Update order with MP payment ID
    const paymentStatus =
      mpResponse.status === "approved"
        ? "approved"
        : mpResponse.status === "rejected"
          ? "rejected"
          : mpResponse.status === "in_process"
            ? "in_process"
            : mpResponse.status === "cancelled" || mpResponse.status === "canceled"
              ? "cancelled"
              : "pending";
    const { error: paymentLinkError } = await supabase
      .from("orders")
      .update({
        mercado_pago_payment_id: mpResponse.id?.toString(),
        mercado_pago_status: mpResponse.status,
        mercado_pago_status_detail: mpResponse.status_detail,
        payment_status: paymentStatus,
        payment_method_id: mpResponse.payment_method_id || paymentMethodId || null,
        card_last_four: mpResponse.card?.last_four_digits || null,
        card_installments: mpResponse.installments || null,
        ...(paymentStatus === "approved" ? { paid_at: new Date().toISOString() } : {}),
      })
      .eq("id", order.id);
    if (paymentLinkError) {
      console.error("[ORDER CREATE ERROR] payment association", {
        message: paymentLinkError.message,
        code: paymentLinkError.code,
        details: paymentLinkError.details,
        hint: paymentLinkError.hint,
        orderId: order.id,
        paymentId: mpResponse.id?.toString(),
      });
      throw paymentLinkError;
    }
    console.log("[ORDER] pagamento associado", {
      orderId: order.id,
      paymentId: mpResponse.id?.toString(),
      paymentStatus,
    });

    // Uso do cupom: contabilizado somente com pagamento aprovado.
    // Idempotente — o webhook reaplica sem duplicar caso chegue depois.
    if (paymentStatus === "approved" && coupon) {
      await recordCouponUsage(supabase, order.id);
    }

    // Return safe data to frontend
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const responseData: any = {
      orderId: order.id,
      orderNumber: order.order_number,
      createdAt: order.created_at,
      paymentId: mpResponse.id?.toString(),
      total,
      paymentMethod,
      paymentStatus,
      statusDetail: mpResponse.status_detail || null,
    };

    if (paymentMethod === "pix" && mpResponse.point_of_interaction?.transaction_data) {
      responseData.pix = {
        qrCode: mpResponse.point_of_interaction.transaction_data.qr_code,
        qrCodeBase64: mpResponse.point_of_interaction.transaction_data.qr_code_base64,
        ticketUrl: mpResponse.point_of_interaction.transaction_data.ticket_url,
      };
    }

    return jsonResponse(responseData, 200, cors);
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
});
