import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { getCorsHeaders, jsonResponse, createSupabaseClient, verifyAuth } from "../_shared/utils.ts";
import {
  APIFY_API_BASE,
  DEFAULT_ALIEXPRESS_ACTOR,
  DEFAULT_SHOPEE_ACTOR,
  IMPORT_BATCH_SIZE,
  IMPORTED_DEFAULT_STATUS,
  buildApifyRunUrl,
  buildProviderHeaders,
  classifyMarketplaceUrl,
  clampLimit,
  dedupHash,
  extractExternalProductId,
  normalizeAuthorName,
  normalizeComment,
  normalizeMedia,
  resolveProviderMode,
  sanitizeSourceUrl,
  toApifyActorId,
  validateProviderPayload,
  type Marketplace,
  type NormalizedReview,
  type RawReview,
} from "../_shared/review-import.ts";

const ADMIN_EMAIL = "florleveoficial@gmail.com";
const FETCH_TIMEOUT_MS = 20000;

// POST /functions/v1/import-product-reviews
// Somente ADMIN autenticado. O servidor redetecta o marketplace a partir da
// URL (nunca confia no que o cliente envia) e resolve redirects curtos.
serve(async (req) => {
  const cors = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: cors });
  }

  const supabase = createSupabaseClient();
  let jobId: string | null = null;

  try {
    const { user, error: authError } = await verifyAuth(req);
    if (authError) return authError;
    const authUser = user as { id: string; email?: string };
    if ((authUser.email ?? "").trim().toLowerCase() !== ADMIN_EMAIL) {
      return jsonResponse({ error: "Acesso restrito ao administrador." }, 403, cors);
    }

    const body = (await req.json()) as {
      product_id?: string;
      source_url?: string;
      limit?: number;
      min_rating?: number;
      only_with_text?: boolean;
      only_with_images?: boolean;
      import_images?: boolean;
    };

    const productId = String(body.product_id ?? "").trim();
    const rawUrl = String(body.source_url ?? "").trim();
    const limit = clampLimit(body.limit ?? 50);
    const minRating = Math.max(1, Math.min(5, Math.floor(Number(body.min_rating) || 1)));
    const onlyWithText = body.only_with_text === true;
    const onlyWithImages = body.only_with_images === true;
    const importImages = body.import_images !== false;

    if (!productId) return jsonResponse({ error: "Selecione o produto da loja." }, 400, cors);

    const { data: product, error: productError } = await supabase
      .from("products")
      .select("id, name")
      .eq("id", productId)
      .maybeSingle();
    if (productError || !product) {
      return jsonResponse({ error: "Produto da loja não encontrado." }, 400, cors);
    }

    // 1. Detecta marketplace + resolve encurtadas no SERVIDOR.
    const classified = classifyMarketplaceUrl(rawUrl);
    if (!classified.ok) return jsonResponse({ error: classified.message }, 400, cors);
    let marketplace: Marketplace = classified.marketplace;
    let sourceUrl = classified.normalizedUrl;
    try {
      sourceUrl = await resolveShortUrl(sourceUrl);
      const reclassified = classifyMarketplaceUrl(sourceUrl);
      if (!reclassified.ok) return jsonResponse({ error: reclassified.message }, 400, cors);
      marketplace = reclassified.marketplace;
      sourceUrl = reclassified.normalizedUrl;
    } catch {
      // Encurtada oficial sem resolução: impossível extrair o produto.
      if (classified.normalizedUrl.includes("shope.ee")) {
        return jsonResponse(
          {
            error:
              "Não foi possível acessar as avaliações dessa fonte neste momento. Tente novamente mais tarde.",
          },
          422,
          cors,
        );
      }
      // URL direta: segue com a original; os providers tentam com headers
      // apropriados e dão o erro controlado se a fonte bloquear.
    }

    // 2. ID externo real (nunca por nome).
    const external = extractExternalProductId(marketplace, sourceUrl);
    if (!external.ok) return jsonResponse({ error: external.message }, 400, cors);
    const sourceProductId = external.sourceProductId;

    // 3. Rate limit: bloqueia job simultâneo mesmo produto+fonte.
    const { data: running } = await supabase
      .from("review_import_jobs")
      .select("id")
      .eq("product_id", productId)
      .eq("marketplace", marketplace)
      .eq("status", "pending")
      .gte("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString())
      .limit(1);
    const { data: running2 } = await supabase
      .from("review_import_jobs")
      .select("id")
      .eq("product_id", productId)
      .eq("marketplace", marketplace)
      .eq("status", "processing")
      .gte("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString())
      .limit(1);
    if ((running?.length ?? 0) > 0 || (running2?.length ?? 0) > 0) {
      return jsonResponse(
        { error: "Já existe uma importação em andamento para este produto e fonte." },
        409,
        cors,
      );
    }

    // 4. Cria o job.
    const { data: job, error: jobError } = await supabase
      .from("review_import_jobs")
      .insert({
        product_id: productId,
        marketplace,
        source_url: sourceUrl,
        status: "pending",
        requested_limit: limit,
        requested_by: authUser.id,
      })
      .select("id")
      .single();
    if (jobError || !job) throw new Error("JOB_CREATE_FAILED");
    jobId = job.id;

    await supabase
      .from("review_import_jobs")
      .update({ status: "processing", started_at: new Date().toISOString() })
      .eq("id", jobId);
    await logSync(supabase, {
      kind: "import",
      action: "review_import_started",
      entity: "product",
      entity_id: productId,
      success: true,
      message: `Importação iniciada (${marketplace}) por ${authUser.email}. Fonte: ${sanitizeSourceUrl(sourceUrl)}. Limite: ${limit}.`,
    });

    // 5. Busca na fonte (adapters) com retry/backoff.
    const rawReviews = await fetchReviewsFromSource(
      marketplace,
      sourceUrl,
      sourceProductId,
      limit,
      {
        onlyWithText,
        onlyWithImages,
      },
    );

    // 6. Normaliza + filtra.
    let ignored = 0;
    const normalized: NormalizedReview[] = [];
    for (const raw of rawReviews.slice(0, limit)) {
      const rating = Math.max(1, Math.min(5, Math.round(Number(raw.rating) || 0)));
      if (!rating || rating < minRating) {
        ignored += 1;
        continue;
      }
      const comment = normalizeComment(raw.text);
      if (onlyWithText && !comment) {
        ignored += 1;
        continue;
      }
      const media = importImages ? normalizeMedia(raw.images) : [];
      if (onlyWithImages && media.length === 0) {
        ignored += 1;
        continue;
      }
      const authorName = normalizeAuthorName(raw.author);
      const sourceReviewId =
        raw.externalId != null && String(raw.externalId).trim()
          ? String(raw.externalId).trim().slice(0, 120)
          : null;
      normalized.push({
        productId,
        source: marketplace,
        sourceProductId,
        sourceReviewId,
        authorName,
        rating,
        comment,
        country: raw.country?.trim().slice(0, 60) || null,
        language: raw.language?.trim().slice(0, 10) || null,
        sourceCreatedAt: parseSourceDate(raw.date),
        verifiedPurchase: false,
        isImported: true,
        media,
      });
    }

    if (!normalized.length && !ignored) {
      throw new SourceError("Nenhuma avaliação foi encontrada para este produto.", "EMPTY_SOURCE");
    }

    // 7. Dedup em 2 níveis: (source, produto, review_id) + fingerprint.
    const withId = normalized.filter((r) => r.sourceReviewId);
    const withoutId = normalized.filter((r) => !r.sourceReviewId);

    const { data: existingRows } = await supabase
      .from("reviews")
      .select("source_review_id, dedup_hash")
      .eq("source", marketplace)
      .eq("source_product_id", sourceProductId);
    const existingIds = new Set(
      (existingRows ?? []).map((r) => r.source_review_id).filter(Boolean),
    );
    const existingHashes = new Set((existingRows ?? []).map((r) => r.dedup_hash).filter(Boolean));

    const fresh: NormalizedReview[] = [];
    let duplicates = 0;
    for (const review of withId) {
      if (review.sourceReviewId && existingIds.has(review.sourceReviewId)) duplicates += 1;
      else fresh.push(review);
    }
    const hashes = new Map<NormalizedReview, string>();
    for (const review of withoutId) {
      const hash = dedupHash(
        review.source,
        review.sourceProductId,
        review.authorName,
        review.rating,
        review.comment,
        review.sourceCreatedAt,
      );
      if (existingHashes.has(hash)) duplicates += 1;
      else {
        hashes.set(review, hash);
        fresh.push(review);
      }
    }

    // 8. Insert em lotes (batch).
    let imported = 0;
    for (let i = 0; i < fresh.length; i += IMPORT_BATCH_SIZE) {
      const batch = fresh.slice(i, i + IMPORT_BATCH_SIZE).map((review) => ({
        product_id: review.productId,
        customer_name: review.authorName,
        email: null,
        rating: review.rating,
        title: null,
        comment: review.comment || null,
        photos: review.media,
        status: IMPORTED_DEFAULT_STATUS,
        active: IMPORTED_DEFAULT_STATUS === "approved",
        verified: false,
        featured: false,
        likes: 0,
        source: review.source,
        source_url: sourceUrl,
        source_product_id: review.sourceProductId,
        source_review_id: review.sourceReviewId,
        source_created_at: review.sourceCreatedAt,
        country: review.country,
        language: review.language,
        is_imported: true,
        has_media: review.media.length > 0,
        dedup_hash: review.sourceReviewId ? null : (hashes.get(review) ?? null),
      }));
      const { error: insertError } = await supabase.from("reviews").insert(batch);
      if (insertError) {
        // Conflito de unicidade por corrida: conta como duplicada, segue o lote.
        if (String(insertError.code) === "23505") {
          duplicates += batch.length;
          continue;
        }
        throw insertError;
      }
      imported += batch.length;

      // Progresso real gravado no job (frontend faz polling).
      await supabase
        .from("review_import_jobs")
        .update({ found_count: normalized.length, imported_count: imported })
        .eq("id", jobId);
    }

    // 9. Vínculo produto interno <-> fonte (upsert idempotente).
    await supabase.from("product_review_sources").upsert(
      {
        product_id: productId,
        marketplace,
        source_product_id: sourceProductId,
        source_url: sourceUrl,
        last_import_at: new Date().toISOString(),
        active: true,
      },
      { onConflict: "product_id,marketplace,source_product_id" },
    );

    // 10. Recalcula média/quantidade (fonte da verdade: aprovadas+ativas).
    await recomputeProductStats(supabase, productId);

    await supabase
      .from("review_import_jobs")
      .update({
        status: "completed",
        found_count: normalized.length,
        imported_count: imported,
        duplicate_count: duplicates,
        ignored_count: ignored,
        finished_at: new Date().toISOString(),
      })
      .eq("id", jobId);
    await logSync(supabase, {
      kind: "import",
      action: "review_import_completed",
      entity: "product",
      entity_id: productId,
      success: true,
      message: `Importação concluída (${marketplace}). Encontradas: ${normalized.length}. Importadas: ${imported}. Duplicadas: ${duplicates}. Ignoradas: ${ignored}.`,
    });

    return jsonResponse({
      job_id: jobId,
      status: "completed",
      marketplace,
      product_id: productId,
      found: normalized.length,
      imported,
      duplicates,
      ignored,
    }, 200, cors);
  } catch (error) {
    const code = error instanceof SourceError ? error.code : null;
    const friendly =
      error instanceof SourceError
        ? error.message
        : "Não foi possível concluir a importação. Tente novamente mais tarde.";
    console.error("[review-import]", error instanceof Error ? error.message : error);
    if (jobId) {
      await supabase
        .from("review_import_jobs")
        .update({
          status: "failed",
          error_message: friendly,
          finished_at: new Date().toISOString(),
        })
        .eq("id", jobId);
    }
    try {
      await logSync(supabase, {
        kind: "import",
        action: "review_import_failed",
        entity: "product",
        entity_id: null,
        success: false,
        message: null,
        error: error instanceof Error ? error.message.slice(0, 500) : String(error).slice(0, 500),
      });
    } catch {
      // Log é best-effort.
    }
    const status =
      error instanceof SourceError &&
      (error.code === "RATE_LIMITED" || error.code === "PROVIDER_RATE_LIMIT")
        ? 429
        : 422;
    return jsonResponse({ error: friendly, code, job_id: jobId }, status, cors);
  }
});

