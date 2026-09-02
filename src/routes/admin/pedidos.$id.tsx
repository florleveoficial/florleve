import { useEffect, useState } from "react";
import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { Loader2, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminLayout, PageHeader } from "@/components/admin/AdminLayout";
import { supabase } from "@/integrations/supabase/client";
import { resolveProductImageUrl } from "@/lib/catalog-db";

export const Route = createFileRoute("/admin/pedidos/$id")({
  ssr: false,
  component: OrderDetailPage,
});

function OrderDetailPage() {
  const { id } = useParams({ from: "/admin/pedidos/$id" });
  const [order, setOrder] = useState<Order | null>(null);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [deliveryStatus, setDeliveryStatus] = useState("processing");
  const [trackingCarrier, setTrackingCarrier] = useState("correios");
  const [trackingCode, setTrackingCode] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    const load = async () => {
      // The generated client types predate the orders tables.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const client = supabase as any;
      const [{ data: orderData, error: orderError }, { data: itemData }] = await Promise.all([
        client.from("orders").select("*").eq("id", id).single(),
        client.from("order_items").select("*").eq("order_id", id),
      ]);
      if (active) {
        if (orderError) console.error("Could not load order", orderError);
        setOrder(orderData as Order | null);
        setItems((itemData as OrderItem[]) ?? []);
        if (orderData) {
          setDeliveryStatus(orderData.fulfillment_status || "processing");
          setTrackingCarrier(orderData.tracking_carrier || "correios");
          setTrackingCode(orderData.tracking_code || "");
        }
        setLoading(false);
      }
    };
    void load();
    return () => {
      active = false;
    };
  }, [id]);

  async function saveDelivery() {
    setSaving(true);
    // The generated client types predate the orders schema.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { error } = await (supabase as any)
      .from("orders")
      .update({
        fulfillment_status: deliveryStatus,
        tracking_carrier: trackingCarrier,
        tracking_code: trackingCode.trim() || null,
      })
      .eq("id", id);
    setSaving(false);
    if (error) {
      console.error("Could not update delivery", error);
      toast.error("Não foi possível salvar a entrega.");
      return;
    }
    setOrder((current) =>
      current
        ? {
            ...current,
            fulfillment_status: deliveryStatus,
            tracking_carrier: trackingCarrier,
            tracking_code: trackingCode.trim() || null,
          }
        : current,
    );
    toast.success("Entrega atualizada.");
  }

  return (
    <AdminLayout>
      {loading ? (
        <div className="flex items-center justify-center p-12 text-sm text-[#7D728A]">
          <Loader2 className="mr-2 size-4 animate-spin" />
          Carregando...
        </div>
      ) : !order ? (
        <p className="text-sm text-[#7D728A]">Pedido não encontrado.</p>
      ) : (
        <>
          <PageHeader title={`Pedido ${order.order_number}`} description={order.email} />
          <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
            <section className="rounded-2xl border border-[#E9E1F1] bg-white p-5">
              <h2 className="font-semibold">Produtos</h2>
              <div className="mt-4 divide-y divide-[#EFE8F7]">
                {items.map((item) => (
                  <div key={item.id} className="flex justify-between gap-4 py-3 text-sm">
                    {item.product_image ? (
                      <img
                        src={resolveProductImageUrl(item.product_image)}
                        alt=""
                        className="size-12 rounded-lg object-cover"
                      />
                    ) : null}
                    <div>
                      <p className="font-medium">
                        {item.product_name}
                        {item.variant_name ? ` - ${item.variant_name}` : ""}
                      </p>
                      <p className="text-xs text-[#8B8294]">
                        {item.quantity} x {currency(item.unit_price)}
                      </p>
                    </div>
                    <strong>{currency(item.total_price)}</strong>
                  </div>
                ))}
              </div>
              <div className="mt-4 flex justify-between border-t border-[#EFE8F7] pt-4 font-semibold">
                <span>Total</span>
                <span>{currency(order.total)}</span>
              </div>
            </section>
            <section className="space-y-4 rounded-2xl border border-[#E9E1F1] bg-white p-5 text-sm">
              <div>
                <h2 className="font-semibold">Cliente</h2>
                <p className="mt-2">{order.full_name || "Não informado"}</p>
                <p className="text-[#7D728A]">{order.email}</p>
                <p className="text-[#7D728A]">{order.phone || "Telefone não informado"}</p>
                <p className="text-[#7D728A]">CPF: {order.cpf || "Não informado"}</p>
              </div>
              <div>
                <h2 className="font-semibold">Endereço de entrega</h2>
                <p className="mt-2">{addressText(order.shipping_address)}</p>
              </div>
              <div>
                <h2 className="font-semibold">Pagamento</h2>
                <p className="mt-2">
                  {order.payment_method === "pix" ? "PIX" : "Cartão"} · {order.payment_status}
                </p>
                <p className="text-xs text-[#7D728A]">
                  Mercado Pago: {order.mercado_pago_payment_id || "aguardando ID"}
                </p>
                <p className="text-xs text-[#7D728A]">
                  Aprovado em:{" "}
                  {order.paid_at ? new Date(order.paid_at).toLocaleString("pt-BR") : "aguardando"}
                </p>
              </div>
              <div className="border-t border-[#EFE8F7] pt-4">
                <h2 className="font-semibold">Entrega</h2>
                <label className="mt-3 block text-xs text-[#7D728A]">Status</label>
                <select
                  className="mt-1 w-full rounded-xl border border-[#E9E1F1] bg-white px-3 py-2"
                  value={deliveryStatus}
                  onChange={(event) => setDeliveryStatus(event.target.value)}
                >
                  <option value="processing">Em preparo</option>
                  <option value="shipping">Em entrega</option>
                  <option value="delivered">Entregue</option>
                </select>
                <label className="mt-3 block text-xs text-[#7D728A]">Transportadora</label>
                <select
                  className="mt-1 w-full rounded-xl border border-[#E9E1F1] bg-white px-3 py-2"
                  value={trackingCarrier}
                  onChange={(event) => setTrackingCarrier(event.target.value)}
                >
                  <option value="correios">Correios</option>
                  <option value="jadlog">Jadlog</option>
                  <option value="other">Outra</option>
                </select>
                <label className="mt-3 block text-xs text-[#7D728A]">Código de rastreio</label>
                <Input
                  className="mt-1"
                  value={trackingCode}
                  onChange={(event) => setTrackingCode(event.target.value)}
                  placeholder="Opcional"
                />
                <Button
                  className="mt-4 w-full rounded-full"
                  disabled={saving}
                  onClick={() => void saveDelivery()}
                >
                  <Save className="mr-2 size-4" />
                  {saving ? "Salvando..." : "Salvar entrega"}
                </Button>
              </div>
              <div className="border-t border-[#EFE8F7] pt-4">
                <h2 className="font-semibold">Resumo</h2>
                <p className="mt-2 flex justify-between">
                  <span>Subtotal</span>
                  <span>{currency(order.subtotal)}</span>
                </p>
                <p className="flex justify-between">
                  <span>Descontos</span>
                  <span>- {currency(order.discount)}</span>
                </p>
                <p className="flex justify-between">
                  <span>Frete</span>
                  <span>{currency(order.shipping_cost)}</span>
                </p>
                <p className="mt-2 flex justify-between border-t border-[#EFE8F7] pt-2 font-semibold">
                  <span>Total</span>
                  <span>{currency(order.total)}</span>
                </p>
              </div>
            </section>
          </div>
          <Link
            to="/admin/pedidos"
            className="mt-5 inline-block text-sm font-semibold text-[#6D28D9] hover:underline"
          >
            Voltar para pedidos
          </Link>
        </>
      )}
    </AdminLayout>
  );
}

type Order = {
  id: string;
  order_number: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  total: number;
  payment_method: string;
  payment_status: string;
  fulfillment_status: string;
  tracking_code: string | null;
  tracking_carrier: string | null;
  cpf: string | null;
  subtotal: number;
  discount: number;
  shipping_cost: number;
  paid_at: string | null;
  shipping_address: Record<string, string>;
  mercado_pago_payment_id: string | null;
};
type OrderItem = {
  id: string;
  product_name: string;
  variant_name: string | null;
  quantity: number;
  unit_price: number;
  total_price: number;
  product_image: string | null;
};
const currency = (value: number) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
const addressText = (address: Record<string, string>) =>
  [
    address["recipient"],
    `${address["street"]}, ${address["number"]}`,
    address["complement"],
    address["district"],
    `${address["city"]} - ${address["state"]}`,
    address["zipCode"],
  ]
    .filter(Boolean)
    .join(", ");
