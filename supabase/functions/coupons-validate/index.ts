import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { getCorsHeaders, jsonResponse, createSupabaseClient, verifyAuth } from "../_shared/utils.ts";
import {
  computeTotalWithCoupon,
  isValidCouponCodeFormat,
  normalizeCouponCode,
  roundCurrency,
  validateCoupon,
  type CartItemInput,
} from "../_shared/coupons.ts";

// POST /functions/v1/coupons-validate
// body: { code, items: [{productId, variantId, quantity, orderBumpId}], shippingCost }
// O backend recalcula o subtotal com preços reais do banco e valida o cupom.
// Nunca confia em preço/desconto/total vindos do navegador.
serve(async (req) => {
  const cors = getCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: cors });
  }

  try {
    const { user, error: authError } = await verifyAuth(req);
    if (authError) return authError;

    const body = (await req.json()) as {
      code?: string;
      items?: CartItemInput[];
      shippingCost?: number;
    };

    const code = normalizeCouponCode(String(body.code ?? ""));
    if (!code || !isValidCouponCodeFormat(code)) {
      return jsonResponse({ valid: false, message: "Cupom inválido." }, 200, cors);
    }
    if (!Array.isArray(body.items) || body.items.length === 0) {
      return jsonResponse({ valid: false, message: "Cupom inválido." }, 200, cors);
    }

    const supabase = createSupabaseClient();

    // Subtotal real a partir do banco (mesma regra das functions de pagamento).
    let subtotal = 0;
    for (const item of body.items) {
      const qty = Math.floor(Number(item.quantity) || 0);
      if (!item.productId || qty < 1) {
        return jsonResponse({ valid: false, message: "Cupom inválido." }, 200, cors);
      }
      const { data: product, error } = await supabase
        .from("products")
        .select(
          "id, price, product_variants(id, price, is_active)",
        )
        .eq("id", item.productId)
        .eq("status", "active")
        .single();
      if (error || !product) {
        return jsonResponse({ valid: false, message: "Cupom inválido." }, 200, cors);
      }
      let unitPrice = Number(product.price);
      if (item.variantId) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const variant = (product.product_variants ?? []).find(
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (v: any) => v.id === item.variantId && v.is_active,
        );
        if (!variant) return jsonResponse({ valid: false, message: "Cupom inválido." }, 200, cors);
        if (variant.price != null && Number(variant.price) > 0) {
          unitPrice = Number(variant.price);
        }
      }
      if (item.orderBumpId) {
        const { data: bump, error: bumpError } = await supabase
          .from("order_bumps")
          .select("id, product_id, sale_price, active")
          .eq("id", item.orderBumpId)
          .eq("active", true)
          .maybeSingle();
        if (bumpError || !bump || bump.product_id !== product.id) {
        return jsonResponse({ valid: false, message: "Cupom inválido." }, 200, cors);
        }
        unitPrice = Number(bump.sale_price);
      }
      subtotal = roundCurrency(subtotal + unitPrice * qty);
    }

    const { data: coupon } = await supabase
      .from("coupons")
      .select("*")
      .eq("code", code)
      .maybeSingle();

    const { data: usages } = await supabase
      .from("coupon_usages")
      .select("id, coupon_id, order_id, customer_id, customer_email")
      .eq("coupon_id", coupon?.id ?? "00000000-0000-0000-0000-000000000000");

    const authUser = user as { id: string; email?: string };
    const result = validateCoupon(coupon ?? null, subtotal, {
      customerId: authUser.id,
      customerEmail: authUser.email ?? null,
      usages: usages ?? [],
    });

    if (!result.valid) {
      return jsonResponse({ valid: false, message: result.message }, 200, cors);
    }

    const { shipping, total } = computeTotalWithCoupon(
      result.subtotal,
      result.discountAmount,
      body.shippingCost ?? 0,
    );

    // Resposta enxuta: sem dados internos do cupom.
    return jsonResponse({
      valid: true,
      code: result.coupon.code,
      discountAmount: result.discountAmount,
      subtotal: result.subtotal,
      shipping,
      total,
    }, 200, cors);
  } catch (error) {
    console.error("Coupon validate error:", error);
    return jsonResponse({ valid: false, message: "Não foi possível validar o cupom." }, 200, cors);
  }
});