/* ---------------- providers (desacoplados) ---------------- */

class SourceError extends Error {
  code: string;
  constructor(message: string, code: string) {
    super(message);
    this.code = code;
  }
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  tries = 3,
  baseMs = 800,
  timeoutMs = FETCH_TIMEOUT_MS,
): Promise<Response> {
  let lastError: unknown = null;
  for (let attempt = 1; attempt <= tries; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { ...init, signal: controller.signal });
      clearTimeout(timer);
      if ([429, 502, 503].includes(response.status) && attempt < tries) {
        await sleep(baseMs * attempt);
        continue;
      }
      return response;
    } catch (error) {
      clearTimeout(timer);
      lastError = error;
      if (attempt < tries) await sleep(baseMs * attempt);
    }
  }
  throw lastError instanceof Error ? lastError : new Error("FETCH_FAILED");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Resolve encurtadas oficiais (shope.ee etc.) seguindo redirects manualmente
// (máx. 3 hops), validando cada hop contra SSRF.
async function resolveShortUrl(url: string): Promise<string> {
  let current = url;
  for (let hop = 0; hop < 3; hop++) {
    const check = classifyMarketplaceUrl(current);
    if (!check.ok) throw new SourceError(check.message, check.code);
    const response = await fetchWithRetry(
      current,
      {
        method: "GET",
        redirect: "manual",
        headers: {
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
          "Accept-Language": "pt-BR,pt;q=0.9",
        },
      },
      2,
      500,
    );
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      await response.body?.cancel().catch(() => undefined);
      if (!location) return current;
      current = new URL(location, current).toString();
      continue;
    }
    await response.body?.cancel().catch(() => undefined);
    return current;
  }
  return current;
}

