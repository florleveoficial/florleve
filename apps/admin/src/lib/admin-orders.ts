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
  source?: string | null;
  order_bump_id?: string | null;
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
  mercado_pago_order_id: string | null;
  mercado_pago_transaction_id: string | null;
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
  tracking_url?: string | null;
  supplier_status?: string | null;
  supplier_order_id?: string | null;
  supplier_cost?: number | null;
  supplier_payment_status?: string | null;
  supplier_created_at?: string | null;
  supplier_paid_at?: string | null;
  supplier_paid_by?: string | null;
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
  const shipped =
    ["shipping", "shipped", "delivered"].includes(order.fulfillment_status) ||
    Boolean(order.shipped_at);
  const delivered = order.fulfillment_status === "delivered" || Boolean(order.delivered_at);
  const supplierEvents = events.filter(
    (event) => event.event_type === "supplier" || event.event_type === "supplier_payment",
  );
  const supplierProcessed =
    Boolean(order.supplier_created_at) || (order.supplier_status ?? "to_buy") !== "to_buy";
  const supplierPaid = (order.supplier_payment_status ?? "pending") === "paid";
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
      title: "Liberado para fulfillment",
      complete: paid,
      current: !paid,
      date: paid ? order.paid_at : null,
      detail: paid ? "Pronto para processar" : "Aguardando pagamento",
    },
    {
      number: 4,
      title: "Pedido processado no fornecedor",
      complete: supplierProcessed,
      current: paid && !supplierProcessed,
      date: order.supplier_created_at,
      detail: supplierProcessed
        ? (order.supplier_order_id ?? getSupplierStatusLabel(order.supplier_status))
        : "Aguardando ação manual",
    },
    {
      number: 5,
      title: "Fornecedor pago",
      complete: supplierPaid,
      current: supplierProcessed && !supplierPaid,
      date:
        supplierEvents.find((event) => event.event_type === "supplier_payment")?.created_at ?? null,
      detail: getSupplierPaymentStatusLabel(order.supplier_payment_status),
    },
    {
      number: 6,
      title: "Etiqueta gerada",
      complete: Boolean(order.tracking_code),
      current: supplierPaid && !order.tracking_code,
      date: null,
      detail: order.tracking_code
        ? order.tracking_carrier || "Etiqueta registrada"
        : "Aguardando fornecedor",
    },
    {
      number: 7,
      title: "Enviado",
      complete: shipped,
      current: Boolean(order.tracking_code) && !shipped,
      date: order.shipped_at,
      detail: shipped ? order.tracking_code || "Enviado" : "Aguardando rastreio",
    },
    ...(delivered
      ? [
          {
            number: 8,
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

export function formatCpf(value: string | null | undefined): string {
  const digits = String(value ?? "")
    .replace(/\D/g, "")
    .slice(0, 11);
  if (digits.length !== 11) return String(value ?? "").trim() || "—";
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

export function maskCpf(value: string | null | undefined): string {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length !== 11) return String(value ?? "").trim() || "—";
  return `${digits.slice(0, 3)}.***.***-${digits.slice(9)}`;
}

export function formatPhoneBR(value: string | null | undefined): string {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length === 13) {
    return `+${digits.slice(0, 2)} (${digits.slice(2, 4)}) ${digits.slice(4, 9)}-${digits.slice(9)}`;
  }
  if (digits.length === 12) {
    return `+${digits.slice(0, 2)} (${digits.slice(2, 4)}) ${digits.slice(4, 8)}-${digits.slice(8)}`;
  }
  if (digits.length === 11) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  }
  if (digits.length === 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return String(value ?? "").trim() || "—";
}

export function formatCep(value: string | null | undefined): string {
  const digits = String(value ?? "")
    .replace(/\D/g, "")
    .slice(0, 8);
  if (digits.length !== 8) return String(value ?? "").trim() || "—";
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

export type ParsedShippingAddress = {
  recipient: string;
  zipCode: string;
  street: string;
  number: string;
  complement: string;
  district: string;
  city: string;
  state: string;
};

export function parseShippingAddress(
  address: ShippingAddress | null | undefined,
): ParsedShippingAddress {
  const a = (address || {}) as Record<string, unknown>;
  const str = (key: string, fallback?: string) =>
    String(a[key] ?? (fallback ? a[fallback] : "") ?? "").trim();
  return {
    recipient: str("recipient", "name"),
    zipCode: str("zipCode", "cep"),
    street: str("street", "address"),
    number: str("number"),
    complement: str("complement"),
    district: str("district", "neighborhood"),
    city: str("city"),
    state: str("state").toUpperCase(),
  };
}

export function buildFullAddressText(
  address: ShippingAddress | null | undefined,
  buyerName: string | null | undefined,
): string {
  const a = parseShippingAddress(address);
  const lines = [
    a.recipient || String(buyerName ?? "").trim(),
    [a.street, a.number].filter(Boolean).join(", "),
    a.complement ? `Complemento: ${a.complement}` : "",
    a.district,
    [a.city, a.state].filter(Boolean).join(" - "),
    a.zipCode ? `CEP ${formatCep(a.zipCode)}` : "",
    "Brasil",
  ].filter(Boolean);
  return lines.join("\n");
}

export function buildSupplierCopyText(order: Order): string {
  const a = parseShippingAddress(order.shipping_address);
  const lines = [
    `Nome: ${order.full_name || "—"}`,
    `CPF: ${formatCpf(order.cpf)}`,
    `Telefone: ${formatPhoneBR(order.phone)}`,
    `CEP: ${formatCep(a.zipCode)}`,
    `Endereço: ${a.street || "—"}`,
    `Número: ${a.number || "—"}`,
  ];
  if (a.complement) lines.push(`Complemento: ${a.complement}`);
  lines.push(
    `Bairro: ${a.district || "—"}`,
    `Cidade: ${a.city || "—"}`,
    `Estado: ${a.state || "—"}`,
    "País: Brasil",
  );
  return lines.join("\n");
}

export function getSupplierPaymentStatusLabel(value: string | null | undefined): string {
  return (
    (
      {
        pending: "Aguardando pagamento no fornecedor",
        paid: "Fornecedor pago",
        refunded: "Reembolsado",
        cancelled: "Cancelado",
      } as Record<string, string>
    )[String(value ?? "")] ||
    String(value ?? "") ||
    "Aguardando pagamento no fornecedor"
  );
}

export function getSupplierStatusLabel(value: string | null | undefined): string {
  return (
    (
      {
        to_buy: "A comprar",
        purchased: "Comprado",
        supplier_shipped: "Enviado pelo fornecedor",
        delivered: "Entregue",
        cancelled: "Cancelado",
      } as Record<string, string>
    )[String(value ?? "")] ||
    String(value ?? "") ||
    "A comprar"
  );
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
