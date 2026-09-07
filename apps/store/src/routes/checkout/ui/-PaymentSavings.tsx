import { getPixPrice, getPixSavings, getTotalPixSavingsValue } from "@florleve/shared/lib/checkout";
import { formatPrice } from "@florleve/shared/lib/catalog";

export function PaymentSavings({ total, originalPrice }: { total: number; originalPrice: number }) {
  const pixPrice = getPixPrice(total);
  const pixSavings = getPixSavings(total, pixPrice);
  const totalSavings = getTotalPixSavingsValue(originalPrice, total);

  return (
    <div className="mt-4 space-y-2">
      <div className="min-w-0 bg-[#F7F1FF] p-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <img src="/iconis-pix.png" alt="Pix" className="size-8 shrink-0 object-contain" />
          <div className="min-w-0 flex-1">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5">
              <span className="text-base font-bold text-[#28232E]">
                {formatPrice(pixPrice)} no pix
              </span>
              <span className="whitespace-nowrap rounded-full bg-primary px-1.5 py-0.5 text-[9px] font-bold uppercase leading-none text-white">
                5% de desconto
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[#6D7280]">
              Pague com pix e economize {formatPrice(pixSavings)}
            </p>
          </div>
        </div>
      </div>

      <span className="inline-flex w-fit max-w-full bg-[#5F27B5] px-3 py-1.5 text-[11px] font-bold uppercase text-white sm:text-xs">
        ECONOMIA DE {formatPrice(totalSavings)}
      </span>
    </div>
  );
}