/* ---------------- providers (desacoplados) ---------------- */

function providerRequiredMessage(marketplace: Marketplace): string {
  return marketplace === "shopee"
    ? "Para importar avaliações da Shopee, o serviço de importação precisa ser configurado."
    : "Para importar avaliações do AliExpress por este modo, o serviço de importação precisa ser configurado.";
}

function isProviderConfigured(): boolean {
  return Boolean((Deno.env.get("REVIEW_IMPORT_API_URL") ?? "").trim());
}

function isApifyConfigured(): boolean {
  return Boolean((Deno.env.get("APIFY_TOKEN") ?? "").trim());
}

// Região do storefront a partir do host (pt.aliexpress.com -> pt).
// Fallback "com" (global). Só valores suportados pelo actor.
function aliExpressRegion(sourceUrl: string): string {
  try {
    const host = new URL(sourceUrl).hostname.toLowerCase();
    const sub = host.split(".")[0];
    const supported = [
      "com",
      "us",
      "ru",
      "es",
      "fr",
      "de",
      "it",
      "nl",
      "pt",
      "pl",
      "ar",
      "tr",
      "ko",
      "ja",
      "vi",
      "th",
      "id",
      "he",
    ];
    if (sub && supported.includes(sub) && sub !== "www" && sub !== "m") return sub;
  } catch {
    // URL já validada antes; fallback seguro.
  }
  return "com";
}

