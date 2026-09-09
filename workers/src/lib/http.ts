// Helpers HTTP compartilhados (sem dependências externas).

// Allowlist explícita — NUNCA "*".
// Produção: somente os dois domínios da loja.
// Localhost: somente quando ENVIRONMENT != "production".
// Outros domínios (ex.: deploys Vercel) precisam ser adicionados aqui
// antes do deploy — nunca via wildcard.
const PROD_ORIGINS = ["https://florleve.com.br", "https://www.florleve.com.br"];
const DEV_ORIGINS = ["http://localhost:8080", "http://localhost:8081", "http://localhost:8082", "http://localhost:3000"];

export function corsHeaders(req: Request, env?: { ENVIRONMENT?: string }): Record<string, string> {
  const origin = req.headers.get("origin") ?? "";
  const allowDev = (env?.ENVIRONMENT ?? "dev") !== "production";
  const allowed = allowDev ? [...PROD_ORIGINS, ...DEV_ORIGINS] : PROD_ORIGINS;
  return {
    "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : PROD_ORIGINS[0]!,
    "Access-Control-Allow-Headers": "authorization, content-type",
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    Vary: "Origin",
  };
}

// Headers de segurança para respostas de API (não quebram JSON).
export function securityHeaders(): Record<string, string> {
  return {
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "DENY",
  };
}

export type ApiErrorCode =
  | "not_found"
  | "method_not_allowed"
  | "invalid_pagination"
  | "invalid_slug"
  | "invalid_category"
  | "invalid_featured"
  | "invalid_product_id"
  | "rate_limited"
  | "internal_error";

const ERROR_MESSAGES: Record<ApiErrorCode, string> = {
  not_found: "Recurso não encontrado.",
  method_not_allowed: "Método não permitido.",
  invalid_pagination: "Parâmetros de paginação inválidos.",
  invalid_slug: "Identificador inválido.",
  invalid_category: "Categoria inválida.",
  invalid_featured: "Filtro inválido.",
  invalid_product_id: "Identificador de produto inválido.",
  rate_limited: "Muitas requisições. Tente novamente em instantes.",
  internal_error: "Erro interno. Tente novamente.",
};

export function json(
  data: unknown,
  status = 200,
  cors: Record<string, string>,
  requestId?: string,
): Response {
  const headers: Record<string, string> = {
    ...cors,
    ...securityHeaders(),
    "Content-Type": "application/json",
  };
  if (requestId) headers["X-Request-ID"] = requestId;
  return new Response(JSON.stringify(data), { status, headers });
}

export function ok<T extends Record<string, unknown>>(
  payload: T,
  cors: Record<string, string>,
  requestId?: string,
  status = 200,
): Response {
  return json({ ok: true, ...payload }, status, cors, requestId);
}

export function fail(
  code: ApiErrorCode,
  cors: Record<string, string>,
  requestId?: string,
  status?: number,
): Response {
  const defaultStatus: Record<ApiErrorCode, number> = {
    not_found: 404,
    method_not_allowed: 405,
    invalid_pagination: 400,
    invalid_slug: 400,
    invalid_category: 400,
    invalid_featured: 400,
    invalid_product_id: 400,
    rate_limited: 429,
    internal_error: 500,
  };
  return json(
    { ok: false, error: { code, message: ERROR_MESSAGES[code] } },
    status ?? defaultStatus[code],
    cors,
    requestId,
  );
}
