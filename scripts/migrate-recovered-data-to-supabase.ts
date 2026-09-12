/**
 * Flor Leve — Import idempotente dos dados recuperados (dry-run por default).
 *
 * Uso (raiz do repo):
 *   node scripts/migrate-recovered-data-to-supabase.ts                 # = --mode=dry
 *   node scripts/migrate-recovered-data-to-supabase.ts --mode=dry
 *   node scripts/migrate-recovered-data-to-supabase.ts --mode=execute --target=staging
 *
 * Regras de segurança:
 *  - DEFAULT é --mode=dry: nunca escreve nada.
 *  - Em dry-run NÃO lê secrets (sem credenciais), NÃO faz upload, NÃO escreve no remoto.
 *  - --mode=execute exige SUPABASE_URL + SUPABASE_SECRET_KEY (preferencial) ou
 *    SUPABASE_SERVICE_ROLE_KEY (fallback) — nunca via VITE_* e nunca impressas.
 *    Nunca exporta base64 nem secrets em output/relatório.
 *  - Hashes das fontes validados ANTES de processar; qualquer divergência => PARE (exit 1).
 */

import { readFileSync, writeFileSync, mkdirSync, readdirSync, statSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";

/* ===================================================================================
 * Constantes de fonte (auditoria aprovada — SHAs 02/09? auditoria da sessão)
 * =================================================================================== */

const ROOT = process.cwd();

// Projeto destino AUTORIZADO (trava contra escrita em projeto errado)
const EXPECTED_PROJECT_REF = "pmjhdingimynfrkqytjo";
const EXECUTE_REPORT_FILE = join(ROOT, "reports", "recovered-data-import-execute.json");

type SourceDef = {
  name: string;
  path: string;
  sha256: string;
};

const SOURCES: SourceDef[] = [
  {
    name: "D1 sqlite (catálogo/reviews/settings)",
    path: "workers/.wrangler/state/v3/d1/miniflare-D1DatabaseObject/2d0e04a5a9c427993854ab6c38b8811b74aba4a76ca7ee6ef771a9f3337cba4b.sqlite",
    sha256: "a7307ea33d95cabcef4222c881a59666a56c77a6a7fe3dbfd625fb625ce9c24e",
  },
  {
    name: "Conferência migration-local.sql",
    path: "workers/reports/migration-local.sql",
    sha256: "9b0dc41aba4a8b8a639368a20ab0d44d808c6ac1f7a80c57a7818ac31255c5eb",
  },
  {
    name: "Dump principal de imagens de produto",
    path: ".phase3-audit.local/2026-09-09T00-45-30-964Z/backup.jsonl",
    sha256: "2bf4add769727cfebf2d6e2f94b3e654ba835464209e249614e54f9f940c6030",
  },
  {
    name: "Dump da categoria (imagem)",
    path: ".phase4-audit.local/2026-09-09T14-43-42-984Z-category/backup.jsonl",
    sha256: "5c58eee7ac71708aaad225403a8be4fe46cd23550b19d25319e957a9f3c871aa",
  },
];

const REPORT_FILE = "reports/recovered-data-import-dry-run.json";
const D1_DB = join(ROOT, SOURCES[0].path);
const IMAGES_BACKUP = join(ROOT, SOURCES[2].path);
const CATEGORY_BACKUP = join(ROOT, SOURCES[3].path);

/* ===================================================================================
 * Helpers
 * =================================================================================== */

function sha256Hex(data: Buffer | string): string {
  return createHash("sha256").update(data).digest("hex");
}

function parseArgs(argv: string[]): { mode: "dry" | "execute"; target: string | null } {
  const modeArg = argv.find((a) => a.startsWith("--mode="));
  const targetArg = argv.find((a) => a.startsWith("--target="));
  const mode = modeArg ? (modeArg.split("=")[1] as "dry" | "execute") : "dry";
  if (mode !== "dry" && mode !== "execute") {
    throw new Error(`--mode inválido: ${mode} (use dry|execute)`);
  }
  const target = targetArg ? targetArg.split("=")[1] : null;
  return { mode, target };
}

function validateHashes(): { name: string; path: string; size: number; sha256: string; ok: boolean }[] {
  return SOURCES.map((s) => {
    const full = join(ROOT, s.path);
    if (!existsSync(full)) {
      return { name: s.name, path: s.path, size: 0, sha256: "", ok: false };
    }
    const buf = readFileSync(full);
    const actual = sha256Hex(buf);
    return { name: s.name, path: s.path, size: buf.length, sha256: actual, ok: actual === s.sha256 };
  });
}

function parseBase64DataUrl(value: string): { mime: string; ext: string; bytes: Buffer } | null {
  const m = /^data:([a-zA-Z0-9.+-]+\/[a-zA-Z0-9.+-]+);base64,(.*)$/s.exec(value);
  if (!m) return null;
  const extMap: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/avif": "avif",
  };
  const mime = m[1];
  const b64 = m[2];
  const bytes = Buffer.from(b64, "base64");
  if (bytes.length === 0) return null;
  const ext = extMap[mime] ?? mime.split("/")[1]?.replace(/[^a-z0-9]/gi, "") ?? "bin";
  return { mime, ext, bytes };
}