// Provider Apify (contratos oficiais, actors configuráveis via ENV).
// Shopee: zen-studio/shopee-product-reviews-scraper
//   input { startUrls:[{url}], starFilter:"all", contentFilter, maxReviewsPerProduct }
// AliExpress: crawlerbros/aliexpress-scraper
//   input { mode:"byReviews", productIds:[id], maxReviewsPerProduct }
// Endpoint: POST /v2/acts/{user~actor}/run-sync-get-dataset-items
// Token SEMPRE no header Authorization (nunca em query). Travas de custo via
// maxItems + maxTotalChargeUsd. Sem mocks: sem token, PROVIDER_REQUIRED.
async function apifyProvider(
  marketplace: Marketplace,
  sourceUrl: string,
  sourceProductId: string,
  limit: number,
  opts?: { onlyWithText?: boolean; onlyWithImages?: boolean },
): Promise<RawReview[]> {
  const startedAt = Date.now();
  const token = (Deno.env.get("APIFY_TOKEN") ?? "").trim();
  if (!token) {
    throw new SourceError(providerRequiredMessage(marketplace), "PROVIDER_REQUIRED");
  }
  const actorRaw =
    marketplace === "shopee"
      ? (Deno.env.get("APIFY_SHOPEE_ACTOR") ?? "").trim() || DEFAULT_SHOPEE_ACTOR
      : (Deno.env.get("APIFY_ALIEXPRESS_ACTOR") ?? "").trim() || DEFAULT_ALIEXPRESS_ACTOR;
  const actorId = toApifyActorId(actorRaw);
  const maxCharge = Number(Deno.env.get("APIFY_MAX_CHARGE_USD") ?? "2");
  const runUrl = buildApifyRunUrl(
    actorId,
    {
      limit,
      maxChargeUsd: Number.isFinite(maxCharge) && maxCharge > 0 ? maxCharge : 2,
      timeoutSeconds: 300,
    },
    (Deno.env.get("APIFY_API_BASE") ?? "").trim() || APIFY_API_BASE,
  );

  const input =
    marketplace === "shopee"
      ? {
          startUrls: [{ url: sourceUrl }],
          starFilter: "all",
          contentFilter: opts?.onlyWithImages
            ? "with media"
            : opts?.onlyWithText
              ? "with comments"
              : "all",
          maxReviewsPerProduct: limit,
        }
      : {
          mode: "byReviews",
          productIds: [sourceProductId],
          maxReviewsPerProduct: limit,
          region: aliExpressRegion(sourceUrl),
        };

  const logMeta = (status: string | number) =>
    console.error("[review-import:provider]", {
      provider: "apify",
      marketplace,
      actor: actorId,
      status,
      elapsedMs: Date.now() - startedAt,
    });

  let response: Response;
  try {
    // Sync com 10 reviews leva dezenas de segundos; 2 tentativas longas.
    response = await fetchWithRetry(
      runUrl,
      {
        method: "POST",
        headers: { ...buildProviderHeaders(token), Accept: "application/json" },
        body: JSON.stringify(input),
      },
      2,
      2000,
      150000,
    );
  } catch (error) {
    const timedOut = error instanceof Error && error.name === "AbortError";
    logMeta(timedOut ? "timeout" : "network");
    throw new SourceError(
      timedOut
        ? "O serviço de importação demorou para responder. Tente novamente."
        : "Não foi possível acessar o serviço de importação. Tente novamente mais tarde.",
      timedOut ? "PROVIDER_TIMEOUT" : "PROVIDER_UNAVAILABLE",
    );
  }
  // Diagnóstico server-side (temporário e seguro): com o MESMO header, chama
  // GET /users/me e registra SOMENTE status/tipo/mensagem. Nunca body de conta,
  // nunca token. Roda apenas quando o run devolve 401/403.
  async function diagnoseApifyAuth(): Promise<{ status: number | string }> {
    try {
      const probe = await fetch(`${APIFY_API_BASE}/users/me`, {
        headers: { ...buildProviderHeaders(token), Accept: "application/json" },
        signal: AbortSignal.timeout(15000),
      });
      await probe.body?.cancel().catch(() => undefined);
      return { status: probe.status };
    } catch (error) {
      return { status: error instanceof Error ? `error:${error.name}` : "error" };
    }
  }

  if (response.status === 401 || response.status === 403) {
    const probe = await diagnoseApifyAuth();
    // Lê o corpo de erro da Apify (type/message públicos) sem vazar segredos.
    let apifyType: string | null = null;
    let apifyMessage: string | null = null;
    try {
      const body = (await response.clone().json()) as {
        error?: { type?: unknown; message?: unknown };
      };
      if (typeof body.error?.type === "string") apifyType = body.error.type.slice(0, 80);
      if (typeof body.error?.message === "string") {
        apifyMessage = body.error.message.slice(0, 200);
      }
    } catch {
      // Corpo ilegível: segue com status + probe.
    }
    console.error("[review-import:provider]", {
      provider: "apify",
      marketplace,
      actor: actorId,
      apify_status: response.status,
      apify_error_type: apifyType,
      apify_error_message: apifyMessage,
      users_me_status: probe.status,
    });
    if (response.status === 403) {
      throw new SourceError(
        "Acesso negado pelo serviço de importação. Verifique as permissões do token.",
        "PROVIDER_FORBIDDEN",
      );
    }
    throw new SourceError(
      "Serviço de importação não autorizado. Verifique a configuração no servidor.",
      "PROVIDER_UNAUTHORIZED",
    );
  }
  if (response.status === 402) {
    logMeta(response.status);
    throw new SourceError(
      "Serviço de importação sem créditos. Verifique a conta do provider.",
      "PROVIDER_PAYMENT_REQUIRED",
    );
  }
  if (response.status === 429) {
    logMeta(response.status);
    throw new SourceError(
      "O serviço de importação atingiu o limite temporário. Aguarde e tente novamente.",
      "PROVIDER_RATE_LIMIT",
    );
  }
  if (!response.ok) {
    logMeta(response.status);
    throw new SourceError(
      "Não foi possível acessar o serviço de importação. Tente novamente mais tarde.",
      "PROVIDER_UNAVAILABLE",
    );
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new SourceError(
      "Não foi possível processar as avaliações retornadas.",
      "INVALID_PROVIDER_RESPONSE",
    );
  }
  // run-sync-get-dataset-items retorna o array de itens direto.
  const normalizedPayload = Array.isArray(payload) ? { reviews: payload } : payload;
  const checked = validateProviderPayload(normalizedPayload, limit);
  if (!checked.ok) {
    throw new SourceError(
      "Não foi possível processar as avaliações retornadas.",
      "INVALID_PROVIDER_RESPONSE",
    );
  }
  logMeta(200);
  if (!checked.reviews.length) {
    throw new SourceError(
      "Nenhuma avaliação foi encontrada para este produto.",
      "NO_REVIEWS_FOUND",
    );
  }
  return checked.reviews.map((r) => ({
    externalId: r.externalId,
    author: r.author,
    rating: r.rating,
    text: r.text,
    images: r.images,
    date: r.date,
    country: r.country,
    language: r.language,
  }));
}

