export type ShippingAddress = Record<string, unknown>;

export type OrderItem = {
  id: string;
  order_id: string;
  product_id: string;
  variant_id: string | null;
  product_name: string;
  variant_name: string | null;
  variant_options: Record<string, unknown> | null;
  sku: string | null;
  quantity: number;
  unit_price: number;
  original_price: number | null;
  total_price: number;
  line_total: number | null;
  product_image: string | null;
  supplier_cost_unit_snapshot: number | null;
  supplier_cost_total_snapshot: number | null;
};

export type Order = {
  id: string;
  order_number: string;
  customer_id: string | null;
  email: string;
  cpf: string | null;
  phone: string | null;
  full_name: string | null;
  shipping_address: ShippingAddress;
  subtotal: number;
  discount: number;
  coupon_discount?: number | null;
  coupon_code?: string | null;
  shipping_cost: number;
  shipping_cost_actual?: number | null;
  total: number;
  payment_method: string;
  payment_status: string;
  fulfillment_status: string;
  mercado_pago_payment_id: string | null;
  mercado_pago_preference_id: string | null;
  mercado_pago_status: string | null;
  mercado_pago_status_detail: string | null;
  payment_method_id?: string | null;
  card_last_four?: string | null;
  card_installments?: number | null;
  payment_fee_rate_snapshot?: number | null;
  payment_fee_amount_snapshot?: number | null;
  payment_fee_label_snapshot?: string | null;
  boleto_barcode?: string | null;
  boleto_expiration?: string | null;
  tracking_code: string | null;
  tracking_carrier: string | null;
  internal_note: string | null;
  created_at: string;
  updated_at: string;
  paid_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
  order_items?: OrderItem[];
};

export type OrderHistoryEvent = {
  id: string;
  order_id: string;
  event_type: string;
  status: string | null;
  description: string;
  created_at: string;
};

export type PeriodFilter = "all" | "yesterday" | "today" | "month" | "30days" | "lastmonth";
export type StatusFilter =
  "all" | "pending" | "paid" | "shipped" | "refunded" | "rejected" | "abandoned";

export type PaymentFeeSettings = {
  credit_one_time: number;
  credit_installments: number;
  debit: number;
};

export const DEFAULT_PAYMENT_FEE_SETTINGS: PaymentFeeSettings = {
  credit_one_time: 4.98,
  credit_installments: 5.31,
  debit: 1.99,
};

export function getPaymentFee(
  order: Pick<Order, "payment_method" | "card_installments">,
  settings: PaymentFeeSettings,
) {
  if (order.payment_method === "credit_card") {
    return order.card_installments && order.card_installments >= 2
      ? { rate: settings.credit_installments, label: "Taxa cartão parcelado" }
      : { rate: settings.credit_one_time, label: "Taxa cartão crédito à vista" };
  }
  if (order.payment_method === "debit_card") {
    return { rate: settings.debit, label: "Taxa cartão débito" };
  }
  if (order.payment_method === "boleto") {
    return null;
  }
  if (order.payment_method === "pix") return null;
  return null;
}

export function formatCurrencyBRL(value: number | null | undefined): string {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    Number(value ?? 0),
  );
}

