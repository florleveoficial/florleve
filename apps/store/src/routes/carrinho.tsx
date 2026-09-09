import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { MediaSlot } from "@/components/MediaSlot";
import { ProductTitle } from "@florleve/shared/components/ProductTitle";
import { Button } from "@florleve/shared/components/ui/button";
import { VariantColorLabel } from "@florleve/shared/components/VariantColorLabel";
import { formatPrice, installment, type Product } from "@florleve/shared/lib/catalog";
import { getProductsBySlugs, resolveVariantProductImage } from "@florleve/shared/lib/catalog-db";
import {
  FREE_SHIPPING_LABEL,
  getPixPrice,
  getProductDiscountPercent,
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

function CartPage() {
  const { cart, hydrated, setQty, removeFromCart, clearCart, addToCart } = useStore();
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
  const cartSlugs = new Set(cart.map((line) => line.slug));
  const cartCategories = new Set(items.map(({ product }) => product.category));
  const recommendations = products
    .filter((product) => product.isAvailable !== false && !cartSlugs.has(product.slug))
    .sort((a, b) => {
      const score = (product: Product) =>
        (cartCategories.has(product.category) ? 0 : product.bestSeller ? 1 : 2) * 1000000 -
        Math.min(product.soldCount ?? 0, 100000);
      return score(a) - score(b);
    })
    .slice(0, 6);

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
                      to="/produto/$slug"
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
            <Button asChild variant="outline" className="mt-3 w-full">
              <Link to="/produtos">Continuar comprando</Link>
            </Button>
          </aside>
        </div>
      )}

      <RecommendedProducts
        products={recommendations}
        onAdd={(product) => {
          if (product.hasVariants) {
            return;
          }
          addToCart(product.slug);
          toast.success("Produto adicionado à sacola");
        }}
      />
    </div>
  );
}

function RecommendedProducts({
  products,
  onAdd,
}: {
  products: Product[];
  onAdd: (product: Product) => void;
}) {
  if (products.length === 0) return null;

  return (
    <section className="mt-10 min-w-0" aria-labelledby="recommended-products-title">
      <h2 id="recommended-products-title" className="text-2xl font-semibold text-[#28232E]">
        Você também pode gostar
      </h2>
      <div className="mt-5 flex snap-x snap-mandatory gap-4 overflow-x-auto overscroll-x-contain pb-3 lg:grid lg:grid-cols-3 lg:overflow-visible xl:grid-cols-4">
        {products.map((product) => {
          const oldPrice =
            product.oldPrice != null && product.oldPrice > product.price ? product.oldPrice : null;
          const discount = getProductDiscountPercent(oldPrice ?? 0, product.price);
          const productLink = (
            <Link
              to="/produto/$slug"
              params={{ slug: product.slug }}
              aria-label={product.name}
              className="block"
            >
              <MediaSlot
                ratio={1}
                rounded="none"
                imageSrc={product.image ?? undefined}
                alt={product.name}
                fit="contain"
                className="!border-0 !bg-white !bg-none !shadow-none"
              />
            </Link>
          );

          return (
            <article
              key={product.slug}
              className="group flex w-[260px] min-w-[260px] snap-start flex-col overflow-hidden rounded-2xl border border-[#EDE9FE] bg-white shadow-[0_4px_18px_rgba(40,35,46,0.05)] lg:w-auto lg:min-w-0"
            >
              <div className="relative p-3">
                {productLink}
                {discount ? (
                  <span className="absolute left-5 top-5 z-20 rounded-full bg-[#7C3AED] px-2.5 py-1.5 text-xs font-bold leading-none text-white">
                    {discount}% OFF
                  </span>
                ) : null}
              </div>
              <div className="flex flex-1 flex-col p-4 pt-1">
                <Link
                  to="/produto/$slug"
                  params={{ slug: product.slug }}
                  className="line-clamp-2 min-h-10 text-sm font-semibold leading-snug text-[#28232E] hover:text-primary"
                >
                  <ProductTitle title={product.name} />
                </Link>
                <div className="mt-auto pt-3">
                  {oldPrice ? (
                    <p className="text-xs text-[#746C7C] line-through">{formatPrice(oldPrice)}</p>
                  ) : null}
                  <p className="text-lg font-bold text-[#28232E]">{formatPrice(product.price)}</p>
                  <p className="mt-0.5 text-xs font-medium text-muted-foreground">
                    ou {formatPrice(getPixPrice(product.price))} no Pix (5% OFF)
                  </p>
                  <p className="mt-0.5 text-xs text-[#746C7C]">{installment(product.price)}</p>
                </div>
                {product.hasVariants ? (
                  <Button
                    asChild
                    className="mt-4 w-full border-transparent bg-[#20C463] hover:bg-[#18A653]"
                  >
                    <Link to="/produto/$slug" params={{ slug: product.slug }}>
                      <ShoppingBag className="size-4" /> Comprar
                    </Link>
                  </Button>
                ) : (
                  <Button
                    type="button"
                    className="mt-4 w-full border-transparent bg-[#20C463] hover:bg-[#18A653]"
                    onClick={() => onAdd(product)}
                  >
                    <ShoppingBag className="size-4" /> Comprar
                  </Button>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
