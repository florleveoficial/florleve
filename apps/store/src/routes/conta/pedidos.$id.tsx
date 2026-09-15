/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import { Check, ChevronLeft, Loader2, Package, Star, Truck } from "lucide-react";
import { createFileRoute, Link, useParams } from "@tanstack/react-router";
import { toast } from "sonner";
import { Button } from "@florleve/shared/components/ui/button";
import { supabase } from "@florleve/shared/integrations/supabase/client";
import { useAuth } from "@florleve/shared/lib/auth";
import { getWhatsAppUrl, getStoreSettings } from "@florleve/shared/lib/settings-db";
import { useStore, type AddToCartVariant } from "@florleve/shared/lib/store";
import { resolveProductImageUrl } from "@florleve/shared/lib/catalog-db";

export const Route = createFileRoute("/conta/pedidos/$id")({
  ssr: false,
  component: CustomerOrderDetail,
});

type Item = {
  id: string;
  product_id: string;
  variant_id: string | null;
  product_name: string;
  variant_name: string | null;
  variant_options: Record<string, unknown> | null;
  sku: string | null;
  product_image: string | null;
  quantity: number;
  unit_price: number;
  original_price: number | null;
  line_total: number | null;
  total_price: number;
};
type History = {
  id: string;
  event_type: string;
  status: string | null;
  description: string;
  created_at: string;
};
type Order = {
  id: string;
  order_number: string;
  full_name: string | null;
  email: string;
  phone: string | null;
  cpf: string | null;
  shipping_address: Record<string, unknown> | null;
  subtotal: number;
  discount: number;
  coupon_code: string | null;
  pix_discount: number;
  shipping_cost: number;
  total: number;
  payment_method: string;
  payment_status: string;
  fulfillment_status: string;
  tracking_code: string | null;
  tracking_carrier: string | null;
  created_at: string;
  paid_at: string | null;
  mercado_pago_payment_id: string | null;
  mercado_pago_order_id: string | null;
  mercado_pago_transaction_id: string | null;
  card_last_four: string | null;
  card_installments: number | null;
};

