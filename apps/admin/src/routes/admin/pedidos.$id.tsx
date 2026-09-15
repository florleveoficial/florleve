import { useCallback, useEffect, useState } from "react";
import {
  ArrowLeft,
  Check,
  Clipboard,
  CreditCard,
  Eye,
  EyeOff,
  Loader2,
  Package,
  Phone,
  Save,
  UserRound,
  Wallet,
} from "lucide-react";
import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@florleve/shared/components/ui/button";
import { Input } from "@florleve/shared/components/ui/input";
import { AdminLayout } from "@/components/admin/AdminLayout";
import { supabase } from "@florleve/shared/integrations/supabase/client";
import { resolveProductImageUrl } from "@florleve/shared/lib/catalog-db";
import {
  buildFullAddressText,
  buildOrderTimeline,
  buildSupplierCopyText,
  formatCep,
  formatCpf,
  formatCurrencyBRL,
  formatLongOrderDate,
  formatPhoneBR,
  formatRelativeDate,
  DEFAULT_PAYMENT_FEE_SETTINGS,
  getPaymentFee,
  getFulfillmentLabel,
  getFulfillmentStyle,
  getInitials,
  getOrderStatusLabel,
  getOrderStatusStyle,
  getPaymentMethodLabel,
  getSupplierPaymentStatusLabel,
  getSupplierStatusLabel,
  maskCpf,
  parseShippingAddress,
  type Order,
  type OrderHistoryEvent,
  type OrderItem,
  type PaymentFeeSettings,
} from "@/lib/admin-orders";

export const Route = createFileRoute("/admin/pedidos/$id")({
  ssr: false,
  head: () => ({ meta: [{ title: "Detalhes do pedido — Flor Leve Admin" }] }),
  component: OrderDetailPage,
});