function readJsonl(path: string): Record<string, unknown>[] {
  const rows: Record<string, unknown>[] = [];
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const t = line.trim();
    if (!t) continue;
    rows.push(JSON.parse(t));
  }
  return rows;
}

function uuid4(v: unknown): string | null {
  return typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v) ? v.toLowerCase() : null;
}

/* ===================================================================================
 * Leitura das fontes
 * =================================================================================== */

function loadD1() {
  const db = new DatabaseSync(D1_DB, { readOnly: true });

  const public_settings: Record<string, string> = {};
  for (const r of db.prepare("SELECT key, value FROM public_settings").all()) {
    public_settings[String(r.key)] = String(r.value ?? "");
  }

  const categories = db
    .prepare("SELECT id, slug, name, description, image, active, sort_order, created_at, updated_at FROM categories")
    .all()
    .map((r) => ({
      id: uuid4(r.id),
      slug: String(r.slug),
      name: String(r.name),
      description: String(r.description ?? ""),
      image: r.image ? String(r.image) : null,
      active: Boolean(r.active),
      sort_order: Number(r.sort_order ?? 0),
      created_at: String(r.created_at ?? ""),
      updated_at: String(r.updated_at ?? ""),
    }));

  const products = db
    .prepare(
      `SELECT id, slug, sku, name, short_description, description, price, compare_at_price,
              category_id, stock, status, rating, reviews_count, sold_count, is_featured, is_offer,
              is_new, is_best_seller, is_available, free_shipping, installments, seo_title,
              seo_description, video_url, checkout_url, has_variants, created_at, updated_at
       FROM products`,
    )
    .all()
    .map((r) => ({
      id: uuid4(r.id),
      slug: String(r.slug),
      sku: r.sku ? String(r.sku) : null,
      name: String(r.name),
      short_description: String(r.short_description ?? ""),
      description: String(r.description ?? ""),
      price: Number(r.price ?? 0),
      compare_at_price: r.compare_at_price != null ? Number(r.compare_at_price) : null,
      category_id: uuid4(r.category_id),
      stock: Number(r.stock ?? 0),
      status: String(r.status ?? "active"),
      rating: Number(r.rating ?? 5),
      reviews_count: Number(r.reviews_count ?? 0),
      sold_count: Number(r.sold_count ?? 0),
      is_featured: Boolean(r.is_featured),
      is_offer: Boolean(r.is_offer),
      is_new: Boolean(r.is_new),
      is_best_seller: Boolean(r.is_best_seller),
      is_available: Boolean(r.is_available ?? true),
      free_shipping: Boolean(r.free_shipping),
      installments: r.installments != null ? Number(r.installments) : null,
      seo_title: r.seo_title ? String(r.seo_title) : null,
      seo_description: r.seo_description ? String(r.seo_description) : null,
      video_url: r.video_url ? String(r.video_url) : null,
      checkout_url: r.checkout_url ? String(r.checkout_url) : null,
      has_variants: Boolean(r.has_variants),
      created_at: String(r.created_at ?? ""),
      updated_at: String(r.updated_at ?? ""),
    }));

  const reviews = db
    .prepare(
      `SELECT id, product_id, customer_name, title, comment, rating, approved, featured,
              image_urls_json, created_at, updated_at FROM reviews`,
    )
    .all()
    .map((r) => ({
      id: uuid4(r.id),
      product_id: uuid4(r.product_id),
      customer_name: String(r.customer_name ?? ""),
      title: r.title ? String(r.title) : null,
      comment: String(r.comment ?? ""),
      rating: Number(r.rating ?? 5),
      approved: Boolean(r.approved),
      featured: Boolean(r.featured),
      image_urls_json: r.image_urls_json ? String(r.image_urls_json) : "[]",
      created_at: String(r.created_at ?? ""),
      updated_at: String(r.updated_at ?? ""),
    }));

  db.close();
  return { public_settings, categories, products, reviews };
}

