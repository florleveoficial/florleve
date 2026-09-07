import type { ReactNode } from "react";
import type { ProductVariant } from "../lib/catalog";
import { getVariantColor } from "../lib/variant-display";

type VariantColorLabelProps = {
  variant: ProductVariant | null | undefined;
  optionNames: string[];
  children: ReactNode;
  className?: string;
};

export function VariantColorLabel({
  variant,
  optionNames,
  children,
  className = "",
}: VariantColorLabelProps) {
  const color = getVariantColor(variant, optionNames);

  return (
    <span className={`flex min-w-0 items-center gap-1.5 ${className}`}>
      {color ? (
        <span
          className="size-4 shrink-0 rounded-full border border-[#D4CEDB]"
          style={{ backgroundColor: color.hex }}
          aria-label={`Cor ${color.name}`}
          title={color.name}
        />
      ) : null}
      {children}
    </span>
  );
}
