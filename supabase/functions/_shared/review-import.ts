// Núcleo da importação de avaliações (AliExpress/Shopee).
// SEM imports: reutilizado pela Edge Function e testável via tsc+node.
// O marketplace enviado pelo cliente NUNCA é confiável: o servidor
// redetecta a partir da URL (detectMarketplace) antes de importar.

export type Marketplace = "aliexpress" | "shopee";
export type ReviewSource = "customer" | Marketplace;

// Status padrão de avaliações importadas (centralizado p/ mudança futura).
export const IMPORTED_DEFAULT_STATUS = "approved" as const;
export const IMPORT_BATCH_SIZE = 100;
export const MAX_IMPORT_LIMIT = 500;
export const ALLOWED_LIMITS = [10, 20, 50, 100, 200, 500];

export type ClassifyOk = { ok: true; marketplace: Marketplace; normalizedUrl: string };
export type ClassifyFail = { ok: false; code: string; message: string };
export type ClassifyResult = ClassifyOk | ClassifyFail;

export type ExternalId =
  | { ok: true; marketplace: "aliexpress"; sourceProductId: string }
  | { ok: true; marketplace: "shopee"; sourceProductId: string; shopId: string | null }
  | { ok: false; code: string; message: string };

// Domínios oficiais (inclui compartilhamento/redirect oficial).
const ALIEXPRESS_HOSTS = [
  "aliexpress.com",
  "aliexpress.us",
  "aliexpress.ru",
  "aliexpress.es",
  "aliexpress.fr",
  "aliexpress.it",
  "aliexpress.co.kr",
  "aliexpress.com.tr",
  "a.aliexpress.com",
  "m.aliexpress.com",
  "pt.aliexpress.com",
  "es.aliexpress.com",
];
const SHOPEE_HOSTS = ["shopee.com.br", "shopee.com", "shopee.sg", "shopee.ph", "shopee.com.my"];
const SHOPEE_SHORT_HOSTS = ["shope.ee"];

function isIpLiteral(host: string): boolean {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host)) return true;
  if (/^\[.*\]$/.test(host) || host.includes(":")) return true;
  return false;
}

function isPrivateHost(host: string): boolean {
  const h = host.toLowerCase();
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local")) return true;
  if (h === "127.0.0.1" || h === "::1" || h === "[::1]") return true;
  if (isIpLiteral(h)) {
    const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (v4) {
      const a = Number(v4[1]);
      const b = Number(v4[2]);
      if (a === 10) return true;
      if (a === 172 && b >= 16 && b <= 31) return true;
      if (a === 192 && b === 168) return true;
      if (a === 127) return true;
      if (a === 0) return true;
    }
    return true; // Qualquer outro IP literal: bloqueia por segurança.
  }
  return false;
}

function hostMatches(host: string, exact: string[]): boolean {
  const h = host.toLowerCase();
  return exact.some((d) => h === d || h.endsWith(`.${d}`));
}

const BLOCKED_MESSAGE = "Informe uma URL válida do AliExpress ou Shopee.";

// Validação sintática + anti-SSRF (sem DNS: só allowlist de domínios oficiais
// + bloqueio de scheme/host privado). Redirects são resolvidos no servidor
// (resolveShortUrl) e cada hop passa por esta validação.
export function classifyMarketplaceUrl(rawUrl: string): ClassifyResult {
  const trimmed = String(rawUrl ?? "").trim();
  if (!trimmed || trimmed.length > 2048) {
    return { ok: false, code: "INVALID_URL", message: BLOCKED_MESSAGE };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, code: "INVALID_URL", message: BLOCKED_MESSAGE };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, code: "INVALID_URL", message: BLOCKED_MESSAGE };
  }
  if (isPrivateHost(parsed.hostname)) {
    return { ok: false, code: "BLOCKED_HOST", message: BLOCKED_MESSAGE };
  }
  if (hostMatches(parsed.hostname, ALIEXPRESS_HOSTS)) {
    return { ok: true, marketplace: "aliexpress", normalizedUrl: parsed.toString() };
  }
  if (hostMatches(parsed.hostname, SHOPEE_HOSTS)) {
    return { ok: true, marketplace: "shopee", normalizedUrl: parsed.toString() };
  }
  if (hostMatches(parsed.hostname, SHOPEE_SHORT_HOSTS)) {
    // Encurtada oficial: o servidor resolve o redirect e revalida.
    return { ok: true, marketplace: "shopee", normalizedUrl: parsed.toString() };
  }
  return {
    ok: false,
    code: "UNSUPPORTED_MARKETPLACE",
    message: "Este marketplace ainda não é suportado. Use AliExpress ou Shopee.",
  };
}

