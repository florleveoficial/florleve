import { Star } from "lucide-react";
import type { StoreReview } from "@florleve/shared/lib/store-reviews-db";
import { cn } from "@florleve/shared/lib/utils";
import { formatReviewName } from "../-utils";

export function CheckoutStoreReviews({ reviews }: { reviews: StoreReview[] }) {
  void reviews;
  const visibleReviews = [
    {
      id: "juliana",
      customerName: "Juliana",
      comment:
        "Fiquei surpresa com a qualidade. O produto é muito bonito e chegou exatamente como eu esperava.",
      rating: 5,
    },
    {
      id: "bruna",
      customerName: "Bruna",
      comment: "Compra super tranquila. Recebi tudo certinho, bem embalado e sem nenhum problema.",
      rating: 5,
    },
    {
      id: "larissa",
      customerName: "Larissa",
      comment: "Amei o produto! Dá pra perceber o cuidado nos detalhes. Já quero comprar outros.",
      rating: 5,
    },
  ];

  if (!visibleReviews.length) return null;

  return (
    <section className="container-page w-full min-w-0 max-w-3xl px-3 pb-8 pt-0 sm:pb-12 lg:max-w-none">
      <div className="border-t border-[#E8DDF4] pt-4 sm:pt-6">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
          Quem compra recomenda
        </p>
        <h2 className="mt-1 font-sans text-xl font-semibold text-[#1D1921] sm:text-2xl">
          Avaliações de clientes
        </h2>
      </div>
      <div className="mt-2 lg:grid lg:grid-cols-3 lg:gap-4">
        {visibleReviews.map((review, index) => {
          const rating = Math.max(1, Math.min(5, Math.round(review.rating)));
          const displayName = formatReviewName(review.customerName);
          const isAna = index === 0;
          const isAmanda = index === visibleReviews.length - 1;
          return (
            <article
              key={review.id}
              className={cn(
                "flex min-w-0 gap-3 py-3 lg:flex-col lg:rounded-2xl lg:border lg:border-[#EEEAF1] lg:bg-white lg:p-4",
                index < visibleReviews.length - 1 && "border-b border-[#EEEAF1]",
              )}
            >
              <img
                src={isAmanda ? "/check-1.jpg" : isAna ? "/check-2.jpg" : "/check-3.jpg"}
                alt={`Avatar de ${displayName}`}
                className="size-14 shrink-0 rounded-full object-cover"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span
                    className="flex shrink-0 items-center gap-0.5"
                    aria-label={`${rating} de 5 estrelas`}
                  >
                    {Array.from({ length: 5 }, (_, starIndex) => (
                      <Star
                        key={starIndex}
                        className={cn(
                          "size-6",
                          starIndex < rating
                            ? "fill-[#F2B21B] text-[#F2B21B]"
                            : "fill-[#E5E0EB] text-[#E5E0EB]",
                        )}
                        aria-hidden="true"
                      />
                    ))}
                  </span>
                  <p className="min-w-0 truncate text-sm font-semibold text-[#28232E]">
                    {displayName}
                  </p>
                </div>
                <blockquote className="mt-1 text-sm leading-relaxed text-[#746C7C]">
                  "{review.comment}"
                </blockquote>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
