import { Check } from "lucide-react";
import { cn } from "@florleve/shared/lib/utils";
import { formatPrice } from "@florleve/shared/lib/catalog";

export type OrderBumpOfferData = {
  image: string;
  title: string;
  headline: string;
  description: string;
  originalPrice: number;
  salePrice: number;
  discountPercent: number;
  showDiscount: boolean;
  badgeText: string | null;
  ctaText: string;
};

export function OrderBumpOffer({
  offer,
  checked,
  onToggle,
  disabled,
  kicker,
}: {
  offer: OrderBumpOfferData;
  checked: boolean;
  onToggle: () => void;
  disabled?: boolean | undefined;
  kicker?: string | undefined;
}) {
  const savings = offer.originalPrice - offer.salePrice;
  return (
    <div className="w-full overflow-hidden rounded-2xl border border-[#E4D5F5] bg-[#FDFBFF]">
      {kicker ? (
        <div className="flex w-full items-center justify-center rounded-t-2xl bg-primary px-4 py-2">
          <span className="text-xs font-bold uppercase tracking-wide text-white sm:text-sm">
            {kicker}
          </span>
        </div>
      ) : null}
      <div className="p-3 sm:p-4">
        <div className="flex gap-3">
          <div className="grid size-14 shrink-0 place-items-center rounded-lg bg-white p-1 sm:size-16">
            <img
              src={offer.image || "/placeholder.svg"}
              alt=""
              className="max-h-full max-w-full object-contain"
            />
          </div>
          <div className="min-w-0 flex-1">
            <p className="line-clamp-2 text-sm font-semibold text-[#1D1921]">
              {offer.title || "Oferta especial"}
            </p>
            <p className="mt-1 text-xs text-[#8A8299]">
              De <span className="line-through">{formatPrice(offer.originalPrice)}</span> por{" "}
              <span className="text-base font-bold text-[#1D1921]">
                {formatPrice(offer.salePrice)}
              </span>
            </p>
            {offer.showDiscount && offer.discountPercent > 0 ? (
              <span className="mt-1 inline-block rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                {offer.badgeText || `${offer.discountPercent}% OFF`}
              </span>
            ) : savings > 0 ? (
              <span className="mt-1 inline-block rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-bold text-primary">
                Economize {formatPrice(savings)}
              </span>
            ) : null}
          </div>
        </div>
        <div className="my-3 border-t border-dashed border-[#E4D5F5]" />
        <p className="text-sm font-semibold text-[#1D1921]">{offer.headline || "Oferta especial"}</p>
        {offer.description ? (
          <p className="mt-1 line-clamp-3 text-xs leading-relaxed text-[#6D7280]">
            {offer.description}
          </p>
        ) : null}
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          onClick={onToggle}
          onKeyDown={(e) => {
            if (e.key === " " || e.key === "Enter") {
              e.preventDefault();
              onToggle();
            }
          }}
          className={cn(
            "mt-3 block w-full cursor-pointer select-none rounded-xl border bg-white px-3 py-3 transition-colors",
            checked ? "border-primary bg-[#FAF7FE]" : "border-[#E9E1F1] hover:border-[#CFC6DD]",
            disabled && "cursor-not-allowed opacity-60",
          )}
        >
          <div className="flex items-start gap-3">
            <span
              className={cn(
                "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-[5px] border-2 transition-colors",
                checked
                  ? "border-primary bg-primary"
                  : "border-[#CFC6DD] bg-white",
              )}
              aria-hidden="true"
            >
              {checked ? <Check className="size-3.5 text-white" strokeWidth={3} /> : null}
            </span>
            <span
              className="min-w-0 flex-1 text-left text-[13px] font-bold uppercase leading-snug tracking-wide text-[#1D1921]"
              style={{ whiteSpace: "normal", wordBreak: "normal", overflowWrap: "break-word" }}
            >
              {offer.ctaText}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