function CustomerOrderDetail() {
  const { id } = useParams({ from: "/conta/pedidos/$id" });
  const { user } = useAuth();
  const { addToCart } = useStore();
  const [order, setOrder] = useState<Order | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const [history, setHistory] = useState<History[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [supportUrl, setSupportUrl] = useState("");
  const [reviewItem, setReviewItem] = useState<Item | null>(null);
  const [reviewed, setReviewed] = useState<string[]>([]);

  useEffect(() => {
    let active = true;
    async function load() {
      if (!user) {
        setLoading(false);
        return;
      }
      const { data: found, error: orderError } = await (supabase as any)
        .from("orders")
        .select(
          "id, order_number, full_name, email, phone, cpf, shipping_address, subtotal, discount, coupon_code, pix_discount, shipping_cost, total, payment_method, payment_status, fulfillment_status, tracking_code, tracking_carrier, created_at, paid_at, mercado_pago_payment_id, mercado_pago_order_id, mercado_pago_transaction_id, card_last_four, card_installments",
        )
        .eq("id", id)
        .eq("customer_id", user.id)
        .maybeSingle();
      if (!active) return;
      if (orderError) {
        console.error("[CUSTOMER ORDER ERROR]", orderError);
        setError(true);
        setLoading(false);
        return;
      }
      if (!found) {
        setLoading(false);
        return;
      }
      const [
        { data: itemData, error: itemError },
        { data: historyData, error: historyError },
        settings,
      ] = await Promise.all([
        (supabase as any)
          .from("order_items")
          .select(
            "id, product_id, variant_id, product_name, variant_name, variant_options, sku, product_image, quantity, unit_price, original_price, line_total, total_price",
          )
          .eq("order_id", id),
        (supabase as any)
          .from("order_status_history")
          .select("id, event_type, status, description, created_at")
          .eq("order_id", id)
          .order("created_at", { ascending: true }),
        getStoreSettings(),
      ]);
      if (itemError) {
        console.error("[CUSTOMER ORDER ITEMS ERROR]", itemError);
        setError(true);
      } else setItems((itemData as Item[]) ?? []);
      if (historyError) console.error("[CUSTOMER ORDER HISTORY ERROR]", historyError);
      const loadedItems = (itemData as Item[]) ?? [];
      if (active) {
        setOrder(found as Order);
        setHistory((historyData as History[]) ?? []);
        setSupportUrl(settings.whatsapp ? getWhatsAppUrl(settings.whatsapp) : "");
        if (loadedItems.length) {
          const { data: reviews } = await (supabase as any)
            .from("reviews")
            .select("product_id, variant_id")
            .eq("order_id", id)
            .eq("customer_id", user.id);
          setReviewed(
            (reviews ?? []).map(
              (review: { product_id: string; variant_id: string | null }) =>
                `${review.product_id}:${review.variant_id ?? ""}`,
            ),
          );
        }
        setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [id, user]);

  if (loading)
    return (
      <PageShell>
        <Skeleton />
      </PageShell>
    );
  if (error)
    return (
      <PageShell>
        <Message tone="error">Não foi possível carregar este pedido.</Message>
      </PageShell>
    );
  if (!order)
    return (
      <PageShell>
        <Message>Pedido não encontrado.</Message>
      </PageShell>
    );

  const deliveryStep = deliveryIndex(order.fulfillment_status);
  const support = supportUrl
    ? `${supportUrl}?text=${encodeURIComponent(`Olá! Preciso de ajuda com o pedido #${order.order_number}.`)}`
    : "";
  async function buy(item: Item) {
    const product = await (supabase as any)
      .from("products")
      .select("id, slug, is_available, status, has_variants")
      .eq("id", item.product_id)
      .maybeSingle();
    if (
      product.error ||
      !product.data ||
      product.data.is_available === false ||
      product.data.status === "inactive"
    ) {
      toast.error("Este produto não está mais disponível.");
      return;
    }
    if (!product.data.has_variants) {
      addToCart(product.data.slug, 1);
      toast.success("Produto adicionado ao carrinho.");
      return;
    }
    if (!item.variant_id) {
      window.location.assign(`/produto/${product.data.slug}`);
      return;
    }
    const variant = await (supabase as any)
      .from("product_variants")
      .select("id, title, sku, price, stock, is_active")
      .eq("id", item.variant_id)
      .eq("product_id", item.product_id)
      .maybeSingle();
    if (
      variant.error ||
      !variant.data ||
      variant.data.is_active === false ||
      (variant.data.stock ?? 0) <= 0
    ) {
      window.location.assign(`/produto/${product.data.slug}`);
      return;
    }
    const selected: AddToCartVariant = {
      id: variant.data.id,
      title: variant.data.title || item.variant_name || "Variante",
      sku: variant.data.sku,
      price: variant.data.price,
    };
    addToCart(product.data.slug, 1, selected);
    toast.success("Produto adicionado ao carrinho.");
  }
  async function buyAll() {
    for (const item of items) await buy(item);
  }
  async function openProduct(item: Item) {
    const { data, error: productError } = await (supabase as any)
      .from("products")
      .select("slug")
      .eq("id", item.product_id)
      .maybeSingle();
    if (productError || !data?.slug) {
      toast.error("Este produto não está mais disponível.");
      return;
    }
    window.location.assign(`/produto/${data.slug}`);
  }

  return (
    <PageShell>
      <Link
        to="/conta"
        search={{ tab: "pedidos" }}
        className="inline-flex items-center gap-1 text-sm font-semibold text-primary hover:underline"
      >
        <ChevronLeft className="size-4" />
        Voltar para meus pedidos
      </Link>
      <header className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">
            Data do pedido: {dateTime(order.created_at)}
          </p>
          <h1 className="mt-1 font-display text-2xl sm:text-3xl">
            Pedido #{order.order_number.replace(/^#/, "")}
          </h1>
        </div>
        <div className="flex flex-wrap gap-2">
          <Badge success={order.payment_status === "approved"}>
            {paymentStatus(order.payment_status)}
          </Badge>
          <Badge success={order.fulfillment_status === "delivered"}>
            {deliveryLabel(order.fulfillment_status)}
          </Badge>
        </div>
      </header>
      <section className="mt-6 rounded-3xl border border-border bg-card p-5 sm:p-7">
        <div className="mb-5">
          <h2 className="font-display text-lg">{contextTitle(order)}</h2>
          <p className="mt-1 text-sm text-muted-foreground">{contextText(order)}</p>
          {order.tracking_code ? (
            <p className="mt-2 text-sm font-semibold">Código de rastreio: {order.tracking_code}</p>
          ) : null}
          {order.tracking_code ? <TrackButton carrier={order.tracking_carrier} /> : null}
        </div>
        <Timeline order={order} history={history} current={deliveryStep} />
      </section>
      <div className="mt-5 grid gap-5 lg:grid-cols-3">
        <Info title="Endereço de entrega">
          <Rows rows={addressRows(order.shipping_address, order.phone)} />
        </Info>
        <Info title="Forma de pagamento">
          <Rows
            rows={[
              ["Forma", paymentLabel(order.payment_method)],
              ["Status", paymentStatus(order.payment_status)],
              ["Valor pago", currency(order.total)],
              ["Mercado Pago Payment ID (legado)", order.mercado_pago_payment_id],
              ["Mercado Pago Order ID", order.mercado_pago_order_id],
              ["Mercado Pago Transaction ID", order.mercado_pago_transaction_id],
              ["Aprovado em", order.paid_at ? dateTime(order.paid_at) : null],
            ]}
          />
          {order.payment_method === "pix" ? (
            <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700">
              {order.payment_status === "approved"
                ? "✓ Pagamento aprovado"
                : "Aguardando pagamento"}
            </p>
          ) : (
            <CardInfo last4={order.card_last_four} installments={order.card_installments} />
          )}
        </Info>
        <Info title="Método de entrega">
          <Rows
            rows={[
              ["Transportadora", carrierLabel(order.tracking_carrier)],
              ["Código de rastreio", order.tracking_code],
              ["Frete", order.shipping_cost ? currency(order.shipping_cost) : "GRÁTIS"],
            ]}
          />
          {order.tracking_code ? <TrackButton carrier={order.tracking_carrier} /> : null}
        </Info>
      </div>
      <Info title="Produtos" className="mt-5">
        <div className="divide-y divide-border">
          {items.map((item) => (
            <Product
              key={item.id}
              item={item}
              delivered={order.fulfillment_status === "delivered"}
              alreadyReviewed={reviewed.includes(`${item.product_id}:${item.variant_id ?? ""}`)}
              onBuy={() => void buy(item)}
              onProduct={() => void openProduct(item)}
              onReview={() => setReviewItem(item)}
            />
          ))}
        </div>
      </Info>
      <Info title="Resumo" className="mt-5">
        <Summary order={order} />
      </Info>
      <div className="mt-5 flex flex-wrap gap-3">
        <Button className="rounded-full" onClick={() => void buyAll()}>
          Comprar novamente
        </Button>
        {support ? (
          <Button asChild variant="outline" className="rounded-full">
            <a href={support} target="_blank" rel="noreferrer">
              Contatar suporte
            </a>
          </Button>
        ) : null}
      </div>
      {reviewItem ? (
        <ReviewModal
          item={reviewItem}
          orderId={order.id}
          customerName={order.full_name || user?.email || "Cliente"}
          onClose={() => setReviewItem(null)}
          onSent={() => {
            setReviewed((current) => [
              ...current,
              `${reviewItem.product_id}:${reviewItem.variant_id ?? ""}`,
            ]);
            setReviewItem(null);
          }}
        />
      ) : null}
    </PageShell>
  );
}

function PageShell({ children }: { children: React.ReactNode }) {
  return <main className="container-page min-w-0 overflow-x-hidden py-8 sm:py-12">{children}</main>;
}
function Skeleton() {
  return (
    <div className="space-y-5 animate-pulse">
      <div className="h-8 w-64 rounded bg-muted" />
      <div className="h-48 rounded-3xl bg-muted" />
      <div className="grid gap-5 md:grid-cols-3">
        <div className="h-40 rounded-3xl bg-muted" />
        <div className="h-40 rounded-3xl bg-muted" />
        <div className="h-40 rounded-3xl bg-muted" />
      </div>
      <div className="h-64 rounded-3xl bg-muted" />
    </div>
  );
}
function Message({ children, tone = "normal" }: { children: React.ReactNode; tone?: string }) {
  return (
    <div
      className={`rounded-2xl border p-5 text-sm ${tone === "error" ? "border-destructive/20 bg-destructive/5 text-destructive" : "border-border text-muted-foreground"}`}
    >
      {children}
    </div>
  );
}
function Info({
  title,
  children,
  className = "",
}: {
  title: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={`rounded-3xl border border-border bg-card p-5 sm:p-6 ${className}`}>
      <h2 className="font-display text-lg">{title}</h2>
      <div className="mt-4">{children}</div>
    </section>
  );
}
function Rows({ rows }: { rows: Array<[string, unknown]> }) {
  return (
    <div className="space-y-2 text-sm">
      {rows.map(([label, value]) =>
        value == null || value === "" ? null : (
          <div key={label} className="flex gap-3">
            <span className="min-w-24 text-muted-foreground">{label}</span>
            <span className="min-w-0 break-words font-medium">{String(value)}</span>
          </div>
        ),
      )}
    </div>
  );
}
function Badge({ children, success = false }: { children: React.ReactNode; success?: boolean }) {
  return (
    <span
      className={`rounded-full px-3 py-1.5 text-xs font-semibold ${success ? "bg-emerald-100 text-emerald-700" : "bg-primary/10 text-primary"}`}
    >
      {children}
    </span>
  );
}
function Timeline({
  order,
  history,
  current,
}: {
  order: Order;
  history: History[];
  current: number;
}) {
  const labels = ["Pedido realizado", "Pagamento aprovado", "Em preparo", "Em entrega", "Entregue"];
  return (
    <div className="grid gap-3 md:grid-cols-5">
      {labels.map((label, index) => {
        const done = index <= current;
        const isCurrent = index === current;
        const event = history.find((row) =>
          index === 0
            ? row.event_type === "created"
            : index === 1
              ? row.event_type === "payment" && row.status === "approved"
              : row.status === ["", "", "processing", "shipping", "delivered"][index],
        );
        const date =
          event?.created_at ||
          (index === 0
            ? order.created_at
            : index === 1 && order.payment_status === "approved"
              ? order.paid_at
              : null);
        return (
          <div key={label} className="relative flex items-center gap-3 md:block md:text-center">
            <span
              className={`mx-0 grid size-9 shrink-0 place-items-center rounded-full md:mx-auto ${isCurrent ? "bg-primary text-primary-foreground" : done ? "bg-emerald-100 text-emerald-700" : "bg-muted text-muted-foreground"}`}
            >
              {done && !isCurrent ? (
                <Check className="size-4" />
              ) : isCurrent ? (
                <span className="size-2 rounded-full bg-white" />
              ) : null}
            </span>
            <div className="text-sm">
              <p className={done || isCurrent ? "font-semibold" : "text-muted-foreground"}>
                {label}
              </p>
              {date ? <p className="text-xs text-muted-foreground">{dateTime(date)}</p> : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
function Product({
  item,
  delivered,
  alreadyReviewed,
  onBuy,
  onProduct,
  onReview,
}: {
  item: Item;
  delivered: boolean;
  alreadyReviewed: boolean;
  onBuy: () => void;
  onProduct: () => void;
  onReview: () => void;
}) {
  const options = item.variant_options
    ? Object.entries(item.variant_options)
        .filter(([, value]) => value)
        .map(([key, value]) => `${key}: ${String(value)}`)
        .join(" · ")
    : "";
  return (
    <article className="flex flex-wrap gap-4 py-5">
      <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-muted">
        {item.product_image ? (
          <img
            src={resolveProductImageUrl(item.product_image)}
            alt={item.product_name}
            className="size-full object-cover"
          />
        ) : (
          <Package className="size-7 text-primary" />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="font-semibold">{item.product_name}</h3>
        {item.variant_name ? (
          <p className="text-sm text-muted-foreground">Variante: {item.variant_name}</p>
        ) : null}
        {options ? <p className="text-sm text-muted-foreground">{options}</p> : null}
        <p className="mt-1 text-sm text-muted-foreground">Quantidade: {item.quantity}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onProduct}
            className="text-xs font-semibold text-primary hover:underline"
          >
            Ver produto
          </button>
          <button
            type="button"
            onClick={onBuy}
            className="text-xs font-semibold text-primary hover:underline"
          >
            Comprar novamente
          </button>
          {delivered ? (
            alreadyReviewed ? (
              <span className="text-xs font-semibold text-emerald-700">✓ Produto avaliado</span>
            ) : (
              <button
                type="button"
                onClick={onReview}
                className="text-xs font-semibold text-primary hover:underline"
              >
                Avaliar produto
              </button>
            )
          ) : null}
        </div>
      </div>
      <div className="ml-auto text-right">
        <p className="font-semibold">{currency(item.line_total ?? item.total_price)}</p>
        <p className="text-xs text-muted-foreground">Unitário: {currency(item.unit_price)}</p>
      </div>
    </article>
  );
}
function Summary({ order }: { order: Order }) {
  return (
    <div className="max-w-md space-y-2 text-sm">
      <Rows
        rows={[
          ["Produtos", currency(order.subtotal)],
          [
            "Cupom",
            order.coupon_code ? `${order.coupon_code} · -${currency(order.discount)}` : null,
          ],
          ["Desconto Pix", order.pix_discount ? `- ${currency(order.pix_discount)}` : null],
          ["Frete", order.shipping_cost ? currency(order.shipping_cost) : "GRÁTIS"],
        ]}
      />
      <div className="flex justify-between border-t border-border pt-3 text-base font-bold">
        <span>Total do pedido</span>
        <span>{currency(order.total)}</span>
      </div>
    </div>
  );
}
function ReviewModal({
  item,
  orderId,
  customerName,
  onClose,
  onSent,
}: {
  item: Item;
  orderId: string;
  customerName: string;
  onClose: () => void;
  onSent: () => void;
}) {
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  async function send() {
    if (!rating) {
      toast.error("Escolha uma nota.");
      return;
    }
    setSaving(true);
    const { error } = await (supabase as any).rpc("submit_verified_product_review", {
      p_order_id: orderId,
      p_product_id: item.product_id,
      p_variant_id: item.variant_id,
      p_customer_name: customerName,
      p_rating: rating,
      p_comment: comment,
    });
    setSaving(false);
    if (error) {
      console.error("[REVIEW ERROR]", error);
      toast.error(
        error.message.includes("já foi avaliado")
          ? "Este produto já foi avaliado neste pedido."
          : "Não foi possível enviar a avaliação.",
      );
      return;
    }
    toast.success("Avaliação enviada para moderação.");
    onSent();
  }
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="w-full max-w-md rounded-3xl bg-card p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl">Avaliar produto</h2>
          <button type="button" onClick={onClose} className="text-muted-foreground">
            Fechar
          </button>
        </div>
        <p className="mt-4 font-semibold">{item.product_name}</p>
        <div className="mt-4 flex gap-1" aria-label="Nota">
          <span className="sr-only">Nota</span>
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setRating(value)}
              aria-label={`${value} estrelas`}
            >
              <Star
                className={`size-7 ${value <= rating ? "fill-amber-400 text-amber-400" : "text-muted-foreground"}`}
              />
            </button>
          ))}
        </div>
        <textarea
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          rows={4}
          className="mt-4 w-full rounded-2xl border border-border bg-background p-3 text-sm"
          placeholder="Conte como foi sua experiência"
        />
        <Button className="mt-4 w-full rounded-full" disabled={saving} onClick={() => void send()}>
          {saving ? "Enviando..." : "Enviar avaliação"}
        </Button>
      </div>
    </div>
  );
}
function CardInfo({ last4, installments }: { last4: string | null; installments: number | null }) {
  if (!last4 && installments == null) return null;
  return (
    <div className="mt-3">
      <Rows
        rows={[
          ["Cartão", "Cartão de crédito"],
          ["Parcelas", installments],
          ["Últimos 4 dígitos", last4],
        ]}
      />
    </div>
  );
}
function TrackButton({ carrier }: { carrier: string | null }) {
  return carrier === "correios" ? (
    <Button asChild size="sm" className="mt-3 rounded-full">
      <a href="https://rastreamento.correios.com.br/app/index.php" target="_blank" rel="noreferrer">
        <Truck className="mr-2 size-4" />
        Rastrear pedido
      </a>
    </Button>
  ) : null;
}
function addressRows(address: Record<string, unknown> | null, phone: string | null) {
  const a = address || {};
  return [
    ["Destinatário", a["recipient"] ?? a["name"]],
    ["Endereço", a["street"] ?? a["address"]],
    ["Número", a["number"]],
    ["Complemento", a["complement"]],
    ["Bairro", a["district"] ?? a["neighborhood"]],
    ["Cidade/Estado", [a["city"], a["state"]].filter(Boolean).join(" - ")],
    ["CEP", a["zipCode"] ?? a["cep"]],
    ["Telefone", a["phone"] ?? phone],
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
    ({ pix: "PIX", credit_card: "Cartão de crédito", boleto: "Boleto" } as Record<string, string>)[
      value
    ] || value
  );
}
function paymentStatus(value: string) {
  return (
    (
      {
        approved: "✓ Aprovado",
        pending: "Pendente",
        rejected: "Recusado",
        cancelled: "Cancelado",
        refunded: "Estornado",
        in_process: "Em análise",
      } as Record<string, string>
    )[value] || value
  );
}
function deliveryLabel(value: string) {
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
    )[value] || "Em preparo"
  );
}
function carrierLabel(value: string | null) {
  return (
    (
      { correios: "Correios", jadlog: "Jadlog", loggi: "Loggi", other: "Outro" } as Record<
        string,
        string
      >
    )[value || ""] || "-"
  );
}
function deliveryIndex(value: string) {
  return value === "delivered"
    ? 4
    : ["shipping", "shipped"].includes(value)
      ? 3
      : value === "processing" || value === "preparing"
        ? 2
        : 0;
}
function contextTitle(order: Order) {
  return order.fulfillment_status === "delivered"
    ? "✓ Pedido entregue"
    : order.fulfillment_status === "shipping" || order.fulfillment_status === "shipped"
      ? "🚚 Seu pedido está a caminho"
      : "📦 Pedido em preparo";
}
function contextText(order: Order) {
  return order.fulfillment_status === "delivered"
    ? "Seu pedido foi entregue."
    : order.fulfillment_status === "shipping" || order.fulfillment_status === "shipped"
      ? "Seu pedido está a caminho."
      : "Estamos preparando seu pedido para envio.";
}
