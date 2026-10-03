export const SITE_NAME = "Flor Leve";
export const SITE_URL = "florleve.com.br";
export const SITE_URL_PRODUCTION = "https://florleve.com.br";
export const PRODUCT_PATH = "produtos";
export const LEGACY_PRODUCT_PATH = "produto";
export const CANONICAL_BASE = SITE_URL_PRODUCTION;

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

export function productCanonicalUrl(slug: string): string {
  return `${CANONICAL_BASE}/${PRODUCT_PATH}/${encodeURIComponent(slug)}`;
}

export function legacyProductAliasUrl(slug: string): string {
  return `${CANONICAL_BASE}/${LEGACY_PRODUCT_PATH}/${encodeURIComponent(slug)}`;
}

export function categoryCanonicalUrl(slug: string): string {
  return `${CANONICAL_BASE}/categoria/${encodeURIComponent(slug)}`;
}

export function pageCanonicalUrl(path = "/"): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${CANONICAL_BASE}${normalized}`;
}

export function isRealHttpImageUrl(value: string | null | undefined): value is string {
  if (!value || typeof value !== "string") return false;
  const trimmed = value.trim();
  return trimmed.startsWith("https://") || trimmed.startsWith("http://");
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

/**
 * Resolve o <title> de um produto sem duplicar o nome da marca.
 * O campo salvo no admin já costuma conter "| Flor Leve".
 */
export function resolveProductSeoTitle(
  name: string,
  seoTitle?: string | null,
  maxLength = TITLE_LIMIT,
): string {
  const custom = seoTitle?.trim();
  if (custom) {
    const resolved = appendSiteBrandSuffix(custom);
    return truncateClean(resolved, maxLength);
  }
  return generateSeoTitle(name, maxLength);
}

/** Meta description de produto: seo_description -> shortDescription -> resumo da descrição. */
export function resolveProductMetaDescription(
  name: string,
  descriptionHtml: string,
  seoDescription?: string | null,
  shortDescription?: string | null,
  maxLength = DESCRIPTION_LIMIT,
): string {
  const custom = seoDescription?.trim();
  if (custom) return custom;
  const short = shortDescription?.trim();
  if (short) return summarizeText(short, maxLength);
  return generateSeoDescription(name, descriptionHtml, maxLength);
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
