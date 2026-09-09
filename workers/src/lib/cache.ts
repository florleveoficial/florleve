// Cache CDN (Cache API) SOMENTE para GET público com 2xx.
// Regras: nunca 4xx/5xx, nunca Admin/escrita/Auth, chave normalizada
// (querystring ordenada — evita duplicatas e reduz cache poisoning).

export function cacheKey(req: Request): Request {
  const url = new URL(req.url);
  const sorted = new URLSearchParams(
    [...url.searchParams.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)),
  );
  const normalized = new URL(url.pathname + (sorted.toString() ? `?${sorted}` : ""), url.origin);
  return new Request(normalized.toString(), { method: "GET" });
}

export async function cachedJson(
  req: Request,
  ttlSeconds: number,
  build: () => Promise<{ status: number; body: unknown }>,
  cors: Record<string, string>,
  extraHeaders: Record<string, string> = {},
): Promise<Response> {
  const cache = caches.default;
  const key = cacheKey(req);
  const cached = await cache.match(key);
  if (cached) return cached;

  const { status, body } = await build();
  const res = new Response(JSON.stringify(body), {
    status,
    headers: {
      ...cors,
      "Content-Type": "application/json",
      "Cache-Control": `public, max-age=${ttlSeconds}`,
      ...extraHeaders,
    },
  });

  // Só 2xx entram no cache. 4xx passam direto e 5xx jamais
  // (evita envenenar com "not found" transitório ou erro).
  if (status >= 200 && status < 300) {
    // Access-Control-Allow-Origin é por-request (varia com Origin) e NÃO
    // pode ficar congelado no cache: alguns runtimes ignoram Vary: Origin
    // e serviriam ACAO stale (CORS quebraria para outras origens).
    const storable = res.clone();
    storable.headers.delete("access-control-allow-origin");
    await cache.put(key, storable);
  }
  return res;
}
