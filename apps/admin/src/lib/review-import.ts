import { supabase } from "@florleve/shared/integrations/supabase/client";
import { logUnknownError } from "@florleve/shared/lib/utils";

// Importação de avaliações AliExpress/Shopee — camada do frontend.
// O trabalho pesado acontece na Edge Function `import-product-reviews`.
// O frontend nunca busca marketplaces nem guarda secrets.

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export type Marketplace = "aliexpress" | "shopee";
export type ReviewSourceFilter = "all" | "customer" | Marketplace;

export const SOURCE_LABELS: Record<string, string> = {
  customer: "Clientes",
  aliexpress: "AliExpress",
  shopee: "Shopee",
};

export function sourceLabel(source: string | null | undefined): string {
  return SOURCE_LABELS[source ?? "customer"] ?? "Clientes";
}

export function importedFromLabel(source: string | null | undefined): string | null {
  if (source === "aliexpress") return "Importada do AliExpress";
  if (source === "shopee") return "Importada da Shopee";
  return null;
}

// Prévia local para exibir "Detectado automaticamente". O SERVIDOR redetecta
// de forma autoritativa (com redirects e anti-SSRF) — nunca confiamos nisto.
export function detectMarketplacePreview(rawUrl: string): Marketplace | null {
  let host = "";
  try {
    host = new URL(rawUrl.trim()).hostname.toLowerCase();
  } catch {
    return null;
  }
  if (/(^|\.)aliexpress\.[a-z.]+$/.test(host)) return "aliexpress";
  if (/(^|\.)shopee\.[a-z.]+$/.test(host) || host === "shope.ee") return "shopee";
  return null;
}

export type ReviewImportOptions = {
  productId: string;
  sourceUrl: string;
  limit: number;
  minRating: number;
  onlyWithText: boolean;
  onlyWithImages: boolean;
  importImages: boolean;
};

export type ReviewImportSummary = {
  job_id: string;
  status: string;
  marketplace: Marketplace;
  product_id: string;
  found: number;
  imported: number;
  duplicates: number;
  ignored: number;
};

export type ReviewImportJob = {
  id: string;
  product_id: string;
  marketplace: string;
  source_url: string;
  status: "pending" | "processing" | "completed" | "failed";
  requested_limit: number;
  found_count: number;
  imported_count: number;
  duplicate_count: number;
  ignored_count: number;
  error_message: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
};

const SESSION_EXPIRED_MESSAGE = "Sua sessão expirou. Entre novamente.";

// Metadados de diagnóstico (nunca tokens, keys ou senhas).
function logAuthMeta(context: string, meta: Record<string, unknown>): void {
  console.debug(`[review-import:${context}]`, meta);
}

function functionsBaseUrl(): string {
  const url = String(import.meta.env["VITE_SUPABASE_URL"] ?? "").replace(/\/+$/, "");
  return `${url}/functions/v1`;
}

function invokeStatus(error: unknown): number | null {
  if (typeof error === "object" && error !== null && "status" in error) {
    const status = (error as { status?: unknown }).status;
    return typeof status === "number" ? status : null;
  }
  return null;
}

async function invokeErrorPayload(
  error: unknown,
): Promise<{ message: string | null; code: string | null }> {
  if (typeof error !== "object" || error === null || !("context" in error)) {
    return { message: null, code: null };
  }
  try {
    const context = (error as { context?: unknown }).context;
    const response = context as Response;
    if (!response || typeof response.clone !== "function") return { message: null, code: null };
    const payload = (await response.clone().json()) as { error?: unknown; code?: unknown };
    return {
      message: typeof payload.error === "string" && payload.error ? payload.error : null,
      code: typeof payload.code === "string" && payload.code ? payload.code : null,
    };
  } catch {
    return { message: null, code: null };
  }
}