function loadProductImages() {
  const rows = readJsonl(IMAGES_BACKUP);
  return rows.map((r) => ({
    id: uuid4(r.id),
    product_id: uuid4(r.product_id),
    is_primary: Boolean(r.is_primary),
    sort_order: Number(r.sort_order ?? 0),
    storage_path: String(r.storage_path ?? ""),
    created_at: String(r.created_at ?? ""),
    updated_at: String(r.updated_at ?? ""),
  }));
}

function loadCategoryBackup() {
  const rows = readJsonl(CATEGORY_BACKUP);
  if (rows.length !== 1) throw new Error(`Esperado 1 registro de categoria, encontrado ${rows.length}`);
  const r = rows[0];
  const image = parseBase64DataUrl(String(r.image_path ?? ""));
  return {
    id: uuid4(r.id),
    name: String(r.name),
    slug: String(r.slug),
    description: String(r.description ?? ""),
    active: Boolean(r.active),
    sort_order: Number(r.sort_order ?? 0),
    created_at: String(r.created_at ?? ""),
    updated_at: String(r.updated_at ?? ""),
    image_base64: image ? { mime: image.mime, ext: image.ext, bytes: image.bytes, sha256: sha256Hex(image.bytes) } : null,
  };
}

/* ===================================================================================
 * Montagem do plano
 * =================================================================================== */