function OrderDetailPage() {
  const { id } = useParams({ from: "/admin/pedidos/$id" });
  const [order, setOrder] = useState<Order | null>(null);
  const [history, setHistory] = useState<OrderHistoryEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [deliveryStatus, setDeliveryStatus] = useState("processing");
  const [trackingCarrier, setTrackingCarrier] = useState("correios");
  const [trackingCode, setTrackingCode] = useState("");
  const [trackingUrl, setTrackingUrl] = useState("");
  const [supplierStatus, setSupplierStatus] = useState("to_buy");
  const [supplierOrderId, setSupplierOrderId] = useState("");
  const [supplierCost, setSupplierCost] = useState("");
  const [supplierPaymentStatus, setSupplierPaymentStatus] = useState("pending");
  const [internalNote, setInternalNote] = useState("");
  const [feeSettings, setFeeSettings] = useState<PaymentFeeSettings>(DEFAULT_PAYMENT_FEE_SETTINGS);
  const [currentCosts, setCurrentCosts] = useState<{
    products: Record<string, number | null>;
    variants: Record<string, number | null>;
  }>({ products: {}, variants: {} });
  const [saving, setSaving] = useState(false);

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      // The generated database types predate the orders tables.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const client = supabase as any;
      const [
        { data: orderData, error: orderError },
        { data: itemData, error: itemError },
        { data: historyData },
      ] = await Promise.all([
        client.from("orders").select("*").eq("id", id).maybeSingle(),
        client
          .from("order_items")
          .select("*")
          .eq("order_id", id)
          .order("created_at", { ascending: true }),
        client
          .from("order_status_history")
          .select("*")
          .eq("order_id", id)
          .order("created_at", { ascending: true }),
      ]);
      if (orderError || itemError) {
        const fetchError = orderError || itemError;
        if (
          fetchError?.code === "42501" ||
          fetchError?.status === 401 ||
          fetchError?.status === 403
        ) {
          console.error("[ORDER FETCH PERMISSION ERROR]", {
            id,
            code: fetchError.code,
            status: fetchError.status,
            message: fetchError.message,
          });
        }
        throw fetchError;
      }
      if (!orderData) {
        setOrder(null);
        setHistory([]);
        return;
      }
      const next: Order = {
        ...(orderData as Order),
        order_items: (itemData as OrderItem[] | null) ?? [],
      };
      const orderItems = next.order_items ?? [];
      setOrder(next);
      setHistory((historyData as OrderHistoryEvent[]) ?? []);
      setDeliveryStatus(next.fulfillment_status || "processing");
      setTrackingCarrier(next.tracking_carrier || "correios");
      setTrackingCode(next.tracking_code || "");
      setTrackingUrl(next.tracking_url || "");
      setSupplierStatus(next.supplier_status || "to_buy");
      setSupplierOrderId(next.supplier_order_id || "");
      setSupplierPaymentStatus(next.supplier_payment_status || "pending");
      setSupplierCost(
        next.supplier_cost == null ? "" : String(Number(next.supplier_cost).toFixed(2)),
      );
      setInternalNote(next.internal_note || "");

      const productIds = [...new Set(orderItems.map((item) => item.product_id))];
      const variantIds = [...new Set(orderItems.map((item) => item.variant_id).filter(Boolean))];
      const [settingsResult, productsResult, variantsResult] = await Promise.all([
        client
          .from("settings")
          .select("payment_fee_credit_one_time, payment_fee_credit_installments, payment_fee_debit")
          .eq("id", 1)
          .maybeSingle(),
        productIds.length
          ? client.from("products").select("id, cost_price").in("id", productIds)
          : Promise.resolve({ data: [], error: null }),
        variantIds.length
          ? client.from("product_variants").select("id, cost").in("id", variantIds)
          : Promise.resolve({ data: [], error: null }),
      ]);
      if (settingsResult.data) {
        setFeeSettings({
          credit_one_time: Number(
            settingsResult.data.payment_fee_credit_one_time ??
              DEFAULT_PAYMENT_FEE_SETTINGS.credit_one_time,
          ),
          credit_installments: Number(
            settingsResult.data.payment_fee_credit_installments ??
              DEFAULT_PAYMENT_FEE_SETTINGS.credit_installments,
          ),
          debit: Number(
            settingsResult.data.payment_fee_debit ?? DEFAULT_PAYMENT_FEE_SETTINGS.debit,
          ),
        });
      }
      setCurrentCosts({
        products: Object.fromEntries(
          (productsResult.data ?? []).map((row: { id: string; cost_price: number | null }) => [
            row.id,
            row.cost_price == null ? null : Number(row.cost_price),
          ]),
        ),
        variants: Object.fromEntries(
          (variantsResult.data ?? []).map((row: { id: string; cost: number | null }) => [
            row.id,
            row.cost == null ? null : Number(row.cost),
          ]),
        ),
      });
    } catch (loadError) {
      console.error("[ORDER DETAIL ERROR]", loadError);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void loadOrder();
  }, [id, loadOrder]);

  async function updateSupplierFields(
    fields: Record<string, string | number | null>,
    successMessage: string,
  ) {
    if (!order) return;
    setSaving(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error: supplierError } = await (supabase as any)
      .from("orders")
      .update(fields)
      .eq("id", id)
      .select("*")
      .single();
    setSaving(false);
    if (supplierError) {
      console.error("[SUPPLIER UPDATE ERROR]", {
        code: supplierError.code,
        message: supplierError.message,
      });
      toast.error("Não foi possível salvar as alterações.");
      return;
    }
    setOrder({ ...order, ...(data as Order), order_items: order.order_items ?? [] });
    toast.success(successMessage);
    void loadOrder();
  }

  function processSupplier() {
    if (!order) return;
    if (order.payment_status !== "approved") {
      toast.error("O pagamento do cliente ainda não foi aprovado.");
      return;
    }
    if (
      order.supplier_created_at ||
      (order.supplier_status && order.supplier_status !== "to_buy")
    ) {
      toast.error("Este pedido já foi processado no fornecedor.");
      return;
    }
    if (!supplierOrderId.trim()) {
      toast.error("Informe o pedido no fornecedor antes de processar.");
      return;
    }
    void updateSupplierFields(
      {
        supplier_status: "purchased",
        supplier_order_id: supplierOrderId.trim(),
        supplier_created_at: new Date().toISOString(),
      },
      "Pedido processado no fornecedor.",
    );
  }

  async function markSupplierPaid() {
    if (!order) return;
    if (!supplierOrderId.trim()) {
      toast.error("Informe o pedido no fornecedor antes de marcar como pago.");
      return;
    }
    if (
      !window.confirm(
        "Confirme somente se o pagamento foi realmente realizado no fornecedor. Não marque sem confirmação real.",
      )
    ) {
      return;
    }
    const {
      data: { user },
    } = await supabase.auth.getUser();
    setSaving(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error: paidError } = await (supabase as any)
      .from("orders")
      .update({
        supplier_payment_status: "paid",
        supplier_paid_at: new Date().toISOString(),
        supplier_paid_by: user?.id ?? null,
      })
      .eq("id", id)
      .select("*")
      .single();
    if (paidError) {
      console.error("[SUPPLIER PAID ERROR]", {
        code: paidError.code,
        message: paidError.message,
      });
      setSaving(false);
      toast.error("Não foi possível salvar as alterações.");
      return;
    }
    try {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      await (supabase as any).from("sync_logs").insert({
        kind: "supplier_payment",
        action: "supplier_marked_paid",
        entity: "order",
        entity_id: id,
        success: true,
        message: `Fornecedor marcado como pago por ${user?.email ?? "admin"}.`,
      });
    } catch (logError) {
      console.error("[SUPPLIER PAID LOG ERROR]", logError);
    }
    setSupplierPaymentStatus("paid");
    setOrder({ ...order, ...(data as Order), order_items: order.order_items ?? [] });
    setSaving(false);
    toast.success("Fornecedor marcado como pago.");
    void loadOrder();
  }

  async function saveDelivery() {
    if (!order) return;
    setSaving(true);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error: saveError } = await (supabase as any)
      .from("orders")
      .update({
        fulfillment_status: deliveryStatus,
        tracking_carrier: trackingCarrier,
        tracking_code: trackingCode.trim() || null,
        tracking_url: trackingUrl.trim() || null,
        supplier_status: supplierStatus,
        supplier_order_id: supplierOrderId.trim() || null,
        supplier_payment_status: supplierPaymentStatus,
        supplier_cost:
          supplierCost.trim() === "" || Number.isNaN(Number(supplierCost.replace(",", ".")))
            ? null
            : Number(Number(supplierCost.replace(",", ".")).toFixed(2)),
        internal_note: internalNote.trim() || null,
      })
      .eq("id", id)
      .select("*")
      .single();
    setSaving(false);
    if (saveError) {
      // Campos de fulfillment dependem da migration
      // 20260904090000_order_fulfillment_dropshipping.sql aplicada no remoto.
      console.error("[ORDER UPDATE ERROR]", {
        code: saveError.code,
        message: saveError.message,
        details: saveError.details,
        hint: saveError.hint,
      });
      toast.error("Não foi possível salvar as alterações.");
      return;
    }
    if ((trackingCode.trim() || "") !== (order.tracking_code || "")) {
      try {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        await (supabase as any).from("tracking_events").insert({
          order_id: id,
          code: trackingCode.trim() || null,
          carrier: trackingCarrier,
          url: trackingUrl.trim() || null,
          status: trackingCode.trim() ? "registered" : "removed",
        });
      } catch (trackingError) {
        console.error("[TRACKING EVENT ERROR]", trackingError);
      }
    }
    setOrder({ ...order, ...(data as Order), order_items: order.order_items ?? [] });
    toast.success("Alterações salvas com sucesso.");
    void loadOrder();
  }

  return (
    <AdminLayout>
      {loading ? (
        <DetailSkeleton />
      ) : error ? (
        <DetailError onRetry={() => void loadOrder()} />
      ) : !order ? (
        <NotFoundOrder />
      ) : (
        <>
          <Link
            to="/admin/pedidos"
            className="mb-5 inline-flex items-center gap-2 rounded-xl border border-[#E5DFE8] bg-white px-3.5 py-2 text-xs font-medium text-[#514957] hover:border-[#EA580C] hover:text-[#EA580C]"
          >
            <ArrowLeft className="size-4" /> Voltar para pedidos
          </Link>
          <header className="mb-7">
            <div className="flex flex-wrap items-center gap-3">
              <h1 className="font-mono text-2xl font-semibold tracking-tight text-[#26202A] sm:text-3xl">
                {order.order_number}
              </h1>
              <StatusBadge value={order.payment_status} />
            </div>
            <p className="mt-2 text-sm text-[#817883]">
              Realizado em {formatLongOrderDate(order.created_at)} ·{" "}
              {formatRelativeDate(order.created_at)}
            </p>
          </header>
          <StatusStrip order={order} />
          <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(300px,0.8fr)]">
            <div className="space-y-5">
              <TimelineCard order={order} history={history} />
              <ItemsCard order={order} />
            </div>
            <div className="space-y-5">
              <BuyerCard order={order} />
              <DeliveryCard order={order} />
              <PaymentCard order={order} />
              <ValueBreakdown order={order} feeSettings={feeSettings} currentCosts={currentCosts} />
              <TrafficCard />
            </div>
          </div>
          <ManagementCard
            status={deliveryStatus}
            setStatus={setDeliveryStatus}
            carrier={trackingCarrier}
            setCarrier={setTrackingCarrier}
            tracking={trackingCode}
            setTracking={setTrackingCode}
            trackingUrl={trackingUrl}
            setTrackingUrl={setTrackingUrl}
            supplierStatus={supplierStatus}
            setSupplierStatus={setSupplierStatus}
            supplierOrderId={supplierOrderId}
            setSupplierOrderId={setSupplierOrderId}
            supplierCost={supplierCost}
            setSupplierCost={setSupplierCost}
            supplierPaidAt={order.supplier_paid_at ?? null}
            supplierPaymentStatus={supplierPaymentStatus}
            setSupplierPaymentStatus={setSupplierPaymentStatus}
            paymentApproved={order.payment_status === "approved"}
            supplierProcessed={supplierStatus !== "to_buy"}
            supplierPaid={supplierPaymentStatus === "paid"}
            onProcessSupplier={processSupplier}
            onMarkSupplierPaid={markSupplierPaid}
            note={internalNote}
            setNote={setInternalNote}
            saving={saving}
            onSave={() => void saveDelivery()}
          />
        </>
      )}
    </AdminLayout>
  );
}