// Mapeamento de códigos do backend (§14). PROVIDER_REQUIRED usa a mensagem do
// servidor (que já vem com o nome do marketplace); os demais usam o texto fixo.
const CODE_MESSAGES: Record<string, string> = {
  PROVIDER_TIMEOUT: "O serviço de importação demorou para responder. Tente novamente.",
  PROVIDER_RATE_LIMIT:
    "O serviço de importação atingiu o limite temporário. Aguarde e tente novamente.",
  PROVIDER_UNAUTHORIZED:
    "Serviço de importação não autorizado. Verifique a configuração no servidor.",
  PROVIDER_PAYMENT_REQUIRED: "Serviço de importação sem créditos. Verifique a conta do provider.",
  PROVIDER_FORBIDDEN: "Acesso negado pelo serviço de importação. Verifique as permissões do token.",
  NO_REVIEWS_FOUND: "Nenhuma avaliação foi encontrada para este produto.",
  SOURCE_BLOCKED: "Essa fonte bloqueou a importação direta.",
  INVALID_PROVIDER_RESPONSE: "Não foi possível processar as avaliações retornadas.",
};

function friendlyError(
  status: number | null,
  serverMessage: string | null,
  code: string | null,
): Error {
  if (code && CODE_MESSAGES[code]) return new Error(CODE_MESSAGES[code]);
  // Mensagem amigável vinda do backend tem prioridade (já é PT-BR e segura).
  if (serverMessage) return new Error(serverMessage);
  switch (status) {
    case 401:
      return new Error(SESSION_EXPIRED_MESSAGE);
    case 403:
      return new Error("Você não tem permissão para importar avaliações.");
    case 409:
    case 429:
      return new Error("Já existe uma importação em andamento para este produto e fonte.");
    case 400:
    case 422:
      return new Error("Não foi possível processar essa URL.");
    default:
      return new Error("Não foi possível buscar as avaliações nesta fonte agora.");
  }
}

function parseSummary(data: unknown): ReviewImportSummary {
  const payload = data as (ReviewImportSummary & { error?: string }) | null;
  if (!payload || payload.error || !payload.job_id) {
    throw new Error(
      typeof payload?.error === "string" && payload.error
        ? payload.error
        : "Não foi possível buscar as avaliações nesta fonte agora.",
    );
  }
  return payload;
}

export async function startReviewImport(
  options: ReviewImportOptions,
): Promise<ReviewImportSummary> {
  const payload = {
    product_id: options.productId,
    source_url: options.sourceUrl,
    limit: options.limit,
    min_rating: options.minRating,
    only_with_text: options.onlyWithText,
    only_with_images: options.onlyWithImages,
    import_images: options.importImages,
  };

  // 1. Sessão precisa existir ANTES do invoke (sem ela o gateway devolve 401).
  const {
    data: { session },
    error: sessionError,
  } = await supabase.auth.getSession();
  logAuthMeta("session", {
    hasSession: Boolean(session),
    hasUser: Boolean(session?.user?.id),
    expiresAt: session?.expires_at ?? null,
    authError: sessionError?.message ?? null,
  });
  if (sessionError || !session?.access_token) {
    logUnknownError("review-import-no-session", sessionError ?? new Error("empty session"));
    throw new Error(SESSION_EXPIRED_MESSAGE);
  }

  // 2. Valida o usuário; tenta refresh transparente se o token falhar.
  let accessToken = session.access_token;
  const { error: userError } = await supabase.auth.getUser();
  if (userError) {
    logAuthMeta("getUser-failed", { message: userError.message });
    const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
    if (refreshError || !refreshed.session?.access_token) {
      logUnknownError("review-import-refresh", refreshError ?? userError);
      throw new Error(SESSION_EXPIRED_MESSAGE);
    }
    accessToken = refreshed.session.access_token;
  }

  // 3. Tentativa oficial via client.
  try {
    const { data, error } = await supabase.functions.invoke("import-product-reviews", {
      body: payload,
    });
    if (!error) return parseSummary(data);
    const status = invokeStatus(error);
    const { message: serverMessage, code } = await invokeErrorPayload(error);
    logAuthMeta("invoke-error", { status, code, message: serverMessage });
    // 401 com sessão válida: tenta fetch explícito (diagnostica invoke x sessão).
    if (status === 401) {
      return await invokeWithExplicitToken(payload, accessToken);
    }
    throw friendlyError(status, serverMessage, code);
  } catch (error) {
    if (error instanceof Error && error.message !== "Failed to fetch") throw error;
    // Erro de rede no invoke: última tentativa via fetch explícito.
    if (error instanceof Error) {
      logAuthMeta("invoke-network", { message: error.message });
      return await invokeWithExplicitToken(payload, accessToken);
    }
    throw error;
  }
}