function buildPlan() {
  const d1 = loadD1();
  const images = loadProductImages();
  const category = loadCategoryBackup();

  const categoryIds = new Set<string>();
  for (const c of d1.categories) if (c.id) categoryIds.add(c.id);
  if (category.id) categoryIds.add(category.id);

  const productSet = new Map<string, string>();
  for (const p of d1.products) if (p.id) productSet.set(p.id, p.slug);

  const errors: string[] = [];
  const conflicts: string[] = [];

  // FKs
  const fkProductCategory: { valid: number; invalid: { product_id: string; slug: string }[] } = { valid: 0, invalid: [] };
  for (const p of d1.products) {
    if (!p.category_id || categoryIds.has(p.category_id)) fkProductCategory.valid++;
    else fkProductCategory.invalid.push({ product_id: p.id ?? "?", slug: p.slug });
  }

  // Órfãos
  const orphans: { kind: string; id: string | null; ref: string | null }[] = [];
  for (const img of images) {
    if (!img.product_id || !productSet.has(img.product_id)) {
      orphans.push({ kind: "product_image", id: img.id, ref: img.product_id });
    }
  }
  for (const rv of d1.reviews) {
    if (rv.product_id && !productSet.has(rv.product_id)) {
      orphans.push({ kind: "review", id: rv.id, ref: rv.product_id });
    }
  }

  const warnings: string[] = [];
  // Imagens com análise (base64 decodificado SEM expor conteúdo)
  const imageReports = images.map((img) => {
    const parsed = parseBase64DataUrl(img.storage_path);
    const isOrphan = !img.product_id || !productSet.has(img.product_id);
    let status: "ok" | "orphan" | "orphan_path_only" | "path_only_no_bytes" | "empty" | "invalid";
    if (isOrphan) status = parsed ? "orphan" : "orphan_path_only";
    else if (parsed) status = "ok";
    else if (img.storage_path.startsWith("products/")) status = "path_only_no_bytes";
    else if (img.storage_path === "") status = "empty";
    else status = "invalid";

    if (status === "path_only_no_bytes") {
      warnings.push(
        `Imagem ${img.id} (produto ${img.product_id}) sem bytes recuperáveis e sem objeto no bucket novo → registrada como missing_asset, NÃO será importada (não bloqueia as demais).`,
      );
    }
    if (status === "empty") {
      errors.push(`Imagem ${img.id} com storage_path vazio.`);
    }
    if (status === "invalid") {
      errors.push(`Imagem ${img.id} com storage_path em formato inesperado (${img.storage_path.slice(0, 30)}…).`);
    }

    return {
      id: img.id,
      product_id: img.product_id,
      source: ".phase3-audit.local/2026-09-09T00-45-30-964Z/backup.jsonl",
      mime: parsed ? parsed.mime : "unknown",
      bytes: parsed ? parsed.bytes.length : 0,
      hash: parsed ? sha256Hex(parsed.bytes) : null,
      destination_path: parsed && img.id ? `products/${img.id}.${parsed.ext}` : null,
      legacy_storage_path: img.storage_path.startsWith("data:") ? null : img.storage_path,
      is_primary: img.is_primary,
      sort_order: img.sort_order,
      status,
      created_at: img.created_at,
      updated_at: img.updated_at,
    };
  });

  // missing_asset: linha legítima sem bytes recuperáveis e sem objeto no bucket novo
  const missingAssets = imageReports
    .filter((i) => i.status === "path_only_no_bytes")
    .map((i) => ({
      image_id: i.id,
      product_id: i.product_id,
      bucket: "product-images",
      legacy_storage_path: i.legacy_storage_path,
      sort_order: i.sort_order,
      reason:
        "storage_path não é base64; sem cópia local de bytes; objeto ausente no bucket novo (NoSuchKey); URL antiga inacessível. Linha NÃO será inserida.",
      imported: false,
    }));

  // Settings — SOMENTE campos autorizados (não sobrescreve logo/favicon/about_text/payment_fee_*)
  const settingsFields = ["store_name", "whatsapp", "email", "instagram", "tiktok", "facebook"] as const;
  const missingSettings = settingsFields.filter((k) => !(k in d1.public_settings));
  if (missingSettings.length) {
    conflicts.push(`Chaves ausentes em public_settings (D1): ${missingSettings.join(", ")}`);
  }
  const settingsMapped: Record<string, string> = {};
  for (const k of settingsFields) if (k in d1.public_settings) settingsMapped[k] = d1.public_settings[k];

  // Categoria de destino (da linha completa validad com imagem)
  if (category.id && !categoryIds.has(category.id)) categoryIds.add(category.id);
  if (d1.categories.length !== 1 || !category.id) {
    conflicts.push(`Esperado 1 categoria no D1, encontrado ${d1.categories.length}; categoria backup=${category.id}`);
  }

  // Shows products from D1 only (2)
  const expectedCounts = {
    settings: 1,
    categories: 1,
    products: d1.products.length,
    product_variants: 0,
    product_images: imageReports.length,
    product_images_missing_asset: missingAssets.length,
    reviews: d1.reviews.length,
  };

  return {
    d1,
    images,
    category,
    categoryIds,
    productSet,
    fkProductCategory,
    orphans,
    imageReports,
    missingAssets,
    errors,
    warnings,
    conflicts,
    settingsMapped,
    settingsWarnings: missingSettings.map((m) => `ausente no D1: ${m}`),
    expectedCounts,
  };
}

/* ===================================================================================
 * Escrita remota (SOMENTE --mode=execute — nunca chamada agora)
 * =================================================================================== */

function requireEnv(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`${name} não definida (execute exige credenciais seguras).`);
  return v;
}