// Seleção: apify = Apify sempre (Shopee direto, AliExpress direto+fallback);
// external = provider genérico; auto = direto primeiro (AliExpress) com
// fallback p/ externo; Shopee usa o externo direto (direto confirmado
// bloqueado); scrape = só direto. Nada é simulado: sem provider configurado,
// o erro é PROVIDER_REQUIRED (mensagem amigável, sem detalhe técnico).
async function fetchReviewsFromSource(
  marketplace: Marketplace,
  sourceUrl: string,
  sourceProductId: string,
  limit: number,
  opts?: { onlyWithText?: boolean; onlyWithImages?: boolean },
): Promise<RawReview[]> {
  const mode = resolveProviderMode(Deno.env.get("REVIEW_IMPORT_PROVIDER"));
  const apifyReady = isApifyConfigured();

  if (mode === "apify") {
    if (!apifyReady) {
      throw new SourceError(providerRequiredMessage(marketplace), "PROVIDER_REQUIRED");
    }
    if (marketplace === "shopee") {
      return await apifyProvider(marketplace, sourceUrl, sourceProductId, limit, opts);
    }
    try {
      return await pageScrapeProvider(marketplace, sourceUrl, limit);
    } catch (error) {
      if (error instanceof SourceError && error.code === "SOURCE_BLOCKED") {
        return await apifyProvider(marketplace, sourceUrl, sourceProductId, limit, opts);
      }
      throw error;
    }
  }

  const configured = isProviderConfigured();

  if (mode === "external" || (marketplace === "shopee" && mode !== "scrape")) {
    if (!configured) {
      throw new SourceError(providerRequiredMessage(marketplace), "PROVIDER_REQUIRED");
    }
    return await externalProvider(marketplace, sourceUrl, sourceProductId, limit);
  }

  try {
    return await pageScrapeProvider(marketplace, sourceUrl, limit);
  } catch (error) {
    if (mode === "scrape") throw error;
    if (error instanceof SourceError && error.code === "SOURCE_BLOCKED" && configured) {
      return await externalProvider(marketplace, sourceUrl, sourceProductId, limit);
    }
    if (
      error instanceof SourceError &&
      error.code === "SOURCE_BLOCKED" &&
      marketplace === "shopee"
    ) {
      throw new SourceError(providerRequiredMessage(marketplace), "PROVIDER_REQUIRED");
    }
    throw error;
  }
}