// Chamada explícita com o access token em memória (nunca logado, salvo ou
// exibido). Se funcionar, o problema estava no functions.invoke; se der 401,
// a sessão é inválida no servidor.
async function invokeWithExplicitToken(
  payload: Record<string, unknown>,
  accessToken: string,
): Promise<ReviewImportSummary> {
  let response: Response;
  try {
    response = await fetch(`${functionsBaseUrl()}/import-product-reviews`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: String(import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? ""),
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    });
  } catch (error) {
    logUnknownError("review-import-fetch", error);
    throw new Error("Não foi possível buscar as avaliações nesta fonte agora.");
  }
  if (response.ok) return parseSummary(await response.json().catch(() => null));
  let serverMessage: string | null = null;
  let code: string | null = null;
  try {
    const body = (await response.json()) as { error?: unknown; msg?: unknown; code?: unknown };
    if (typeof body.error === "string" && body.error) serverMessage = body.error;
    else if (typeof body.msg === "string" && body.msg) serverMessage = body.msg;
    if (typeof body.code === "string" && body.code) code = body.code;
  } catch {
    // Corpo ilegível: usa mensagem por status.
  }
  logAuthMeta("explicit-error", { status: response.status, code, message: serverMessage });
  throw friendlyError(response.status, serverMessage, code);
}

export async function getReviewImportJob(jobId: string): Promise<ReviewImportJob | null> {
  const { data, error } = await db
    .from("review_import_jobs")
    .select("*")
    .eq("id", jobId)
    .maybeSingle();
  if (error) {
    logUnknownError("review-import-job", error);
    return null;
  }
  return (data ?? null) as ReviewImportJob | null;
}

export type ProductReviewSource = {
  id: string;
  product_id: string;
  marketplace: string;
  source_product_id: string;
  source_url: string;
  auto_sync_enabled: boolean;
  last_import_at: string | null;
  last_sync_at: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
  importedCount?: number;
};

export async function getProductReviewSources(productId: string): Promise<ProductReviewSource[]> {
  const { data, error } = await db
    .from("product_review_sources")
    .select(
      "id, product_id, marketplace, source_product_id, source_url, auto_sync_enabled, last_import_at, last_sync_at, active, created_at, updated_at",
    )
    .eq("product_id", productId)
    .order("created_at", { ascending: false });
  if (error) {
    logUnknownError("review-sources-load", error);
    return [];
  }
  const sources = (data ?? []) as ProductReviewSource[];
  await Promise.all(
    sources.map(async (source) => {
      const count = await db
        .from("reviews")
        .select("id", { count: "exact", head: true })
        .eq("product_id", productId)
        .eq("is_imported", true)
        .eq("source", source.marketplace)
        .eq("source_product_id", source.source_product_id);
      source.importedCount =
        typeof count.count === "number"
          ? count.count
          : Array.isArray(count.data)
            ? count.data.length
            : 0;
    }),
  );
  return sources;
}

export async function deleteReviewSource(id: string): Promise<void> {
  const { error } = await db.from("product_review_sources").delete().eq("id", id);
  if (error) throw new Error("Não foi possível desconectar a fonte.");
}

export async function deleteImportedReviews(productId: string): Promise<number> {
  const existing = await db
    .from("reviews")
    .select("id")
    .eq("product_id", productId)
    .eq("is_imported", true);
  if (existing.error) throw new Error("Não foi possível remover as avaliações importadas.");
  const ids = Array.isArray(existing.data) ? existing.data.map((r: { id: string }) => r.id) : [];
  if (!ids.length) return 0;
  // Exclui em lotes para não estourar limite de URL.
  for (let i = 0; i < ids.length; i += 100) {
    const batch = ids.slice(i, i + 100);
    const { error } = await db.from("reviews").delete().in("id", batch);
    if (error) throw new Error("Não foi possível remover as avaliações importadas.");
  }
  return ids.length;
}
