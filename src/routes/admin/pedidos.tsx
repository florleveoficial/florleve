import { useEffect, useState } from "react";
import { X, Loader2, Package, Save, ShoppingBag } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminLayout, EmptyState, PageHeader } from "@/components/admin/AdminLayout";
import { supabase } from "@/integrations/supabase/client";
import { resolveProductImageUrl } from "@/lib/catalog-db";

export const Route = createFileRoute("/admin/pedidos")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Pedidos — Flor Leve Admin" },
      { name: "description", content: "Acompanhe os pedidos da Flor Leve." },
    ],
  }),
  component: OrdersPage,
});

function OrdersPage() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  async function loadOrders() {
    // The generated database types predate the orders tables.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error } = await (supabase as any)
      .from("orders")
      .select(
        "id, order_number, full_name, email, total, payment_method, payment_status, fulfillment_status, created_at, order_items(count)",
      )
      .order("created_at", { ascending: false });
    if (error) {
      console.error("[ORDERS ADMIN ERROR]", error);
      return;
    }
    setOrders((data as Order[]) ?? []);
    setLoading(false);
  }

  useEffect(() => {
    let active = true;
    void loadOrders();
    const refresh = window.setInterval(() => {
      if (active) void loadOrders();
    }, 5000);
    return () => {
      active = false;
      window.clearInterval(refresh);
    };
  }, []);

  function updateRow(
    updated: Pick<OrderDetail, "id" | "fulfillment_status" | "tracking_code" | "tracking_carrier">,
  ) {
    setOrders((current) =>
      current.map((item) =>
        item.id === updated.id
          ? {
              ...item,
              fulfillment_status: updated.fulfillment_status,
              tracking_code: updated.tracking_code,
              tracking_carrier: updated.tracking_carrier,
            }
          : item,
      ),
    );
  }

  return (
    <AdminLayout>
      <PageHeader title="Pedidos" description="Acompanhe todas as compras reais da loja." />
      {loading ? (
        <div className="flex items-center justify-center rounded-2xl border border-[#E9E1F1] bg-white p-12 text-sm text-[#7D728A]">
          <Loader2 className="mr-2 size-4 animate-spin" />
          Carregando pedidos...
        </div>
      ) : orders.length === 0 ? (
        <EmptyState
          icon={ShoppingBag}
          title="Nenhum pedido ainda"
          description="Os pedidos aparecerão aqui assim que uma compra for registrada."
        />
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-[#E9E1F1] bg-white">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead className="border-b border-[#E9E1F1] bg-[#FBF9FD] text-xs uppercase tracking-wide text-[#7D728A]">
              <tr>
                <th className="px-5 py-3">Pedido</th>
                <th className="px-5 py-3">Cliente</th>
                <th className="px-5 py-3">Produtos</th>
                <th className="px-5 py-3">Pagamento</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Entrega</th>
                <th className="px-5 py-3 text-right">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EFE8F7]">
              {orders.map((order) => (
                <tr
                  key={order.id}
                  onClick={() => setSelectedId(order.id)}
                  className="cursor-pointer hover:bg-[#FCFAFE]"
                >
                  <td className="px-5 py-4">
                    <button
                      type="button"
                      className="font-semibold text-[#6D28D9] hover:underline"
                      onClick={(event) => {
                        event.stopPropagation();
                        setSelectedId(order.id);
                      }}
                    >
                      {order.order_number}
                    </button>
                    <p className="mt-1 text-xs text-[#8B8294]">{dateTime(order.created_at)}</p>
                  </td>
                  <td className="px-5 py-4">
                    <p className="font-medium">{order.full_name || "Cliente"}</p>
                    <p className="text-xs text-[#8B8294]">{order.email}</p>
                  </td>
                  <td className="px-5 py-4">{order.order_items?.[0]?.count ?? 0} itens</td>
                  <td className="px-5 py-4">{paymentLabel(order.payment_method)}</td>
                  <td className="px-5 py-4">
                    <StatusBadge status={order.payment_status} />
                  </td>
                  <td className="px-5 py-4">
                    <DeliveryBadge status={order.fulfillment_status} />
                  </td>
                  <td className="px-5 py-4 text-right font-semibold">{currency(order.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {selectedId ? (
        <OrderModal id={selectedId} onClose={() => setSelectedId(null)} onSaved={updateRow} />
      ) : null}
    </AdminLayout>
  );
}

function OrderModal({
  id,
  onClose,
  onSaved,
}: {
  id: string;
  onClose: () => void;
  onSaved: (order: OrderDetail) => void;
}) {
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [status, setStatus] = useState("processing");
  const [carrier, setCarrier] = useState("correios");
  const [tracking, setTracking] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      const [{ data, error: orderError }, { data: history, error: historyError }] =
        await Promise.all([
          // The generated database types predate the orders tables.
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (supabase as any).from("orders").select("*, order_items(*)").eq("id", id).single(),
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          (supabase as any)
            .from("order_status_history")
            .select("*")
            .eq("order_id", id)
            .order("created_at", { ascending: false }),
        ]);
      if (!active) return;
      if (orderError) {
        console.error("[ORDER DETAIL ERROR]", orderError);
        setError(true);
      } else {
        if (historyError) console.error("[ORDER HISTORY ERROR]", historyError);
        const value = { ...(data as OrderDetail), history: history ?? [] };
        setOrder(value);
        setStatus(value.fulfillment_status || "processing");
        setCarrier(value.tracking_carrier || "correios");
        setTracking(value.tracking_code || "");
        setNote(value.internal_note || "");
      }
      setLoading(false);
    }
    void load();
    return () => {
      active = false;
    };
  }, [id]);

  async function save() {
    if (!order) return;
    setSaving(true);
    const values = {
      fulfillment_status: status,
      tracking_carrier: carrier,
      tracking_code: tracking.trim() || null,
      internal_note: note.trim() || null,
    };
    // The generated database types predate the orders tables.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data, error: saveError } = await (supabase as any)
      .from("orders")
      .update(values)
      .eq("id", id)
      .select("*")
      .single();
    setSaving(false);
    if (saveError) {
      console.error("[ORDER UPDATE ERROR]", saveError);
      toast.error("Não foi possível salvar o pedido.");
      return;
    }
    const updated = { ...order, ...data, order_items: order.order_items, history: order.history };
    setOrder(updated);
    onSaved(updated);
    toast.success("Pedido atualizado com sucesso.");
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Detalhes do pedido"
    >
      <div className="flex max-h-[90vh] w-[calc(100%_-_20px)] max-w-[1000px] flex-col overflow-hidden rounded-2xl bg-[#FBF9FD] shadow-2xl">
        <div className="flex items-start justify-between border-b border-[#E9E1F1] bg-white px-5 py-4 sm:px-7">
          <div>
            <h2 className="text-lg font-bold text-[#302638]">
              {order ? `Pedido #${order.order_number}` : "Detalhes do pedido"}
            </h2>
            {order ? (
              <p className="mt-1 text-sm text-[#7D728A]">Criado em {dateTime(order.created_at)}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-[#7D728A] hover:bg-[#F3E8FF]"
            aria-label="Fechar"
          >
            <X className="size-5" />
          </button>
        </div>
        {loading ? (
          <div className="flex min-h-80 items-center justify-center text-sm text-[#7D728A]">
            <Loader2 className="mr-2 size-5 animate-spin" />
            Carregando pedido...
          </div>
        ) : error || !order ? (
          <div className="p-8 text-center text-sm text-[#B42318]">
            Não foi possível carregar este pedido.
          </div>
        ) : (
          <div className="min-h-0 overflow-y-auto overflow-x-hidden p-5 sm:p-7">
            <div className="mb-6 flex flex-wrap gap-2">
              <StatusBadge status={order.payment_status} />
              <DeliveryBadge status={order.fulfillment_status} />
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <InfoCard title="Cliente">
                <Rows
                  rows={[
                    ["Nome", order.full_name],
                    ["E-mail", order.email],
                    ["Celular / WhatsApp", order.phone],
                    ["CPF", order.cpf],
                  ]}
                />
              </InfoCard>
              <InfoCard title="Endereço de entrega">
                <Rows rows={addressRows(order.shipping_address)} />
              </InfoCard>
            </div>
            <InfoCard title="Produtos" className="mt-4">
              <div className="divide-y divide-[#EFE8F7]">
                {order.order_items.map((item) => (
                  <ProductRow key={item.id} item={item} />
                ))}
              </div>
            </InfoCard>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              <InfoCard title="Pagamento">
                <Rows
                  rows={[
                    ["Forma de pagamento", paymentLabel(order.payment_method)],
                    ["Status", paymentStatusLabel(order.payment_status)],
                    ["Valor", currency(order.total)],
                    ["Desconto Pix", currency(order.pix_discount)],
                    ["Cupom", order.coupon_code],
                    ["Mercado Pago Payment ID", order.mercado_pago_payment_id],
                    ["Data de aprovação", order.paid_at ? dateTime(order.paid_at) : null],
                  ]}
                />
                {order.payment_method === "pix" ? (
                  <p className="mt-4 rounded-xl bg-[#ECFDF5] px-3 py-2 text-sm font-semibold text-[#047857]">
                    {order.payment_status === "approved"
                      ? "✓ Pagamento aprovado"
                      : "Aguardando pagamento"}
                  </p>
                ) : (
                  <CardInfo payment={order.payment_card} />
                )}
              </InfoCard>
              <InfoCard title="Resumo">
                <Summary order={order} />
              </InfoCard>
            </div>
            <InfoCard title="Gerenciamento da entrega" className="mt-4">
              <div className="grid gap-4 md:grid-cols-2">
                <Field label="Status da entrega">
                  <select
                    className="h-10 w-full rounded-xl border border-[#E9E1F1] bg-white px-3 text-sm"
                    value={status}
                    onChange={(event) => setStatus(event.target.value)}
                  >
                    <option value="pending">Aguardando pagamento</option>
                    <option value="processing">Em preparo</option>
                    <option value="shipping">Em entrega</option>
                    <option value="delivered">Entregue</option>
                    <option value="cancelled">Cancelado</option>
                  </select>
                </Field>
                <Field label="Transportadora">
                  <select
                    className="h-10 w-full rounded-xl border border-[#E9E1F1] bg-white px-3 text-sm"
                    value={carrier}
                    onChange={(event) => setCarrier(event.target.value)}
                  >
                    <option value="correios">Correios</option>
                    <option value="jadlog">Jadlog</option>
                    <option value="loggi">Loggi</option>
                    <option value="other">Outro</option>
                  </select>
                </Field>
              </div>
              <Field label="Código de rastreio" className="mt-4">
                <Input
                  value={tracking}
                  onChange={(event) => setTracking(event.target.value)}
                  placeholder="Digite o código manualmente"
                />
              </Field>
              <Field label="Observação interna" className="mt-4">
                <textarea
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  rows={3}
                  className="w-full resize-y rounded-xl border border-[#E9E1F1] bg-white px-3 py-2 text-sm outline-none focus:border-[#6D28D9]"
                  placeholder="Visível somente para Admin"
                />
              </Field>
              <Button className="mt-4 rounded-full" disabled={saving} onClick={() => void save()}>
                <Save className="mr-2 size-4" />
                {saving ? "Salvando..." : "Salvar alterações"}
              </Button>
            </InfoCard>
            <InfoCard title="Histórico do pedido" className="mt-4">
              <div className="space-y-3">
                {order.history.length ? (
                  order.history.map((event) => (
                    <div key={event.id} className="flex gap-3 text-sm">
                      <div className="mt-1 size-2 shrink-0 rounded-full bg-[#6D28D9]" />
                      <div>
                        <p className="font-medium">{event.description}</p>
                        <p className="text-xs text-[#8B8294]">{dateTime(event.created_at)}</p>
                      </div>
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-[#7D728A]">Nenhum evento registrado.</p>
                )}
              </div>
            </InfoCard>
          </div>
        )}
      </div>
    </div>
  );
}

function InfoCard({
  title,
  children,
  className = "",
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-2xl border border-[#E9E1F1] bg-white p-4 sm:p-5 ${className}`}>
      <h3 className="mb-3 text-sm font-bold uppercase tracking-wide text-[#6D28D9]">{title}</h3>
      {children}
    </section>
  );
}
function Rows({ rows }: { rows: Array<[string, unknown]> }) {
  return (
    <div className="space-y-2 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="flex gap-3">
          <span className="min-w-28 text-[#8B8294]">{label}</span>
          <span className="min-w-0 break-words font-medium text-[#302638]">
            {value == null || value === "" ? "-" : String(value)}
          </span>
        </div>
      ))}
    </div>
  );
}
function ProductRow({ item }: { item: OrderItem }) {
  const options =
    item.variant_options && typeof item.variant_options === "object"
      ? Object.entries(item.variant_options)
          .map(([key, value]) => `${key}: ${String(value)}`)
          .join(" · ")
      : null;
  return (
    <div className="flex gap-3 py-4">
      <div className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#F3E8FF]">
        {item.product_image ? (
          <img
            src={resolveProductImageUrl(item.product_image)}
            alt={item.product_name}
            className="size-full object-cover"
          />
        ) : (
          <Package className="size-6 text-[#8B5CF6]" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{item.product_name}</p>
        {item.variant_name ? (
          <p className="text-sm text-[#7D728A]">Variante: {item.variant_name}</p>
        ) : null}
        {options ? <p className="text-sm text-[#7D728A]">{options}</p> : null}
        <p className="mt-1 text-xs text-[#8B8294]">
          SKU: {item.sku || "-"} · Quantidade: {item.quantity}
        </p>
      </div>
      <div className="shrink-0 text-right">
        <p className="font-semibold">{currency(item.total_price)}</p>
        <p className="text-xs text-[#8B8294]">Unitário: {currency(item.unit_price)}</p>
        {item.original_price != null ? (
          <p className="text-xs text-[#8B8294]">Original: {currency(item.original_price)}</p>
        ) : null}
      </div>
    </div>
  );
}
function Summary({ order }: { order: OrderDetail }) {
  return (
    <div className="space-y-2 text-sm">
      <Rows
        rows={[
          ["Produtos", currency(order.subtotal)],
          ["Desconto promoção", order.discount ? `- ${currency(order.discount)}` : currency(0)],
          ["Cupom", order.coupon_discount ? `- ${currency(order.coupon_discount)}` : currency(0)],
          ["Desconto Pix", order.pix_discount ? `- ${currency(order.pix_discount)}` : currency(0)],
          ["Frete", order.shipping_cost ? currency(order.shipping_cost) : "GRÁTIS"],
        ]}
      />
      <div className="mt-3 flex justify-between border-t border-[#EFE8F7] pt-3 text-base font-bold">
        <span>Total</span>
        <span>{currency(order.total)}</span>
      </div>
    </div>
  );
}
function CardInfo({ payment }: { payment: Record<string, unknown> | null }) {
  return payment ? (
    <div className="mt-4">
      <Rows
        rows={[
          ["Cartão", "Cartão de crédito"],
          ["Bandeira", payment["brand"]],
          ["Parcelas", payment["installments"]],
          ["Últimos 4 dígitos", payment["last4"]],
        ]}
      />
    </div>
  ) : null;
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
    <label className={`block text-xs font-medium text-[#7D728A] ${className}`}>
      {label}
      <span className="mt-1 block">{children}</span>
    </label>
  );
}
function addressRows(address: Record<string, unknown> | null) {
  const a = address || {};
  return [
    ["Destinatário", a["recipient"] ?? a["name"]],
    ["CEP", a["zipCode"] ?? a["cep"]],
    ["Endereço", a["street"] ?? a["address"]],
    ["Número", a["number"]],
    ["Complemento", a["complement"]],
    ["Bairro", a["district"] ?? a["neighborhood"]],
    ["Cidade", a["city"]],
    ["Estado", a["state"]],
  ] as Array<[string, unknown]>;
}
function currency(value: number | null | undefined) {
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(
    Number(value || 0),
  );
}
function dateTime(value: string) {
  return new Date(value).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}
function paymentLabel(value: string) {
  return (
    ({ pix: "PIX", credit_card: "Cartão", boleto: "Boleto" } as Record<string, string>)[value] ||
    value
  );
}
function paymentStatusLabel(value: string) {
  return (
    (
      {
        approved: "Aprovado",
        pending: "Pendente",
        rejected: "Recusado",
        cancelled: "Cancelado",
        refunded: "Estornado",
        in_process: "Em análise",
      } as Record<string, string>
    )[value] || value
  );
}
function DeliveryBadge({ status }: { status: string }) {
  return (
    <span className="rounded-full bg-[#ECFDF5] px-2.5 py-1 text-xs font-semibold text-[#047857]">
      {deliveryLabel(status)}
    </span>
  );
}
function StatusBadge({ status }: { status: string }) {
  const tone =
    status === "approved"
      ? "bg-[#ECFDF5] text-[#047857]"
      : status === "pending" || status === "in_process"
        ? "bg-[#FFF7ED] text-[#C2410C]"
        : "bg-[#F3E8FF] text-[#6D28D9]";
  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${tone}`}>
      {paymentStatusLabel(status)}
    </span>
  );
}
function deliveryLabel(status: string) {
  return (
    (
      {
        pending: "Aguardando pagamento",
        processing: "Em preparo",
        preparing: "Em preparo",
        shipping: "Em entrega",
        shipped: "Em entrega",
        delivered: "Entregue",
        cancelled: "Cancelado",
      } as Record<string, string>
    )[status] || "Em preparo"
  );
}

type Order = {
  id: string;
  order_number: string;
  full_name: string | null;
  email: string;
  total: number;
  payment_method: string;
  payment_status: string;
  fulfillment_status: string;
  created_at: string;
  tracking_code?: string | null;
  tracking_carrier?: string | null;
  order_items?: Array<{ count: number }>;
};
type OrderItem = {
  id: string;
  product_name: string;
  variant_name: string | null;
  variant_options?: Record<string, unknown> | null;
  sku: string | null;
  quantity: number;
  unit_price: number;
  original_price?: number | null;
  total_price: number;
  product_image: string | null;
};
type HistoryEvent = { id: string; description: string; created_at: string };
type OrderDetail = Omit<Order, "order_items"> & {
  phone: string | null;
  cpf: string | null;
  shipping_address: Record<string, unknown> | null;
  subtotal: number;
  discount: number;
  coupon_discount?: number | null;
  coupon_code?: string | null;
  shipping_cost: number;
  pix_discount: number;
  paid_at: string | null;
  mercado_pago_payment_id: string | null;
  tracking_carrier: string | null;
  tracking_code: string | null;
  internal_note: string | null;
  payment_card: Record<string, unknown> | null;
  order_items: OrderItem[];
  history: HistoryEvent[];
};
