// Helper central de R2 (ETAPA 15). Nenhum outro módulo deve montar
// key ou URL pública manualmente.
// Upload público AINDA desabilitado (ETAPA 16): só leitura/estrutura.

export const R2_PREFIXES = [
  "products",
  "reviews",
  "banners",
  "categories",
  "videos",
  "uploads",
] as const;

export type R2Prefix = (typeof R2_PREFIXES)[number];

export const R2_ALLOWED_MIME: Record<R2Prefix, string[]> = {
  products: ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"],
  reviews: ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"],
  banners: ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"],
  categories: ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"],
  videos: ["video/mp4", "video/webm"],
  uploads: ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif", "application/pdf"],
};

export const R2_MAX_BYTES: Record<R2Prefix, number> = {
  products: 5 * 1024 * 1024,
  reviews: 5 * 1024 * 1024,
  banners: 5 * 1024 * 1024,
  categories: 2 * 1024 * 1024,
  videos: 100 * 1024 * 1024,
  uploads: 10 * 1024 * 1024,
};

/** key segura: prefixo + nome sanitizado (anti path traversal). */
export function buildKey(prefix: R2Prefix, filename: string): string {
  const safe = filename
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^[.-]+|[.-]+$/g, "")
    .slice(0, 120);
  const unique = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}/${unique}-${safe || "arquivo"}`;
}

/**
 * URL pública do objeto. Usa PUBLIC_CDN_BASE quando configurado
 * (ex.: https://cdn.florleve.com.br); caso contrário retorna null
 * (chamador decide: ainda sem domínio customizado, sem inventar URL).
 */
export function publicUrl(
  env: { PUBLIC_CDN_BASE?: string },
  key: string,
): string | null {
  const base = (env.PUBLIC_CDN_BASE ?? "").trim().replace(/\/+$/, "");
  if (!base) return null;
  return `${base}/${key}`;
}

/** Metadata mínima padronizada para gravar junto ao objeto. */
export function objectMetadata(mime: string, size: number): Record<string, string> {
  return {
    "content-type": mime,
    "content-length": String(size),
    "uploaded-at": new Date().toISOString(),
  };
}
