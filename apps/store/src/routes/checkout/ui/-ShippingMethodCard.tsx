import { FREE_SHIPPING_LABEL } from "@florleve/shared/lib/checkout";
import { formatPrice } from "@florleve/shared/lib/catalog";
import { cn } from "@florleve/shared/lib/utils";
import type { ShippingMethod } from "../-utils";
import { FAST_SHIPPING_COST } from "../-utils";

export function ShippingMethodCard({
  selected,
  onSelect,
}: {
  selected: ShippingMethod | null;
  onSelect: (method: ShippingMethod) => void;
}) {
  const methods: { id: ShippingMethod; name: string; price: string }[] = [
    { id: "economic", name: "Frete Econômico", price: FREE_SHIPPING_LABEL },
    { id: "fast", name: "Frete Rápido", price: formatPrice(FAST_SHIPPING_COST) },
  ];

  return (
    <div className="mt-6 space-y-2">
      <p className="text-sm text-[#28232E]">Escolha uma forma de entrega:</p>
      {methods.map((method) => {
        const isSelected = selected === method.id;
        return (
          <label
            key={method.id}
            className={cn(
              "grid min-h-[58px] w-full min-w-0 grid-cols-[18px_minmax(0,1fr)_auto] items-center gap-3 rounded-2xl border bg-white px-3 py-2.5 transition-colors",
              isSelected ? "border-[#282828]" : "border-[#D5D5D5]",
            )}
          >
            <input
              type="radio"
              name="checkout-shipping-method"
              checked={isSelected}
              onChange={() => onSelect(method.id)}
              className="m-0 size-4 accent-primary"
            />
            <span className="min-w-0 text-left text-[13px] leading-tight">
              <span className="block truncate font-semibold text-[#28232E]">{method.name}</span>
              <span className="mt-1 block text-xs font-normal text-[#6B6472]">
                Entrega garantida
              </span>
            </span>
            <span className="shrink-0 text-right text-xs font-medium text-[#28232E]">
              {method.price}
            </span>
          </label>
        );
      })}
    </div>
  );
}
