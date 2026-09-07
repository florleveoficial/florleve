import type { ProductVariant } from "@florleve/shared/lib/catalog";

const COLOR_HEX_FALLBACKS: Record<string, string> = {
  azul: "#3B82F6",
  amarelo: "#FACC15",
  bege: "#D6C2A5",
  branco: "#FFFFFF",
  cinza: "#9CA3AF",
  lilas: "#C8A2FF",
  marrom: "#8B5E3C",
  preto: "#111111",
  rosa: "#F5A3C7",
  roxo: "#7C3AED",
  verde: "#22C55E",
  vermelho: "#EF4444",
};

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

export function getVariantColor(
  variant: ProductVariant | null | undefined,
  optionNames: string[],
): { name: string; hex: string } | null {
  if (!variant) return null;

  const colorIndex = optionNames.findIndex((name) => {
    const normalized = normalize(name);
    return normalized === "cor" || normalized === "color" || normalized === "colour";
  });
  if (colorIndex < 0) return null;

  const name = variant.optionValues[colorIndex]?.trim();
  if (!name) return null;

  const metadata = variant as ProductVariant & {
    colorHex?: string | null;
    hex?: string | null;
  };
  const hex = metadata.colorHex || metadata.hex;
  if (hex && /^#[\da-f]{6}$/i.test(hex)) return { name, hex };
  if (/^#[\da-f]{6}$/i.test(name)) return { name, hex: name };

  return { name, hex: COLOR_HEX_FALLBACKS[normalize(name)] ?? "#C4B5FD" };
}
