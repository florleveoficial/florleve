import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, BoxIcon, ShieldCheck, Sparkles, Truck } from "lucide-react";
import { CategoriesSection } from "@/components/CategoriesSection";
import { MediaSlot } from "@/components/MediaSlot";
import { ProductCard } from "@/components/ProductCard";
import { Button } from "@/components/ui/button";
import {
  getBestSellers,
  getFeaturedProducts,
  getPublicCategories,
  getPublicProducts,
} from "@/lib/catalog-db";

export const Route = createFileRoute("/")({
  loader: async () => {
    const [bestSellers, categories, products, featured] = await Promise.all([
      getBestSellers(),
      getPublicCategories(),
      getPublicProducts(),
      getFeaturedProducts(),
    ]);
    return { bestSellers, categories, products, featured };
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
  { icon: Sparkles, title: "10% OFF no Pix ", text: "Economize pagando à vista" },
  { icon: BoxIcon, title: "Troca facilitada", text: " Solicitação simples e rápida" },
];

function Home() {
  const { bestSellers, categories, products, featured } = Route.useLoaderData();
  const novelties = products.filter((p) => p.novelty);

  return (
    <div>
      <section className="bg-[radial-gradient(circle_at_top_left,rgba(167,139,250,0.18),transparent_30%),linear-gradient(180deg,#F8F3FF_0%,#FFFDFC_100%)]">
        <div className="container-page grid items-center gap-10 py-14 lg:grid-cols-[1.05fr_0.95fr] lg:py-20">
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
                <Link to="/categoria/$slug" params={{ slug: "mais-vendidos" }}>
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

          <div className="relative overflow-hidden p-0 sm:p-3">
            <img
              src="/banner-01-home.png"
              alt="Flor Leve — beleza e autocuidado"
              loading="eager"
              className="block w-full h-auto object-cover"
            />
          </div>
        </div>
      </section>

      <section className="border-y border-[#E5E1E8] bg-[#FFFDFC]">
        <ul className="container-page grid gap-6 py-8 sm:grid-cols-2 lg:grid-cols-4">
          {perks.map((p) => (
            <li key={p.title} className="flex items-center gap-3 rounded-2xl bg-[#F8F3FF]/60 p-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#EDE9FE] text-[#7C3AED]">
                <p.icon className="size-5" />
              </span>
              <span>
                <span className="block text-sm font-semibold text-[#28232E]">{p.title}</span>
                <span className="block text-xs text-[#746C7C]">{p.text}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>

      <CategoriesSection categories={categories} />

      <section className="bg-[#F8F3FF] py-16">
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
          <source media="(max-width: 767px)" srcSet="/banner-moobile.png" />

          {/* Desktop */}
          <img
            src="/banner.jpg"
            alt="Flor Leve — beleza e autocuidado"
            loading="eager"
            className="block w-full h-auto"
          />
        </picture>
      </section>

      <section className="container-page py-16">
        <div className="mb-8">
          <p className="eyebrow">Chegou agora</p>
          <h2 className="mt-2 text-3xl text-[#28232E] sm:text-4xl">Novidades</h2>
        </div>
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {novelties.map((p) => (
            <ProductCard key={p.slug} product={p} />
          ))}
        </div>
      </section>

      <section className="container-page pb-16">
        <div className="grid items-center gap-10 rounded-[1.75rem] border border-[#E5E1E8] bg-[#F7F1ED] p-8 shadow-[0_4px_18px_rgba(40,35,46,0.04)] lg:grid-cols-2 lg:p-12">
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
          <MediaSlot ratio={16 / 10} rounded="2xl" />
        </div>
      </section>

      {featured.length ? (
        <section className="border-t border-[#E5E1E8] bg-[#FFFDFC] py-16">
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
    </div>
  );
}
