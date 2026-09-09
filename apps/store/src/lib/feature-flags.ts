// Feature flags da migração Cloudflare — TODAS desligadas por padrão.
// A loja continua lendo 100% do Supabase até ativação explícita e validada.
// Rollback = voltar para false (nenhum dado é movido por estas flags).

function readEnv(name: string): string | undefined {
  try {
    const vite =
      typeof import.meta !== "undefined"
        ? ((import.meta as unknown as { env?: Record<string, string> }).env?.[name] ?? undefined)
        : undefined;
    if (vite !== undefined) return vite;
  } catch {
    // fora do Vite (SSR/testes): cai para process.env abaixo
  }
  if (typeof process !== "undefined") return process.env?.[name];
  return undefined;
}

function flag(name: string): boolean {
  return (readEnv(name) ?? "false").trim().toLowerCase() === "true";
}

/** Ler produtos via Worker/D1 em vez do Supabase. Padrão: false. */
export const USE_CLOUDFLARE_PRODUCTS = flag("VITE_USE_CLOUDFLARE_PRODUCTS");

/** Ler avaliações via Worker/D1 em vez do Supabase. Padrão: false. */
export const USE_CLOUDFLARE_REVIEWS = flag("VITE_USE_CLOUDFLARE_REVIEWS");

/** Ler categorias via Worker/D1 em vez do Supabase. Padrão: false. */
export const USE_CLOUDFLARE_CATEGORIES = flag("VITE_USE_CLOUDFLARE_CATEGORIES");

/** Resolver imagens via R2/CDN em vez do Supabase Storage/base64. Padrão: false. */
export const USE_R2_STORAGE = flag("VITE_USE_R2_STORAGE");

/** Base da API do Worker (ETAPA 1: VITE_CLOUDFLARE_API_URL central, sem espalhar URL).
 * Ex.: https://florleve-api-production.florleve-workers.workers.dev */
export function workerApiBase(): string {
  const base = (readEnv("VITE_CLOUDFLARE_API_URL") ?? "").trim();
  if (!base) {
    throw new Error("VITE_CLOUDFLARE_API_URL não configurada.");
  }
  return base.replace(/\/+$/, "");
}

/** Log de fonte (ETAPA 28): só em desenvolvimento, nunca para o cliente. */
export function logDataSource(source: "cloudflare" | "supabase-fallback", what: string): void {
  try {
    const isDev =
      typeof import.meta !== "undefined"
        ? ((import.meta as unknown as { env?: Record<string, unknown> }).env?.["DEV"] ?? false)
        : true;
    if (isDev) {
      console.debug(`[data-source] ${what}: source=${source}`);
    }
  } catch {
    // nunca quebrar a UI por causa de log
  }
}
