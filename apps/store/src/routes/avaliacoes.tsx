import { useEffect, useRef } from "react";
import { createFileRoute, redirect, type NavigateOptions } from "@tanstack/react-router";
import { z } from "zod";
import { Star, ChevronLeft, ChevronRight } from "lucide-react";
import { ProductTitle } from "@florleve/shared/components/ProductTitle";
import { cn } from "@florleve/shared/lib/utils";
import { useIsMobile } from "@florleve/shared/hooks/use-mobile";
import {
  getPublishedReviewsPage,
  getPublishedReviewsSummary,
} from "@florleve/shared/lib/reviews-db";

const REVIEWS_PER_PAGE = 9;

const reviewsSearchSchema = z.object({
  page: z.coerce.number().int().min(1).catch(1),
});

export const Route = createFileRoute("/avaliacoes")({
  validateSearch: reviewsSearchSchema,
  loaderDeps: ({ search }) => ({ page: search.page }),
  // Cache público por página (consistente com rotas de catálogo).
  staleTime: 2 * 60 * 1000,
  loader: async ({ deps }) => {
    const [paged, summary] = await Promise.all([
      getPublishedReviewsPage(deps.page, REVIEWS_PER_PAGE),
      getPublishedReviewsSummary(),
    ]);

    // Redireciona se a página solicitada for além da última disponível.
    if (paged.total > 0 && deps.page > paged.totalPages) {
      throw redirect({
        to: "/avaliacoes",
        search: { page: paged.totalPages },
        replace: true,
      } satisfies NavigateOptions);
    }

    return {
      reviews: paged.reviews,
      total: paged.total,
      totalPages: paged.totalPages,
      page: deps.page,
      average: paged.total > 0 ? summary.average : 0,
    };
  },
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

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                   */
/* -------------------------------------------------------------------------- */

function getPageItems(
  current: number,
  totalPages: number,
  siblings = 2,
  showAllThreshold = 7,
): (number | "ellipsis")[] {
  const total = Math.max(1, totalPages);
  if (total <= showAllThreshold) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }

  const left = Math.max(1, current - siblings);
  const right = Math.min(total, current + siblings);
  const items: (number | "ellipsis")[] = [];

  if (left > 1) items.push(1);
  if (left > 2) items.push("ellipsis");
  for (let i = left; i <= right; i++) items.push(i);
  if (right < total - 1) items.push("ellipsis");
  if (right < total) items.push(total);

  return items;
}

/* -------------------------------------------------------------------------- */
/*  Component                                                                 */
/* -------------------------------------------------------------------------- */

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
  const { reviews, total, totalPages, page, average } = Route.useLoaderData();
  const navigate = Route.useNavigate();
  const isMobile = useIsMobile();
  const sectionRef = useRef<HTMLElement | null>(null);
  const isFirstRender = useRef(true);

  // Scroll suave até o topo da seção ao trocar de página (não no carregamento inicial).
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }
    sectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [page]);

  const goToPage = (p: number) => {
    void navigate({ search: (prev) => ({ ...prev, page: p }) });
  };

  const pageItems = getPageItems(page, totalPages, isMobile ? 1 : 2);

  return (
    <div className="container-page py-10">
      <header ref={sectionRef} className="scroll-mt-24 max-w-2xl">
        <p className="eyebrow">Quem comprou</p>
        <h1 className="mt-1 text-4xl">Avaliações</h1>
        <p className="mt-3 text-sm text-muted-foreground">
          {total > 0 ? (
            <>
              Nota média{" "}
              <strong className="font-bold text-[#F2B21B]">
                {average.toFixed(1).replace(".", ",")}
              </strong>{" "}
              com base em {total} avaliações publicadas.
            </>
          ) : (
            "Ainda não há avaliações publicadas."
          )}
        </p>
      </header>

      {reviews.length > 0 ? (
        <>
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

          {totalPages > 1 ? (
            <nav aria-label="Paginação das avaliações" className="mt-10 flex justify-center">
              <ul className="flex items-center gap-1 sm:gap-1.5">
                {/* Anterior */}
                <li>
                  <button
                    type="button"
                    onClick={() => goToPage(page - 1)}
                    disabled={page <= 1}
                    aria-label="Página anterior"
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-card px-2 text-sm text-muted-foreground transition-colors hover:bg-[#F6F1FB] hover:text-[#6D28D9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6D28D9] disabled:pointer-events-none disabled:opacity-40 sm:h-9 sm:px-2.5"
                  >
                    <ChevronLeft className="size-4 shrink-0" aria-hidden="true" />
                    <span className="hidden sm:inline">Anterior</span>
                  </button>
                </li>

                {/* Números */}
                {pageItems.map((item, index) =>
                  item === "ellipsis" ? (
                    <li key={`e-${index}`}>
                      <span
                        aria-hidden="true"
                        className="inline-flex size-8 items-center justify-center text-sm text-muted-foreground sm:size-9"
                      >
                        …
                      </span>
                    </li>
                  ) : (
                    <li key={item}>
                      <button
                        type="button"
                        onClick={() => goToPage(item)}
                        aria-current={item === page ? "page" : undefined}
                        aria-label={`Página ${item}`}
                        className={cn(
                          "inline-flex size-8 items-center justify-center rounded-full text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6D28D9] sm:size-9",
                          item === page
                            ? "bg-[#6D28D9] text-white shadow-sm"
                            : "text-muted-foreground hover:bg-[#F6F1FB] hover:text-[#6D28D9]",
                        )}
                      >
                        {item}
                      </button>
                    </li>
                  ),
                )}

                {/* Próxima */}
                <li>
                  <button
                    type="button"
                    onClick={() => goToPage(page + 1)}
                    disabled={page >= totalPages}
                    aria-label="Próxima página"
                    className="inline-flex h-8 items-center gap-1 rounded-full border border-border bg-card px-2 text-sm text-muted-foreground transition-colors hover:bg-[#F6F1FB] hover:text-[#6D28D9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#6D28D9] disabled:pointer-events-none disabled:opacity-40 sm:h-9 sm:px-2.5"
                  >
                    <span className="hidden sm:inline">Próxima</span>
                    <ChevronRight className="size-4 shrink-0" aria-hidden="true" />
                  </button>
                </li>
              </ul>
            </nav>
          ) : null}
        </>
      ) : (
        <p className="mt-10 rounded-2xl border border-dashed border-[#E3DCEB] bg-[#FFFDFC] p-10 text-center text-sm text-muted-foreground">
          Quando os clientes publicarem avaliações, elas aparecerão aqui.
        </p>
      )}
    </div>
  );
}