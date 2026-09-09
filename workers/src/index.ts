// florleve-api — leitura pública da vitrine via D1 (+ cache CDN).
// Fluxo: React/Vite -> Worker -> D1 (nunca D1 direto do navegador).
// Escrita Admin e uploads: etapas futuras (501 por enquanto).

import { corsHeaders, fail, ok } from "./lib/http";
import { cachedJson } from "./lib/cache";
import { clientKey, isRateLimited } from "./lib/rate-limit";
import type { WorkerEnv } from "./lib/auth";

const MAX_LIMIT = 50;
const MAX_PAGE = 1000;
const DEFAULT_LIST_LIMIT = 24;
const DEFAULT_REVIEWS_LIMIT = 10;
const MAX_GALLERY_IMAGES = 20;

function parsePaging(url: URL, def: number): { page: number; limit: number } | null {
  const page = Math.max(1, Math.floor(Number(url.searchParams.get("page") ?? 1)) || 1);
  const limit = Math.floor(Number(url.searchParams.get("limit") ?? def)) || def;
  if (!Number.isFinite(page) || !Number.isFinite(limit)) return null;
  if (limit < 1 || limit > MAX_LIMIT) return null;
  if (page > MAX_PAGE) return null;
  return { page, limit };
}

function isUuidish(value: string): boolean {
  // IDs reais são UUIDs; aceita também tokens alfanuméricos curtos para
  // robustez (queries são parametrizadas — sem risco de SQL injection).
  return value.length >= 1 && value.length <= 64 && /^[A-Za-z0-9-_]+$/.test(value);
}

function isSlug(value: string): boolean {
  return value.length >= 1 && value.length <= 120 && /^[a-z0-9-]+$/i.test(value);
}

function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value);
  } catch {
    return null;
  }
}

// Colunas PÚBLICAS de produto (NUNCA cost_price / internos).
const PRODUCT_COLUMNS = [
  "id",
  "slug",
  "sku",
  "name",
  "short_description",
  "description",
  "price",
  "compare_at_price",
  "category_id",
  "stock",
  "status",
  "rating",
  "reviews_count",
  "sold_count",
  "is_featured",
  "is_offer",
  "is_new",
  "is_best_seller",
  "is_available",
  "free_shipping",
  "installments",
  "image",
  "gallery_json",
  "description_images_json",
  "video_url",
  "checkout_url",
  "has_variants",
  "seo_title",
  "seo_description",
  "created_at",
  "updated_at",
].join(", ");

function withImages<T extends { image?: string | null; gallery_json?: string | null }>(
  row: T,
): Omit<T, "gallery_json"> & { images: string[] } {
  let gallery: string[] = [];
  try {
    const parsed: unknown = JSON.parse(row.gallery_json ?? "[]");
    if (Array.isArray(parsed)) gallery = parsed.filter((v): v is string => typeof v === "string");
  } catch {
    gallery = [];
  }
  // Cap anti-bloat: galeria anormalmente grande não infla a resposta.
  const images = [row.image, ...gallery]
    .filter((v): v is string => Boolean(v))
    .slice(0, MAX_GALLERY_IMAGES);
  const { gallery_json: _drop, ...rest } = row;
  return { ...rest, images };
}

function totalPages(total: number, limit: number): number {
  return Math.max(1, Math.ceil(total / limit));
}

// Allowlist de settings públicas: a tabela SÓ deve conter chaves públicas,
// mas a API nunca vaza uma chave que um dia entre aqui por engano.
const PUBLIC_SETTING_KEYS = new Set([
  "logo",
  "favicon",
  "store_name",
  "whatsapp",
  "email",
  "instagram",
  "tiktok",
  "facebook",
  "about_text",
]);