function StatusStrip({ order }: { order: Order }) {
  const shipped = ["shipping", "shipped", "delivered"].includes(order.fulfillment_status ?? "");
  const blocks = [
    {
      label: "Pagamento do cliente",
      value: getOrderStatusLabel(order.payment_status),
      tone:
        order.payment_status === "approved"
          ? "border-[#BBF7D0] bg-[#ECFDF5] text-[#047857]"
          : "border-[#FED7AA] bg-[#FFF7ED] text-[#C2410C]",
    },
    {
      label: "Fulfillment",
      value:
        order.payment_status === "approved"
          ? (order.supplier_status ?? "to_buy") === "to_buy"
            ? "Pronto para processar"
            : "Em processamento"
          : "Aguardando pagamento",
      tone: "border-[#EDE9FE] bg-[#FAF5FF] text-[#6D28D9]",
    },
    {
      label: "Pedido fornecedor",
      value: order.supplier_order_id
        ? order.supplier_order_id
        : getSupplierStatusLabel(order.supplier_status),
      tone: "border-[#E5E7EB] bg-[#F9FAFB] text-[#4B5563]",
    },
    {
      label: "Pagamento fornecedor",
      value: getSupplierPaymentStatusLabel(order.supplier_payment_status),
      tone:
        (order.supplier_payment_status ?? "pending") === "paid"
          ? "border-[#BBF7D0] bg-[#ECFDF5] text-[#047857]"
          : "border-[#FED7AA] bg-[#FFF7ED] text-[#C2410C]",
    },
    {
      label: "Entrega",
      value: shipped ? "Enviado" : "Não enviado",
      tone: shipped
        ? "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]"
        : "border-[#E5E7EB] bg-[#F9FAFB] text-[#4B5563]",
    },
  ];
  return (
    <div className="mb-5 grid gap-2 sm:grid-cols-2 xl:grid-cols-5">
      {blocks.map((block) => (
        <div key={block.label} className={`rounded-xl border px-3 py-2.5 ${block.tone}`}>
          <p className="text-[10px] font-semibold uppercase tracking-wide opacity-70">
            {block.label}
          </p>
          <p className="mt-0.5 truncate text-sm font-semibold">{block.value}</p>
        </div>
      ))}
    </div>
  );
}

