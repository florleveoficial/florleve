import { Star } from "lucide-react";
import { cn } from "../lib/utils";

// Avaliação do produto a partir de dados reais (products.rating/reviews,
// mantidos somente com reviews aprovadas). Sem buscar nada: só apresenta.
export function ProductRating({
  rating,
  reviews,
  variant = "compact",
  className,
}: {
  rating: number;
  reviews: number;
  variant?: "compact" | "full";
  className?: string;
}) {
  const safeRating = Number.isFinite(rating) ? Math.max(0, Math.min(5, rating)) : 0;
  const count = Number.isFinite(reviews) ? Math.max(0, Math.floor(reviews)) : 0;
  const average = count > 0 ? safeRating : 0;

  return (
    <div
      className={cn("flex min-w-0 flex-wrap items-center gap-1.5", className)}
      role="img"
      aria-label={
        count > 0
          ? `Nota ${average.toFixed(1).replace(".", ",")} de 5 em ${count} avaliações`
          : "Sem avaliações"
      }
    >
      <span className="relative inline-flex shrink-0" aria-hidden="true">
        <span className="flex gap-[1px] text-[#E3DDF0]">
          {Array.from({ length: 5 }, (_, i) => (
            <Star key={i} className="size-3.5" fill="currentColor" strokeWidth={0} />
          ))}
        </span>
        <span
          className="absolute inset-0 overflow-hidden"
          style={{ width: `${(average / 5) * 100}%` }}
        >
          <span className="flex gap-[1px] text-[#FBBF24]">
            {Array.from({ length: 5 }, (_, i) => (
              <Star key={i} className="size-3.5 shrink-0" fill="currentColor" strokeWidth={0} />
            ))}
          </span>
        </span>
      </span>
      {variant === "full" ? (
        <span className="whitespace-nowrap text-xs text-[#6D7280]">
          <strong className="font-semibold text-[#1D1921]">
            {average.toFixed(1).replace(".", ",")}
          </strong>{" "}
          ({count === 1 ? "1 avaliação" : `${count} avaliações`})
        </span>
      ) : (
        <span className="whitespace-nowrap text-xs text-[#6D7280]">
          ({count === 1 ? "1 avaliação" : `${count} avaliações`})
        </span>
      )}
    </div>
  );
}
