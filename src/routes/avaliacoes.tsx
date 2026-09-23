import { createFileRoute } from "@tanstack/react-router";
import { Star } from "lucide-react";
import { ProductTitle } from "@/components/ProductTitle";
import { cn } from "@/lib/utils";
import { getPublishedReviews } from "@/lib/reviews-db";

export const Route = createFileRoute("/avaliacoes")({
  loader: async () => getPublishedReviews(),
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

function Stars({ rating }: { rating: number }) {
  return (
    <span className="flex" aria-label={`${rating} de 5 estrelas`}>
      {Array.from({ length: 5 }).map((_, i) => (
        <Star
          key={i}
          aria-hidden="true"
          className={cn("size-6", i < rating ? "fill-rating-gold text-rating-gold" : "text-[#E5E0EB]")}
        />
      ))}
    </span>
  );
}

function ReviewsPage() {
  const reviews = Route.useLoaderData();
  const average = reviews.length
    ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1)
    : "0";

  return (
    <div className="container-page py-10">
      <header className="max-w-2xl">
        <p className="eyebrow">Quem comprou</p>
        <h1 className="mt-1 text-4xl">Avaliações</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          {reviews.length ? (
            <>
              Nota média <strong className="font-bold text-[#F2B21B]">{average.replace(".", ",")}</strong>{" "}
              com base em {reviews.length} avaliações publicadas.
            </>
          ) : (
            "Ainda não há avaliações publicadas."
          )}
        </p>
      </header>

      {reviews.length ? (
        <div className="mt-10 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {reviews.map((r) => (
            <article
              key={r.id}
              className="flex flex-col rounded-2xl border border-border bg-card p-6 shadow-soft"
            >
              <Stars rating={r.rating} />
              <h2 className="mt-3 text-base font-medium text-[#1D1921]">
                <ProductTitle title={r.productName} />
              </h2>
              <p className="mt-2 flex-1 text-sm text-muted-foreground">
                {r.comment || "Sem comentário."}
              </p>

              <footer className="mt-4 flex items-center gap-3 border-t border-border pt-4">
                <div className="size-9 rounded-full bg-[#F6F1FB] text-center text-xs font-semibold leading-9 text-[#6D28D9]">
                  {r.customerName.slice(0, 1).toUpperCase()}
                </div>
                <div className="text-xs">
                  <p className="font-medium">{r.customerName}</p>
                  <p className="text-muted-foreground">
                    {new Date(r.createdAt).toLocaleDateString("pt-BR")}
                  </p>
                </div>
              </footer>
            </article>
          ))}
        </div>
      ) : (
        <p className="mt-10 rounded-2xl border border-dashed border-[#E3DCEB] bg-[#FFFDFC] p-10 text-center text-sm text-muted-foreground">
          Quando os clientes publicarem avaliações, elas aparecerão aqui.
        </p>
      )}
    </div>
  );
}