function TimelineCard({ order, history }: { order: Order; history: OrderHistoryEvent[] }) {
  const timeline = buildOrderTimeline(order, history);
  return (
    <Card title="Linha do tempo">
      <div className="relative space-y-5 before:absolute before:bottom-4 before:left-[13px] before:top-4 before:w-px before:bg-[#EDE8EE]">
        {timeline.map((event) => (
          <div key={event.number} className="relative flex gap-3">
            <span
              className={`z-10 grid size-7 shrink-0 place-items-center rounded-full border text-xs font-semibold ${event.complete ? "border-[#16A34A] bg-[#16A34A] text-white" : event.current ? "border-[#EA580C] bg-[#FFF3EA] text-[#EA580C]" : "border-[#E7E1E8] bg-[#F7F5F8] text-[#A49BAA]"}`}
            >
              {event.complete ? <Check className="size-3.5" /> : event.number}
            </span>
            <div className="min-w-0 pt-0.5">
              <p
                className={`text-sm font-semibold ${event.complete || event.current ? "text-[#302938]" : "text-[#9B929F]"}`}
              >
                {event.title}
              </p>
              <p className="mt-0.5 text-xs text-[#9B929F]">
                {event.date ? `${formatLongOrderDate(event.date)} · ` : "— · "}
                {event.detail}
              </p>
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

function ItemsCard({ order }: { order: Order }) {
  const items = order.order_items ?? [];
  const count = items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
  const bumpItems = items.filter((item) => item.source === "order_bump" || item.order_bump_id);
  const bumpTotal = bumpItems.reduce(
    (sum, item) => sum + Number(item.line_total ?? item.total_price ?? 0),
    0,
  );
  return (
    <Card title="Itens do pedido" aside={`${count} ${count === 1 ? "unidade" : "unidades"}`}>
      <div className="divide-y divide-[#F0ECF2]">
        {items.map((item) => {
          const isBump = item.source === "order_bump" || Boolean(item.order_bump_id);
          const original = Number(item.original_price ?? 0);
          const unit = Number(item.unit_price ?? 0);
          const itemDiscount = original > unit ? (original - unit) * Number(item.quantity || 0) : 0;
          return (
            <div key={item.id} className="flex min-w-0 gap-3 py-4 first:pt-0 last:pb-0">
              <div className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-[#F7F3F8]">
                {item.product_image ? (
                  <img
                    src={resolveProductImageUrl(item.product_image)}
                    alt={item.product_name}
                    className="size-full object-cover"
                  />
                ) : (
                  <Package className="size-6 text-[#A49BAA]" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold leading-snug text-[#302938]">
                  {item.product_name}
                </p>
                {isBump ? (
                  <span className="mt-1 inline-block rounded-full bg-[#F3E8FF] px-2 py-0.5 text-[10px] font-bold text-[#6D28D9]">
                    Order Bump
                  </span>
                ) : null}
                {item.variant_name || item.variant_options ? (
                  <p className="mt-1 text-xs text-[#6E6573]">
                    {[item.variant_name, formatVariantOptions(item.variant_options)]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                ) : null}
                <p className="mt-1 text-[11px] text-[#9B929F]">
                  SKU {item.sku || "—"} · x{item.quantity}
                </p>
                {itemDiscount > 0 ? (
                  <p className="mt-1 text-[11px] font-medium text-[#16A34A]">
                    Desconto no item: - {formatCurrencyBRL(itemDiscount)}
                  </p>
                ) : null}
              </div>
              <div className="shrink-0 text-right">
                <p className="font-mono text-sm font-semibold text-[#302938]">
                  {formatCurrencyBRL(item.line_total ?? item.total_price)}
                </p>
                <p className="mt-1 text-[11px] text-[#9B929F]">
                  {formatCurrencyBRL(item.unit_price)} un.
                </p>
              </div>
            </div>
          );
        })}
      </div>
      <div className="mt-5 space-y-2 border-t border-[#EEEAF1] pt-4 text-sm">
        <MoneyLine label="Subtotal dos itens" value={formatCurrencyBRL(order.subtotal)} />
        {Number(order.discount) > 0 ? (
          <MoneyLine label="Desconto" value={`- ${formatCurrencyBRL(order.discount)}`} />
        ) : null}
        {bumpItems.length ? (
          <MoneyLine
            label={`Order bumps (${bumpItems.length})`}
            value={formatCurrencyBRL(bumpTotal)}
          />
        ) : null}
        <MoneyLine
          label="Frete"
          value={Number(order.shipping_cost) ? formatCurrencyBRL(order.shipping_cost) : "GRÁTIS"}
        />
        <MoneyLine label="Total cobrado" value={formatCurrencyBRL(order.total)} strong />
      </div>
    </Card>
  );
}

function formatVariantOptions(options: Record<string, unknown> | null): string {
  if (!options) return "";
  return Object.entries(options)
    .map(([key, value]) => `${key}: ${String(value)}`)
    .join(" · ");
}

function BuyerCard({ order }: { order: Order }) {
  const [copied, setCopied] = useState<string | null>(null);
  const [cpfVisible, setCpfVisible] = useState(false);
  async function copy(label: string, value: string) {
    if (!value) return;
    await navigator.clipboard.writeText(value);
    setCopied(label);
    window.setTimeout(() => setCopied(null), 1400);
  }
  const cpfDigits = String(order.cpf ?? "").replace(/\D/g, "");
  return (
    <Card title="Comprador">
      <div className="flex items-start gap-3">
        <span className="grid size-9 shrink-0 place-items-center rounded-full bg-[#F1EEE9] text-xs font-bold text-[#5E5665]">
          {getInitials(order.full_name)}
        </span>
        <div className="min-w-0 flex-1">
          <CopyRow
            icon={UserRound}
            value={order.full_name || "Não informado"}
            label="nome"
            copied={copied}
            onCopy={() => void copy("nome", order.full_name || "")}
          />
          <CopyRow
            icon={null}
            value={order.email}
            label="e-mail"
            copied={copied}
            onCopy={() => void copy("e-mail", order.email)}
          />
          <div className="flex min-w-0 items-center gap-2 py-1.5">
            <span className="size-4 shrink-0" />
            <span className="min-w-0 flex-1 truncate font-mono text-sm text-[#655D6B]">
              {cpfDigits
                ? cpfVisible
                  ? formatCpf(cpfDigits)
                  : maskCpf(cpfDigits)
                : "Não informado"}
            </span>
            {cpfDigits ? (
              <button
                type="button"
                onClick={() => setCpfVisible((visible) => !visible)}
                aria-label={cpfVisible ? "Ocultar CPF" : "Revelar CPF"}
                className="inline-flex shrink-0 items-center rounded-md border border-[#E8E2EA] px-2 py-1 text-[10px] font-medium text-[#6E6573] hover:bg-[#FAF7FC]"
              >
                {cpfVisible ? <EyeOff className="size-3" /> : <Eye className="size-3" />}
              </button>
            ) : null}
            <CopyButton copied={copied === "cpf"} onClick={() => void copy("cpf", cpfDigits)} />
          </div>
          <CopyRow
            icon={Phone}
            value={order.phone ? formatPhoneBR(order.phone) : "Não informado"}
            label="telefone"
            copied={copied}
            onCopy={() => void copy("telefone", String(order.phone ?? "").replace(/\D/g, ""))}
          />
        </div>
      </div>
      <p className="mt-4 text-[11px] text-[#9B929F]">ID interno: {order.customer_id || "—"}</p>
    </Card>
  );
}

function DeliveryCard({ order }: { order: Order }) {
  const [copied, setCopied] = useState<string | null>(null);
  async function copy(label: string, value: string) {
    if (!value) return;
    await navigator.clipboard.writeText(value);
    setCopied(label);
    window.setTimeout(() => setCopied(null), 1400);
  }
  const address = parseShippingAddress(order.shipping_address);
  const cityUf = [address.city, address.state].filter(Boolean).join(" / ");
  const fullAddressText = buildFullAddressText(order.shipping_address, order.full_name);
  const supplierText = buildSupplierCopyText(order);
  return (
    <Card title="Dados de entrega">
      <div className="space-y-1">
        <FieldRow
          label="Destinatário"
          value={address.recipient || order.full_name || "Não informado"}
          copied={copied === "destinatário"}
          onCopy={() => void copy("destinatário", address.recipient || order.full_name || "")}
        />
        <FieldRow
          label="CEP"
          value={address.zipCode ? formatCep(address.zipCode) : "Não informado"}
          copied={copied === "cep"}
          onCopy={() =>
            void copy("cep", String(address.zipCode).replace(/\D/g, "") || address.zipCode)
          }
        />
        <FieldRow
          label="Endereço"
          value={address.street || "Não informado"}
          copied={copied === "endereço"}
          onCopy={() => void copy("endereço", address.street)}
        />
        <FieldRow
          label="Número"
          value={address.number || "Não informado"}
          copied={copied === "número"}
          onCopy={() => void copy("número", address.number)}
        />
        <FieldRow
          label="Complemento"
          value={address.complement || "—"}
          copied={copied === "complemento"}
          onCopy={() => void copy("complemento", address.complement)}
        />
        <FieldRow
          label="Bairro"
          value={address.district || "Não informado"}
          copied={copied === "bairro"}
          onCopy={() => void copy("bairro", address.district)}
        />
        <FieldRow
          label="Cidade / UF"
          value={cityUf || "Não informado"}
          copied={copied === "cidade"}
          onCopy={() => void copy("cidade", cityUf)}
        />
        <div className="flex min-w-0 items-center justify-between gap-2 py-1.5">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-[#9B929F]">País</p>
            <p className="truncate text-sm text-[#655D6B]">Brasil</p>
          </div>
        </div>
      </div>
      <div className="mt-3 space-y-2 border-t border-[#F0ECF2] pt-3">
        <button
          type="button"
          onClick={() => void copy("endereço completo", fullAddressText)}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#E8E2EA] bg-white px-3 py-2 text-xs font-semibold text-[#514957] transition-colors hover:bg-[#FAF7FC]"
        >
          {copied === "endereço completo" ? (
            <Check className="size-3.5 text-[#16A34A]" />
          ) : (
            <Clipboard className="size-3.5" />
          )}
          {copied === "endereço completo" ? "Copiado" : "Copiar endereço completo"}
        </button>
        <button
          type="button"
          onClick={() => void copy("fornecedor", supplierText)}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-[#1D1921] px-3 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#302938]"
        >
          {copied === "fornecedor" ? (
            <Check className="size-3.5" />
          ) : (
            <Clipboard className="size-3.5" />
          )}
          {copied === "fornecedor" ? "Copiado" : "Copiar dados para fornecedor"}
        </button>
      </div>
    </Card>
  );
}

function FieldRow({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div className="flex min-w-0 items-center justify-between gap-2 py-1.5">
      <div className="min-w-0 flex-1">
        <p className="text-[10px] font-semibold uppercase tracking-wide text-[#9B929F]">{label}</p>
        <p className="truncate text-sm text-[#655D6B]">{value}</p>
      </div>
      <CopyButton copied={copied} onClick={onCopy} />
    </div>
  );
}

function CopyRow({
  icon: Icon,
  value,
  label,
  copied,
  onCopy,
}: {
  icon: typeof UserRound | typeof Phone | null;
  value: string;
  label: string;
  copied: string | null;
  onCopy: () => void;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2 py-1.5">
      {Icon ? (
        <Icon className="size-4 shrink-0 text-[#9B929F]" />
      ) : (
        <span className="size-4 shrink-0" />
      )}
      <span className="min-w-0 flex-1 truncate text-sm text-[#655D6B]">{value}</span>
      <CopyButton copied={copied === label} onClick={onCopy} />
    </div>
  );
}
function CopyButton({ copied, onClick }: { copied: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#E8E2EA] px-2 py-1 text-[10px] font-medium text-[#6E6573] hover:bg-[#FAF7FC]"
    >
      {copied ? <Check className="size-3 text-[#16A34A]" /> : <Clipboard className="size-3" />}
      {copied ? "Copiado" : "Copiar"}
    </button>
  );
}

function PaymentCard({ order }: { order: Order }) {
  return (
    <Card title="Pagamento">
      <div className="flex items-center gap-3 rounded-xl bg-[#FAF8F6] p-3">
        <span className="grid size-10 place-items-center rounded-lg border border-[#E8E2EA] bg-white text-[#EA580C]">
          {order.payment_method === "pix" ? (
            <Wallet className="size-5" />
          ) : (
            <CreditCard className="size-5" />
          )}
        </span>
        <div>
          <p className="text-sm font-semibold text-[#302938]">
            {getPaymentMethodLabel(order.payment_method)}
          </p>
          <p className="mt-0.5 text-xs text-[#8B8294]">
            {getOrderStatusLabel(order.payment_status)}
          </p>
        </div>
      </div>
      <div className="mt-4 space-y-2 text-xs">
        <MoneyLine label="Valor pago" value={formatCurrencyBRL(order.total)} />
        {order.coupon_code ? <MoneyLine label="Cupom" value={order.coupon_code} /> : null}
        {order.mercado_pago_order_id ? <MoneyLine label="Order ID" value={order.mercado_pago_order_id} /> : null}
        {order.mercado_pago_transaction_id ? <MoneyLine label="Transaction ID" value={order.mercado_pago_transaction_id} /> : null}
        {order.mercado_pago_payment_id ? (
          <MoneyLine label="Payment ID (legado)" value={order.mercado_pago_payment_id} />
        ) : null}
        {order.mercado_pago_preference_id ? (
          <MoneyLine label="Preference ID" value={order.mercado_pago_preference_id} />
        ) : null}
        {order.card_last_four ? (
          <MoneyLine label="Cartão" value={`•••• ${order.card_last_four}`} />
        ) : null}
        {order.card_installments ? (
          <MoneyLine label="Parcelas" value={String(order.card_installments)} />
        ) : null}
        {order.paid_at ? (
          <MoneyLine label="Aprovado em" value={formatLongOrderDate(order.paid_at)} />
        ) : null}
      </div>
    </Card>
  );
}
function ValueBreakdown({
  order,
  feeSettings,
  currentCosts,
}: {
  order: Order;
  feeSettings: PaymentFeeSettings;
  currentCosts: {
    products: Record<string, number | null>;
    variants: Record<string, number | null>;
  };
}) {
  const items = order.order_items ?? [];
  const hasCostSnapshot =
    items.length > 0 && items.every((item) => item.supplier_cost_total_snapshot != null);
  const getCurrentItemCost = (item: OrderItem) => {
    const variantCost = item.variant_id ? currentCosts.variants[item.variant_id] : null;
    return variantCost != null ? variantCost : currentCosts.products[item.product_id];
  };
  const supplierCost = hasCostSnapshot
    ? items.reduce((sum, item) => sum + Number(item.supplier_cost_total_snapshot), 0)
    : items.every((item) => {
          const cost = getCurrentItemCost(item);
          return cost != null;
        })
      ? items.reduce((sum, item) => {
          const cost = getCurrentItemCost(item);
          return sum + Number(cost) * Number(item.quantity);
        }, 0)
      : null;
  const fee = getPaymentFee(order, feeSettings);
  const paymentFeeRate = fee ? (order.payment_fee_rate_snapshot ?? fee.rate) : null;
  const paymentFee =
    fee == null
      ? 0
      : (order.payment_fee_amount_snapshot ??
        Number(((Number(order.total) * Number(paymentFeeRate)) / 100).toFixed(2)));
  const margin = supplierCost == null ? null : Number(order.total) - supplierCost - paymentFee;
  const marginPercent =
    margin == null || !Number(order.total) ? null : (margin / Number(order.total)) * 100;
  const feeLabel = fee ? order.payment_fee_label_snapshot || fee.label : "";

  return (
    <Card title="Decomposição do valor">
      <div className="space-y-3 text-sm">
        <MoneyLine label="Preço de venda" value={formatCurrencyBRL(order.total)} />
        <MoneyLine label="= Total da venda" value={formatCurrencyBRL(order.total)} strong />
        <div className="border-t border-[#EEEAF1] pt-3">
          <MoneyLine
            label="– Custo do fornecedor"
            value={supplierCost == null ? "—" : formatCurrencyBRL(supplierCost)}
          />
          {fee && paymentFeeRate != null ? (
            <MoneyLine
              label={`– ${feeLabel} (${paymentFeeRate.toFixed(2).replace(".", ",")}%)`}
              value={formatCurrencyBRL(paymentFee)}
            />
          ) : null}
        </div>
        <div className="border-t border-[#EEEAF1] pt-3">
          <MoneyLine
            label="Sua margem estimada"
            value={margin == null ? "—" : formatCurrencyBRL(margin)}
            accent={margin != null && margin >= 0}
            danger={margin != null && margin < 0}
          />
          {marginPercent != null ? (
            <p
              className={`mt-1 text-right text-xs font-semibold ${marginPercent >= 0 ? "text-[#16A34A]" : "text-[#DC2626]"}`}
            >
              Margem: {marginPercent.toFixed(2).replace(".", ",")} %
            </p>
          ) : null}
        </div>
      </div>
      {!hasCostSnapshot && supplierCost != null ? (
        <p className="mt-3 text-[10px] text-[#9B929F]">
          Estimativa com custo atual do produto. Este pedido foi criado antes do controle de custos.
        </p>
      ) : null}
      {supplierCost == null ? (
        <p className="mt-3 text-[10px] text-[#9B929F]">Custo não cadastrado.</p>
      ) : null}
    </Card>
  );
}
function TrafficCard() {
  return (
    <Card title="Origem do tráfego">
      <p className="text-xs leading-relaxed text-[#817883]">
        Pedido direto — cliente entrou no checkout sem parâmetros UTM.
      </p>
      <div className="mt-4 space-y-3 text-xs">
        {["SOURCE", "MEDIUM", "CAMPAIGN", "CONTENT", "TERM"].map((key) => (
          <div key={key} className="flex justify-between gap-3">
            <span className="font-semibold tracking-wide text-[#9B929F]">{key}</span>
            <span className="text-[#9B929F]">—</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function ManagementCard({
  status,
  setStatus,
  carrier,
  setCarrier,
  tracking,
  setTracking,
  trackingUrl,
  setTrackingUrl,
  supplierStatus,
  setSupplierStatus,
  supplierOrderId,
  setSupplierOrderId,
  supplierCost,
  setSupplierCost,
  supplierPaidAt,
  supplierPaymentStatus,
  setSupplierPaymentStatus,
  paymentApproved,
  supplierProcessed,
  supplierPaid,
  onProcessSupplier,
  onMarkSupplierPaid,
  note,
  setNote,
  saving,
  onSave,
}: {
  status: string;
  setStatus: (value: string) => void;
  carrier: string;
  setCarrier: (value: string) => void;
  tracking: string;
  setTracking: (value: string) => void;
  trackingUrl: string;
  setTrackingUrl: (value: string) => void;
  supplierStatus: string;
  setSupplierStatus: (value: string) => void;
  supplierOrderId: string;
  setSupplierOrderId: (value: string) => void;
  supplierCost: string;
  setSupplierCost: (value: string) => void;
  supplierPaidAt: string | null;
  supplierPaymentStatus: string;
  setSupplierPaymentStatus: (value: string) => void;
  paymentApproved: boolean;
  supplierProcessed: boolean;
  supplierPaid: boolean;
  onProcessSupplier: () => void;
  onMarkSupplierPaid: () => void;
  note: string;
  setNote: (value: string) => void;
  saving: boolean;
  onSave: () => void;
}) {
  async function copyTracking() {
    if (!tracking.trim()) return;
    await navigator.clipboard.writeText(tracking.trim());
    toast.success("Código de rastreio copiado.");
  }
  return (
    <Card
      title="Fulfillment / Dropshipping"
      aside={getSupplierStatusLabel(supplierStatus)}
      className="mt-5"
    >
      <div className="mb-4 space-y-2 rounded-xl bg-[#FAF8FC] p-3 text-xs leading-relaxed text-[#655D6B]">
        {!paymentApproved ? (
          <p>Aguardando aprovação do pagamento do cliente para liberar o processamento.</p>
        ) : !supplierProcessed ? (
          <p>
            Pagamento aprovado. Compre no site do fornecedor, cole o pedido no fornecedor abaixo e
            clique em “Processar no fornecedor”.
          </p>
        ) : !supplierPaid ? (
          <p>Aguardando pagamento no fornecedor. Marque como pago somente após confirmação real.</p>
        ) : (
          <p>
            Fornecedor pago
            {supplierPaidAt ? ` em ${new Date(supplierPaidAt).toLocaleString("pt-BR")}` : ""}.
            Sincronize o rastreio quando o fornecedor enviar.
          </p>
        )}
        <div className="flex flex-wrap gap-2 pt-1">
          <Button
            type="button"
            disabled={saving || !paymentApproved || supplierProcessed}
            onClick={onProcessSupplier}
            className="rounded-xl bg-[#1D1921] text-white hover:bg-[#302938]"
          >
            Processar no fornecedor
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={saving || !supplierProcessed || supplierPaid}
            onClick={onMarkSupplierPaid}
          >
            Marcar fornecedor pago
          </Button>
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Status do fornecedor">
          <select
            className="h-10 w-full rounded-xl border border-[#E5DFE8] bg-white px-3 text-sm"
            value={supplierStatus}
            onChange={(event) => setSupplierStatus(event.target.value)}
          >
            <option value="to_buy">A comprar</option>
            <option value="purchased">Comprado</option>
            <option value="supplier_shipped">Enviado pelo fornecedor</option>
            <option value="delivered">Entregue</option>
            <option value="cancelled">Cancelado</option>
          </select>
        </Field>
        <Field label="Status da entrega">
          <select
            className="h-10 w-full rounded-xl border border-[#E5DFE8] bg-white px-3 text-sm"
            value={status}
            onChange={(event) => setStatus(event.target.value)}
          >
            <option value="pending">Pendente</option>
            <option value="processing">Em preparo</option>
            <option value="preparing">Preparando</option>
            <option value="shipping">Em trânsito</option>
            <option value="shipped">Enviado</option>
            <option value="delivered">Entregue</option>
            <option value="cancelled">Cancelado</option>
          </select>
        </Field>
        <Field label="Pedido no fornecedor">
          <Input
            value={supplierOrderId}
            onChange={(event) => setSupplierOrderId(event.target.value)}
            placeholder="ID do pedido no fornecedor"
          />
        </Field>
        <Field label="Custo no fornecedor (R$)">
          <Input
            value={supplierCost}
            onChange={(event) => setSupplierCost(event.target.value)}
            placeholder="0,00"
            inputMode="decimal"
          />
        </Field>
        <Field label="Pagamento ao fornecedor">
          <select
            className="h-10 w-full rounded-xl border border-[#E5DFE8] bg-white px-3 text-sm"
            value={supplierPaymentStatus}
            onChange={(event) => setSupplierPaymentStatus(event.target.value)}
          >
            <option value="pending">Aguardando pagamento</option>
            <option value="paid">Pago</option>
            <option value="refunded">Reembolsado</option>
            <option value="cancelled">Cancelado</option>
          </select>
        </Field>
        <Field label="Transportadora">
          <select
            className="h-10 w-full rounded-xl border border-[#E5DFE8] bg-white px-3 text-sm"
            value={carrier}
            onChange={(event) => setCarrier(event.target.value)}
          >
            <option value="correios">Correios</option>
            <option value="jadlog">Jadlog</option>
            <option value="loggi">Loggi</option>
            <option value="other">Outra</option>
          </select>
        </Field>
        <Field label="Código de rastreio">
          <div className="flex gap-2">
            <Input
              value={tracking}
              onChange={(event) => setTracking(event.target.value)}
              placeholder="Opcional"
            />
            {tracking.trim() ? (
              <Button type="button" variant="outline" onClick={() => void copyTracking()}>
                Copiar
              </Button>
            ) : null}
          </div>
        </Field>
      </div>
      <Field label="URL de rastreamento" className="mt-4">
        <Input
          value={trackingUrl}
          onChange={(event) => setTrackingUrl(event.target.value)}
          placeholder="https://..."
          inputMode="url"
        />
      </Field>
      <Field label="Observação interna" className="mt-4">
        <textarea
          value={note}
          onChange={(event) => setNote(event.target.value)}
          rows={3}
          className="w-full resize-y rounded-xl border border-[#E5DFE8] bg-white px-3 py-2 text-sm outline-none focus:border-[#EA580C]"
          placeholder="Visível somente para Admin"
        />
      </Field>
      <Button
        className="mt-4 gap-2 rounded-xl bg-[#EA580C] text-white hover:bg-[#C2410C]"
        disabled={saving}
        onClick={onSave}
      >
        <Save className="size-4" />
        {saving ? "Salvando..." : "Salvar alterações"}
      </Button>
    </Card>
  );
}
function Field({
  label,
  children,
  className = "",
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`block text-xs font-medium text-[#817883] ${className}`}>
      {label}
      <span className="mt-1 block">{children}</span>
    </label>
  );
}
function Card({
  title,
  aside,
  children,
  className = "",
}: {
  title: string;
  aside?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section
      className={`rounded-2xl border border-[#E8E2EA] bg-white p-5 shadow-[0_2px_10px_rgba(38,32,42,0.02)] ${className}`}
    >
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-[#302938]">{title}</h2>
        {aside ? <span className="text-xs text-[#9B929F]">{aside}</span> : null}
      </div>
      {children}
    </section>
  );
}
function MoneyLine({
  label,
  value,
  strong,
  accent,
  danger,
}: {
  label: string;
  value: string;
  strong?: boolean;
  accent?: boolean;
  danger?: boolean;
}) {
  return (
    <div
      className={`flex justify-between gap-3 ${strong ? "font-semibold text-[#302938]" : "text-[#817883]"} ${accent ? "text-[#16A34A]" : ""} ${danger ? "text-[#DC2626]" : ""}`}
    >
      <span>{label}</span>
      <span className="max-w-[58%] break-all text-right font-mono text-xs">{value}</span>
    </div>
  );
}
function StatusBadge({ value }: { value: string }) {
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-[11px] font-medium ${getOrderStatusStyle(value)}`}
    >
      <span className="mr-1">•</span>
      {getOrderStatusLabel(value)}
    </span>
  );
}
function DetailSkeleton() {
  return (
    <div className="space-y-5">
      <div className="h-8 w-64 animate-pulse rounded bg-[#EEEAF1]" />
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="h-96 animate-pulse rounded-2xl bg-[#EEEAF1]" />
        <div className="h-96 animate-pulse rounded-2xl bg-[#EEEAF1]" />
      </div>
    </div>
  );
}
function DetailError({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="rounded-2xl border border-[#FECACA] bg-white p-12 text-center text-sm text-[#B42318]">
      <p>Não foi possível carregar o pedido.</p>
      <Button variant="outline" className="mt-4" onClick={onRetry}>
        Tentar novamente
      </Button>
    </div>
  );
}
function NotFoundOrder() {
  return (
    <div className="rounded-2xl border border-dashed border-[#E5DFE8] bg-white p-12 text-center">
      <p className="text-sm text-[#817883]">Pedido não encontrado.</p>
      <Link
        to="/admin/pedidos"
        className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-[#EA580C] hover:underline"
      >
        <ArrowLeft className="size-4" /> Voltar para pedidos
      </Link>
    </div>
  );
}
