import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import {
  createSupabaseClient,
  getCorsHeaders,
  jsonResponse,
  verifyAdmin,
} from "../_shared/utils.ts";
import {
  TEXT_IMPORT_MAX_BATCH,
  hashTextItem,
  isUuid,
  validateTextItem,
  tallyUpsertResult,
  type TextImportItem,
} from "../_shared/text-import.ts";

// POST /functions/v1/import-text-reviews
// Roda no projeto PRINCIPAL (florleveoficial) e grava public.reviews.
// body: { product_id: string (UUID), items: [{name,title,rating,comment}] }
// Auth: JWT do projeto principal + verifyAdmin (email no servidor).
// Sem ADMIN_* secrets, sem cross-project, sem service_role no browser.

serve(async (req) => {
  const cors = getCorsHeaders(req);
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: cors });
  }
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  // 1. Sessão válida + email admin (regra server-side; nunca email do body).
  const { error: authError } = await verifyAdmin(req);
  if (authError) return authError;

  let body: { product_id?: unknown; items?: unknown };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return jsonResponse({ error: "Payload inválido." }, 400, cors);
  }

  // 2. Produto: UUID real, existente e ativo (nunca pelo texto).
  if (!isUuid(body.product_id)) {
    return jsonResponse({ error: "product_id inválido." }, 400, cors);
  }
  const productId: string = body.product_id;
  if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > TEXT_IMPORT_MAX_BATCH) {
    return jsonResponse({ error: `Envie de 1 a ${TEXT_IMPORT_MAX_BATCH} avaliações.` }, 400, cors);
  }

  const supabase = createSupabaseClient();
  const { data: product, error: productError } = await supabase
    .from("products")
    .select("id")
    .eq("id", productId)
    .eq("status", "active")
    .maybeSingle();
  if (productError || !product) {
    return jsonResponse({ error: "Produto não encontrado ou inativo." }, 404, cors);
  }

  // 3. Valida itens (inválidos contam como erros, sem abortar o lote).
  const valid: { name: string; title: string; rating: number; comment: string; hash: string }[] = [];
  let errors = 0;
  for (const raw of body.items as TextImportItem[]) {
    const checked = validateTextItem(raw);
    if (!checked.ok) {
      errors += 1;
      continue;
    }
    valid.push({ ...checked, hash: await hashTextItem(productId, checked) });
  }

  const found = (body.items as unknown[]).length;
  const selected = found;
  if (!valid.length) {
    return jsonResponse({ found, selected, imported: 0, duplicates: 0, errors }, 200, cors);
  }

  // 4. Deduplica no lote + upsert idempotente (ON CONFLICT dedup_hash).
  const seen = new Set<string>();
  let inBatchDupes = 0;
  const unique = valid.filter((v) => {
    if (seen.has(v.hash)) {
      inBatchDupes += 1;
      return false;
    }
    seen.add(v.hash);
    return true;
  });

  const payload = unique.map((v) => ({
    product_id: productId,
    customer_name: v.name,
    title: v.title || null,
    rating: v.rating,
    comment: v.comment,
    photos: [],
    status: "approved",
    active: true,
    verified: false,
    featured: false,
    source: "customer",
    is_imported: false,
    entry_method: "admin_text_import",
    dedup_hash: v.hash,
  }));

  const { data, error } = await supabase
    .from("reviews")
    .upsert(payload, { onConflict: "dedup_hash", ignoreDuplicates: true })
    .select("id");

  if (error) {
    return jsonResponse({ error: "Não foi possível salvar. Tente novamente." }, 500, cors);
  }
  return jsonResponse(
    tallyUpsertResult(found, selected, inBatchDupes, errors, unique.length, (data ?? []).length),
    200,
    cors,
  );
});
