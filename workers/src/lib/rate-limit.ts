// Rate limiting best-effort por isolate (janela fixa em memória).
// Limitação conhecida: contadores não são globais entre isolates;
// para limite global usar Cloudflare Rate Limiting Rules (dashboard).
// Suficiente contra abuso casual em rotas públicas; rotas de escrita
// exigem auth admin de qualquer forma.

const buckets = new Map<string, { count: number; resetAt: number }>();

export function isRateLimited(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = buckets.get(key);
  if (!entry || now >= entry.resetAt) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    // Evita crescimento ilimitado do Map.
    if (buckets.size > 5000) buckets.clear();
    return false;
  }
  entry.count += 1;
  return entry.count > limit;
}

export function clientKey(req: Request): string {
  return (
    req.headers.get("cf-connecting-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    "unknown"
  );
}
