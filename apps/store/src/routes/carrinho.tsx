import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Minus, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { MediaSlot } from "@/components/MediaSlot";
import { ProductCard } from "@/components/ProductCard";
import { ProductTitle } from "@florleve/shared/components/ProductTitle";
import { Button } from "@florleve/shared/components/ui/button";
import { VariantColorLabel } from "@florleve/shared/components/VariantColorLabel";
import { formatPrice, installment, type Product } from "@florleve/shared/lib/catalog";
import {
  getProductsBySlugs,
  getRecommendedProducts,
  resolveVariantProductImage,
} from "@florleve/shared/lib/catalog-db";
import {
  FREE_SHIPPING_LABEL,
  getPixPrice,
  getShippingCost,
  getTotalPixSavingsValue,
  resolveVariant,
} from "@/lib/checkout";
import { useAuth } from "@florleve/shared/lib/auth";
import { useStore, type CartLine } from "@florleve/shared/lib/store";

export const Route = createFileRoute("/carrinho")({
  head: () => ({
    meta: [
      { title: "Sacola de compras — Flor Leve" },
      {
        name: "description",
        content: "Revise os produtos da sua sacola, ajuste quantidades e finalize o pedido.",
      },
      { property: "og:title", content: "Sacola de compras — Flor Leve" },
      { property: "og:description", content: "Revise os produtos da sua sacola na Flor Leve." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: CartPage,
});

type ResolvedItem = { product: Product; line: CartLine };

const RECOMMENDATIONS_LIMIT = 8;

function CartPage() {
  const { cart, hydrated, setQty, removeFromCart, clearCart } = useStore();
  const slugs = [...new Set(cart.map((line) => line.slug))].sort();
  const productsQuery = useQuery({
    queryKey: ["cart-products", slugs],
    queryFn: () => getProductsBySlugs(slugs),
    enabled: hydrated && slugs.length > 0,
  });
  const products = productsQuery.data ?? [];
  const loading = !hydrated || (slugs.length > 0 && productsQuery.isPending);
  const navigate = Route.useNavigate();
  const { user, loading: authLoading } = useAuth();

  const items: ResolvedItem[] = cart
    .map((line) => {
      const product = products.find((p) => p.slug === line.slug);
      return product ? { product, line } : null;
    })
    .filter((v): v is ResolvedItem => v !== null);

  const cartCategories = [...new Set(products.map((product) => product.category))].sort();
  const recommendationsQuery = useQuery({
    queryKey: ["cart-recommendations", slugs, cartCategories],
    queryFn: () => getRecommendedProducts(cartCategories, slugs, RECOMMENDATIONS_LIMIT),
    enabled: hydrated && slugs.length > 0 && products.length > 0,
    staleTime: 60_000,
  });
  const recommendations = recommendationsQuery.data ?? [];

  const itemPrice = (item: ResolvedItem) => item.line.variantPrice ?? item.product.price;
  const subtotal = items.reduce((sum, i) => sum + itemPrice(i) * i.line.qty, 0);
  const shipping = getShippingCost();
  const total = subtotal + shipping;
  const originalPrice = items.reduce((sum, item) => {
    const variant = resolveVariant(item.product, item.line);
    const price = itemPrice(item);
    const original = variant?.compareAtPrice ?? item.product.oldPrice;
    return sum + (original != null && original > price ? original : price) * item.line.qty;
  }, 0);
  const pixPrice = getPixPrice(total);
  const totalPixSavings = getTotalPixSavingsValue(originalPrice, total);

  function handleCheckout() {
    if (items.length === 0) {
      toast.error("Sua sacola está vazia.");
      return;
    }
    if (authLoading) return;
    if (!user) {
      navigate({ to: "/conta", search: { redirect: "/checkout" } });
      return;
    }
    navigate({ to: "/checkout" });
  }

  return (
    <div className="container-page min-w-0 overflow-x-clip py-10">
      <h1 className="text-4xl">Sua sacola</h1>

      {loading ? (
        <p role="status" className="mt-10 text-sm text-muted-foreground">Carregando sua sacola…</p>
      ) : productsQuery.isError || (cart.length > 0 && items.length === 0) ? (
        <p role="status" className="mt-10 text-sm text-muted-foreground">
          Não foi possível encontrar os produtos da sua sacola. Tente novamente ou confira o catálogo.
        </p>
      ) : items.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-border bg-card p-14 text-center">
          <p className="text-lg font-medium">Sua sacola está vazia</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Explore o catálogo e adicione seus favoritos.
          </p>
          <Button asChild className="mt-6">
            <Link to="/produtos">Começar a comprar</Link>
          </Button>
        </div>
      ) : (
        <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_22rem]">
          <ul className="space-y-4">
            {items.length < cart.length ? (
              <li role="status" className="text-sm text-muted-foreground">
                Alguns produtos da sua sacola não estão disponíveis.
              </li>
            ) : null}
            {items.map(({ product, line }) => {
              const variant = resolveVariant(product, line);
              return (
                <li
                  key={`${product.slug}-${line.variantId ?? "default"}`}
                  className="flex min-w-0 gap-4 rounded-2xl border border-border bg-card p-4 shadow-soft"
                >
                  <div className="w-24 shrink-0 sm:w-28">
                    <MediaSlot
                      ratio={1}
                      rounded="lg"
                      imageSrc={resolveVariantProductImage(product, variant) || undefined}
                      alt={product.name}
                      fit="contain"
                      className="!border-0 !bg-white !bg-none !shadow-none"
                    />
                  </div>

                  <div className="flex flex-1 flex-col">
                    <Link
                      to="/produtos/$slug"
                      params={{ slug: product.slug }}
                      className="text-sm font-medium hover:text-primary"
                    >
                      <ProductTitle title={product.name} />
                    </Link>
                    {line.variantTitle ? (
                      <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                        <VariantColorLabel
                          variant={resolveVariant(product, line)}
                          optionNames={product.variants?.options.map((option) => option.name) ?? []}
                        >
                          <span className="truncate">
                            {line.variantTitle}
                            {line.variantSku ? ` · ${line.variantSku}` : ""}
                          </span>
                        </VariantColorLabel>
                      </p>
                    ) : null}
                    <p className="mt-1 text-xs text-muted-foreground">
                      {installment(itemPrice({ product, line }))}
                    </p>
                    <p className="mt-1 text-xs font-medium text-muted-foreground">
                      ou {formatPrice(getPixPrice(itemPrice({ product, line })))} no Pix (5% OFF)
                    </p>

                    <div className="mt-auto flex flex-wrap items-center gap-3 pt-3">
                      <div className="flex items-center rounded-full border border-border">
                        <button
                          type="button"
                          aria-label="Diminuir quantidade"
                          onClick={() => setQty(product.slug, line.qty - 1, line.variantId)}
                          className="grid size-9 place-items-center rounded-full hover:bg-accent"
                        >
                          <Minus className="size-4" />
                        </button>
                        <span className="w-8 text-center text-sm">{line.qty}</span>
                        <button
                          type="button"
                          aria-label="Aumentar quantidade"
                          onClick={() => setQty(product.slug, line.qty + 1, line.variantId)}
                          className="grid size-9 place-items-center rounded-full hover:bg-accent"
                        >
                          <Plus className="size-4" />
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          removeFromCart(product.slug, line.variantId);
                          toast("Produto removido da sacola");
                        }}
                        className="flex items-center gap-1 text-xs text-muted-foreground transition-colors hover:text-destructive"
                      >
                        <Trash2 className="size-4" /> Remover
                      </button>

                      <p className="ml-auto text-base font-semibold">
                        {formatPrice(itemPrice({ product, line }) * line.qty)}
                      </p>
                    </div>
                  </div>
                </li>
              );
            })}
            <li>
              <button
                type="button"
                onClick={clearCart}
                className="text-xs text-muted-foreground underline-offset-4 hover:text-destructive hover:underline"
              >
                Esvaziar sacola
              </button>
            </li>
          </ul>

          <aside className="h-fit rounded-2xl border border-border bg-card p-6 shadow-soft lg:sticky lg:top-40">
            <h2 className="text-xl">Resumo</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Subtotal</dt>
                <dd>{formatPrice(subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Prazo de entrega</dt>
                <dd>5 a 15 dias</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-muted-foreground">Frete</dt>
                <dd className="font-semibold text-primary">
                  {shipping === 0 ? FREE_SHIPPING_LABEL : formatPrice(shipping)}
                </dd>
              </div>
              <div className="flex justify-between border-t border-border pt-3 text-base font-semibold">
                <dt>Total</dt>
                <dd>{formatPrice(total)}</dd>
              </div>
              <div className="flex justify-between text-sm text-primary">
                <dt>Pix</dt>
                <dd className="font-semibold">{formatPrice(pixPrice)}</dd>
              </div>
            </dl>
            <p className="mt-2 text-xs text-muted-foreground">{installment(total)}</p>
            <p className="mt-1 text-xs font-medium text-primary">
              Economia total no Pix: {formatPrice(totalPixSavings)}
            </p>

            <Button className="mt-6 w-full" size="lg" onClick={handleCheckout}>
              Finalizar compra
            </Button>
            {!user ? (
              <p className="mt-2 text-center text-xs text-muted-foreground">
                Para finalizar, você entra ou cria sua conta rapidinho — leva menos de 1 minuto.
              </p>
            ) : null}
            <Button asChild variant="outline" className="mt-3 w-full">
              <a
                href="https://wa.me/5561999128290?text=Ol%C3%A1!%20Quero%20finalizar%20minha%20compra%20na%20Flor%20Leve."
                target="_blank"
                rel="noopener noreferrer"
              >
                Finalizar pelo WhatsApp
              </a>
            </Button>
            <Button asChild variant="outline" className="mt-3 w-full">
              <Link to="/produtos">Continuar comprando</Link>
            </Button>
          </aside>
        </div>
      )}

      {items.length > 0 && recommendations.length > 0 ? (
        <section
          className="recommended-products mt-10 min-w-0"
          aria-labelledby="recommended-products-title"
        >
          <h2 id="recommended-products-title" className="mb-5 text-xl text-[#28232E] sm:text-2xl">
            Você também pode gostar
          </h2>
          <div className="recommended-products-track scrollbar-hide flex min-w-0 snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-2 touch-pan-x md:grid md:grid-cols-3 md:gap-4 md:overflow-visible md:pb-0 lg:grid-cols-3 xl:grid-cols-4">
            {recommendations.map((product) => (
              <div
                key={product.slug}
                className="recommended-product-card min-w-0 basis-[90%] shrink-0 snap-start md:w-full md:basis-auto md:max-w-none"
              >
                <ProductCard product={product} recommended />
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

