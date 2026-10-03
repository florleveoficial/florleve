import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, Link, notFound, redirect } from "@tanstack/react-router";
import useEmblaCarousel from "embla-carousel-react";
import {
  Barcode,
  ChevronDown,
  ChevronUp,
  CreditCard,
  ShoppingBag,
  ShieldCheck,
  Star,
} from "lucide-react";
import { toast } from "sonner";
import { ProductCard } from "@/components/ProductCard";
import { ProductReviewsSection } from "@/components/ProductReviewsSection";
import { ProductTitle } from "@florleve/shared/components/ProductTitle";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@florleve/shared/components/ui/accordion";
import { Button } from "@florleve/shared/components/ui/button";
import { formatPrice } from "@florleve/shared/lib/catalog";
import {
  getPixPrice,
  getPixSavings,
  getProductDiscountPercent,
  getTotalPixSavingsValue,
} from "@/lib/checkout";
import { resolveProductImageUrl } from "@florleve/shared/lib/catalog-db";
import {
  getProductReviewsPage,
  getProductReviewsSummary,
  REVIEWS_PER_PAGE,
} from "@/lib/product-reviews";
import { getCategories, getProductDetail, getRelated } from "@/lib/repositories";
import { supabase } from "@florleve/shared/integrations/supabase/client";
import { sanitizeRichText, scopeDescriptionStyles } from "@florleve/shared/lib/rich-text";
import { useStore } from "@florleve/shared/lib/store";
import { cn } from "@florleve/shared/lib/utils";
import {
  SITE_NAME,
  isRealHttpImageUrl,
  productCanonicalUrl,
  resolveProductMetaDescription,
  resolveProductSeoTitle,
  stripHtml,
} from "@/lib/seo";
import { breadcrumbJsonLd, productJsonLd } from "@/lib/seo-schema";