export function formatOrderDate(value: string | null | undefined): string {
  if (!value) return "—";
  return new Date(value).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatLongOrderDate(value: string | null | undefined): string {
  if (!value) return "—";
  return new Date(value).toLocaleString("pt-BR", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatRelativeDate(value: string | null | undefined): string {
  if (!value) return "";
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 60) return "agora";
  if (seconds < 3600) return `há ${Math.floor(seconds / 60)}m`;
  if (seconds < 86400) return `há ${Math.floor(seconds / 3600)}h`;
  return `há ${Math.floor(seconds / 86400)}d`;
}

export function getPaymentMethodLabel(value: string): string {
  return (
    ({ pix: "PIX", credit_card: "Cartão", boleto: "Boleto" } as Record<string, string>)[value] ||
    value ||
    "—"
  );
}

export function getOrderStatusLabel(value: string): string {
  return (
    (
      {
        approved: "Pago",
        pending: "Aguardando pagamento",
        in_process: "Em análise",
        rejected: "Recusado",
        cancelled: "Cancelado",
        refunded: "Reembolsado",
        charged_back: "Estornado",
      } as Record<string, string>
    )[value] ||
    value ||
    "—"
  );
}

export function getOrderStatusStyle(value: string): string {
  if (value === "approved") return "border-[#BBF7D0] bg-[#ECFDF5] text-[#047857]";
  if (value === "pending" || value === "in_process")
    return "border-[#FED7AA] bg-[#FFF7ED] text-[#C2410C]";
  if (value === "rejected") return "border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C]";
  if (value === "refunded" || value === "charged_back")
    return "border-[#D1D5DB] bg-[#F3F4F6] text-[#4B5563]";
  return "border-[#E5E7EB] bg-[#F3F4F6] text-[#6B7280]";
}

export function getFulfillmentLabel(value: string): string {
  return (
    (
      {
        pending: "Pendente",
        processing: "Em preparo",
        preparing: "Em preparo",
        shipping: "Em trânsito",
        shipped: "Enviado",
        delivered: "Entregue",
        cancelled: "Cancelado",
      } as Record<string, string>
    )[value] ||
    value ||
    "Pendente"
  );
}

export function getFulfillmentStyle(value: string): string {
  if (value === "shipped" || value === "shipping")
    return "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]";
  if (value === "delivered") return "border-[#BBF7D0] bg-[#ECFDF5] text-[#047857]";
  if (value === "cancelled") return "border-[#D1D5DB] bg-[#F3F4F6] text-[#4B5563]";
  return "border-[#FED7AA] bg-[#FFF7ED] text-[#C2410C]";
}

export function getInitials(name: string | null | undefined): string {
  const initials = (name || "Cliente")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join("");
  return initials || "CL";
}

export function isRevenueOrder(
  order: Pick<Order, "payment_status" | "fulfillment_status">,
): boolean {
  return order.payment_status === "approved" && order.fulfillment_status !== "cancelled";
}

export function isValidOrder(order: Pick<Order, "payment_status" | "fulfillment_status">): boolean {
  return (
    !["rejected", "cancelled"].includes(order.payment_status) &&
    order.fulfillment_status !== "cancelled"
  );
}

export function buildOrderTimeline(order: Order, history: OrderHistoryEvent[]) {
  const events = [...history].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const paymentEvent = [...events].reverse().find((event) => event.event_type === "payment");
  const paid = order.payment_status === "approved";
  // The current schema has no supplier-notification field or integration.
  const notified = false;
  const shipped =
    ["shipping", "shipped", "delivered"].includes(order.fulfillment_status) ||
    Boolean(order.shipped_at);
  const delivered = order.fulfillment_status === "delivered" || Boolean(order.delivered_at);
  return [
    {
      number: 1,
      title: "Pedido recebido",
      complete: true,
      current: !paid,
      date: order.created_at,
      detail: order.full_name || order.email,
    },
    {
      number: 2,
      title: "Pagamento confirmado",
      complete: paid,
      current: !paid && order.payment_status !== "rejected",
      date: paid ? order.paid_at : paymentEvent?.created_at,
      detail: paid ? getPaymentMethodLabel(order.payment_method) : "Aguardando confirmação",
    },
    {
      number: 3,
      title: "Notificado ao fornecedor",
      complete: notified,
      current: paid && !notified,
      date: null,
      detail: notified ? "Registrado no pedido" : "Pendente",
    },
    {
      number: 4,
      title: "Etiqueta gerada",
      complete: Boolean(order.tracking_code),
      current: notified && !order.tracking_code,
      date: null,
      detail: order.tracking_code
        ? order.tracking_carrier || "Etiqueta registrada"
        : "Aguardando fornecedor",
    },
    {
      number: 5,
      title: "Enviado",
      complete: shipped,
      current: Boolean(order.tracking_code) && !shipped,
      date: order.shipped_at,
      detail: shipped ? order.tracking_code || "Enviado" : "Aguardando rastreio",
    },
    ...(delivered
      ? [
          {
            number: 6,
            title: "Entregue",
            complete: true,
            current: false,
            date: order.delivered_at,
            detail: "Pedido entregue",
          },
        ]
      : []),
  ];
}

export function addressLines(address: ShippingAddress | null | undefined): string[] {
  const a = address || {};
  const value = (key: string, fallback?: string) =>
    String(a[key] ?? (fallback ? a[fallback] : "") ?? "").trim();
  const street = [value("street", "address"), value("number")].filter(Boolean).join(", ");
  const city = [value("city"), value("state")].filter(Boolean).join(" - ");
  return [
    value("recipient", "name"),
    street,
    value("complement"),
    value("district", "neighborhood"),
    city,
    value("zipCode", "cep"),
  ].filter(Boolean);
}
