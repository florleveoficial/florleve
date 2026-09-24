import { getScopedPublicCategories } from "@/lib/category-scope";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BoxIcon, ShieldCheck, Sparkles, Star, Truck } from "lucide-react";
import { CategoriesSection } from "@/components/CategoriesSection";
import { MediaSlot } from "@/components/MediaSlot";
import { ProductCard } from "@/components/ProductCard";
import { StoreReviewsSection } from "@/components/StoreReviewsSection";
import { Button } from "@florleve/shared/components/ui/button";
import { pageCanonicalUrl, SITE_URL_PRODUCTION } from "@/lib/seo";
import { organizationWebSiteJsonLd } from "@/lib/seo-schema";
import {
  getBestSellers,
  getFeaturedProducts,
  getNovelties,
  getOffers,
  getBestSellersRows,
  getFeaturedProductsRows,
  getNoveltiesRows,
  getOffersRows,
  getProductsByIds,
  getPublicProductsCount,
} from "@florleve/shared/lib/catalog-db";
import { getPublishedBanners } from "@florleve/shared/lib/banners-db";
import { getPublishedStoreReviews } from "@florleve/shared/lib/store-reviews-db";

export const Route = createFileRoute("/")({
  // Vitrine pública: reaproveita o loader por 5 min entre navegações
  // (menos egress; catálogo/página estática mudam pouco).
  staleTime: 5 * 60 * 1000,
  loader: async ({ context }) => {
    // Load product rows in parallel (no images yet), then fetch images once for unique ids.
    const [
      bestRows,
      categories,
      productsCount,
      featuredRows,
      banners,
      offersRows,
      storeReviews,
      noveltiesRows,
    ] = await Promise.all([
      getBestSellersRows(8),
      getScopedPublicCategories(context.categoryScope),
      getPublicProductsCount(),
      getFeaturedProductsRows(8),
      getPublishedBanners(1),
      getOffersRows(4),
      getPublishedStoreReviews(4),
      getNoveltiesRows(4),
    ]);

    // Collect all product ids from the four lists and deduplicate while preserving first occurrence order.
    const allIds = [
      ...bestRows.map((r) => r.id),
      ...featuredRows.map((r) => r.id),
      ...offersRows.map((r) => r.id),
      ...noveltiesRows.map((r) => r.id),
    ];

    const uniqueIds: string[] = [];
    const seen = new Set<string>();
    for (const id of allIds) {
      if (!seen.has(id)) {
        seen.add(id);
        uniqueIds.push(id);
      }
    }

    try {
      // One batch call to get products (including images) for the unique ids.
      const products = await getProductsByIds(uniqueIds);

      // Recompose lists preserving original order and duplicates in UI.
      const productsById = new Map(products.map((p) => [p.id, p]));

      const bestSellers = bestRows.map((r) => productsById.get(r.id) ?? (null as any));
      const featured = featuredRows.map((r) => productsById.get(r.id) ?? (null as any));
      const offers = offersRows.map((r) => productsById.get(r.id) ?? (null as any));
      const novelties = noveltiesRows.map((r) => productsById.get(r.id) ?? (null as any));
      return {
        bestSellers,
        categories,
        productsCount,
        featured,
        banners,
        offers,
        storeReviews,
        novelties,
      };
    } catch (error) {
      // If the global image query fails, fall back to the previous behavior (per-list with images).
      const [bestSellers, featured, offers, novelties] = await Promise.all([
        getBestSellers(8),
        getFeaturedProducts(8),
        getOffers(4),
        getNovelties(4),
      ]);

      return {
        bestSellers,
        categories,
        productsCount,
        featured,
        banners,
        offers,
        storeReviews,
        novelties,
      };
    }
  },
  head: () => ({
    links: [{ rel: "canonical", href: pageCanonicalUrl("/") }],
    meta: [
      { title: "Flor Leve — Cabelo, Beleza e Autocuidado" },
      {
        name: "description",
        content:
          "Loja Flor Leve: produtos de cabelo, beleza, autocuidado, acessórios e organização escolhidos com carinho. Parcele em até 6x sem juros.",
      },
      { name: "robots", content: "index, follow" },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Flor Leve" },
      { property: "og:locale", content: "pt_BR" },
      { property: "og:url", content: pageCanonicalUrl("/") },
      { property: "og:title", content: "Flor Leve — Cabelo, Beleza e Autocuidado" },
      {
        property: "og:description",
        content: "Produtos de cabelo, beleza e autocuidado escolhidos com carinho.",
      },
      { property: "og:image", content: `${SITE_URL_PRODUCTION}/florleve.png` },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Flor Leve — Cabelo, Beleza e Autocuidado" },
      {
        name: "twitter:description",
        content: "Produtos de cabelo, beleza e autocuidado escolhidos com carinho.",
      },
      { name: "twitter:image", content: `${SITE_URL_PRODUCTION}/florleve.png` },
    ],
    scripts: [
      {
        type: "application/ld+json",
        children: JSON.stringify(organizationWebSiteJsonLd()),
      },
    ],
  }),
  component: Home,
});

