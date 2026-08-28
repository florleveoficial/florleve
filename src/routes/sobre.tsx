import { createFileRoute, Link } from "@tanstack/react-router";
import { MediaSlot } from "@/components/MediaSlot";
import { Button } from "@/components/ui/button";

export const Route = createFileRoute("/sobre")({
  head: () => ({
    meta: [
      { title: "Sobre nós — Flor Leve" },
      {
        name: "description",
        content:
          "Conheça a história da Flor Leve: curadoria de produtos de cabelo, beleza e autocuidado feita com calma e testada na prática.",
      },
      { property: "og:title", content: "Sobre nós — Flor Leve" },
      {
        property: "og:description",
        content: "A história e os valores por trás da curadoria da Flor Leve.",
      },
    ],
  }),
  component: AboutPage,
});

const values = [
  {
    title: "Curadoria honesta",
    text: "Só entra no catálogo o que usamos e recomendaríamos para uma amiga.",
  },
  {
    title: "Fórmulas suaves",
    text: "Preferimos ingredientes gentis, testados e sem promessas exageradas.",
  },
  {
    title: "Atendimento próximo",
    text: "Gente de verdade respondendo, ajudando a escolher e acompanhando o pedido.",
  },
];

function AboutPage() {
  return (
    <div>
      <section className="bg-cream">
        <div className="container-page grid items-center gap-10 py-16 lg:grid-cols-2">
          <div className="space-y-5">
            <p className="eyebrow">Nossa história</p>
            <h1 className="text-4xl sm:text-5xl">Nasceu leve, cresceu com quem se cuida</h1>
            <p className="text-sm text-muted-foreground">
              A Flor Leve começou com uma prateleira pequena e uma ideia simples: reunir produtos que
              realmente funcionam, sem transformar o autocuidado em mais uma tarefa. Cada item passa
              pelas nossas mãos antes de chegar às suas.
            </p>
            <p className="text-sm text-muted-foreground">
              Hoje somos uma loja que respeita o tempo de cada rotina — de quem tem cinco minutos e de
              quem quer um ritual inteiro de fim de semana.
            </p>
            <Button asChild>
              <Link to="/produtos">Ver o catálogo</Link>
            </Button>
          </div>
          {/* Empty reserved area for the Flor Leve / store image */}
          <MediaSlot ratio={4 / 5} rounded="2xl" className="lg:ml-auto lg:max-w-md" />
        </div>
      </section>

      <section className="container-page py-16">
        <h2 className="text-3xl">O que nos guia</h2>
        <div className="mt-8 grid gap-4 md:grid-cols-3">
          {values.map((v) => (
            <article key={v.title} className="rounded-2xl border border-border bg-card p-6 shadow-soft">
              <h3 className="text-lg">{v.title}</h3>
              <p className="mt-2 text-sm text-muted-foreground">{v.text}</p>
            </article>
          ))}
        </div>
      </section>

      <section className="container-page pb-16">
        <div className="grid gap-6 md:grid-cols-3">
          {/* Empty reserved areas for store / brand photos */}
          <MediaSlot ratio={1} rounded="2xl" />
          <MediaSlot ratio={1} rounded="2xl" />
          <MediaSlot ratio={1} rounded="2xl" />
        </div>
      </section>
    </div>
  );
}
