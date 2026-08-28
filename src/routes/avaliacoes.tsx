import { createFileRoute } from "@tanstack/react-router";
import { Star } from "lucide-react";
import { MediaSlot } from "@/components/MediaSlot";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/avaliacoes")({
  head: () => ({
    meta: [
      { title: "Avaliações de clientes — Flor Leve" },
      {
        name: "description",
        content: "Leia o que as clientes da Flor Leve contam sobre os produtos que compraram.",
      },
      { property: "og:title", content: "Avaliações de clientes — Flor Leve" },
      { property: "og:description", content: "Opiniões reais de quem já comprou na Flor Leve." },
    ],
  }),
  component: ReviewsPage,
});

const reviews = [
  {
    name: "Ana P.",
    rating: 5,
    title: "Meu cabelo agradeceu",
    text: "Uso a máscara há um mês e a diferença nas pontas é visível. Cheiro leve, não pesa.",
    date: "há 3 dias",
    media: 2,
  },
  {
    name: "Camila R.",
    rating: 5,
    title: "Entrega rápida",
    text: "Pedido chegou antes do prazo e muito bem embalado. Já virei cliente.",
    date: "há 1 semana",
    media: 1,
  },
  {
    name: "Juliana M.",
    rating: 4,
    title: "Ótimo custo-benefício",
    text: "O sérum rende bastante. Só senti falta de uma versão maior do frasco.",
    date: "há 2 semanas",
    media: 0,
  },
  {
    name: "Bruna L.",
    rating: 5,
    title: "Kit perfeito de presente",
    text: "Comprei para minha irmã e a embalagem é linda. Ela amou o aroma.",
    date: "há 3 semanas",
    media: 3,
  },
  {
    name: "Marina S.",
    rating: 5,
    title: "Atendimento atencioso",
    text: "Tive dúvida sobre qual produto escolher e me responderam no mesmo dia.",
    date: "há 1 mês",
    media: 0,
  },
  {
    name: "Rafaela T.",
    rating: 4,
    title: "Recomendo",
    text: "As presilhas seguram bem sem marcar. Já quero comprar outro par.",
    date: "há 1 mês",
    media: 2,
  },
];

function Stars({ rating }: { rating: number }) {
  return (
    <span className="flex" aria-label={`${rating} de 5 estrelas`}>
      {Array.from({ length: 5 }).map((_, i) => (
        <Star
          key={i}
          aria-hidden="true"
          className={cn("size-4", i < rating ? "fill-gold text-gold" : "text-border")}
        />
      ))}
    </span>
  );
}

function ReviewsPage() {
  const average = (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1);

  return (
    <div className="container-page py-10">
      <header className="max-w-2xl">
        <p className="eyebrow">Quem comprou</p>
        <h1 className="mt-1 text-4xl">Avaliações</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          Nota média {average.replace(".", ",")} com base em {reviews.length} avaliações publicadas.
        </p>
      </header>

      <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {reviews.map((r) => (
          <article
            key={r.name + r.title}
            className="flex flex-col rounded-2xl border border-border bg-card p-6 shadow-soft"
          >
            <Stars rating={r.rating} />
            <h2 className="mt-3 text-lg">{r.title}</h2>
            <p className="mt-2 flex-1 text-sm text-muted-foreground">{r.text}</p>

            {r.media > 0 ? (
              // Empty reserved areas for customer photos/videos
              <div className="mt-4 flex gap-2">
                {Array.from({ length: r.media }).map((_, i) => (
                  <div key={i} className="w-20">
                    <MediaSlot ratio={1} rounded="lg" />
                  </div>
                ))}
              </div>
            ) : null}

            <footer className="mt-4 flex items-center gap-3 border-t border-border pt-4">
              {/* Empty reserved area for the customer avatar */}
              <div className="size-9 shrink-0">
                <MediaSlot ratio={1} rounded="full" />
              </div>
              <div className="text-xs">
                <p className="font-medium">{r.name}</p>
                <p className="text-muted-foreground">Compra verificada · {r.date}</p>
              </div>
            </footer>
          </article>
        ))}
      </div>
    </div>
  );
}