export const Route = createFileRoute("/produtos/$slug")({
  loader: async ({ params, context }) => {
    let redirectRow: { new_slug: string } | null = null;
    try {
      const { data, error } = await supabase
        .from("product_slug_redirects")
        .select("new_slug")
        .eq("old_slug", params.slug)
        .eq("active", true)
        .maybeSingle();

      if (error && error.code !== "42P01") {
        console.warn("[product-slug-redirect] lookup failed:", error.message);
      } else {
        redirectRow = data as { new_slug: string } | null;
      }
    } catch {
      redirectRow = null;
    }

    if (redirectRow?.new_slug && redirectRow.new_slug !== params.slug) {
      throw redirect({
        to: "/produtos/$slug",
        params: { slug: redirectRow.new_slug },
        statusCode: 308,
        replace: true,
      });
    }

    const [product, categories] = await Promise.all([
      getProductDetail(params.slug, context.categoryScope),
      getCategories(context.categoryScope),
    ]);
    if (!product) throw notFound();

    const [reviewsPage, reviewsSummary, related] = await Promise.all([
      getProductReviewsPage(product.id, 1, REVIEWS_PER_PAGE).catch(() => ({
        reviews: [],
        total: 0,
        totalPages: 0,
      })),
      getProductReviewsSummary(product.id).catch(() => ({
        total: 0,
        average: 0,
        distribution: [5, 4, 3, 2, 1].map((rating) => ({ rating, count: 0 })),
      })),
      getRelated(product.category, product.id, 8, context.categoryScope),
    ]);
    const descriptionHtml = scopeDescriptionStyles(
      await sanitizeRichText(product.description || product.shortDescription || ""),
    );
    return {
      product: {
        ...product,
        rating: reviewsSummary.average,
        reviews: reviewsSummary.total,
      },
      category: categories.find((item) => item.slug === product.category),
      related,
      descriptionHtml,
      reviewsPage,
      reviewsSummary,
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
    const { product, category, descriptionHtml, reviewsSummary } = loaderData;
    const canonical = productCanonicalUrl(product.slug);
    const title = resolveProductSeoTitle(product.name, product.seoTitle);
    const metaDescription = resolveProductMetaDescription(
      product.name,
      product.description || "",
      product.seoDescription,
      product.shortDescription,
    );
    const productImage =
      [product.image, ...(product.galleryImages ?? [])].find(isRealHttpImageUrl) ?? null;
    const availability = product.isAvailable === false ? "OutOfStock" : "InStock";
    const rating =
      reviewsSummary.total > 0 && reviewsSummary.average > 0
        ? { value: Number(reviewsSummary.average.toFixed(1)), count: reviewsSummary.total }
        : null;

    const productSchema = productJsonLd({
      product,
      canonicalUrl: canonical,
      description: stripHtml(descriptionHtml),
      offers: { price: product.price, availability, url: canonical },
      rating,
    });
    const breadcrumbSchema = breadcrumbJsonLd([
      { name: "Início", path: "/" },
      ...(category ? [{ name: category.name, path: `/categoria/${category.slug}` }] : []),
      { name: product.name, path: `/produtos/${product.slug}` },
    ]);

    return {
      links: [{ rel: "canonical", href: canonical }],
      meta: [
        { title },
        { name: "description", content: metaDescription },
        { name: "robots", content: "index, follow" },
        { property: "og:type", content: "product" },
        { property: "og:site_name", content: SITE_NAME },
        { property: "og:locale", content: "pt_BR" },
        { property: "og:title", content: title },
        { property: "og:description", content: metaDescription },
        { property: "og:url", content: canonical },
        ...(productImage ? [{ property: "og:image", content: productImage }] : []),
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: metaDescription },
        ...(productImage ? [{ name: "twitter:image", content: productImage }] : []),
      ],
      scripts: [
        { type: "application/ld+json", children: JSON.stringify(productSchema) },
        { type: "application/ld+json", children: JSON.stringify(breadcrumbSchema) },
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

const paymentBrands = [
  { name: "Mastercard", x: 362 },
  { name: "Visa", x: 450 },
  { name: "Elo", x: 186 },
  { name: "Hipercard", x: 274 },
  { name: "Amex", x: 10 },
] as const;

function ProductPage() {
  const { product, category, related, descriptionHtml, reviewsPage, reviewsSummary } =
    Route.useLoaderData();
  const navigate = Route.useNavigate();
  const { addToCart } = useStore();
  const [activeImage, setActiveImage] = useState(0);
  const [displayedImage, setDisplayedImage] = useState<string | null>(null);
  const [mainCarouselRef, mainCarouselApi] = useEmblaCarousel({
    loop: false,
    dragThreshold: 50,
  });
  const [paymentDetailsOpen, setPaymentDetailsOpen] = useState(false);
  const [showStickyBuy, setShowStickyBuy] = useState(false);
  const buyButtonRef = useRef<HTMLButtonElement>(null);

  const optionsData = product.variants?.options ?? [];
  const variantsData = product.variants?.variants ?? [];
  const hasVariants = !!product.hasVariants && optionsData.length > 0 && variantsData.length > 0;
  const productReviewCount = reviewsSummary.total;
  const productReviewAverage = reviewsSummary.average;

  const [selectedValues, setSelectedValues] = useState<Record<string, string>>({});
  const [selectionProductSlug, setSelectionProductSlug] = useState(product.slug);

  useEffect(() => {
    setSelectionProductSlug(product.slug);
    setSelectedValues({});
  }, [product.slug]);

  const currentSelectedValues = selectionProductSlug === product.slug ? selectedValues : {};

  const findVariant = (selection: Record<string, string>) =>
    variantsData.find((v) =>
      optionsData.every((option, index) => v.optionValues[index] === selection[option.id]),
    );

  const allSelected =
    hasVariants && optionsData.every((option) => Boolean(currentSelectedValues[option.id]));
  const selectedVariant = allSelected ? findVariant(currentSelectedValues) : undefined;
  const [quantity, setQuantity] = useState(1);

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
  const stockLimit = hasVariants ? (selectedVariant?.stock ?? 0) : Number.POSITIVE_INFINITY;

  useEffect(() => {
    setQuantity((current) => Math.min(Math.max(current, 1), Math.max(stockLimit, 1)));
  }, [stockLimit]);

  const productDiscountPercent = getProductDiscountPercent(displayOldPrice ?? 0, displayPrice);
  const soldLabel = (product.soldCount ?? 0) > 0 ? `${product.soldCount} vendidos` : null;
  const installmentValue = displayPrice / 12;
  const pixPrice = getPixPrice(displayPrice);
  const pixSavings = getPixSavings(displayPrice, pixPrice);
  const totalPixSavings = getTotalPixSavingsValue(displayOldPrice ?? 0, displayPrice);
  const installments = Array.from({ length: 12 }, (_, index) => {
    const number = index + 1;
    return { number, value: displayPrice / number };
  });
  const firstInstallments = installments.slice(0, 6);
  const secondInstallments = installments.slice(6, 12);

  const baseGallery = useMemo(
    () =>
      product.galleryImages?.length ? product.galleryImages : product.image ? [product.image] : [],
    [product.galleryImages, product.image],
  );
  const variantImage = resolveProductImageUrl(selectedVariant?.imageUrl);
  const gallery = useMemo(
    () =>
      variantImage && !baseGallery.includes(variantImage)
        ? [variantImage, ...baseGallery]
        : baseGallery,
    [baseGallery, variantImage],
  );
  const active = gallery.length ? Math.min(activeImage, gallery.length - 1) : 0;

  const mainImage = displayedImage || gallery[active] || baseGallery[0];

  useEffect(() => {
    if (!mainCarouselApi) return;

    const syncActiveImage = () => {
      const index = mainCarouselApi.selectedScrollSnap();
      setActiveImage(index);
      setDisplayedImage(gallery[index] ?? null);
    };

    syncActiveImage();
    mainCarouselApi.on("select", syncActiveImage);
    mainCarouselApi.on("reInit", syncActiveImage);

    return () => {
      mainCarouselApi.off("select", syncActiveImage);
      mainCarouselApi.off("reInit", syncActiveImage);
    };
  }, [gallery, mainCarouselApi]);

  useEffect(() => {
    if (!variantImage) {
      setDisplayedImage(null);
      setActiveImage(0);
      mainCarouselApi?.scrollTo(0, true);
      return;
    }
    setDisplayedImage(variantImage);
    const index = gallery.findIndex((image) => image === variantImage);
    if (index >= 0) {
      setActiveImage(index);
      mainCarouselApi?.scrollTo(index, true);
    }
  }, [gallery, mainCarouselApi, variantImage]);

  useEffect(() => {
    const button = buyButtonRef.current;
    if (!button) return;

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry) return;
      setShowStickyBuy(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    observer.observe(button);
    return () => observer.disconnect();
  }, []);

  const buyButtonDisabled = hasVariants
    ? allSelected && unavailable
    : product.isAvailable === false;

  function handleBuyNow() {
    if (hasVariants) {
      if (!allSelected) {
        const missingOptions = optionsData
          .filter((option) => !currentSelectedValues[option.id])
          .map((option) => option.name);
        toast.error(
          missingOptions.length > 1
            ? `Selecione ${missingOptions.join(" e ")} antes de continuar.`
            : "Selecione uma opção antes de continuar.",
        );
        return;
      }

      if (!selectedVariant) {
        toast.error("A combinação selecionada não está disponível.");
        return;
      }

      addToCart(product.slug, quantity, {
        id: selectedVariant.id,
        title: selectedVariant.title,
        sku: selectedVariant.sku,
        price: selectedVariant.price,
      });
      toast.success("Produto adicionado à sacola");
      void navigate({ to: "/carrinho" });
      return;
    }
    addToCart(product.slug, quantity);
    toast.success("Produto adicionado à sacola");
    void navigate({ to: "/carrinho" });
  }

  const breadcrumbCategory = category;

  return (
    <>
      <div
        className={cn(
          "product-page container-page min-w-0 max-w-full overflow-x-hidden py-4 lg:mx-auto lg:w-[calc(100%-48px)] lg:max-w-[1400px] lg:overflow-x-clip lg:px-6 lg:py-8",
          showStickyBuy && "pb-24 lg:pb-10",
        )}
      >
        <nav
          aria-label="Você está aqui"
          className="mb-3 flex min-w-0 items-center gap-1.5 text-xs text-[#8A8299] lg:mb-6 lg:text-sm"
        >
          <Link to="/" className="shrink-0 hover:text-primary">
            Início
          </Link>
          {breadcrumbCategory ? (
            <>
              <span className="shrink-0" aria-hidden="true">
                /
              </span>
              <Link
                to="/categoria/$slug"
                params={{ slug: breadcrumbCategory.slug }}
                className="truncate hover:text-primary"
              >
                {breadcrumbCategory.name}
              </Link>
            </>
          ) : null}
          <span className="shrink-0" aria-hidden="true">
            /
          </span>
          <span className="truncate text-foreground">{product.name}</span>
        </nav>

        <div className="grid w-full min-w-0 max-w-full grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1.6fr)_minmax(380px,0.9fr)] lg:gap-10">
          {/* Galeria */}
          <div className="min-w-0">
            <div className="flex min-w-0 flex-col gap-2 lg:flex-row-reverse lg:gap-3">
              <div className="w-full min-w-0 max-w-full overflow-hidden rounded-none border-0 bg-white touch-pan-y lg:min-w-0 lg:flex-1 lg:rounded-2xl lg:border lg:border-[#EFEAF6]">
                {gallery.length ? (
                  <div ref={mainCarouselRef} className="overflow-hidden lg:max-h-[680px]">
                    <div className="flex">
                      {gallery.map((image, i) => (
                        <div key={`${image}-${i}`} className="min-w-0 shrink-0 grow-0 basis-full">
                          <img
                            src={image}
                            alt={i === active ? `${product.name} ${SITE_NAME}` : ""}
                            loading={i === 0 ? "eager" : "lazy"}
                            decoding="async"
                            fetchPriority={i === 0 ? "high" : "auto"}
                            className="block h-auto w-full object-contain lg:mx-auto lg:h-[640px] lg:max-h-[680px] lg:w-auto lg:max-w-[90%]"
                          />
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="grid min-h-48 place-items-center text-sm text-[#8A8299]">
                    Imagem indisponível
                  </div>
                )}
              </div>

              <div className="scrollbar-hide flex min-w-0 items-center gap-2 overflow-x-auto py-1 lg:max-h-[680px] lg:w-[76px] lg:shrink-0 lg:flex-col lg:items-stretch lg:gap-2.5 lg:overflow-x-hidden lg:overflow-y-auto lg:py-0">
                {gallery.map((image, i) => (
                  <button
                    key={i}
                    type="button"
                    onClick={() => {
                      setActiveImage(i);
                      setDisplayedImage(image);
                      mainCarouselApi?.scrollTo(i, true);
                    }}
                    aria-label={`Ver imagem ${i + 1} de ${gallery.length}`}
                    aria-pressed={mainImage === image}
                    className={cn(
                      "size-14 shrink-0 overflow-hidden rounded-md border bg-white p-0 transition-colors hover:border-[#C4B5FD] sm:size-16 lg:size-[68px] lg:rounded-lg",
                      mainImage === image ? "border-2 border-[#7C3AED]" : "border-[#EAE4F2]",
                    )}
                  >
                    <img
                      src={image}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      className="block h-full w-full object-contain"
                    />
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Card de compra */}
          <aside className="relative min-w-0 max-w-full self-start lg:col-start-2 lg:row-span-2 lg:sticky lg:top-5">
            <div className="w-full rounded-[24px] border border-[#E9E1F1] bg-white p-5 shadow-[0_8px_24px_rgba(40,35,46,0.06)] sm:p-6 lg:p-5">
              <p className="text-[13px] font-medium text-[#8A8299]">
                {soldLabel ? `Novo | ${soldLabel}` : "Novo"}
              </p>

              <h1 className="mt-2 font-sans text-[22px] font-bold leading-[1.2] tracking-[-0.02em] text-[#1D1921] sm:text-3xl lg:text-[30px]">
                <ProductTitle title={product.name} />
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

              <div
                className="mt-3 flex cursor-pointer items-center gap-2"
                role="button"
                tabIndex={0}
                onClick={() =>
                  document.getElementById("avaliacoes-produto")?.scrollIntoView({
                    behavior: "smooth",
                    block: "start",
                  })
                }
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    document.getElementById("avaliacoes-produto")?.scrollIntoView({
                      behavior: "smooth",
                      block: "start",
                    });
                  }
                }}
              >
                <span className="flex" aria-hidden="true">
                  {Array.from({ length: 5 }).map((_, i) => (
                    <Star
                      key={i}
                      className={cn(
                        "size-6",
                        i < Math.round(productReviewAverage)
                          ? "fill-rating-gold text-rating-gold"
                          : "text-[#E5E0EB]",
                      )}
                    />
                  ))}
                </span>
                <span className="text-sm font-medium">
                  <span className="font-bold text-[#F2B21B]">
                    {product.rating.toFixed(1).replace(".", ",")}
                  </span>
                  <span className="font-semibold text-[#1D1921]">/5</span>{" "}
                  <span className="font-normal text-[#6D7280]">
                    ({productReviewCount} avaliações)
                  </span>
                </span>
              </div>

              <div className="mt-4 border-t border-[#F1ECF8] pt-4 lg:mt-3 lg:pt-3">
                {displayOldPrice != null ? (
                  <p className="text-[15px] font-normal leading-tight text-[#9A93A6] line-through">
                    {formatPrice(displayOldPrice)}
                  </p>
                ) : null}
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span className="text-[30px] font-semibold leading-none text-[#1D1921] sm:text-[32px]">
                    {formatPrice(displayPrice)}
                  </span>
                  {productDiscountPercent ? (
                    <span className="rounded-[5px] bg-[#7C3AED] px-1.5 py-1 text-[11px] font-bold leading-none text-white sm:text-xs">
                      {productDiscountPercent}% OFF
                    </span>
                  ) : null}
                </div>
                <p className="mt-1.5 text-[14px] text-[#7D728A] sm:text-[15px]">
                  ou até 12x de{" "}
                  <strong className="font-semibold text-[#1D1921]">
                    {formatPrice(installmentValue)}
                  </strong>
                </p>
              </div>

              <div className="mt-4 lg:mt-3">
                <button
                  type="button"
                  onClick={() => setPaymentDetailsOpen((open) => !open)}
                  aria-expanded={paymentDetailsOpen}
                  aria-controls="payment-details"
                  aria-label="Mais formas de pagamento"
                  className="inline-flex items-center gap-2 rounded-lg border border-[#E9E1F1] bg-white px-3 py-2 text-[13px] font-medium text-[#5F27B5] underline-offset-2 shadow-[0_2px_8px_rgba(95,39,181,0.08)] transition-colors hover:border-[#D8C8EA] hover:bg-[#FBF9FE] hover:underline"
                >
                  <CreditCard className="size-4" aria-hidden="true" />
                  <span>mais formas de pagamento</span>
                  {paymentDetailsOpen ? (
                    <ChevronUp className="size-4" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="size-4" aria-hidden="true" />
                  )}
                </button>

                {paymentDetailsOpen ? (
                  <div
                    id="payment-details"
                    className="mt-3 min-w-0 overflow-hidden rounded-xl border border-[#E9E1F1] bg-white p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F1ECF8] pb-3">
                      <div
                        className="flex flex-wrap items-center gap-1.5"
                        aria-label="Bandeiras aceitas"
                      >
                        {paymentBrands.map((brand) => (
                          <span
                            key={brand.name}
                            aria-label={brand.name}
                            className="inline-flex h-7 w-10 rounded-md border border-[#E9E1F1] bg-white bg-no-repeat lg:h-9 lg:w-14"
                            style={{
                              backgroundImage: "url('/iconpagamento.svg')",
                              backgroundPosition: `-${brand.x * 0.5}px -15px`,
                              backgroundSize: "345px 46px",
                            }}
                          />
                        ))}
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#5F27B5]">
                        Parcelas <ChevronDown className="size-3.5" aria-hidden="true" />
                      </span>
                    </div>
                    <div className="grid grid-cols-1 gap-x-8 gap-y-1.5 pt-3 text-xs text-[#6D7280] min-[400px]:grid-cols-2">
                      {[firstInstallments, secondInstallments].map((column, columnIndex) => (
                        <div key={columnIndex} className="space-y-1.5">
                          {column.map(({ number, value }) => (
                            <span
                              key={number}
                              className="flex min-w-0 items-baseline justify-start gap-1 whitespace-nowrap text-[11px] sm:text-xs"
                            >
                              <span>{number}x de</span>
                              <span className="font-medium text-[#28232E]">
                                {formatPrice(value)}
                                {number === 1 ? " sem juros" : ""}
                              </span>
                            </span>
                          ))}
                        </div>
                      ))}
                    </div>
                    <div className="mt-3 flex min-w-0 items-center justify-between gap-3 border-t border-[#F1ECF8] pt-3 text-xs text-[#6D7280]">
                      <span className="inline-flex min-w-0 items-center gap-1.5">
                        <Barcode className="size-4 shrink-0 text-[#7C3AED]" aria-hidden="true" />
                        Boleto
                      </span>
                      <span className="shrink-0 font-medium text-[#28232E]">
                        {formatPrice(displayPrice)}
                      </span>
                    </div>
                  </div>
                ) : null}
              </div>

              <div className="mt-4 min-w-0 rounded-md border border-[#E9E1F1] bg-[#F7F1FF] p-2.5 lg:mt-3 lg:p-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <img src="/iconis-pix.png" alt="Pix" className="size-8 shrink-0 object-contain" />
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                      <strong className="text-base text-[#28232E] sm:text-[17px]">
                        {formatPrice(pixPrice)} no pix
                      </strong>
                      <span className="whitespace-nowrap rounded-full bg-[#7C3AED] px-1.5 py-0.5 text-[9px] font-bold uppercase leading-none text-white">
                        5% de desconto
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-[#6D7280] sm:text-[13px]">
                      Pague com pix e economize {formatPrice(pixSavings)}
                    </p>
                  </div>
                </div>
              </div>

              <span className="mt-2 inline-flex w-fit max-w-full rounded-full bg-[#5F27B5] px-3.5 py-1.5 text-[11px] font-bold uppercase text-white sm:text-xs">
                ECONOMIA DE {formatPrice(totalPixSavings)}
              </span>

              {hasVariants ? (
                <div className="mt-6 space-y-4 lg:mt-4 lg:space-y-3">
                  {optionsData.map((option) => {
                    const optionIndex = optionsData.indexOf(option);
                    return (
                      <div key={option.id}>
                        <div className="mb-2 flex items-center justify-between">
                          <p className="text-[13px] font-medium text-[#7D728A]">{option.name}:</p>
                          <span className="text-[13px] font-semibold text-[#1D1921]">
                            {currentSelectedValues[option.id]
                              ? currentSelectedValues[option.id]
                              : "Selecione"}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {option.values.map((value) => {
                            const selected = currentSelectedValues[option.id] === value.value;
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
                                    : currentSelectedValues[otherOption.id]
                                      ? v.optionValues[oi] === currentSelectedValues[otherOption.id]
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

              <div className="mt-7 lg:mt-4">
                <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E3EDE7] bg-[#F7FAF8] p-3.5 lg:p-2.5">
                  <div className="flex min-w-0 items-center gap-3">
                    <img
                      src="/cerreios.png"
                      alt="Correios"
                      className="size-8 shrink-0 object-contain"
                    />
                    <div className="min-w-0">
                      <p className="text-[13px] font-medium text-[#5A6570]">
                        Entrega via Correios ©
                      </p>
                      <p className="text-[13px] font-semibold text-[#15803D]">para todo o Brasil</p>
                    </div>
                  </div>
                  <span className="shrink-0 text-[13px] font-semibold text-[#15803D]">
                    Frete Grátis
                  </span>
                </div>
              </div>

              <div className="mt-4 space-y-2.5 rounded-lg border border-[#EFEAF6] p-3.5 text-[13px] lg:mt-3 lg:space-y-2 lg:p-2.5">
                <p className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#16A34A]" />
                  <span className="min-w-0">
                    <span className="font-semibold text-[#15803D]">Devolução grátis.</span>{" "}
                    <span className="text-[#6D7280]">Até 7 dias a partir do recebimento.</span>
                  </span>
                </p>
                <p className="flex items-start gap-2">
                  <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#16A34A]" />
                  <span className="min-w-0">
                    <span className="font-semibold text-[#15803D]">Compra Garantida.</span>{" "}
                    <span className="text-[#6D7280]">O seu dinheiro de volta.</span>
                  </span>
                </p>
              </div>

              <div className="mt-5 grid min-w-0 grid-cols-[104px_minmax(0,1fr)] items-end gap-1.5 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-3 lg:mt-4">
                <div className="min-w-0">
                  <span className="mb-1.5 hidden text-[13px] font-medium text-[#5A6570] sm:block">
                    Quantidade:
                  </span>
                  <div className="flex h-12 w-[104px] items-center justify-center gap-0 overflow-hidden rounded-lg border border-[#E9E1F1] bg-[#FBF9FE] px-1">
                    <button
                      type="button"
                      aria-label="Diminuir quantidade"
                      disabled={quantity <= 1}
                      onClick={() => setQuantity((current) => Math.max(1, current - 1))}
                      className="grid size-8 shrink-0 place-items-center rounded-md text-xl leading-none text-[#5F27B5] transition-colors hover:bg-[#F0E8FA] disabled:cursor-not-allowed disabled:text-[#C7C1CC] sm:size-10"
                    >
                      −
                    </button>
                    <span className="grid w-7 place-items-center text-lg font-semibold text-[#28232E] sm:w-8">
                      {quantity}
                    </span>
                    <button
                      type="button"
                      aria-label="Aumentar quantidade"
                      disabled={quantity >= stockLimit}
                      onClick={() => setQuantity((current) => Math.min(stockLimit, current + 1))}
                      className="grid size-8 shrink-0 place-items-center rounded-md text-xl leading-none text-[#5F27B5] transition-colors hover:bg-[#F0E8FA] disabled:cursor-not-allowed disabled:text-[#C7C1CC] sm:size-10"
                    >
                      +
                    </button>
                  </div>
                </div>

                <button
                  type="button"
                  ref={buyButtonRef}
                  disabled={buyButtonDisabled}
                  onClick={handleBuyNow}
                  className="group col-span-1 flex h-[48px] min-w-0 w-full items-center justify-center gap-1 overflow-hidden rounded-[7px] bg-[#20C463] px-1.5 text-sm font-bold uppercase leading-tight text-white transition duration-200 hover:-translate-y-px hover:bg-[#18A653] active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-[#A3ACB5] disabled:shadow-none sm:col-span-1 sm:h-[48px] sm:gap-2 sm:rounded-[7px] sm:px-5 sm:text-base sm:flex-1"
                >
                  <ShoppingBag className="size-[18px] group-hover:-translate-y-px" />
                  {unavailable ? "Indisponível" : "Comprar agora"}
                </button>
              </div>

              <div className="mt-5 lg:mt-3">
                <img
                  src="/iconpagamento.svg"
                  alt="Nós aceitamos AMEX, Boleto, Elo, Hipercard, Mastercard, Visa e Pix"
                  width={690}
                  height={92}
                  loading="lazy"
                  decoding="async"
                  className="mx-auto w-full max-w-[352px] lg:max-w-[300px]"
                />
              </div>
            </div>
          </aside>
          {showStickyBuy ? (
            <div className="fixed inset-x-0 bottom-0 z-40 box-border w-full max-w-full border-t border-[#E9E1F1] bg-white/95 px-1 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(34,24,46,0.08)] backdrop-blur-sm lg:hidden">
              <button
                type="button"
                disabled={buyButtonDisabled}
                onClick={handleBuyNow}
                className="group flex h-[48px] w-full items-center justify-center gap-1.5 rounded-[7px] bg-[#20C463] px-2 text-base font-bold uppercase text-white transition duration-200 hover:bg-[#18A653] active:scale-[0.98] disabled:cursor-not-allowed disabled:bg-[#A3ACB5] disabled:shadow-none"
              >
                <ShoppingBag className="size-[18px] group-hover:-translate-y-px" />
                {unavailable ? "Indisponível" : "Comprar agora"}
              </button>
            </div>
          ) : null}

          {/* Descrição, detalhes e como usar */}
          <section className="mt-12 w-full max-w-none text-left lg:mt-8">
            <h2 className="text-lg font-semibold text-[#1D1921] lg:text-[26px]">Descrição</h2>
            <div className="mt-4 w-full min-w-0 rounded-2xl border border-[#E9E1F1] bg-white p-4 shadow-[0_10px_24px_rgba(34,24,46,0.04)] sm:p-6 lg:rounded-3xl lg:p-8">
              <div
                className="product-description text-left"
                dangerouslySetInnerHTML={{ __html: descriptionHtml }}
              />
              {(product.descriptionImages ?? []).length ? (
                <div className="mt-5 grid w-full grid-cols-1 gap-4">
                  {(product.descriptionImages ?? []).map((image) => (
                    <img
                      key={image}
                      src={image}
                      alt={`Imagem da descrição de ${product.name}`}
                      loading="lazy"
                      decoding="async"
                      className="h-auto w-full rounded-2xl border border-border object-contain lg:mx-auto lg:max-w-[820px]"
                    />
                  ))}
                </div>
              ) : null}
              <div className="product-description-global-footer">
                <img src="/Publicidade.png" alt="Flor Leve" loading="lazy" decoding="async" />
              </div>
            </div>

            <ProductReviewsSection
              productId={product.id}
              initialPage={reviewsPage}
              summary={reviewsSummary}
            />

            {related.length ? (
              <section
                className="recommended-products mt-8 min-w-0 max-w-3xl"
                aria-labelledby="related-products-title"
              >
                <h2 id="related-products-title" className="mb-5 text-xl text-[#28232E] sm:text-2xl">
                  Você também pode gostar
                </h2>
                <div className="recommended-products-track scrollbar-hide flex min-w-0 snap-x snap-mandatory gap-3 overflow-x-auto overscroll-x-contain pb-2 touch-pan-x md:grid md:grid-cols-3 md:gap-4 md:overflow-visible md:pb-0 lg:grid-cols-3 xl:grid-cols-4">
                  {related.map((p) => (
                    <div
                      key={p.slug}
                      className="recommended-product-card min-w-0 basis-[90%] shrink-0 snap-start md:w-full md:basis-auto md:max-w-none"
                    >
                      <ProductCard product={p} recommended />
                    </div>
                  ))}
                </div>
              </section>
            ) : null}

            <div className="mt-6">
              {product.details.length ? (
                <Accordion type="single" collapsible defaultValue="detalhes">
                  <AccordionItem value="detalhes">
                    <AccordionTrigger data-no-motion className="text-left">
                      Detalhes
                    </AccordionTrigger>
                    <AccordionContent data-no-motion>
                      <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                        {product.details.map((detail) => (
                          <li key={detail}>{detail}</li>
                        ))}
                      </ul>
                    </AccordionContent>
                  </AccordionItem>
                  {product.howToUse ? (
                    <AccordionItem value="uso">
                      <AccordionTrigger data-no-motion className="text-left">
                        Como usar
                      </AccordionTrigger>
                      <AccordionContent data-no-motion className="text-sm text-muted-foreground">
                        {product.howToUse}
                      </AccordionContent>
                    </AccordionItem>
                  ) : null}
                </Accordion>
              ) : product.howToUse ? (
                <Accordion type="single" collapsible defaultValue="uso">
                  <AccordionItem value="uso">
                    <AccordionTrigger data-no-motion className="text-left">
                      Como usar
                    </AccordionTrigger>
                    <AccordionContent data-no-motion className="text-sm text-muted-foreground">
                      {product.howToUse}
                    </AccordionContent>
                  </AccordionItem>
                </Accordion>
              ) : null}
            </div>
          </section>
        </div>
      </div>
    </>
  );
}
