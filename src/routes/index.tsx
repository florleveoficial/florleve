import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BoxIcon, ShieldCheck, Sparkles, Truck } from "lucide-react";
import { CategoriesSection } from "@/components/CategoriesSection";
import { MediaSlot } from "@/components/MediaSlot";
import { ProductCard } from "@/components/ProductCard";
import { StoreReviewsSection } from "@/components/StoreReviewsSection";
import { Button } from "@/components/ui/button";
import {
  getBestSellers,
  getFeaturedProducts,
  getOffers,
  getPublicCategories,
  getPublicProducts,
} from "@/lib/catalog-db";
import { getPublishedBanners } from "@/lib/banners-db";
import { getPublishedStoreReviews } from "@/lib/store-reviews-db";

export const Route = createFileRoute("/")({
  loader: async () => {
    const [bestSellers, categories, products, featured, banners, offers, storeReviews] =
      await Promise.all([
        getBestSellers(),
        getPublicCategories(),
        getPublicProducts(),
        getFeaturedProducts(),
        getPublishedBanners(1),
        getOffers(),
        getPublishedStoreReviews(),
      ]);
    return { bestSellers, categories, products, featured, banners, offers, storeReviews };
  },
  head: () => ({
    meta: [
      { title: "Flor Leve — Cabelo, Beleza e Autocuidado" },
      {
        name: "description",
        content:
          "Loja Flor Leve: produtos de cabelo, beleza, autocuidado, acessórios e organização escolhidos com carinho. Parcele em até 6x sem juros.",
      },
      { property: "og:title", content: "Flor Leve — Cabelo, Beleza e Autocuidado" },
      {
        property: "og:description",
        content: "Produtos de cabelo, beleza e autocuidado escolhidos com carinho.",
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
  const { bestSellers, categories, products, featured, banners, offers, storeReviews } =
    Route.useLoaderData();
  const novelties = products.filter((p) => p.novelty);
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
        <div className="container-page grid items-center gap-10 pt-14 pb-0 lg:grid-cols-[1.05fr_0.95fr] lg:gap-10 lg:py-20">
          <div className="space-y-6">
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
            <dl className="flex flex-wrap gap-8 pt-6">
              <div>
                <dt className="text-[0.7rem] uppercase tracking-[0.12em] text-[#746C7C]">
                  Clientes felizes
                </dt>
                <dd className="mt-2 text-2xl font-semibold text-[#28232E]">12 mil+</dd>
              </div>
              <div>
                <dt className="text-[0.7rem] uppercase tracking-[0.12em] text-[#746C7C]">
                  Avaliação média
                </dt>
                <dd className="mt-2 text-2xl font-semibold text-[#28232E]">4,8</dd>
              </div>
              <div>
                <dt className="text-[0.7rem] uppercase tracking-[0.12em] text-[#746C7C]">
                  Produtos
                </dt>
                <dd className="mt-2 text-2xl font-semibold text-[#28232E]">{products.length}</dd>
              </div>
            </dl>
          </div>

          <div className="relative w-screen max-w-none overflow-hidden md:ml-0 md:w-full ml-[calc(50%_-_50vw)]">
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
        <ul className="container-page mx-auto grid w-full grid-cols-1 gap-5 px-4 py-9 sm:px-5 lg:grid-cols-4">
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
          {novelties.slice(0, 4).map((p) => (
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
