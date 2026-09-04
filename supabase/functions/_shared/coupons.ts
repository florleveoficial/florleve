// Lógica de cupons compartilhada pelas Edge Functions Flor Leve.
// SEM imports: este arquivo precisa continuar puro para ser testável via esbuild+node
// e reutilizável por qualquer function (coupons-validate, create-payment, boleto, webhook).
// O frontend NUNCA calcula desconto: tudo aqui roda no backend com preços reais do banco.

export type CouponType = "percentual" | "valor_fixo";

export type CouponRow = {
  id: string;
  code: string;
  type: CouponType | string;
  value: number | string;
  min_purchase: number | string | null;
  max_discount: number | string | null;
  starts_at: string | null;
  expires_at: string | null;
  usage_limit_total: number | null;
  usage_limit_per_customer: number | null;
  active: boolean;
  usage_count: number | string | null;
  created_at?: string;
  updated_at?: string;
};

export type CartItemInput = {
  productId: string;
  variantId?: string | null;
  quantity: number;
  orderBumpId?: string | null;
};

export type CouponUsageRow = {
  id: string;
  coupon_id: string;
  order_id: string;
  customer_id: string | null;
  customer_email: string | null;
};

export type ValidationSuccess = {
  valid: true;
  coupon: CouponRow;
  subtotal: number;
  discountAmount: number;
};

export type ValidationFailure = {
  valid: false;
  message: string;
};

export type ValidationResult = ValidationSuccess | ValidationFailure;

// Fretes permitidos no checkout (economic = 0, fast = 15.32). Qualquer outro
// valor vindo do navegador é rejeitado — o servidor determina os valores reais.
export const ALLOWED_SHIPPING_COSTS = [0, 15.32];

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

// Código: maiúsculo, sem espaços (bordas e internos). Ex.: " promo10 " -> "PROMO10".
export function normalizeCouponCode(code: string): string {
  return code.trim().replace(/\s+/g, "").toUpperCase();
}

export function isValidCouponCodeFormat(code: string): boolean {
  return /^[A-Z0-9_-]{3,32}$/.test(code);
}

