import { useState } from "react";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { Heart, Minus, Plus, ShieldCheck, ShoppingBag, Star, Truck } from "lucide-react";
import { toast } from "sonner";
import { MediaSlot } from "@/components/MediaSlot";
import { ProductCard } from "@/components/ProductCard";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { discountPercent, formatPrice, installment } from "@/lib/catalog";
import { getProductBySlug, getPublicCategories, getPublicProducts } from "@/lib/catalog-db";
import { useStore } from "@/lib/store";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/produto/$slug")({
  loader: async ({ params }) => {
    const [product, categories, products] = await Promise.all([
      getProductBySlug(params.slug),
      getPublicCategories(),
      getPublicProducts(),
    ]);
    if (!product) throw notFound();
    return {
      product,
      category: categories.find((item) => item.slug === product.category),
      related: products
        .filter((item) => item.category === product.category && item.slug !== product.slug)
        .slice(0, 4),
    };
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
      return {
        meta: [
          { title: "Produto não encontrado — Flor Leve" },
          { name: "robots", content: "noindex" },
        ],
      };
    }
    const title = `${loaderData.product.name} — Flor Leve`;
    return {
      meta: [
        { title },
        { name: "description", content: loaderData.product.shortDescription },
        { property: "og:title", content: title },
        { property: "og:description", content: loaderData.product.shortDescription },
        { property: "og:type", content: "product" },
      ],
    };
  },
  notFoundComponent: ProductNotFound,
  component: ProductPage,
});

function ProductNotFound() {
  return (
    <div className="container-page py-24 text-center">
      <h1 className="text-3xl">Produto não encontrado</h1>
      <p className="mt-2 text-sm text-muted-foreground">Este produto pode ter saído do catálogo.</p>
      <Button asChild className="mt-6">
        <Link to="/produtos">Ver todos os produtos</Link>
      </Button>
    </div>
  );
}

