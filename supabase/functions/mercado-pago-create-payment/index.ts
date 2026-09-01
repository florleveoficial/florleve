import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.39.3";
import {
  corsHeaders,
  createSupabaseClient,
  verifyAuth,
  generateIdempotencyKey,
} from "../_shared/utils.ts";

interface CartItemInput {
  productId: string;
  variantId?: string | null;
  quantity: number;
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
    zipCode: string;
    street: string;
    number: string;
    complement: string;
    district: string;
    city: string;
    state: string;
  };
  paymentMethod: "pix" | "credit_card";
  cardToken?: string; // For credit card payments
  installments?: number;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function fetchProductDetails(supabase: any, productId: string, variantId?: string | null) {
  const query = supabase
    .from("products")
    .select(
      `
      id, name, slug, price, stock, track_inventory, allow_backorder,
      product_variants!inner(id, title, sku, price, stock, is_active)
    `,
    )
    .eq("id", productId)
    .eq("status", "active")
    .single();

  const { data: product, error } = await query;
  if (error || !product) throw new Error(`Product ${productId} not found`);

  let variant = null;
  let unitPrice = Number(product.price);
  let availableStock = product.stock ?? 0;

  if (variantId && product.product_variants) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    variant = product.product_variants.find((v: any) => v.id === variantId && v.is_active);
    if (!variant) throw new Error(`Variant ${variantId} not found or inactive`);
    unitPrice = variant.price != null && variant.price > 0 ? Number(variant.price) : unitPrice;
    availableStock = variant.stock ?? 0;
  }

  return { product, variant, unitPrice, availableStock };
}

async function calculateShipping(subtotal: number): Promise<number> {
  const FREE_SHIPPING_THRESHOLD = 199;
  const FLAT_SHIPPING = 24.9;
  return subtotal >= FREE_SHIPPING_THRESHOLD || subtotal === 0 ? 0 : FLAT_SHIPPING;
}

function formatCpf(cpf: string): string {
  return cpf.replace(/\D/g, "");
}

function formatPhone(phone: string): string {
  return phone.replace(/\D/g, "");
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const { user, error: authError } = await verifyAuth(req);
    if (authError) return authError;

    const idempotencyKey = req.headers.get("x-idempotency-key") || generateIdempotencyKey();

    const body: CreatePaymentRequest = await req.json();
    const { items, customer, shipping, paymentMethod, cardToken, installments } = body;

    if (!items?.length) {
      return new Response(JSON.stringify({ error: "Cart is empty" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createSupabaseClient();
    const mpAccessToken = Deno.env.get("MERCADO_PAGO_ACCESS_TOKEN");
    const mpApiUrl = Deno.env.get("MERCADO_PAGO_API_URL") || "https://api.mercadopago.com";

    if (!mpAccessToken) {
      console.error("MERCADO_PAGO_ACCESS_TOKEN not configured");
      return new Response(JSON.stringify({ error: "Payment provider not configured" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Validate and recalculate all items from DB
    let subtotal = 0;
    const validatedItems = [];

    for (const item of items) {
      const { product, variant, unitPrice, availableStock } = await fetchProductDetails(
        supabase,
        item.productId,
        item.variantId,
      );

      if (item.quantity > availableStock && !product.allow_backorder) {
        throw new Error(`Insufficient stock for ${product.name}. Available: ${availableStock}`);
      }

      const totalPrice = unitPrice * item.quantity;
      subtotal += totalPrice;

      validatedItems.push({
        productId: product.id,
        variantId: variant?.id ?? null,
        productName: product.name,
        variantName: variant?.title ?? null,
        sku: variant?.sku ?? product.sku,
        quantity: item.quantity,
        unitPrice,
        totalPrice,
      });
    }

    const shippingCost = await calculateShipping(subtotal);
    const discount = 0; // Coupons not implemented yet
    const total = subtotal - discount + shippingCost;

    // Upsert customer
    const customerId = user.id;
    const { error: customerError } = await supabase.from("customers").upsert(
      {
        id: user.id,
        email: customer.email,
        cpf: formatCpf(customer.cpf),
        phone: formatPhone(customer.phone),
        full_name: customer.name,
      },
      { onConflict: "id" },
    );

    if (customerError) {
      console.error("Customer upsert error:", customerError);
      // Don't fail - continue with order creation
    }

    // Create order in DB with pending status
    const { data: order, error: orderError } = await supabase
      .from("orders")
      .insert({
        customer_id: customerId,
        email: customer.email,
        cpf: formatCpf(customer.cpf),
        phone: formatPhone(customer.phone),
        full_name: customer.name,
        shipping_address: shipping,
        subtotal,
        discount,
        shipping_cost: shippingCost,
        total,
        payment_method: paymentMethod,
        payment_status: "pending",
        fulfillment_status: "pending",
        idempotency_key: idempotencyKey,
      })
      .select()
      .single();

    if (orderError) throw orderError;

    // Insert order items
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
      })),
    );

    if (itemsError) throw itemsError;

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
        },
        notification_url: Deno.env.get("MERCADO_PAGO_WEBHOOK_URL"),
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
    } else if (paymentMethod === "credit_card") {
      if (!cardToken) {
        throw new Error("Card token is required for credit card payments");
      }

      const mpPayload = {
        transaction_amount: total,
        token: cardToken,
        description: `Pedido ${order.order_number} - Flor Leve`,
        payment_method_id: "master", // Will be determined by token
        payer: {
          email: customer.email,
          first_name: customer.name.split(" ")[0],
          last_name: customer.name.split(" ").slice(1).join(" ") || "Sobrenome",
          identification: {
            type: "CPF",
            number: formatCpf(customer.cpf),
          },
        },
        installments: installments || 1,
        notification_url: Deno.env.get("MERCADO_PAGO_WEBHOOK_URL"),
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
        console.error("MP Card error:", mpResponse);
        throw new Error(mpResponse.message || "Failed to process card payment");
      }
    }

    // Update order with MP payment ID
    await supabase
      .from("orders")
      .update({
        mercado_pago_payment_id: mpResponse.id?.toString(),
        mercado_pago_status: mpResponse.status,
        mercado_pago_status_detail: mpResponse.status_detail,
      })
      .eq("id", order.id);

    // Return safe data to frontend
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const responseData: any = {
      orderId: order.id,
      orderNumber: order.order_number,
      total,
      paymentMethod,
    };

    if (paymentMethod === "pix" && mpResponse.point_of_interaction?.transaction_data) {
      responseData.pix = {
        qrCode: mpResponse.point_of_interaction.transaction_data.qr_code,
        qrCodeBase64: mpResponse.point_of_interaction.transaction_data.qr_code_base64,
        ticketUrl: mpResponse.point_of_interaction.transaction_data.ticket_url,
      };
    }

    return new Response(JSON.stringify(responseData), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Create payment error:", error);
    return new Response(JSON.stringify({ error: error.message || "Internal server error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