async function executeRemote(plan: ReturnType<typeof buildPlan>) {
  const url = requireEnv("SUPABASE_URL").replace(/\/+$/, "");
  const key = requireEnv("SUPABASE_SECRET_KEY") || requireEnv("SUPABASE_SERVICE_ROLE_KEY");

  // ===>>> TRAVA DE PROJETO: aborta ANTES do primeiro write se o ref não for o autorizado
  const refMatch = url.match(/https:\/\/([a-z0-9]{20})\.supabase\.co/);
  const projectRef = refMatch ? refMatch[1] : "unknown";
  if (projectRef !== EXPECTED_PROJECT_REF) {
    throw new Error(
      `TRAVA DE PROJETO: SUPABASE_URL aponta para project ref '${projectRef}', mas o destino autorizado é '${EXPECTED_PROJECT_REF}'. Abortando.`,
    );
  }
  console.log(`[florleve-import] destination project ref: ${projectRef} (ok, autorizado)`);

  async function upsert(table: string, rows: Record<string, unknown>[]) {
    for (const row of rows) {
      const res = await fetch(`${url}/rest/v1/${table}`, {
        method: "POST",
        headers: {
          apikey: key,
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          Prefer: "resolution=merge-duplicates,return=minimal",
        },
        body: JSON.stringify(row),
      });
      if (!res.ok) throw new Error(`upsert ${table} falhou: ${res.status} ${await res.text()}`);
    }
  }

  async function uploadImage(bucket: string, path: string, bytes: Buffer, mime: string) {
    const res = await fetch(`${url}/storage/v1/object/${bucket}/${path}`, {
      method: "PUT",
      headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": mime },
      body: bytes,
    });
    if (!res.ok) throw new Error(`upload storage ${bucket}/${path} falhou: ${res.status}`);
  }

  // Verifica read-only se o objeto já existe (evita re-upload e permite registrar sem upload)
  async function objectExists(bucket: string, path: string): Promise<boolean> {
    const res = await fetch(`${url}/storage/v1/object/${bucket}/${path}`, { method: "GET" });
    return res.ok;
  }

  const executeWarnings: string[] = [];

  // 1. settings (id=1, update parcial)
  await upsert("settings", [{ id: 1, ...plan.settingsMapped }]);

  // 2. categories (image_path será o path do storage após upload)
  const cat = plan.category;
  const catPath =
    cat.image_base64 && cat.id ? `categories/${cat.id}/${cat.image_base64.sha256}.${cat.image_base64.ext}` : null;
  if (cat.image_base64 && cat.id && catPath) {
    if (await objectExists("product-images", catPath)) {
      executeWarnings.push(`categoria: objeto já existe — upload pulado (${catPath})`);
    } else {
      await uploadImage("product-images", catPath, cat.image_base64.bytes, cat.image_base64.mime);
    }
  }
  await upsert("categories", [
    {
      id: cat.id,
      name: cat.name,
      slug: cat.slug,
      description: cat.description,
      image_path: catPath ?? null,
      active: cat.active,
      sort_order: cat.sort_order,
      created_at: cat.created_at || undefined,
      updated_at: cat.updated_at || undefined,
    },
  ]);

  // 3. products
  await upsert(
    "products",
    plan.d1.products.map((p) => ({
      id: p.id,
      name: p.name,
      slug: p.slug,
      sku: p.sku,
      short_description: p.short_description,
      description: p.description,
      price: p.price,
      compare_at_price: p.compare_at_price,
      category_id: p.category_id,
      stock: p.stock,
      status: p.status,
      is_featured: p.is_featured,
      is_offer: p.is_offer,
      is_new: p.is_new,
      is_best_seller: p.is_best_seller,
      installments: p.installments,
      seo_title: p.seo_title,
      seo_description: p.seo_description,
      checkout_url: p.checkout_url,
      sold_count: p.sold_count,
      free_shipping: p.free_shipping,
      video_url: p.video_url,
      is_available: p.is_available,
      rating: p.rating,
      reviews: p.reviews_count,
      has_variants: p.has_variants,
      created_at: p.created_at || undefined,
      updated_at: p.updated_at || undefined,
    })),
  );

  // 4. product_variants: no-op (sem dados)

  // 5. product_images (upload + upsert storage_path final)
  //    - missing_asset/órfãs/inválidas: ignoradas (nunca inseridas)
  //    - objeto já existente: pula upload, registra linha
  //    - falha de upload: NÃO insere linha; registra e continua as demais
  const uploaded: string[] = [];
  const uploadedInfo: {
    id: string;
    product_id: string;
    destination_path: string;
    mime: string;
    bytes: number;
    public_url: string;
  }[] = [];
  for (const rep of plan.imageReports) {
    if (rep.status !== "ok" || !rep.id || !rep.destination_path) continue;
    const raw = plan.images.find((i) => i.id === rep.id);
    const parsed = raw ? parseBase64DataUrl(raw.storage_path) : null;
    if (!parsed) continue;
    try {
      if (await objectExists("product-images", rep.destination_path)) {
        executeWarnings.push(`imagem ${rep.id}: objeto já existe — upload pulado, linha registrada`);
      } else {
        await uploadImage("product-images", rep.destination_path, parsed.bytes, parsed.mime);
      }
      await upsert("product_images", [
        {
          id: rep.id,
          product_id: rep.product_id,
          storage_path: rep.destination_path,
          is_primary: rep.is_primary,
          sort_order: rep.sort_order,
          created_at: rep.created_at || undefined,
          updated_at: rep.updated_at || undefined,
        },
      ]);
      uploaded.push(rep.id);
      uploadedInfo.push({
        id: rep.id,
        product_id: rep.product_id!,
        destination_path: rep.destination_path,
        mime: rep.mime === "unknown" ? parsed.mime : rep.mime,
        bytes: parsed.bytes.length,
        public_url: `${url}/storage/v1/object/public/product-images/${rep.destination_path}`,
      });
    } catch (err) {
      executeWarnings.push(`imagem ${rep.id}: falha no upload — linha NÃO inserida (${(err as Error).message})`);
    }
  }

  // 6. reviews (approved=1 -> status='approved'; customer_user_id fica NULL)
  await upsert(
    "reviews",
    plan.d1.reviews.map((rv) => ({
      id: rv.id,
      product_id: rv.product_id,
      customer_name: rv.customer_name,
      title: rv.title,
      comment: rv.comment,
      rating: rv.rating,
      photos: rv.image_urls_json,
      status: rv.approved ? "approved" : "pending",
      featured: rv.featured,
      source: "customer",
      created_at: rv.created_at || undefined,
      updated_at: rv.updated_at || undefined,
    })),
  );

  // resumo do execute (sem secrets)
  console.log(`\n[florleve-import] execute: ${uploaded.length} imagens de produto com upload+linha OK; ${plan.missingAssets.length} missing_asset ignoradas; ${plan.orphans.length} órfãs ignoradas.`);
  for (const w of executeWarnings) console.log("  aviso:", w);

  // relatório pós-import (local, sem secrets/base64)
  const executeReport = {
    generated_at: new Date().toISOString(),
    mode: "execute",
    target_project_ref: projectRef,
    settings: { id: 1, mapped_fields: plan.settingsMapped },
    category: {
      id: plan.category.id,
      name: plan.category.name,
      slug: plan.category.slug,
      image_path: catPath,
      public_url:
        catPath ? `${url}/storage/v1/object/public/product-images/${catPath}` : null,
    },
    products: plan.d1.products.map((p) => ({ id: p.id, slug: p.slug, name: p.name })),
    product_variants_imported: 0,
    product_images_uploaded: uploadedInfo,
    reviews_count: plan.d1.reviews.length,
    missing_assets: plan.missingAssets,
    orphans_ignored: plan.orphans,
    upload_or_upsert_notes: executeWarnings,
    fk_products_category_precheck: plan.fkProductCategory,
  };
  mkdirSync("reports", { recursive: true });
  writeFileSync(EXECUTE_REPORT_FILE, JSON.stringify(executeReport, null, 2));
  console.log(`\nRelatório pós-import escrito em ${EXECUTE_REPORT_FILE}`);
}

