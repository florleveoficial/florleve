// Cliente tipado da API pública do Worker (florleve-api).
// Usado SOMENTE quando a feature flag correspondente está ligada;
// o chamador (repository) aplica fallback controlado para Supabase.
// - Timeout razoável (ETAPA 21): nunca espera indefinidamente.
// - Valida envelope {ok:true} (erros 4xx/5xx e ok:false viram exceção).

import { workerApiBase } from "./feature-flags";

export const WORKER_TIMEOUT_MS = 10000;

export type WorkerPage<T> = {
  ok: boolean;
  data: T[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

export type WorkerCategory = {
  id: string;
  slug: string;
  name: string;
  description: string;
  image: string | null;
  active: number;
  sort_order: number;
};

export type WorkerProduct = {
  id: string;
  slug: string;
  name: string;
  price: number;
  images: string[];
  [key: string]: unknown;
};

export type WorkerReview = {
  id: string;
  customer_name: string;
  title: string;
  comment: string;
  rating: number;
  created_at: string;
  images: string[];
};

async function getJson<T>(path: string, timeoutMs = WORKER_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${workerApiBase()}${path}`, {
      headers: { Accept: "application/json" },
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Worker API ${res.status} em ${path}`);
    }
    const body = (await res.json()) as T & { ok?: boolean };
    if (body && typeof body === "object" && "ok" in body && body.ok !== true) {
      throw new Error(`Worker API negou em ${path}`);
    }
    return body as T;
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`Worker API timeout em ${path}`);
    }
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

export function fetchWorkerProducts(
  page = 1,
  limit = 24,
  category?: string,
  q?: string,
): Promise<WorkerPage<WorkerProduct>> {
  const params = new URLSearchParams({ page: String(page), limit: String(limit) });
  if (category) params.set("category", category);
  if (q) params.set("q", q);
  return getJson<WorkerPage<WorkerProduct>>(`/api/products?${params.toString()}`);
}

export function fetchWorkerProduct(slug: string): Promise<{ ok: boolean; data: WorkerProduct }> {
  return getJson(`/api/products/${encodeURIComponent(slug)}`);
}

export function fetchWorkerCategories(): Promise<{ ok: boolean; data: WorkerCategory[] }> {
  return getJson("/api/categories");
}

export function fetchWorkerReviews(
  productId: string,
  page = 1,
  limit = 10,
): Promise<WorkerPage<WorkerReview>> {
  return getJson<WorkerPage<WorkerReview>>(
    `/api/reviews/${encodeURIComponent(productId)}?page=${page}&limit=${limit}`,
  );
}
