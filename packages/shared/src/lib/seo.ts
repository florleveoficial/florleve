export const SITE_NAME = "Flor Leve";
export const SITE_URL = "florleve.com.br";

export const TITLE_LIMIT = 60;
export const DESCRIPTION_LIMIT = 160;
export function normalizeProductSeoTitle(baseTitle: string): string {
  const normalized = baseTitle.trim();
  if (!normalized) return "";
  return normalized.replace(/(?:\s*[|–—-]\s*Flor\s+Leve\s*)$/i, "").trim();
}

export function appendSiteBrandSuffix(title: string): string {
  const normalized = normalizeProductSeoTitle(title);
  if (!normalized) return "";
  return /(?:\|\s*Flor\s+Leve|—\s*Flor\s+Leve|-\s*Flor\s+Leve)$/i.test(title.trim())
    ? title.trim()
    : `${normalized} | ${SITE_NAME}`;
}
function truncateClean(text: string, max: number): string {
  if (text.length <= max) return text;
  const slice = text.slice(0, max);
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace > Math.floor(max * 0.5) ? lastSpace : max;
  const result = slice
    .slice(0, cut)
    .trim()
    .replace(/[,;.\-—|:\s]+$/, "");
  return result.length < text.length ? `${result}…` : result;
}

export function stripHtml(input: string): string {
  if (!input) return "";
  if (typeof document === "undefined") {
    return input
      .replace(/<[^>]+>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .replace(/\s+/g, " ")
      .trim();
  }
  const doc = new DOMParser().parseFromString(input, "text/html");
  doc
    .querySelectorAll("script,style,noscript,img,video,iframe,svg,canvas,audio,br")
    .forEach((el) => el.remove());
  const text = doc.body.textContent ?? "";
  return text.replace(/\s+/g, " ").trim();
}

export function summarizeText(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (clean.length <= max) return clean;
  const slice = clean.slice(0, max);
  const lastSpace = slice.lastIndexOf(" ");
  const cut = lastSpace > Math.floor(max * 0.6) ? lastSpace : max;
  const result = slice
    .slice(0, cut)
    .trim()
    .replace(/[,.;:\s]+$/, "");
  return `${result}…`;
}

export function generateSeoTitle(name: string, maxLength = TITLE_LIMIT): string {
  const cleanName = normalizeProductSeoTitle(name);
  if (!cleanName) return "";
  const full = appendSiteBrandSuffix(cleanName);
  if (full.length <= maxLength) return full;
  return truncateClean(full, maxLength);
}

export function generateSeoDescription(
  name: string,
  descriptionHtml: string,
  maxLength = DESCRIPTION_LIMIT,
): string {
  const cleanName = normalizeProductSeoTitle(name);
  const text = stripHtml(descriptionHtml);
  if (text) {
    return summarizeText(text, maxLength);
  }
  if (!cleanName) return "";
  return `${cleanName} na ${SITE_NAME}. Beleza, praticidade e cuidado para sua rotina.`;
}
