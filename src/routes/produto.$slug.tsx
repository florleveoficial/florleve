import { useEffect, useState } from "react";
import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { Heart, ShieldCheck, Star, Truck } from "lucide-react";
import { toast } from "sonner";
import { MediaSlot } from "@/components/MediaSlot";
import { ProductCard } from "@/components/ProductCard";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { discountPercent, formatPrice, installment } from "@/lib/catalog";
import {
  getProductBySlug,
  getPublicCategories,
  getPublicProducts,
  resolveProductImageUrl,
} from "@/lib/catalog-db";
import { sanitizeRichText } from "@/lib/rich-text";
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
    const descriptionHtml = await sanitizeRichText(
      product.description || product.shortDescription || "",
    );
    return {
      product,
      category: categories.find((item) => item.slug === product.category),
      related: products
        .filter((item) => item.category === product.category && item.slug !== product.slug)
        .slice(0, 4),
      descriptionHtml,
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
    const product = loaderData.product;
    const seoTitle = product.seoTitle?.trim();
    const seoDescription = product.seoDescription?.trim();
    const metaDescription = seoDescription || product.shortDescription;
    const title = `${seoTitle || product.name} — Flor Leve`;
    const canonical = `https://florleve.com.br/produto/${product.slug}`;
    return {
      links: [{ rel: "canonical", href: canonical }],
      meta: [
        { title },
        { name: "description", content: metaDescription },
        { property: "og:title", content: title },
        { property: "og:description", content: metaDescription },
        { property: "og:type", content: "product" },
        { property: "og:url", content: canonical },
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
  const { product, category, related, descriptionHtml } = Route.useLoaderData();
  const { addToCart, toggleFavorite, isFavorite } = useStore();
  const [activeImage, setActiveImage] = useState(0);
  const [displayedImage, setDisplayedImage] = useState<string | null>(null);

  const optionsData = product.variants?.options ?? [];
  const variantsData = product.variants?.variants ?? [];
  const hasVariants = !!product.hasVariants && optionsData.length > 0 && variantsData.length > 0;

  const preferredVariant = variantsData.find((v) => v.isActive && v.stock > 0) ?? variantsData[0];

  const [selectedValues, setSelectedValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    if (preferredVariant) {
      optionsData.forEach((option, index) => {
        initial[option.id] = preferredVariant.optionValues[index] ?? "";
      });
    }
    return initial;
  });

  const findVariant = (selection: Record<string, string>) =>
    variantsData.find((v) =>
      optionsData.every((option, index) => v.optionValues[index] === selection[option.id]),
    );

  const selectedVariant = hasVariants ? findVariant(selectedValues) : undefined;
  const allSelected = optionsData.every((option) => Boolean(selectedValues[option.id]));

  const displayPrice =
    selectedVariant?.price != null && selectedVariant.price > 0
      ? selectedVariant.price
      : product.price;
  const displayOldPrice =
    selectedVariant?.compareAtPrice != null && selectedVariant.compareAtPrice > 0
      ? selectedVariant.compareAtPrice
      : product.oldPrice != null && product.oldPrice > 0
        ? product.oldPrice
        : null;
  const displaySku = selectedVariant?.sku ?? product.sku ?? null;
  const unavailable = hasVariants
    ? allSelected &&
      (selectedVariant ? !selectedVariant.isActive || selectedVariant.stock <= 0 : true)
    : product.isAvailable === false;
  const totalStock = variantsData.filter((v) => v.isActive).reduce((sum, v) => sum + v.stock, 0);

  const discount = discountPercent(displayPrice, displayOldPrice ?? undefined);
  const favorite = isFavorite(product.slug);
  const soldLabel = (product.soldCount ?? 0) > 0 ? `${product.soldCount} vendidos` : null;
  const savings = displayOldPrice != null ? displayOldPrice - displayPrice : 0;

  const gallery = product.galleryImages?.length
    ? product.galleryImages
    : product.image
      ? [product.image]
      : [];
  const active = gallery.length ? Math.min(activeImage, gallery.length - 1) : 0;

  const rawVariantImage = selectedVariant?.imageUrl || null;
  const mainImage = displayedImage || gallery[active];

  useEffect(() => {
    const resolvedVariantImage = resolveProductImageUrl(rawVariantImage);
    setDisplayedImage(resolvedVariantImage || null);
    if (!resolvedVariantImage) return;
    const index = gallery.findIndex((image) => image === resolvedVariantImage);
    if (index >= 0 && index !== activeImage) setActiveImage(index);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rawVariantImage]);

  const installmentParts = installment(displayPrice).split(" de ");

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

      <div className="grid gap-8 lg:grid-cols-[minmax(0,1.2fr)_minmax(390px,0.8fr)]">
        {/* Galeria */}
        <div className="min-w-0">
          <div className="flex flex-col-reverse gap-4 sm:flex-row">
            <div className="scrollbar-hide flex items-center gap-3 overflow-x-auto py-1 sm:max-h-[600px] sm:flex-col sm:items-stretch sm:overflow-x-visible sm:overflow-y-auto">
              {gallery.map((image, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => {
                    setActiveImage(i);
                    setDisplayedImage(image);
                  }}
                  aria-label={`Ver imagem ${i + 1} de ${gallery.length}`}
                  aria-pressed={mainImage === image}
                  className={cn(
                    "w-20 shrink-0 overflow-hidden rounded-lg border-2 transition-colors",
                    mainImage === image ? "border-primary" : "border-transparent",
                  )}
                >
                  <MediaSlot
                    ratio={1}
                    rounded="md"
                    imageSrc={image}
                    fit="contain"
                    className="!bg-white"
                  />
                </button>
              ))}
            </div>
            <div className="flex-1">
              <MediaSlot
                ratio={1}
                rounded="2xl"
                imageSrc={mainImage}
                alt={product.name}
                fit="contain"
                loading="eager"
                fetchPriority="high"
                className="!bg-white"
              />
            </div>
          </div>
        </div>

        {/* Card de compra */}
        <aside className="relative min-w-0 self-start lg:sticky lg:top-24">
          <button
            type="button"
            onClick={() => {
              toggleFavorite(product.slug);
              toast(favorite ? "Removido dos favoritos" : "Adicionado aos favoritos");
            }}
            aria-pressed={favorite}
            aria-label={favorite ? "Remover dos favoritos" : "Favoritar produto"}
            className="absolute right-4 top-4 z-10 grid size-10 place-items-center rounded-full border border-[#E5E1E8] bg-white/95 shadow-sm transition-colors hover:border-[#7C3AED] hover:text-[#7C3AED]"
          >
            <Heart
              className={cn(
                "size-5 transition-colors",
                favorite ? "fill-[#7C3AED] text-[#7C3AED]" : "text-[#746C7C]",
              )}
            />
          </button>

          <div className="rounded-[1.375rem] border border-[#EAE4F2] bg-white p-5 shadow-[0_1px_3px_rgba(34,24,46,0.04)] sm:p-6">
            <p className="pr-12 text-[13px] font-medium text-[#8A8299]">
              {soldLabel ? `Novo | ${soldLabel}` : "Novo"}
            </p>

            <h1 className="mt-2 text-[21px] font-bold leading-snug text-[#1D1921] sm:text-2xl">
              {product.name}
            </h1>

            <p className="mt-2 text-[13px] text-[#6D7280]">
              {displaySku ? (
                <>
                  (Cód. Item {displaySku})<span className="mx-1.5 text-[#CFC6DD]">|</span>
                </>
              ) : null}
              {unavailable ? (
                <span className="font-medium text-red-500">Produto indisponível.</span>
              ) : (
                <span className="font-medium text-[#3483FA]">Disponível em estoque.</span>
              )}
            </p>
            {hasVariants ? (
              <p className="mt-1 text-xs text-[#8A8299]">
                Estoque total: {totalStock} disponíveis.
              </p>
            ) : null}

            <div className="mt-3 flex items-center gap-2">
              <span className="flex" aria-hidden="true">
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star
                    key={i}
                    className={cn(
                      "size-[17px]",
                      i < Math.round(product.rating) ? "fill-gold text-gold" : "text-[#E3DDF0]",
                    )}
                  />
                ))}
              </span>
              <span className="text-sm font-medium text-[#1D1921]">
                {product.rating.toFixed(1).replace(".", ",")}{" "}
                <span className="font-normal text-[#6D7280]">({product.reviews} avaliações)</span>
              </span>
            </div>

            <div className="mt-4 border-t border-[#F1ECF8] pt-4">
              <p className="text-[13px] text-[#7D728A]">Preço:</p>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5">
                {displayOldPrice != null ? (
                  <span className="text-[15px] text-[#9A93A6] line-through">
                    {formatPrice(displayOldPrice)}
                  </span>
                ) : null}
                <span className="text-[28px] font-bold leading-none text-[#1D1921] sm:text-[31px]">
                  {formatPrice(displayPrice)}
                </span>
                {discount ? (
                  <span className="rounded-[7px] border border-[#DAD3E6] bg-white px-2 py-1 text-[13px] font-bold text-[#1D1921]">
                    ↓ {discount}%
                  </span>
                ) : null}
              </div>
              <p className="mt-2 text-[15px] text-[#7D728A]">
                {installmentParts[0]} de{" "}
                <strong className="font-semibold text-[#1D1921]">
                  {installmentParts[1] ?? ""}
                </strong>
              </p>
              {savings > 0 ? (
                <span className="mt-3 inline-block rounded-[7px] bg-[#E83E8C] px-2 py-1 text-[12px] font-bold text-white">
                  {formatPrice(savings)} de desconto
                </span>
              ) : null}
            </div>

            {hasVariants ? (
              <div className="mt-6 space-y-4">
                {optionsData.map((option) => {
                  const optionIndex = optionsData.indexOf(option);
                  return (
                    <div key={option.id}>
                      <div className="mb-2 flex items-center justify-between">
                        <p className="text-[13px] font-medium text-[#7D728A]">{option.name}:</p>
                        <span className="text-[13px] font-semibold text-[#1D1921]">
                          {selectedValues[option.id] ? selectedValues[option.id] : "Selecione"}
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {option.values.map((value) => {
                          const selected = selectedValues[option.id] === value.value;
                          const valueImage = resolveProductImageUrl(
                            variantsData.find(
                              (v) => v.imageUrl && v.optionValues[optionIndex] === value.value,
                            )?.imageUrl,
                          );
                          const enabled = variantsData.some(
                            (v) =>
                              v.isActive &&
                              v.stock > 0 &&
                              v.optionValues[optionIndex] === value.value &&
                              optionsData.every((otherOption, oi) =>
                                oi === optionIndex
                                  ? true
                                  : selectedValues[otherOption.id]
                                    ? v.optionValues[oi] === selectedValues[otherOption.id]
                                    : true,
                              ),
                          );
                          return (
                            <button
                              key={value.id}
                              type="button"
                              disabled={!enabled}
                              onClick={() =>
                                setSelectedValues((current) => ({
                                  ...current,
                                  [option.id]: value.value,
                                }))
                              }
                              aria-pressed={selected}
                              className={cn(
                                "flex items-center gap-1.5 rounded-[9px] border px-3 py-2 text-[13px] font-medium transition-colors",
                                selected
                                  ? "border-[#7C3AED] bg-[#7C3AED]/5 text-[#7C3AED]"
                                  : enabled
                                    ? "border-[#DAD3E6] bg-white text-[#1D1921] hover:border-[#7C3AED]"
                                    : "cursor-not-allowed border-[#EEEAEF] bg-[#F7F5FA] text-[#B9B1C4] line-through",
                              )}
                            >
                              {valueImage ? (
                                <img
                                  src={valueImage}
                                  alt=""
                                  className="h-5 w-5 rounded-[5px] object-cover"
                                  loading="lazy"
                                  decoding="async"
                                />
                              ) : null}
                              {value.value}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}

            <div className="mt-7">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E3EDE7] bg-[#F7FAF8] p-3.5">
                <div className="flex items-center gap-3">
                  <Truck className="size-5 shrink-0 text-[#15803D]" />
                  <div>
                    <p className="text-[13px] font-medium text-[#5A6570]">Entrega via Correios ©</p>
                    <p className="text-[13px] font-semibold text-[#15803D]">para todo o Brasil</p>
                  </div>
                </div>
                <span className="shrink-0 text-[13px] font-semibold text-[#15803D]">
                  Frete Grátis
                </span>
              </div>
            </div>

            <div className="mt-4 space-y-2.5 rounded-lg border border-[#EFEAF6] p-3.5 text-[13px]">
              <p className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#16A34A]" />
                <span>
                  <span className="font-semibold text-[#15803D]">Devolução grátis.</span>{" "}
                  <span className="text-[#6D7280]">Até 7 dias a partir do recebimento.</span>
                </span>
              </p>
              <p className="flex items-start gap-2">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#16A34A]" />
                <span>
                  <span className="font-semibold text-[#15803D]">Compra Garantida.</span>{" "}
                  <span className="text-[#6D7280]">O seu dinheiro de volta.</span>
                </span>
              </p>
            </div>

            <button
              type="button"
              disabled={
                hasVariants ? (allSelected ? unavailable : true) : product.isAvailable === false
              }
              onClick={() => {
                if (hasVariants && selectedVariant) {
                  addToCart(product.slug, 1, {
                    id: selectedVariant.id,
                    title: selectedVariant.title,
                    sku: selectedVariant.sku,
                    price: selectedVariant.price,
                  });
                  toast.success("Produto adicionado à sacola");
                  return;
                }
                addToCart(product.slug, 1);
                toast.success("Produto adicionado à sacola");
              }}
              className="mt-5 flex h-[58px] w-full items-center justify-center rounded-lg bg-[#16A34A] text-lg font-bold text-white transition-colors duration-300 hover:bg-[#15803D] disabled:cursor-not-allowed disabled:bg-[#A3ACB5]"
            >
              {unavailable ? "Indisponível" : "Comprar agora"}
            </button>

            <div className="mt-5">
              <img
                src="/iconpagamento.svg"
                alt="Nós aceitamos AMEX, Boleto, Elo, Hipercard, Mastercard, Visa e Pix"
                width={690}
                height={92}
                loading="lazy"
                decoding="async"
                className="mx-auto w-full max-w-[352px]"
              />
            </div>
          </div>
        </aside>
      </div>

      {/* Descrição, detalhes e como usar */}
      <section className="mt-12 max-w-3xl">
        <h2 className="text-lg font-semibold text-[#1D1921]">Descrição</h2>
        <div className="mt-4 rounded-2xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.04)] sm:p-7">
          <div
            className="product-description"
            dangerouslySetInnerHTML={{ __html: descriptionHtml }}
          />
          {(product.descriptionImages ?? []).length ? (
            <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2">
              {(product.descriptionImages ?? []).map((image) => (
                <img
                  key={image}
                  src={image}
                  alt={`Imagem da descrição de ${product.name}`}
                  loading="lazy"
                  decoding="async"
                  className="w-full rounded-2xl border border-border object-cover"
                />
              ))}
            </div>
          ) : null}
        </div>

        <div className="mt-6">
          {product.details.length ? (
            <Accordion type="single" collapsible defaultValue="detalhes">
              <AccordionItem value="detalhes">
                <AccordionTrigger className="text-left">Detalhes</AccordionTrigger>
                <AccordionContent>
                  <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                    {product.details.map((detail) => (
                      <li key={detail}>{detail}</li>
                    ))}
                  </ul>
                </AccordionContent>
              </AccordionItem>
              {product.howToUse ? (
                <AccordionItem value="uso">
                  <AccordionTrigger className="text-left">Como usar</AccordionTrigger>
                  <AccordionContent className="text-sm text-muted-foreground">
                    {product.howToUse}
                  </AccordionContent>
                </AccordionItem>
              ) : null}
            </Accordion>
          ) : product.howToUse ? (
            <Accordion type="single" collapsible defaultValue="uso">
              <AccordionItem value="uso">
                <AccordionTrigger className="text-left">Como usar</AccordionTrigger>
                <AccordionContent className="text-sm text-muted-foreground">
                  {product.howToUse}
                </AccordionContent>
              </AccordionItem>
            </Accordion>
          ) : null}
        </div>
      </section>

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