// Provider externo configurável (contrato documentado — plugue Apify,
// Bright Data ou scraper próprio sem trocar o resto do sistema).
// Request: POST REVIEW_IMPORT_API_URL, Content-Type JSON,
//   { marketplace, url, source_product_id, shop_id?, limit }
// Auth: REVIEW_IMPORT_AUTH_HEADER (default "Authorization") +
//   REVIEW_IMPORT_AUTH_SCHEME (default "Bearer"; vazio = chave pura).
// Nenhuma URL é hardcoded: tudo vem de ENV (somente backend).
async function externalProvider(
  marketplace: Marketplace,
  sourceUrl: string,
  sourceProductId: string,
  limit: number,
): Promise<RawReview[]> {
  const startedAt = Date.now();
  const apiUrl = (Deno.env.get("REVIEW_IMPORT_API_URL") ?? "").trim();
  const apiKey = (Deno.env.get("REVIEW_IMPORT_API_KEY") ?? "").trim();
  if (!apiUrl) {
    throw new SourceError(providerRequiredMessage(marketplace), "PROVIDER_REQUIRED");
  }
  const shopMatch =
    sourceUrl.match(/-i\.(\d+)\.(\d+)/i) ?? sourceUrl.match(/\/product\/(\d+)\/(\d+)/i);
  let response: Response;
  try {
    response = await fetchWithRetry(
      apiUrl,
      {
        method: "POST",
        headers: buildProviderHeaders(
          apiKey,
          Deno.env.get("REVIEW_IMPORT_AUTH_HEADER") ?? undefined,
          Deno.env.get("REVIEW_IMPORT_AUTH_SCHEME") ?? undefined,
        ),
        body: JSON.stringify({
          marketplace,
          url: sourceUrl,
          source_product_id: sourceProductId,
          shop_id: shopMatch?.[1] ?? null,
          limit,
        }),
      },
      3,
      1000,
    );
  } catch (error) {
    // fetchWithRetry só joga em timeout/rede após as tentativas.
    const timedOut = error instanceof Error && error.name === "AbortError";
    console.error("[review-import:provider]", {
      provider: "external",
      marketplace,
      status: timedOut ? "timeout" : "network",
      elapsedMs: Date.now() - startedAt,
    });
    throw new SourceError(
      timedOut
        ? "O serviço de importação demorou para responder. Tente novamente."
        : "Não foi possível acessar o serviço de importação. Tente novamente mais tarde.",
      timedOut ? "PROVIDER_TIMEOUT" : "PROVIDER_UNAVAILABLE",
    );
  }
  if (response.status === 429) {
    console.error("[review-import:provider]", {
      provider: "external",
      marketplace,
      status: 429,
      elapsedMs: Date.now() - startedAt,
    });
    throw new SourceError(
      "O serviço de importação atingiu o limite temporário. Aguarde e tente novamente.",
      "PROVIDER_RATE_LIMIT",
    );
  }
  if (!response.ok) {
    console.error("[review-import:provider]", {
      provider: "external",
      marketplace,
      status: response.status,
      elapsedMs: Date.now() - startedAt,
    });
    throw new SourceError(
      "Não foi possível acessar o serviço de importação. Tente novamente mais tarde.",
      "PROVIDER_UNAVAILABLE",
    );
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new SourceError(
      "Não foi possível processar as avaliações retornadas.",
      "INVALID_PROVIDER_RESPONSE",
    );
  }
  const checked = validateProviderPayload(payload, limit);
  if (!checked.ok) {
    throw new SourceError(
      "Não foi possível processar as avaliações retornadas.",
      "INVALID_PROVIDER_RESPONSE",
    );
  }
  console.error("[review-import:provider]", {
    provider: "external",
    marketplace,
    status: 200,
    elapsedMs: Date.now() - startedAt,
    found: checked.foundCount,
  });
  return checked.reviews.map((r) => ({
    externalId: r.externalId,
    author: r.author,
    rating: r.rating,
    text: r.text,
    images: r.images,
    date: r.date,
    country: r.country,
    language: r.language,
  }));
}

