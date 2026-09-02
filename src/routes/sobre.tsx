import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowRight,
  Check,
  Facebook,
  Heart,
  Instagram,
  Leaf,
  Mail,
  PackageCheck,
  ShieldCheck,
  Sparkles,
  Truck,
  X,
  Youtube,
} from "lucide-react";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/sobre")({
  head: () => ({
    meta: [
      { title: "Sobre nós — Flor Leve" },
      {
        name: "description",
        content:
          "Conheça a Flor Leve, nossa história, propósito e compromisso com uma experiência de beleza mais leve, prática e segura.",
      },
      { property: "og:title", content: "Sobre nós — Flor Leve" },
      {
        property: "og:description",
        content: "Conheça a história, os valores e o propósito por trás da Flor Leve.",
      },
    ],
  }),
  component: AboutPage,
});

const values = [
  {
    icon: Heart,
    title: "Curadoria com carinho",
    text: "Selecionamos produtos que unem praticidade, beleza e bom custo-benefício para a sua rotina.",
  },
  {
    icon: ShieldCheck,
    title: "Compra segura",
    text: "Buscamos uma experiência simples e confiável, do primeiro clique até a chegada do seu pedido.",
  },
  {
    icon: Sparkles,
    title: "Beleza sem complicação",
    text: "Acreditamos em autocuidado leve, acessível e que faça sentido para a vida real.",
  },
];

const commitments = [
  {
    icon: Heart,
    title: "Cuidado em cada escolha",
    text: "Produtos selecionados pensando em praticidade, conforto e confiança.",
  },
  {
    icon: Leaf,
    title: "Consumo mais consciente",
    text: "Valorizamos escolhas responsáveis e uma relação mais leve com o consumo.",
  },
  {
    icon: PackageCheck,
    title: "Qualidade selecionada",
    text: "Nossa curadoria prioriza itens úteis, bem avaliados e com boa experiência de uso.",
  },
];

const comparisons = [
  "Curadoria de produtos",
  "Compra segura",
  "Atendimento próximo",
  "Seleção de tendências",
  "Experiência simples",
  "Foco em praticidade",
];

function AboutImage({
  src,
  alt,
  natural = false,
  className = "",
}: {
  src: string;
  alt: string;
  natural?: boolean;
  className?: string;
}) {
  return (
    <div
      className={`relative overflow-hidden ${natural ? "rounded-none" : "rounded-[1.75rem]"} ${className}`}
    >
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        className={
          natural
            ? "block h-auto w-full max-w-none"
            : "block h-full w-full object-cover object-center"
        }
        onError={(event) => {
          event.currentTarget.style.display = "none";
        }}
      />
    </div>
  );
}