export function extractExternalProductId(marketplace: Marketplace, url: string): ExternalId {
  if (marketplace === "aliexpress") {
    const itemMatch = url.match(/\/item\/(\d{5,})(?:\.html|\/|$|\?)/i);
    if (itemMatch?.[1]) {
      return { ok: true, marketplace, sourceProductId: itemMatch[1] };
    }
    const anyLong = url.match(/(\d{8,})/);
    if (anyLong?.[1]) {
      return { ok: true, marketplace, sourceProductId: anyLong[1] };
    }
    return {
      ok: false,
      code: "EXTERNAL_PRODUCT_NOT_FOUND",
      message: "Não foi possível identificar o produto nessa URL.",
    };
  }
  // Shopee: /<slug>-i.<shopId>.<itemId> ou /product/<shop>/<item>
  const dashMatch = url.match(/-i\.(\d+)\.(\d+)/i);
  if (dashMatch?.[1] && dashMatch?.[2]) {
    return {
      ok: true,
      marketplace,
      sourceProductId: dashMatch[2],
      shopId: dashMatch[1],
    };
  }
  const productMatch = url.match(/\/product\/(\d+)\/(\d+)/i);
  if (productMatch?.[1] && productMatch?.[2]) {
    return {
      ok: true,
      marketplace,
      sourceProductId: productMatch[2],
      shopId: productMatch[1],
    };
  }
  return {
    ok: false,
    code: "EXTERNAL_PRODUCT_NOT_FOUND",
    message: "Não foi possível identificar o produto nessa URL.",
  };
}

export type NormalizedReview = {
  productId: string;
  source: Marketplace;
  sourceProductId: string;
  sourceReviewId: string | null;
  authorName: string;
  rating: number;
  comment: string;
  country: string | null;
  language: string | null;
  sourceCreatedAt: string | null;
  verifiedPurchase: false;
  isImported: true;
  media: string[];
};

export type RawReview = {
  externalId?: string | null;
  author?: string | null;
  rating?: number | null;
  text?: string | null;
  images?: string[] | null;
  date?: string | null;
  country?: string | null;
  language?: string | null;
  // Nomes alternativos aceitos de providers HTTP genéricos:
  id?: string | null;
  comment?: string | null;
  photos?: string[] | null;
  createdAt?: string | null;
};

export function normalizeAuthorName(name: string | null | undefined): string {
  const cleaned = String(name ?? "")
    .trim()
    .replace(/\s+/g, " ");
  if (!cleaned) return "Cliente do marketplace";
  return cleaned.slice(0, 60);
}

export function normalizeComment(text: string | null | undefined): string {
  return String(text ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/[ \t]+/g, " ")
    .trim()
    .slice(0, 2000);
}

export function normalizeMedia(images: unknown): string[] {
  if (!Array.isArray(images)) return [];
  const out: string[] = [];
  for (const img of images) {
    // Aceita string legada ou objeto { type, url }. Só imagens https entram
    // em reviews.photos (o componente público renderiza <img>); vídeos são
    // ignorados aqui para não quebrar a UI.
    let url = "";
    let isVideo = false;
    if (typeof img === "string") {
      url = img;
    } else if (img && typeof img === "object") {
      const obj = img as { type?: unknown; url?: unknown };
      if (obj.type !== undefined && obj.type !== "image" && obj.type !== "video") continue;
      if (typeof obj.url !== "string") continue;
      isVideo = obj.type === "video";
      url = obj.url;
    } else {
      continue;
    }
    url = url.trim();
    if (isVideo) continue;
    if (!url.startsWith("https://")) continue;
    if (out.includes(url)) continue;
    out.push(url);
    if (out.length >= 5) break;
  }
  return out;
}