async function handleProducts(
  req: Request,
  env: WorkerEnv,
  cors: Record<string, string>,
  requestId: string,
) {
  const url = new URL(req.url);
  const paging = parsePaging(url, DEFAULT_LIST_LIMIT);
  if (!paging) return fail("invalid_pagination", cors, requestId);
  const category = (url.searchParams.get("category") ?? "").trim();
  const featured = url.searchParams.get("featured");
  const activeOnly = (url.searchParams.get("active") ?? "1") !== "0";
  const q = (url.searchParams.get("q") ?? "").trim().slice(0, 80);
  if (category && !isSlug(category)) return fail("invalid_category", cors, requestId);
  if (featured !== null && featured !== "0" && featured !== "1") {
    return fail("invalid_featured", cors, requestId);
  }

  return cachedJson(
    req,
    120,
    async () => {
      let categoryId: string | null = null;
      if (category) {
        const cat = await env.DB.prepare(
          "SELECT id FROM categories WHERE slug = ?1 AND active = 1",
        )
          .bind(category)
          .first<{ id: string }>();
        if (!cat) {
          return {
            status: 200,
            body: { ok: true, data: [], page: paging.page, limit: paging.limit, total: 0, totalPages: 1 },
          };
        }
        categoryId = cat.id;
      }
      const where: string[] = [];
      const params: (string | number)[] = [];
      if (activeOnly) {
        where.push("status = 'active' AND is_available = 1");
      }
      if (categoryId) {
        where.push("category_id = ?" + (params.length + 1));
        params.push(categoryId);
      }
    if (featured === "1") where.push("is_featured = 1");
    if (q) {
      // LIKE com escape (% _ \): busca textual simples. Nota: SQLite LIKE é
      // case-insensitive só para ASCII (acentos exigem match exato),
      // comportamento próximo ao ilike usado hoje.
      const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
      where.push("(name LIKE ?" + (params.length + 1) + " ESCAPE '\\' OR sku LIKE ?" + (params.length + 2) + " ESCAPE '\\' OR short_description LIKE ?" + (params.length + 3) + " ESCAPE '\\')");
      params.push(like, like, like);
    }
    const clause = where.length ? `WHERE ${where.join(" AND ")}` : "";

      const totalRow = await env.DB.prepare(`SELECT COUNT(*) AS total FROM products ${clause}`)
        .bind(...params)
        .first<{ total: number }>();
      const total = Number(totalRow?.total ?? 0);
      const offset = (paging.page - 1) * paging.limit;
      const rows = await env.DB.prepare(
        `SELECT ${PRODUCT_COLUMNS} FROM products ${clause} ORDER BY created_at DESC LIMIT ?${params.length + 1} OFFSET ?${params.length + 2}`,
      )
        .bind(...params, paging.limit, offset)
        .all();
      return {
        status: 200,
        body: {
          ok: true,
          data: (rows.results ?? []).map(withImages),
          page: paging.page,
          limit: paging.limit,
          total,
          totalPages: totalPages(total, paging.limit),
        },
      };
    },
    cors,
    { "X-Request-ID": requestId },
  );
}

async function handleProductDetail(
  req: Request,
  env: WorkerEnv,
  cors: Record<string, string>,
  requestId: string,
  slug: string,
) {
  if (!isSlug(slug)) return fail("invalid_slug", cors, requestId);
  return cachedJson(
    req,
    120,
    async () => {
      const row = await env.DB.prepare(`SELECT ${PRODUCT_COLUMNS} FROM products WHERE slug = ?1`)
        .bind(slug)
        .first();
      if (!row) return { status: 404, body: { ok: false, error: { code: "not_found", message: "Produto não encontrado." } } };
      const product = withImages(row as Record<string, string | null>);
      let variants: unknown[] = [];
      if (Number((product as Record<string, unknown>)["has_variants"] ?? 0) === 1) {
        const v = await env.DB.prepare(
          "SELECT id, title, sku, price, compare_at_price, stock, option_values_json, image_url, is_active FROM product_variants WHERE product_id = ?1 AND is_active = 1",
        )
          .bind(String(product.id))
          .all();
        variants = v.results ?? [];
      }
      return { status: 200, body: { ok: true, data: { ...product, variants } } };
    },
    cors,
    { "X-Request-ID": requestId },
  );
}

async function handleCategories(
  req: Request,
  env: WorkerEnv,
  cors: Record<string, string>,
  requestId: string,
) {
  return cachedJson(
    req,
    300,
    async () => {
      const rows = await env.DB.prepare(
        "SELECT id, slug, name, description, image, active, sort_order FROM categories WHERE active = 1 ORDER BY sort_order ASC",
      ).all();
      return { status: 200, body: { ok: true, data: rows.results ?? [] } };
    },
    cors,
    { "X-Request-ID": requestId },
  );
}

async function handleReviews(
  req: Request,
  env: WorkerEnv,
  cors: Record<string, string>,
  requestId: string,
  productId: string,
) {
  if (!isUuidish(productId)) return fail("invalid_product_id", cors, requestId);
  const url = new URL(req.url);
  const paging = parsePaging(url, DEFAULT_REVIEWS_LIMIT);
  if (!paging) return fail("invalid_pagination", cors, requestId);

  return cachedJson(
    req,
    120,
    async () => {
      const totalRow = await env.DB.prepare(
        "SELECT COUNT(*) AS total FROM reviews WHERE product_id = ?1 AND approved = 1",
      )
        .bind(productId)
        .first<{ total: number }>();
      const total = Number(totalRow?.total ?? 0);
      const offset = (paging.page - 1) * paging.limit;
      const rows = await env.DB.prepare(
        "SELECT id, customer_name, title, comment, rating, created_at, featured, image_urls_json FROM reviews WHERE product_id = ?1 AND approved = 1 ORDER BY created_at DESC LIMIT ?2 OFFSET ?3",
      )
        .bind(productId, paging.limit, offset)
        .all();
      const data = (rows.results ?? []).map((r) => {
        const row = r as Record<string, unknown>;
        let images: string[] = [];
        try {
          const parsed: unknown = JSON.parse(String(row["image_urls_json"] ?? "[]"));
          if (Array.isArray(parsed)) {
            images = parsed.filter((v): v is string => typeof v === "string").slice(0, MAX_GALLERY_IMAGES);
          }
        } catch {
          images = [];
        }
        return {
          id: row["id"],
          customer_name: row["customer_name"],
          title: row["title"],
          comment: row["comment"],
          rating: row["rating"],
          created_at: row["created_at"],
          featured: row["featured"],
          images,
        };
      });
      return {
        status: 200,
        body: {
          ok: true,
          data,
          page: paging.page,
          limit: paging.limit,
          total,
          totalPages: totalPages(total, paging.limit),
        },
      };
    },
    cors,
    { "X-Request-ID": requestId },
  );
}