export function formatBRL(value: number): string {
  return value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

// Desconto em cima do subtotal (sem frete). O total nunca fica negativo:
// o desconto é sempre limitado ao subtotal.
export function calculateCouponDiscount(
  subtotal: number,
  type: CouponType | string,
  value: number,
  maxDiscount: number | null,
): number {
  const safeSubtotal = Math.max(0, roundCurrency(Number(subtotal) || 0));
  if (safeSubtotal <= 0) return 0;
  const safeValue = Number(value) || 0;
  if (safeValue <= 0) return 0;

  let discount: number;
  if (type === "percentual") {
    discount = (safeSubtotal * safeValue) / 100;
    if (maxDiscount != null && Number(maxDiscount) > 0) {
      discount = Math.min(discount, Number(maxDiscount));
    }
  } else if (type === "valor_fixo") {
    discount = safeValue;
  } else {
    return 0;
  }

  return roundCurrency(Math.min(Math.max(0, discount), safeSubtotal));
}

export function isAllowedShippingCost(value: unknown): value is number {
  const num = Number(value);
  if (!Number.isFinite(num)) return false;
  return ALLOWED_SHIPPING_COSTS.some((allowed) => Math.abs(allowed - num) < 0.005);
}

export function normalizeShippingCost(value: unknown): number {
  if (!isAllowedShippingCost(value)) return 0;
  return roundCurrency(Number(value));
}

function sameCustomer(
  usage: CouponUsageRow,
  customerId: string | null,
  customerEmail: string | null,
): boolean {
  const email = (customerEmail ?? "").trim().toLowerCase();
  if (customerId && usage.customer_id && usage.customer_id === customerId) return true;
  if (email && usage.customer_email && usage.customer_email.trim().toLowerCase() === email) {
    return true;
  }
  return false;
}

// Validação completa do cupom no backend. Recebe o subtotal REAL (recalculado
// do banco pelo chamador) e nunca confia em valores vindos do frontend.
// `usages`: linhas de coupon_usages do cupom (somente usos confirmados/aprovados).
export function validateCoupon(
  coupon: CouponRow | null | undefined,
  subtotal: number,
  options: {
    customerId?: string | null;
    customerEmail?: string | null;
    usages?: CouponUsageRow[];
    now?: Date;
  } = {},
): ValidationResult {
  const now = options.now ?? new Date();

  if (!coupon) return { valid: false, message: "Cupom inválido." };
  if (coupon.active !== true) return { valid: false, message: "Este cupom não está disponível." };

  if (coupon.type !== "percentual" && coupon.type !== "valor_fixo") {
    return { valid: false, message: "Cupom inválido." };
  }
  const value = Number(coupon.value);
  if (!Number.isFinite(value) || value <= 0) {
    return { valid: false, message: "Cupom inválido." };
  }

  if (coupon.starts_at && new Date(coupon.starts_at).getTime() > now.getTime()) {
    return { valid: false, message: "Este cupom ainda não está disponível." };
  }
  if (coupon.expires_at && new Date(coupon.expires_at).getTime() < now.getTime()) {
    return { valid: false, message: "Este cupom expirou." };
  }

  const usages = options.usages ?? [];
  const totalUsages =
    coupon.usage_count != null && Number(coupon.usage_count) >= usages.length
      ? Number(coupon.usage_count)
      : usages.length;
  if (coupon.usage_limit_total != null && totalUsages >= Number(coupon.usage_limit_total)) {
    return { valid: false, message: "Este cupom atingiu o limite de usos." };
  }

  if (coupon.usage_limit_per_customer != null) {
    const customerUses = usages.filter((u) =>
      sameCustomer(u, options.customerId ?? null, options.customerEmail ?? null),
    ).length;
    if (customerUses >= Number(coupon.usage_limit_per_customer)) {
      return { valid: false, message: "Você já utilizou este cupom." };
    }
  }

  const safeSubtotal = roundCurrency(Math.max(0, Number(subtotal) || 0));
  const minPurchase = Number(coupon.min_purchase) || 0;
  if (minPurchase > 0 && safeSubtotal < minPurchase) {
    return {
      valid: false,
      message: `Compra mínima de ${formatBRL(minPurchase)} para utilizar este cupom.`,
    };
  }

  const discountAmount = calculateCouponDiscount(
    safeSubtotal,
    coupon.type as CouponType,
    value,
    coupon.max_discount != null ? Number(coupon.max_discount) : null,
  );
  if (discountAmount <= 0) return { valid: false, message: "Cupom inválido." };

  return { valid: true, coupon, subtotal: safeSubtotal, discountAmount };
}

// Total final: subtotal - desconto + frete (frete validado contra a lista permitida).
export function computeTotalWithCoupon(
  subtotal: number,
  discountAmount: number,
  shippingCost: unknown,
): { shipping: number; total: number } {
  const shipping = normalizeShippingCost(shippingCost);
  const total = roundCurrency(
    Math.max(0, roundCurrency(Number(subtotal) || 0) - Math.max(0, Number(discountAmount) || 0)) +
      shipping,
  );
  return { shipping, total };
}

// Registra o uso do cupom de forma idempotente: unique (coupon_id, order_id)
// garante que webhooks duplicados do Mercado Pago nunca contabilizam 2x.
// `db` é o client supabase (service role nas functions). Retorna true se
// contabilizou agora, false se já estava contabilizado ou não há cupom.
export async function recordCouponUsage(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  orderId: string,
): Promise<boolean> {
  const { data: order, error: orderError } = await db
    .from("orders")
    .select("id, coupon_id, customer_id, email")
    .eq("id", orderId)
    .maybeSingle();

  if (orderError || !order || !order.coupon_id) return false;

  const { error: usageError } = await db.from("coupon_usages").upsert(
    {
      coupon_id: order.coupon_id,
      order_id: order.id,
      customer_id: order.customer_id ?? null,
      customer_email: order.email ?? null,
    },
    { onConflict: "coupon_id,order_id" },
  );
  if (usageError) {
    console.error("[COUPON] usage upsert failed", {
      orderId,
      message: usageError.message,
    });
    return false;
  }

  // usage_count espelha a quantidade real de utilizações (fonte p/ o admin).
  const { data: usages, error: countError } = await db
    .from("coupon_usages")
    .select("id")
    .eq("coupon_id", order.coupon_id);
  if (!countError && Array.isArray(usages)) {
    await db
      .from("coupons")
      .update({ usage_count: usages.length })
      .eq("id", order.coupon_id);
  }

  return true;
}