// Fingerprint estável p/ dedup quando a fonte não dá ID (NUNCA usa created_at
// do nosso banco: só dados estáveis da origem).
export function dedupHash(
  source: Marketplace,
  sourceProductId: string,
  author: string,
  rating: number,
  text: string,
  date: string | null,
): string {
  const normalized = [
    source,
    sourceProductId,
    author.toLowerCase().trim(),
    rating,
    text,
    date ?? "",
  ].join("|");
  let hash = 5381;
  for (let i = 0; i < normalized.length; i++) {
    hash = ((hash << 5) + hash + normalized.charCodeAt(i)) >>> 0;
  }
  return `${source}:${hash.toString(16)}`;
}

export function clampLimit(value: unknown): number {
  const n = Math.floor(Number(value));
  if (!Number.isFinite(n) || n < 1) return 50;
  return Math.min(n, MAX_IMPORT_LIMIT);
}

export function sanitizeSourceUrl(url: string): string {
  // Para logs: remove query params (podem conter tokens de afiliado).
  try {
    const parsed = new URL(url);
    return `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
  } catch {
    return url.slice(0, 120);
  }
}

/* -------------------------------------------------------------------------- */
/* Provider externo configurável (nenhuma URL hardcoded, nenhum mock)          */
/* -------------------------------------------------------------------------- */

// Códigos de erro do pipeline (vão na resposta p/ o frontend mapear).
export type ProviderErrorCode =
  | "SOURCE_BLOCKED"
  | "PROVIDER_REQUIRED"
  | "PROVIDER_UNAUTHORIZED"
  | "PROVIDER_FORBIDDEN"
  | "PROVIDER_PAYMENT_REQUIRED"
  | "PROVIDER_UNAVAILABLE"
  | "PROVIDER_TIMEOUT"
  | "PROVIDER_RATE_LIMIT"
  | "INVALID_PROVIDER_RESPONSE"
  | "NO_REVIEWS_FOUND"
  | "EMPTY_SOURCE"
  | "RATE_LIMITED";

export type ProviderMode = "auto" | "external" | "apify" | "scrape";

export function resolveProviderMode(raw: string | null | undefined): ProviderMode {
  const normalized = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (normalized === "external" || normalized === "apify" || normalized === "scrape") {
    return normalized;
  }
  return "auto";
}

// Remove tags HTML (anti-injeção: provider nunca injeta markup/scripts).
export function stripHtmlTags(value: string): string {
  return String(value ?? "").replace(/<[^>]*>/g, "");
}

export function sanitizeExternalId(value: unknown): string | null {
  if (value == null) return null;
  const cleaned = String(value)
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim()
    .slice(0, 120);
  return cleaned || null;
}

// Headers de autenticação configuráveis (não assume Bearer para todo provider).
// REVIEW_IMPORT_AUTH_HEADER (default "Authorization"),
// REVIEW_IMPORT_AUTH_SCHEME (default "Bearer"; vazio = chave pura).
export function buildProviderHeaders(
  apiKey: string,
  headerName?: string,
  scheme?: string | null,
): Record<string, string> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (!apiKey) return headers;
  const name = (headerName ?? "").trim() || "Authorization";
  const authScheme = scheme === undefined || scheme === null ? "Bearer" : scheme.trim();
  headers[name] = authScheme ? `${authScheme} ${apiKey}` : apiKey;
  return headers;
}

// Contrato de RESPOSTA do provider (documentado; campos extras ignorados).
// Aceita forma canônica (source_review_id/author_name/...) e forma legada
// (id/author/text/images/...). Valida tudo (§10); item inválido é ignorado,
// payload com formato quebrado é rejeitado.
export type ValidatedProviderReview = {
  externalId: string | null;
  author: string | null;
  rating: number | null;
  text: string | null;
  images: string[];
  date: string | null;
  country: string | null;
  language: string | null;
};

export type ProviderPayloadCheck =
  { ok: true; reviews: ValidatedProviderReview[]; foundCount: number } | { ok: false };

function asTrimmedString(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  const cleaned = stripHtmlTags(value).trim().slice(0, max);
  return cleaned || null;
}

export function validateProviderPayload(payload: unknown, _limit: number): ProviderPayloadCheck {
  void _limit;
  if (!payload || typeof payload !== "object") return { ok: false };
  const root = payload as { reviews?: unknown };
  if (!Array.isArray(root.reviews)) return { ok: false };
  if (root.reviews.length > 5000) return { ok: false };
  const reviews: ValidatedProviderReview[] = [];
  for (const item of root.reviews) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    // rating canônico + actors reais (Shopee: ratingStar).
    const rating = Math.round(Number(r.rating ?? r.ratingStar));
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) continue;
    const images: string[] = [];
    const rawMedia = r.media ?? r.images ?? r.imageUrls ?? r.photos;
    if (Array.isArray(rawMedia)) {
      for (const m of rawMedia) {
        let url: string | null = null;
        let type: string | null = null;
        if (typeof m === "string") {
          url = m;
        } else if (m && typeof m === "object") {
          const obj = m as { type?: unknown; url?: unknown };
          type = typeof obj.type === "string" ? obj.type : null;
          url = typeof obj.url === "string" ? obj.url : null;
        }
        if (type !== null && type !== "image" && type !== "video") continue;
        if (!url) continue;
        url = url.trim();
        if (!url.startsWith("https://")) continue;
        if (type === "video") continue; // fotos do review: só imagens
        if (!images.includes(url)) images.push(url);
        if (images.length >= 5) break;
      }
    }
    reviews.push({
      // Canônico (source_review_id/author_name/...) + actors reais:
      // Shopee (reviewId/author/comment/region) e AliExpress
      // (reviewId/reviewerName/reviewText/reviewerCountry/reviewedAt/imageUrls).
      externalId: sanitizeExternalId(r.source_review_id ?? r.reviewId ?? r.id),
      author: asTrimmedString(r.author_name ?? r.author ?? r.reviewerName, 120),
      rating,
      text: asTrimmedString(r.comment ?? r.text ?? r.reviewText, 2000),
      images,
      date: asTrimmedString(
        r.source_created_at ?? r.date ?? r.createdAt ?? r.reviewedAt ?? r.createdAt,
        40,
      ),
      country: asTrimmedString(r.country ?? r.region ?? r.reviewerCountry, 60),
      language: asTrimmedString(r.language, 10),
    });
  }
  return { ok: true, reviews, foundCount: root.reviews.length };
}

/* -------------------------------------------------------------------------- */
/* Apify (contratos oficiais — nada hardcoded além dos defaults documentados)  */
/* -------------------------------------------------------------------------- */

export const DEFAULT_SHOPEE_ACTOR = "zen-studio/shopee-product-reviews-scraper";
export const DEFAULT_ALIEXPRESS_ACTOR = "crawlerbros/aliexpress-scraper";
export const APIFY_API_BASE = "https://api.apify.com/v2";

// Converte "username/actor-name" para o formato exigido na URL da API
// (username~actor-name). IDs já convertidos ou crus passam intactos.
export function toApifyActorId(value: string): string {
  const trimmed = String(value ?? "").trim();
  if (!trimmed || trimmed.includes("~")) return trimmed;
  const slash = trimmed.indexOf("/");
  if (slash > 0 && slash < trimmed.length - 1) {
    return `${trimmed.slice(0, slash)}~${trimmed.slice(slash + 1)}`;
  }
  return trimmed;
}

export type ApifyRunOptions = {
  limit: number;
  maxChargeUsd: number;
  timeoutSeconds: number;
};

// Endpoint oficial run-sync-get-dataset-items + travas de custo. O token vai
// SEMPRE no header Authorization (nunca em query string).
export function buildApifyRunUrl(
  actorId: string,
  options: ApifyRunOptions,
  apiBase?: string,
): string {
  const base = (apiBase ?? "").trim().replace(/\/+$/, "") || APIFY_API_BASE;
  const params = new URLSearchParams({
    limit: String(Math.max(1, Math.floor(options.limit))),
    maxItems: String(Math.max(1, Math.floor(options.limit))),
    maxTotalChargeUsd: String(options.maxChargeUsd),
    timeout: String(options.timeoutSeconds),
  });
  return `${base}/acts/${toApifyActorId(actorId)}/run-sync-get-dataset-items?${params.toString()}`;
}