function ProductPage() {
  const { product, category, related } = Route.useLoaderData();
  const { addToCart, toggleFavorite, isFavorite } = useStore();
  const [qty, setQty] = useState(1);
  const [activeImage, setActiveImage] = useState(0);

  const discount = discountPercent(product.price, product.oldPrice);
  const favorite = isFavorite(product.slug);

  return (
    <div className="container-page py-10">
      <nav aria-label="Você está aqui" className="mb-6 text-xs text-muted-foreground">
        <Link to="/" className="hover:text-primary">
          Início
        </Link>
        <span className="px-2">/</span>
        {category ? (
          <>
            <Link
              to="/categoria/$slug"
              params={{ slug: category.slug }}
              className="hover:text-primary"
            >
              {category.name}
            </Link>
            <span className="px-2">/</span>
          </>
        ) : null}
        <span className="text-foreground">{product.name}</span>
      </nav>

      <div className="grid gap-10 lg:grid-cols-2">
        {/* Gallery — all slots intentionally empty */}
        <div className="flex flex-col-reverse gap-4 sm:flex-row">
          <div className="flex gap-3 sm:flex-col">
            {Array.from({ length: product.galleryCount }).map((_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => setActiveImage(i)}
                aria-label={`Ver imagem ${i + 1} de ${product.galleryCount}`}
                aria-pressed={activeImage === i}
                className={cn(
                  "w-20 shrink-0 overflow-hidden rounded-lg border-2 transition-colors",
                  activeImage === i ? "border-primary" : "border-transparent",
                )}
              >
                <MediaSlot ratio={1} rounded="md" />
              </button>
            ))}
          </div>
          <div className="flex-1">
            <MediaSlot ratio={1} rounded="2xl" />
          </div>
        </div>

        {/* Info */}
        <div>
          <div className="flex flex-wrap items-center gap-2">
            {discount ? (
              <span className="rounded-full bg-primary px-2.5 py-1 text-xs font-semibold text-primary-foreground">
                -{discount}%
              </span>
            ) : null}
            {product.bestSeller ? (
              <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-semibold text-secondary-foreground">
                Mais vendido
              </span>
            ) : null}
          </div>

          <h1 className="mt-3 text-3xl sm:text-4xl">{product.name}</h1>

          <div className="mt-3 flex items-center gap-2 text-sm">
            <span className="flex" aria-hidden="true">
              {Array.from({ length: 5 }).map((_, i) => (
                <Star
                  key={i}
                  className={cn(
                    "size-4",
                    i < Math.round(product.rating) ? "fill-gold text-gold" : "text-border",
                  )}
                />
              ))}
            </span>
            <span className="text-muted-foreground">
              {product.rating.toFixed(1).replace(".", ",")} · {product.reviews} avaliações
            </span>
          </div>

          <p className="mt-4 text-sm text-muted-foreground">{product.shortDescription}</p>

          <div className="mt-6 space-y-1">
            {product.oldPrice ? (
              <p className="text-sm text-muted-foreground line-through">
                {formatPrice(product.oldPrice)}
              </p>
            ) : null}
            <p className="text-4xl font-semibold">{formatPrice(product.price)}</p>
            <p className="text-sm text-muted-foreground">{installment(product.price)}</p>
          </div>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <div className="flex items-center rounded-full border border-border">
              <button
                type="button"
                onClick={() => setQty((q) => Math.max(1, q - 1))}
                aria-label="Diminuir quantidade"
                className="grid size-10 place-items-center rounded-full transition-colors hover:bg-accent"
              >
                <Minus className="size-4" />
              </button>
              <span className="w-10 text-center text-sm font-medium">{qty}</span>
              <button
                type="button"
                onClick={() => setQty((q) => q + 1)}
                aria-label="Aumentar quantidade"
                className="grid size-10 place-items-center rounded-full transition-colors hover:bg-accent"
              >
                <Plus className="size-4" />
              </button>
            </div>

            <Button
              size="lg"
              className="flex-1 min-w-[12rem]"
              disabled={product.isAvailable === false}
              onClick={
                product.checkoutUrl
                  ? () => {
                      window.open(product.checkoutUrl as string, "_blank", "noopener,noreferrer");
                    }
                  : () => {
                      addToCart(product.slug, qty);
                      toast.success("Produto adicionado à sacola");
                    }
              }
            >
              <ShoppingBag className="size-4" />
              {product.isAvailable === false ? "Indisponível" : "Comprar"}
            </Button>

            <Button
              size="lg"
              variant="outline"
              aria-pressed={favorite}
              onClick={() => {
                toggleFavorite(product.slug);
                toast(favorite ? "Removido dos favoritos" : "Adicionado aos favoritos");
              }}
            >
              <Heart className={cn("size-4", favorite && "fill-primary text-primary")} />
              {favorite ? "Favoritado" : "Favoritar"}
            </Button>
          </div>

          <ul className="mt-6 grid gap-3 sm:grid-cols-2">
            <li className="flex items-center gap-2 text-xs text-muted-foreground">
              <Truck className="size-4" /> Frete grátis acima de R$ 199
            </li>
            <li className="flex items-center gap-2 text-xs text-muted-foreground">
              <ShieldCheck className="size-4" /> Troca fácil em até 7 dias
            </li>
          </ul>

          <Accordion type="single" collapsible defaultValue="descricao" className="mt-8">
            <AccordionItem value="descricao">
              <AccordionTrigger>Descrição</AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground">
                {product.description}
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="detalhes">
              <AccordionTrigger>Detalhes</AccordionTrigger>
              <AccordionContent>
                <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                  {product.details.map((d) => (
                    <li key={d}>{d}</li>
                  ))}
                </ul>
              </AccordionContent>
            </AccordionItem>
            <AccordionItem value="uso">
              <AccordionTrigger>Como usar</AccordionTrigger>
              <AccordionContent className="text-sm text-muted-foreground">
                {product.howToUse}
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      </div>

      {related.length ? (
        <section className="mt-20">
          <h2 className="mb-6 text-2xl">Você também pode gostar</h2>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {related.map((p) => (
              <ProductCard key={p.slug} product={p} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