async function handleSettings(
  req: Request,
  env: WorkerEnv,
  cors: Record<string, string>,
  requestId: string,
) {
  return cachedJson(
    req,
    300,
    async () => {
      const rows = await env.DB.prepare("SELECT key, value FROM public_settings").all();
      const settings: Record<string, string> = {};
      for (const r of (rows.results ?? []) as Array<{ key: string; value: string }>) {
        if (PUBLIC_SETTING_KEYS.has(r.key)) settings[r.key] = r.value;
      }
      return { status: 200, body: { ok: true, data: settings } };
    },
    cors,
    { "X-Request-ID": requestId },
  );
}

async function handleBanners(
  req: Request,
  env: WorkerEnv,
  cors: Record<string, string>,
  requestId: string,
) {
  return cachedJson(
    req,
    300,
    async () => {
      const rows = await env.DB.prepare(
        "SELECT id, name, desktop_image, mobile_image, title, subtitle, link, sort_order, active FROM banners WHERE active = 1 ORDER BY sort_order ASC",
      ).all();
      return { status: 200, body: { ok: true, data: rows.results ?? [] } };
    },
    cors,
    { "X-Request-ID": requestId },
  );
}

export default {
  async fetch(req: Request, env: WorkerEnv): Promise<Response> {
    const startedAt = Date.now();
    const requestId = crypto.randomUUID();
    const cors = corsHeaders(req, env);
    const url = new URL(req.url);
    let status = 200;

    try {
      if (req.method === "OPTIONS") {
        return new Response(null, { status: 204, headers: cors });
      }

      if (url.pathname === "/api/health" && req.method === "GET") {
        return ok(
          {
            service: "florleve-api",
            environment: env.ENVIRONMENT ?? "dev",
            timestamp: new Date().toISOString(),
          },
          cors,
          requestId,
        );
      }

      if (req.method !== "GET") {
        const res = fail("method_not_allowed", cors, requestId);
        res.headers.set("Allow", "GET, OPTIONS");
        return res;
      }

      // Rate limit leve contra abuso casual nas leituras (best-effort).
      if (isRateLimited(`r:${clientKey(req)}`, 300, 60_000)) {
        const res = fail("rate_limited", cors, requestId, 429);
        res.headers.set("Retry-After", "60");
        return res;
      }

      let res: Response;
      if (url.pathname === "/api/products") {
        res = await handleProducts(req, env, cors, requestId);
      } else if (url.pathname.startsWith("/api/products/")) {
        const slug = safeDecode(url.pathname.slice("/api/products/".length).split("/")[0] ?? "");
        res = slug == null ? fail("invalid_slug", cors, requestId) : await handleProductDetail(req, env, cors, requestId, slug);
      } else if (url.pathname === "/api/categories") {
        res = await handleCategories(req, env, cors, requestId);
      } else if (url.pathname.startsWith("/api/reviews/")) {
        const productId = safeDecode(url.pathname.slice("/api/reviews/".length).split("/")[0] ?? "");
        res = productId == null ? fail("invalid_product_id", cors, requestId) : await handleReviews(req, env, cors, requestId, productId);
      } else if (url.pathname === "/api/settings") {
        res = await handleSettings(req, env, cors, requestId);
      } else if (url.pathname === "/api/banners") {
        res = await handleBanners(req, env, cors, requestId);
      } else {
        res = fail("not_found", cors, requestId);
      }
      status = res.status;
      // Respostas vindas do cache têm headers imutáveis e NÃO carregam
      // ACAO (removido antes de cachear): reconstrói aplicando o ACAO
      // da origem atual + request id, sem alterar o que está cacheado.
      const withId = new Response(res.body, res);
      const allowOrigin = cors["Access-Control-Allow-Origin"];
      if (allowOrigin) withId.headers.set("Access-Control-Allow-Origin", allowOrigin);
      withId.headers.set("X-Request-ID", requestId);
      return withId;
    } catch (error) {
      // Nunca vaza stack trace para o cliente; detalhe só no log do Worker.
      console.error(`[${requestId}] ${req.method} ${url.pathname} failed`, error);
      status = 500;
      return fail("internal_error", cors, requestId);
    } finally {
      // Log mínimo, sem PII/headers/body: rota, status e tempo.
      console.log(`[${requestId}] ${req.method} ${url.pathname} ${status} ${Date.now() - startedAt}ms`);
    }
  },
};