const perks = [
  { icon: Truck, title: "Envio com rastreio", text: "Acompanhe seu pedido até a entrega" },
  { icon: ShieldCheck, title: "Pagamento seguro ", text: "Seus dados protegidos em toda a compra" },
  { icon: Sparkles, title: "5% OFF no Pix ", text: "Economize pagando à vista" },
  { icon: BoxIcon, title: "Troca fácil e rápida", text: "Solicitação simples e sem complicação" },
];

function Home() {
  const {
    bestSellers,
    categories,
    productsCount,
    featured,
    banners,
    offers,
    storeReviews,
    novelties,
  } = Route.useLoaderData();
  const heroBanner = banners[0];
  const heroDesktopImage = heroBanner?.desktopImage || "/banner-01-home.png";
  const heroMobileImage = heroBanner?.mobileImage || heroDesktopImage;
  const heroPicture = (
    <picture>
      {heroMobileImage !== heroDesktopImage ? (
        <source media="(max-width: 767px)" srcSet={heroMobileImage} />
      ) : null}
      <img
        src={heroDesktopImage}
        alt={heroBanner?.title || "Flor Leve — beleza e autocuidado"}
        loading="eager"
        decoding="async"
        fetchPriority="high"
        width={heroBanner ? undefined : 1149}
        height={heroBanner ? undefined : 1369}
        className="block h-auto w-full object-cover"
      />
    </picture>
  );

  return (
    <div>
      <section className="bg-[radial-gradient(circle_at_top_left,rgba(167,139,250,0.18),transparent_30%),linear-gradient(180deg,#F8F3FF_0%,#FFFDFC_100%)]">
        <div className="container-page grid items-center gap-10 pt-14 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10 lg:pt-8 lg:pb-8">
          <div className="order-1 space-y-6 lg:order-none">
            <h1 className="max-w-xl text-4xl leading-[1.02] text-[#28232E] sm:text-5xl lg:text-[4rem]">
              Beleza que combina com você
            </h1>
            <p className="max-w-lg text-base leading-7 text-[#746C7C]">
              Produtos escolhidos para deixar sua rotina mais prática, bonita e leve — com fórmulas
              que cuidam de você e celebram a sua essência.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <Button asChild size="lg">
                <Link to="/produtos">Comprar agora</Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link to="/categoria/$slug" params={{ slug: "novidades" }}>
                  Ver novidades
                </Link>
              </Button>
            </div>

            <dl className="mt-10 grid grid-cols-[1fr_auto_1fr_auto_1fr] items-center">
              <div>
                <dt className="text-[0.6rem] uppercase tracking-[0.1em] text-[#6D28D9] sm:text-xs">
                  Clientes felizes
                </dt>
                <dd className="mt-2 text-2xl font-semibold leading-none text-[#28232E] sm:text-3xl">
                  12 mil+
                </dd>
              </div>

              <span className="mx-3 h-16 w-px bg-[#EDE9FE] sm:mx-5" />

              <div className="text-center">
                <Link
                  to="/avaliacoes"
                  search={{ page: 1 }}
                  className="block cursor-pointer rounded-md transition-opacity duration-200 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7C3AED]"
                >
                  <dt className="text-[0.6rem] uppercase tracking-[0.1em] text-[#6D28D9] sm:text-xs">
                    Avaliação média
                  </dt>
                  <dd className="mt-2">
                    <span className="block text-2xl font-semibold leading-none text-[#F2B21B] sm:text-3xl">
                      4,8
                    </span>
                    <span
                      className="relative mt-2 inline-flex text-[#E5E0EB]"
                      aria-label="4,8 de 5 estrelas"
                    >
                      <span className="flex" aria-hidden="true">
                        {Array.from({ length: 5 }, (_, index) => (
                          <Star key={index} className="size-5 sm:size-6" fill="currentColor" />
                        ))}
                      </span>
                      <span
                        className="absolute inset-y-0 left-0 flex w-[96%] overflow-hidden text-[#F2B21B]"
                        aria-hidden="true"
                      >
                        {Array.from({ length: 5 }, (_, index) => (
                          <Star
                            key={index}
                            className="size-5 shrink-0 sm:size-6"
                            fill="currentColor"
                          />
                        ))}
                      </span>
                    </span>
                    <span className="mt-2 block text-xs text-[#8A8299]">
                      <span className="font-bold text-[#F2B21B]">4,8</span> de 5
                    </span>
                  </dd>
                </Link>
              </div>

              <span className="mx-3 h-16 w-px bg-[#EDE9FE] sm:mx-5" />

              <div>
                <Link
                  to="/produtos"
                  className="block cursor-pointer rounded-md transition-opacity duration-200 hover:opacity-80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7C3AED]"
                >
                  <dt className="text-[0.6rem] uppercase tracking-[0.1em] text-[#6D28D9] sm:text-xs">
                    Produtos
                  </dt>
                  <dd className="mt-2 text-2xl font-semibold leading-none text-[#28232E] sm:text-3xl">
                    {productsCount}
                  </dd>
                </Link>
              </div>
            </dl>
          </div>

          <div className="order-3 relative ml-[calc(50%_-_50vw)] w-screen max-w-none overflow-hidden md:ml-0 md:w-full lg:order-none">
            {heroBanner?.link ? (
              <a
                href={heroBanner.link}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={heroBanner.title || "Banner da loja"}
              >
                {heroPicture}
              </a>
            ) : (
              heroPicture
            )}
          </div>
        </div>
      </section>

      <section className="border-y border-[#E5E1E8] bg-[#FFFDFC]">
        <ul className="container-page mx-auto grid w-full grid-cols-1 gap-5 px-4 py-9 sm:px-5 lg:grid-cols-4 lg:py-8">
          {perks.map((p) => (
            <li
              key={p.title}
              className="flex w-full items-center gap-4 rounded-2xl bg-[#F8F3FF]/60 p-4"
            >
              <span className="grid size-12 shrink-0 place-items-center rounded-full bg-[#EDE9FE] text-[#7C3AED]">
                <p.icon className="size-6" />
              </span>
              <span>
                <span className="block text-base font-semibold text-[#28232E]">{p.title}</span>
                <span className="block text-sm text-[#746C7C]">{p.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <CategoriesSection categories={categories} />

      <section className="bg-[#F8F3FF] py-10 sm:py-16">
        <div className="container-page">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow">Queridinhos</p>
              <h2 className="mt-2 text-3xl text-[#28232E] sm:text-4xl">Mais vendidos</h2>
            </div>
            <Link
              to="/categoria/$slug"
              params={{ slug: "mais-vendidos" }}
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              Ver todos <ArrowRight className="size-4" />
            </Link>
          </div>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {bestSellers.map((p) => (
              <ProductCard key={p.slug} product={p} />
            ))}
          </div>
        </div>
      </section>

      {/* Area de banner */}
      <section className="relative w-full overflow-hidden">
        <picture>
          {/* Mobile */}
          <source
            media="(max-width: 767px)"
            srcSet="/banner-moobile.png"
            width={1112}
            height={1415}
          />

          {/* Desktop */}
          <img
            src="/banner.jpg"
            alt="Flor Leve — beleza e autocuidado"
            width={2172}
            height={724}
            loading="lazy"
            decoding="async"
            className="block h-auto w-full"
          />
        </picture>
      </section>

      <section className="container-page py-16">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="eyebrow">Chegou agora</p>
            <h2 className="mt-2 text-3xl text-[#28232E] sm:text-4xl">Novidades</h2>
          </div>
          <Link
            to="/categoria/$slug"
            params={{ slug: "novidades" }}
            className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
          >
            Ver todos <ArrowRight className="size-4" />
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {novelties.map((p) => (
            <ProductCard key={p.slug} product={p} />
          ))}
        </div>
      </section>

      <section className="w-full px-1 pb-10 sm:mx-auto sm:max-w-[80rem] sm:px-5">
        <div className="grid items-center gap-6 rounded-[1.75rem] border border-[#E5E1E8] bg-[#F7F1ED] p-8 shadow-[0_4px_18px_rgba(40,35,46,0.04)] lg:grid-cols-2 lg:gap-10 lg:p-12">
          <div className="space-y-4">
            <p className="eyebrow">Por que escolher a Flor Leve</p>
            <h2 className="text-3xl text-[#28232E] sm:text-4xl">
              Uma rotina mais leve, bonita e confiante.
            </h2>
            <p className="text-base leading-7 text-[#746C7C]">
              Na Flor Leve, selecionamos produtos para tornar sua rotina de beleza, autocuidado e
              bem-estar mais prática, elegante e especial. Cada escolha foi pensada para entregar
              sensação leve no dia a dia.
            </p>
            <Button asChild variant="outline">
              <Link to="/sobre">Conhecer nossa história</Link>
            </Button>
          </div>
          <MediaSlot
            ratio={16 / 9}
            rounded="none"
            imageSrc="/loja-banner.png"
            alt="Fachada da loja Flor Leve"
            className="-mx-7 w-auto !border-0 !bg-transparent !shadow-none lg:mx-0 lg:w-full"
          />
        </div>
      </section>

      <section className="bg-[#F8F3FF] pt-16 pb-4">
        <div className="container-page">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="eyebrow">Ofertas especiais</p>
              <h2 className="mt-2 text-3xl text-[#28232E] sm:text-4xl">Ofertas</h2>
            </div>
            <Link
              to="/categoria/$slug"
              params={{ slug: "ofertas" }}
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
            >
              Ver todos <ArrowRight className="size-4" />
            </Link>
          </div>
          {offers.length ? (
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {offers.slice(0, 4).map((p, index) => (
                <ProductCard key={p.slug} product={p} priority={index === 0} />
              ))}
            </div>
          ) : (
            <p className="text-sm text-[#746C7C]">Novas ofertas em breve.</p>
          )}
        </div>
      </section>

      <StoreReviewsSection reviews={storeReviews} />

      {featured.length ? (
        <section className="border-t border-[#E5E1E8] bg-[#FFFDFC] pt-4 pb-16">
          <div className="container-page">
            <div className="mb-8">
              <p className="eyebrow">Quem está bombando</p>
              <h2 className="mt-2 text-3xl text-[#28232E] sm:text-4xl">Produtos em alta</h2>
            </div>
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              {featured.map((p) => (
                <ProductCard key={p.slug} product={p} />
              ))}
            </div>
          </div>
        </section>
      ) : null}

      <picture>
        <source media="(min-width: 768px)" srcSet="/ofertas-12x1.png" />
        <img
          src="/ofertas-12x.png"
          alt="Parcele suas compras em até 12x no cartão"
          loading="lazy"
          decoding="async"
          width={1080}
          height={1456}
          className="block h-auto w-full"
        />
      </picture>
    </div>
  );
}