function AboutPage() {
  return (
    <div className="bg-[#FFFDFC] text-[#28232E]">
      <section className="border-b border-[#F1ECF8] bg-[linear-gradient(180deg,#FBF8FF_0%,#FFFDFC_100%)]">
        <div className="container-page py-10 text-center sm:py-14">
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-[#7C3AED]">
            Conheça a Flor Leve
          </p>
          <h1 className="mt-3 text-4xl font-semibold sm:text-5xl">Sobre Nós</h1>
          <p className="mx-auto mt-4 max-w-2xl text-sm leading-7 text-[#746C7C] sm:text-base">
            Beleza, autocuidado e praticidade em uma experiência feita para deixar sua rotina mais
            leve.
          </p>
        </div>
      </section>

      <section className="container-page py-12 sm:py-16 lg:py-20">
        <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-16">
          <AboutImage
            src="/banner-sobre-01.png"
            alt="Flor Leve — beleza e autocuidado"
            natural
            className="-mx-5 w-[calc(100%+2.5rem)] max-w-none rounded-none lg:mx-0 lg:w-full"
          />

          <div className="max-w-xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7C3AED]">
              Bem-vinda à Flor Leve
            </p>
            <h2 className="mt-3 text-3xl font-semibold leading-tight sm:text-4xl">
              Beleza que combina com você.
            </h2>
            <p className="mt-6 text-sm leading-7 text-[#746C7C] sm:text-base">
              A Flor Leve nasceu para tornar a rotina de autocuidado mais simples, bonita e prática.
              Reunimos produtos de cabelo, beleza, autocuidado, acessórios e organização pensados
              para acompanhar diferentes momentos do seu dia.
            </p>
            <p className="mt-4 text-sm leading-7 text-[#746C7C] sm:text-base">
              Nossa proposta é oferecer uma seleção útil e atual, com uma experiência de compra
              leve, segura e agradável — da descoberta do produto até a chegada do pedido.
            </p>

            <Button asChild className="mt-7 rounded-full px-6">
              <Link to="/produtos">
                Conheça nossos produtos
                <ArrowRight className="ml-2 size-4" />
              </Link>
            </Button>
          </div>
        </div>
      </section>

      <section className="bg-[#F8F3FF] py-12 sm:py-16 lg:py-20">
        <div className="container-page grid items-center gap-8 lg:grid-cols-2 lg:gap-16">
          <div className="order-2 lg:order-1">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7C3AED]">
              Nossa jornada
            </p>
            <h2 className="mt-3 text-3xl font-semibold sm:text-4xl">Nossa História</h2>
            <p className="mt-6 max-w-xl text-sm leading-7 text-[#746C7C] sm:text-base">
              Criamos a Flor Leve com o objetivo de reunir, em um só lugar, produtos que ajudem a
              tornar a rotina de beleza mais prática e prazerosa.
            </p>
            <p className="mt-4 max-w-xl text-sm leading-7 text-[#746C7C] sm:text-base">
              Nossa curadoria acompanha tendências, necessidades do dia a dia e soluções que
              entreguem praticidade sem deixar de lado estilo, autoestima e bem-estar.
            </p>
          </div>

          <AboutImage
            src="/banner-sobre-02.png"
            alt="Nossa história — Flor Leve"
            natural
            className="order-1 -mx-5 w-[calc(100%+2.5rem)] max-w-none rounded-none lg:order-2 lg:mx-0 lg:w-full"
          />
        </div>
      </section>

      <section className="container-page py-12 sm:py-16 lg:py-20">
        <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-16">
          <AboutImage
            src="/banner-sobre-05.png"
            alt="Nossa filosofia — Flor Leve"
            natural
            className="-mx-5 w-[calc(100%+2.5rem)] max-w-none rounded-none lg:mx-0 lg:w-full"
          />

          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7C3AED]">
              O que acreditamos
            </p>
            <h2 className="mt-3 text-3xl font-semibold sm:text-4xl">Nossa Filosofia</h2>
            <p className="mt-6 text-sm leading-7 text-[#746C7C] sm:text-base">
              Para nós, beleza não precisa ser complicada. A melhor rotina é aquela que faz você se
              sentir bem, respeita seu tempo e combina com o seu jeito.
            </p>
            <p className="mt-4 text-sm leading-7 text-[#746C7C] sm:text-base">
              Por isso, buscamos produtos que tragam praticidade, confiança e uma experiência
              agradável para diferentes estilos e momentos.
            </p>
          </div>
        </div>
      </section>

      <section className="bg-[linear-gradient(180deg,#FBF8FF_0%,#F6F0FF_100%)] py-12 sm:py-16">
        <div className="container-page">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7C3AED]">
              O que nos guia
            </p>
            <h2 className="mt-3 text-3xl font-semibold sm:text-4xl">Cuidado em cada detalhe</h2>
          </div>

          <div className="mt-9 grid gap-4 md:grid-cols-3">
            {values.map(({ icon: Icon, title, text }) => (
              <article
                key={title}
                className="rounded-[1.5rem] border border-[#EDE9FE] bg-white p-6 shadow-[0_8px_25px_rgba(109,40,217,0.05)]"
              >
                <span className="grid size-12 place-items-center rounded-2xl bg-[#EDE9FE] text-[#7C3AED]">
                  <Icon className="size-6" />
                </span>
                <h3 className="mt-5 text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-[#746C7C]">{text}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="container-page py-12 sm:py-16 lg:py-20">
        <div className="mx-auto max-w-3xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7C3AED]">
            Nossa seleção
          </p>
          <h2 className="mt-3 text-3xl font-semibold sm:text-4xl">Nossos Produtos</h2>
          <p className="mt-4 text-sm leading-7 text-[#746C7C] sm:text-base">
            Selecionamos produtos para cabelo, beleza, autocuidado, acessórios e organização
            pensando em uma rotina mais prática, bonita e funcional.
          </p>
        </div>

        <AboutImage
          src="/banner-sobre-3.png"
          alt="Seleção de produtos Flor Leve"
          natural
          className="mt-9 -mx-5 w-[calc(100%+2.5rem)] max-w-none rounded-none lg:mx-0 lg:w-full"
        />
      </section>

      <section className="border-y border-[#F1ECF8] bg-[#FFFDFC] py-12 sm:py-16">
        <div className="container-page">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7C3AED]">
              Nosso compromisso
            </p>
            <h2 className="mt-3 text-3xl font-semibold sm:text-4xl">
              Escolhas mais leves para o dia a dia
            </h2>
            <p className="mt-4 text-sm leading-7 text-[#746C7C] sm:text-base">
              Queremos construir uma experiência de compra baseada em confiança, praticidade e
              cuidado em cada etapa.
            </p>
          </div>

          <div className="mt-10 grid gap-8 md:grid-cols-3">
            {commitments.map(({ icon: Icon, title, text }) => (
              <div key={title} className="text-center">
                <span className="mx-auto grid size-16 place-items-center rounded-full border border-[#DDD6FE] bg-[#F8F3FF] text-[#7C3AED]">
                  <Icon className="size-7" />
                </span>
                <h3 className="mt-4 text-lg font-semibold">{title}</h3>
                <p className="mx-auto mt-2 max-w-xs text-sm leading-6 text-[#746C7C]">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="bg-[#F8F3FF] py-12 sm:py-16 lg:py-20">
        <div className="container-page grid items-center gap-10 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7C3AED]">
              Por que escolher
            </p>
            <h2 className="mt-3 text-3xl font-semibold sm:text-4xl">
              Por que escolher a <span className="text-[#7C3AED]">Flor Leve?</span>
            </h2>
            <p className="mt-6 max-w-xl text-sm leading-7 text-[#746C7C] sm:text-base">
              Porque nossa proposta é facilitar sua escolha. Reunimos produtos selecionados, uma
              navegação simples e uma experiência pensada para quem quer comprar com mais
              praticidade e confiança.
            </p>
          </div>

          <div className="overflow-hidden rounded-[1.5rem] border border-[#EDE9FE] bg-white shadow-[0_14px_35px_rgba(109,40,217,0.08)]">
            <div className="grid grid-cols-[1fr_90px_90px] bg-[#EEE7FF] text-sm font-semibold sm:grid-cols-[1fr_120px_120px]">
              <div className="px-4 py-4 text-[#5B21B6]">Benefícios</div>
              <div className="grid place-items-center border-l border-white/70 px-2 py-4 text-[#5B21B6]">
                Flor Leve
              </div>
              <div className="grid place-items-center border-l border-white/70 px-2 py-4 text-[#746C7C]">
                Outros
              </div>
            </div>

            {comparisons.map((item) => (
              <div
                key={item}
                className="grid grid-cols-[1fr_90px_90px] border-t border-[#F1ECF8] text-sm sm:grid-cols-[1fr_120px_120px]"
              >
                <div className="bg-[#F8F3FF] px-4 py-4 font-medium text-[#4C4253]">{item}</div>
                <div className="grid place-items-center border-l border-[#F1ECF8]">
                  <Check className="size-5 text-[#7C3AED]" />
                </div>
                <div className="grid place-items-center border-l border-[#F1ECF8]">
                  <X className="size-5 text-[#B4AAB9]" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="container-page py-12 sm:py-16 lg:py-20">
        <div className="grid items-center gap-8 lg:grid-cols-2 lg:gap-16">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7C3AED]">
              Próximos passos
            </p>
            <h2 className="mt-3 text-3xl font-semibold sm:text-4xl">Nossa Visão para o Futuro</h2>
            <p className="mt-6 text-sm leading-7 text-[#746C7C] sm:text-base">
              Queremos continuar ampliando nossa seleção, acompanhando novidades e criando uma loja
              cada vez mais simples de navegar, comprar e confiar.
            </p>
            <p className="mt-4 text-sm leading-7 text-[#746C7C] sm:text-base">
              Nosso objetivo é crescer sem perder aquilo que dá sentido à Flor Leve: uma experiência
              acolhedora, bonita, prática e próxima.
            </p>
          </div>

          <AboutImage
            src="/banner-sobre-06.png"
            alt="Visão para o futuro — Flor Leve"
            natural
            className="-mx-5 w-[calc(100%+2.5rem)] max-w-none rounded-none lg:mx-0 lg:w-full"
          />
        </div>
      </section>

      <section className="bg-[linear-gradient(135deg,#F8F3FF_0%,#EEE7FF_100%)] py-12 sm:py-16">
        <div className="container-page">
          <div className="mx-auto max-w-2xl text-center">
            <span className="mx-auto grid size-12 place-items-center rounded-full bg-white text-[#7C3AED] shadow-sm">
              <Mail className="size-5" />
            </span>
            <h2 className="mt-5 text-3xl font-semibold sm:text-4xl">
              Fique por Dentro das Novidades
            </h2>
            <p className="mt-4 text-sm leading-7 text-[#746C7C] sm:text-base">
              Receba novidades, lançamentos, ofertas e conteúdos da Flor Leve.
            </p>

            <form
              className="mx-auto mt-7 flex max-w-lg flex-col gap-3 sm:flex-row"
              onSubmit={(event) => event.preventDefault()}
            >
              <input
                type="email"
                placeholder="Seu melhor e-mail"
                aria-label="Seu melhor e-mail"
                className="h-14 min-w-0 flex-1 rounded-xl border border-[#DDD6FE] bg-white px-4 text-base outline-none transition focus:border-[#7C3AED] focus:ring-2 focus:ring-[#7C3AED]/10"
              />
              <Button type="submit" className="h-12 rounded-full px-7">
                Cadastrar
              </Button>
            </form>
          </div>
        </div>
      </section>

      <section className="container-page py-12 text-center sm:py-16">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#7C3AED]">
          Acompanhe a gente
        </p>
        <h2 className="mt-3 text-3xl font-semibold sm:text-4xl">Siga-nos nas Redes Sociais</h2>
        <p className="mx-auto mt-4 max-w-2xl text-sm leading-7 text-[#746C7C]">
          Fique por dentro das novidades, inspirações e lançamentos da Flor Leve.
        </p>

        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <a
            href="#"
            aria-label="Instagram"
            className="grid size-14 place-items-center rounded-2xl border border-[#EDE9FE] bg-[#F8F3FF] text-[#7C3AED] transition hover:-translate-y-1 hover:bg-[#EEE7FF]"
          >
            <Instagram className="size-6" />
          </a>
          <a
            href="#"
            aria-label="YouTube"
            className="grid size-14 place-items-center rounded-2xl border border-[#EDE9FE] bg-[#F8F3FF] text-[#7C3AED] transition hover:-translate-y-1 hover:bg-[#EEE7FF]"
          >
            <Youtube className="size-6" />
          </a>
          <a
            href="#"
            aria-label="Facebook"
            className="grid size-14 place-items-center rounded-2xl border border-[#EDE9FE] bg-[#F8F3FF] text-[#7C3AED] transition hover:-translate-y-1 hover:bg-[#EEE7FF]"
          >
            <Facebook className="size-6" />
          </a>
        </div>
      </section>

      <section className="container-page pb-16">
        <div className="rounded-[1.75rem] bg-[#28232E] px-6 py-10 text-center text-white sm:px-10">
          <div className="mx-auto grid size-12 place-items-center rounded-full bg-white/10">
            <Truck className="size-5" />
          </div>
          <h2 className="mt-5 text-2xl font-semibold sm:text-3xl">Descubra uma rotina mais leve</h2>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-white/70">
            Encontre produtos selecionados para beleza, autocuidado e praticidade.
          </p>
          <Button
            asChild
            className="mt-6 rounded-full bg-[#7C3AED] px-7 text-white hover:bg-[#6D28D9]"
          >
            <Link to="/produtos">Ver produtos</Link>
          </Button>
        </div>
      </section>
    </div>
  );
}