// Provider 2: parsing de página pública (JSON-LD Review). Páginas que exigem
// JS/browser ou bloqueiam bots resultam em erro controlado (sem mock).
async function pageScrapeProvider(
  marketplace: Marketplace,
  sourceUrl: string,
  limit: number,
): Promise<RawReview[]> {
  void marketplace;
  void limit;
  const response = await fetchWithRetry(
    sourceUrl,
    {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
        "Accept-Language": "pt-BR,pt;q=0.9",
        Accept: "text/html",
      },
    },
    2,
    1000,
  );
  if (!response.ok) {
    throw new SourceError(
      "Não foi possível acessar as avaliações dessa fonte neste momento. Tente novamente mais tarde.",
      "SOURCE_BLOCKED",
    );
  }
  const html = await response.text();
  const reviews: RawReview[] = [];
  const jsonLdBlocks = html.match(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  );
  for (const block of jsonLdBlocks ?? []) {
    const inner = block.replace(/^<script[^>]*>/i, "").replace(/<\/script>$/i, "");
    try {
      const parsed = JSON.parse(inner) as
        { review?: unknown; "@graph"?: unknown[] } | Array<{ review?: unknown }>;
      const nodes = Array.isArray(parsed)
        ? parsed
        : [parsed, ...((parsed as { "@graph"?: unknown[] })["@graph"] ?? [])];
      for (const node of nodes) {
        const list = (node as { review?: unknown }).review;
        const items = Array.isArray(list) ? list : list ? [list] : [];
        for (const item of items) {
          const rev = item as {
            author?: { name?: string } | string;
            reviewRating?: { ratingValue?: string | number };
            reviewBody?: string;
            datePublished?: string;
          };
          const author = typeof rev.author === "string" ? rev.author : (rev.author?.name ?? null);
          reviews.push({
            externalId: null,
            author,
            rating: Number(rev.reviewRating?.ratingValue) || null,
            text: rev.reviewBody ?? null,
            images: null,
            date: rev.datePublished ?? null,
            country: null,
            language: null,
          });
        }
      }
    } catch {
      // Bloco JSON-LD inválido: ignora e tenta o próximo.
    }
  }
  if (!reviews.length) {
    throw new SourceError(
      "Não foi possível acessar as avaliações dessa fonte neste momento. Tente novamente mais tarde.",
      "SOURCE_BLOCKED",
    );
  }
  return reviews;
}

function parseSourceDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const time = new Date(String(value).trim()).getTime();
  if (!Number.isFinite(time)) return null;
  return new Date(time).toISOString();
}

// Média/quantidade: fonte da verdade = aprovadas + ativas.
async function recomputeProductStats(
  supabase: ReturnType<typeof createSupabaseClient>,
  productId: string,
): Promise<void> {
  const { data, error } = await supabase
    .from("reviews")
    .select("rating")
    .eq("product_id", productId)
    .eq("status", "approved")
    .eq("active", true);
  if (error || !Array.isArray(data)) return;
  const ratings = data.map((r) => Number(r.rating)).filter((n) => n >= 1 && n <= 5);
  if (!ratings.length) {
    await supabase.from("products").update({ rating: 5.0, reviews: 0 }).eq("id", productId);
    return;
  }
  const avg = ratings.reduce((s, n) => s + n, 0) / ratings.length;
  await supabase
    .from("products")
    .update({ rating: Number(avg.toFixed(1)), reviews: ratings.length })
    .eq("id", productId);
}

async function logSync(
  supabase: ReturnType<typeof createSupabaseClient>,
  entry: {
    kind: string;
    action: string;
    entity: string | null;
    entity_id: string | null;
    success: boolean;
    message: string | null;
    error?: string | null;
  },
): Promise<void> {
  try {
    await supabase.from("sync_logs").insert({
      kind: entry.kind,
      action: entry.action,
      entity: entry.entity,
      entity_id: entry.entity_id,
      success: entry.success,
      message: entry.message,
      error: entry.error ?? null,
    });
  } catch {
    // Log é best-effort.
  }
}