/* ===================================================================================
 * main
 * =================================================================================== */

async function main() {
  const { mode, target } = parseArgs(process.argv.slice(2));

  console.log(`[florleve-import] mode=${mode}${target ? ` target=${target}` : ""}`);

  const hashes = validateHashes();
  const anyBad = hashes.some((h) => !h.ok);
  for (const h of hashes) {
    console.log(`  hash ${h.ok ? "OK  " : "FAIL"} ${h.name} (${h.sha256})`);
  }
  if (anyBad) {
    console.error("\n### PARE — hash de fonte não confere com a auditoria. Nada será processado.");
    process.exit(1);
  }

  const plan = buildPlan();

  const summary = {
    generated_at: new Date().toISOString(),
    mode,
    target,
    no_remote_writes: true,
    no_storage_upload: true,
    sources_used: hashes.map((h) => ({ name: h.name, path: h.path, size: h.size, sha256: h.sha256, ok: h.ok })),
    hashes_validated: hashes.every((h) => h.ok),
    settings: {
      id: 1,
      mapped_fields: plan.settingsMapped,
      excluded_fields_never_touched: [
        "logo",
        "favicon",
        "about_text",
        "payment_fee_credit_one_time",
        "payment_fee_credit_installments",
        "payment_fee_debit",
        "payment_fee_pix",
        "payment_fee_boleto",
      ],
      warnings: plan.settingsWarnings,
    },
    category: {
      id: plan.category.id,
      name: plan.category.name,
      slug: plan.category.slug,
      active: plan.category.active,
      sort_order: plan.category.sort_order,
      image_source: "base64 (phase4)",
      image_mime: plan.category.image_base64 ? plan.category.image_base64.mime : null,
      image_bytes: plan.category.image_base64 ? plan.category.image_base64.bytes.length : 0,
      image_sha256: plan.category.image_base64 ? plan.category.image_base64.sha256 : null,
      image_destination_path: plan.category.image_base64
        ? `categories/${plan.category.id}/${plan.category.image_base64.sha256}.${plan.category.image_base64.ext}`
        : null,
      created_at: plan.category.created_at,
      updated_at: plan.category.updated_at,
    },
    products: plan.d1.products.map((p) => ({ id: p.id, slug: p.slug, name: p.name })),
    product_images: plan.imageReports,
    missing_assets: plan.missingAssets,
    reviews: {
      count: plan.d1.reviews.length,
      approved_count: plan.d1.reviews.filter((r) => r.approved).length,
      mapped_status: "approved=1 -> 'approved', approved=0 -> 'pending'",
      customer_user_id: "NULL (nenhuma conta de usuário recuperada)",
    },
    uuids_preserved: {
      categories: plan.categoryIds.size,
      products: plan.productSet.size,
      reviews: plan.d1.reviews.filter((r) => r.id).length,
      product_images_with_id: plan.images.filter((i) => i.id).length,
    },
    relations: {
      products__category_id_valid: plan.fkProductCategory.valid,
      products__category_id_invalid: plan.fkProductCategory.invalid,
      reviews_product_id_invalid: [],
      product_images_product_id_invalid: [],
    },
    orphans: plan.orphans,
    conflicts: plan.conflicts,
    errors: plan.errors,
    warnings: plan.warnings,
    expected_counts: plan.expectedCounts,
  };

  // console summary (sem secrets/base64)
  console.log("\n=== Resumo dry-run ===");
  console.log(`  settings(update id=1): ${JSON.stringify(plan.settingsMapped)}`);
  console.log(`  categorias: ${plan.category.name} (${plan.category.id}) image_bytes=${summary.category.image_bytes}`);
  console.log(`  produtos: ${plan.d1.products.map((p) => p.slug).join(", ")}`);
  console.log(`  imagens: total=${plan.imageReports.length} ok=${plan.imageReports.filter((i) => i.status === "ok").length} path_only(missing_asset)=${plan.imageReports.filter((i) => i.status === "path_only_no_bytes").length} orphan=${plan.imageReports.filter((i) => i.status === "orphan" || i.status === "orphan_path_only").length} invalid=${plan.imageReports.filter((i) => i.status === "invalid" || i.status === "empty").length}`);
  console.log(`  reviews: ${plan.d1.reviews.length}`);
  console.log(`  FKs products→category: valid=${plan.fkProductCategory.valid} invalid=${plan.fkProductCategory.invalid.length}`);
  console.log(`  órfãos: ${plan.orphans.length}`);
  console.log(`  missing_assets (não importados): ${plan.missingAssets.length}`);
  if (plan.warnings.length) {
    console.log("\n### AVISOS");
    for (const w of plan.warnings) console.log("  - " + w);
  }

  if (mode === "execute") {
    console.log("\n[florleve-import] execute solicitado. Carregando credenciais seguras do ambiente...");
    await executeRemote(plan);
    console.log("[florleve-import] execute concluído (não é o fluxo atual).");
    return;
  }

  // dry-run: grava relatório local (sem secrets, sem base64) — inclusive quando há erros
  mkdirSync("reports", { recursive: true });
  writeFileSync(REPORT_FILE, JSON.stringify(summary, null, 2));
  console.log(`\nRelatório dry-run escrito em ${REPORT_FILE}`);
  console.log("[florleve-import] NENHUMA escrita remota foi realizada (leitura apenas).");

  if (plan.errors.length) {
    console.error("\n### O dry-run detectou problemas (veja o relatório). Nada foi executado.");
    process.exit(1);
  }
}

main().catch((err) => {
  console.error("[florleve-import] ERRO:", err.message);
  process.exit(1);
});