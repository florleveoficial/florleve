// Migração Supabase -> D1/R2 (somente leitura na origem, nunca apaga).
// Uso: node migrate-cloudflare.mjs [--dry-run] [--execute [--local]] [--only=products,categories,...]
// Padrão: dry-run. --execute sem --local RECUSA (remoto só com --remote explícito, etapa futura).
// Origem: .env da raiz (SUPABASE_URL + anon key). Destino local: wrangler D1/R2 --local.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  classifyImage,
  emptyTableReport,
  hasEncodingIssue,
  isValidSlug,
  mimeToExt,
  parseBase64Image,
  r2Key,
  type TableReport,
  type ValidationIssue,
} from "./lib/migrate-lib.js";

type Args = { mode: "dry" | "execute"; local: boolean; remote: boolean; only: Set<string> | null };

function parseArgs(argv: string[]): Args {
  const only = argv.find((a) => a.startsWith("--only="));
  return {
    mode: argv.includes("--execute") ? "execute" : "dry",
    local: argv.includes("--local"),
    remote: argv.includes("--remote"),
    only: only ? new Set(only.slice("--only=".length).split(",").map((s) => s.trim())) : null,
  };
}

function loadEnv(path: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !line.trim().startsWith("#")) env[m[1]!] = m[2]!.replace(/^["']|["']$/g, "");
  }
  return env;
}

async function sbFetch(
  base: string,
  key: string,
  table: string,
  select: string,
  extra = "",
): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  const pageSize = 500;
  let offset = 0;
  for (;;) {
    const url =
      `${base}/rest/v1/${table}?select=${select}` +
      `&order=id&limit=${pageSize}&offset=${offset}${extra}`;
    const res = await fetch(url, {
      headers: { apikey: key, Authorization: `Bearer ${key}`, Accept: "application/json" },
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new Error(`Falha lendo ${table}: HTTP ${res.status} ${text.slice(0, 120)}`);
    }
    const rows = (await res.json()) as Record<string, unknown>[];
    out.push(...rows);
    if (rows.length < pageSize) break;
    offset += pageSize;
  }
  return out;
}

interface ImageRef {
  table: string;
  id: string;
  field: string;
  kind: string;
  detail: string;
  raw?: string;
  bytes?: number;
  hash?: string;
  r2key?: string;
}

function num(v: unknown): number | null {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const want = (name: string) => !args.only || args.only.has(name);
  if (args.mode === "execute" && !args.local && !args.remote) {
    console.log("REFUSADO: --execute exige --local ou --remote explícito.");
    process.exit(2);
  }
  if (args.mode === "execute" && args.local && args.remote) {
    console.log("REFUSADO: escolha --local OU --remote, nunca os dois.");
    process.exit(2);
  }
  // Raiz do repo: sobe até achar workers/scripts/migrate-cloudflare.ts
  // (o script roda transpilado de outro diretório — CWD não é confiável).
  let ROOT = process.cwd();
  for (let i = 0; i < 6; i++) {
    if (existsSync(join(ROOT, "workers", "scripts", "migrate-cloudflare.ts"))) break;
    const parent = dirname(ROOT);
    if (parent === ROOT) break;
    ROOT = parent;
  }
  // .env: relativo à raiz encontrada (override via MIGRATE_ENV_FILE).
  const envPath = process.env["MIGRATE_ENV_FILE"] ?? join(ROOT, ".env");
  const env = loadEnv(envPath);
  const REPORTS = join(ROOT, "workers", "reports");
  const WR = join(ROOT, "workers");
  const base = env["VITE_SUPABASE_URL"] ?? env["SUPABASE_URL"] ?? "";
  const key = env["VITE_SUPABASE_PUBLISHABLE_KEY"] ?? env["SUPABASE_PUBLISHABLE_KEY"] ?? "";
  if (!base || !key) {
    console.log("ENV incompleto (SUPABASE_URL/key). Abortando.");
    process.exit(2);
  }

  const blockers: string[] = [];
  const report: Record<string, unknown> = { mode: args.mode, tables: {}, files: {}, blockers };
  const files: ImageRef[] = [];
  const categories = new Map<string, Record<string, unknown>>();
  const products = new Map<string, Record<string, unknown>>();
  let migratableProducts: Record<string, unknown>[] = [];
  let migratableCategories: Record<string, unknown>[] = [];
  let migratableReviews: Record<string, unknown>[] = [];
  let migratableBanners: Record<string, unknown>[] = [];
  let migratableSettings: Record<string, unknown> | null = null;

  const push = (arr: ValidationIssue[], table: string, id: string, field: string, reason: string) =>
    arr.push({ table, id, field, reason });

  // ---------- CATEGORIES ----------
  if (want("categories")) {
    const r = emptyTableReport();
    try {
      const rows = await sbFetch(base, key, "categories", "id,name,slug,description,image_path,active,sort_order,created_at,updated_at");
      r.source = rows.length;
      const slugs = new Set<string>();
      for (const c of rows) {
        const id = String(c["id"] ?? "?");
        categories.set(id, c);
        let ok = true;
        if (!isValidSlug(c["slug"])) { push(r.issues, "categories", id, "slug", "slug inválido/ausente"); ok = false; }
        else if (slugs.has(String(c["slug"]))) { push(r.issues, "categories", id, "slug", "slug duplicado"); ok = false; r.duplicates++; }
        else slugs.add(String(c["slug"]));
        if (hasEncodingIssue(c["name"]) || hasEncodingIssue(c["description"])) { push(r.issues, "categories", id, "texto", "encoding inválida"); ok = false; }
        if (ok) { r.valid++; migratableCategories.push(c); } else r.invalid++;
        const cls = classifyImage(c["image_path"]);
        if (cls.kind !== "null") files.push({ table: "categories", id, field: "image_path", kind: cls.kind, detail: cls.kind === "supabase" ? ((cls.bucket ?? "?") + "/" + (cls.path ?? "?")) : (cls.domain ?? ""), raw: String(c["image_path"] ?? "") });
      }
    } catch (e) {
      blockers.push(`categories: ${String((e as Error).message ?? e)}`);
    }
    (report["tables"] as Record<string, unknown>)["categories"] = r;
  }

  // ---------- PRODUCTS ----------
  if (want("products")) {
    const r = emptyTableReport();
    try {
      const cols = "id,name,slug,sku,short_description,description,price,compare_at_price,category_id,stock,status,rating,reviews,sold_count,is_featured,is_offer,is_new,is_best_seller,has_variants,is_available,free_shipping,installments,seo_title,seo_description,video_url,checkout_url,description_images,created_at,updated_at";
      const rows = await sbFetch(base, key, "products", cols);
      r.source = rows.length;
      const slugs = new Set<string>();
      const ids = new Set<string>();
      for (const p of rows) {
        const id = String(p["id"] ?? "?");
        let ok = true;
        if (!p["id"]) { push(r.issues, "products", id, "id", "id ausente"); ok = false; }
        else if (ids.has(id)) { push(r.issues, "products", id, "id", "id duplicado"); ok = false; r.duplicates++; }
        else ids.add(id);
        if (!isValidSlug(p["slug"])) { push(r.issues, "products", id, "slug", "slug inválido/ausente"); ok = false; }
        else if (slugs.has(String(p["slug"]))) { push(r.issues, "products", id, "slug", "slug duplicado"); ok = false; r.duplicates++; }
        else slugs.add(String(p["slug"]));
        if (!p["name"]) { push(r.issues, "products", id, "name", "nome obrigatório ausente"); ok = false; }
        const cat = p["category_id"];
        if (cat != null && !categories.has(String(cat))) { push(r.issues, "products", id, "category_id", "categoria inexistente"); ok = false; }
        const rating = num(p["rating"]);
        if (p["rating"] != null && (rating == null || rating < 0 || rating > 5)) { push(r.issues, "products", id, "rating", "fora do limite"); ok = false; }
        for (const f of ["name", "short_description", "description", "seo_title", "seo_description"]) {
          if (hasEncodingIssue(p[f])) { push(r.issues, "products", id, f, "encoding inválida"); ok = false; }
        }
        // description_images (JSONB array) entra no inventário R2.
        try {
          const arr = p["description_images"];
          const list: unknown[] = Array.isArray(arr) ? arr : JSON.parse(String(arr ?? "[]"));
          for (const u of list) {
            if (typeof u !== "string" || !u) continue;
            const cls = classifyImage(u);
            if (cls.kind !== "null") {
              files.push({ table: "products", id, field: "description_images[]", kind: cls.kind, detail: (cls.kind === "supabase" ? ((cls.bucket ?? "?") + "/" + (cls.path ?? "?")) : (cls.domain ?? "")).slice(0, 80), raw: u });
            }
          }
        } catch {
          push(r.issues, "products", id, "description_images", "JSON inválido");
        }
        if (ok) { r.valid++; products.set(id, p); migratableProducts.push(p); } else r.invalid++;
      }
      if (r.duplicates > 0 || r.issues.some((i) => /slug duplicado|id duplicado|categoria inexistente|nome obrigatório/.test(i.reason))) {
        blockers.push("products: inconsistências críticas (ver issues)");
      }
    } catch (e) {
      blockers.push(`products: ${String((e as Error).message ?? e)}`);
    }
    (report["tables"] as Record<string, unknown>)["products"] = r;
  }

  // ---------- PRODUCT IMAGES (referências p/ R2) ----------
  let productImageRows: Record<string, unknown>[] = [];
  if (want("storage") || want("products")) {
    try {
      const rows = await sbFetch(base, key, "product_images", "id,product_id,storage_path,is_primary,sort_order");
      productImageRows = rows;
      let orphans = 0;
      for (const im of rows) {
        const pid = String(im["product_id"] ?? "");
        if (!products.has(pid)) orphans++;
        const cls = classifyImage(im["storage_path"]);
        files.push({ table: "product_images", id: String(im["id"]), field: "storage_path", kind: cls.kind, detail: (cls.kind === "supabase" ? ((cls.bucket ?? "?") + "/" + (cls.path ?? "?")) : (cls.domain ?? "")).slice(0, 80), raw: String(im["storage_path"] ?? "") });
      }
      (report["tables"] as Record<string, unknown>)["product_images_refs"] = { source: rows.length, orphans };
      if (orphans > 0) blockers.push(`product_images: ${orphans} órfãs`);
    } catch (e) {
      (report["tables"] as Record<string, unknown>)["product_images_refs"] = { error: String((e as Error).message ?? e).slice(0, 100) };
    }
  }

  // ---------- REVIEWS ----------
  if (want("reviews")) {
    const r = emptyTableReport();
    try {
      const rows = await sbFetch(base, key, "reviews", "id,product_id,customer_name,title,comment,rating,status,active,featured,photos,created_at");
      r.source = rows.length;
      const ids = new Set<string>();
      for (const v of rows) {
        const id = String(v["id"] ?? "?");
        let ok = true;
        if (!v["id"]) { push(r.issues, "reviews", id, "id", "id ausente"); ok = false; }
        else if (ids.has(id)) { push(r.issues, "reviews", id, "id", "id duplicado"); ok = false; r.duplicates++; }
        else ids.add(id);
        if (!products.has(String(v["product_id"] ?? ""))) { push(r.issues, "reviews", id, "product_id", "review órfã"); ok = false; r.orphans++; }
        const rating = num(v["rating"]);
        if (rating == null || !Number.isInteger(rating) || rating < 1 || rating > 5) { push(r.issues, "reviews", id, "rating", "fora de 1-5"); ok = false; }
        if (!v["customer_name"] || !v["comment"]) { push(r.issues, "reviews", id, "texto", "nome/comentário ausente"); ok = false; }
        if (hasEncodingIssue(v["comment"]) || hasEncodingIssue(v["title"])) { push(r.issues, "reviews", id, "texto", "encoding inválida"); ok = false; }
        // photos (JSONB array) entra no inventário R2.
        try {
          const ph = v["photos"];
          const list: unknown[] = Array.isArray(ph) ? ph : JSON.parse(String(ph ?? "[]"));
          for (const u of list) {
            if (typeof u !== "string" || !u) continue;
            const cls = classifyImage(u);
            if (cls.kind !== "null") {
              files.push({ table: "reviews", id, field: "photos[]", kind: cls.kind, detail: (cls.kind === "supabase" ? ((cls.bucket ?? "?") + "/" + (cls.path ?? "?")) : (cls.domain ?? "")).slice(0, 80), raw: u });
            }
          }
        } catch {
          push(r.issues, "reviews", id, "photos", "JSON inválido");
        }
        if (ok) { r.valid++; migratableReviews.push(v); } else r.invalid++;
      }
      if (r.orphans > 0 || r.duplicates > 0) blockers.push("reviews: órfãs/duplicadas (ver issues)");
    } catch (e) {
      blockers.push(`reviews: ${String((e as Error).message ?? e)}`);
    }
    (report["tables"] as Record<string, unknown>)["reviews"] = r;
  }

  // ---------- PRODUCT VARIANTS ----------
  let migratableVariants: Record<string, unknown>[] = [];
  if (want("products")) {
    const r = emptyTableReport();
    try {
      const rows = await sbFetch(
        base, key, "product_variants",
        "id,product_id,title,sku,price,compare_at_price,stock,option_values,image_url,is_active",
      );
      r.source = rows.length;
      const ids = new Set<string>();
      for (const v of rows) {
        const id = String(v["id"] ?? "?");
        let ok = true;
        if (!v["id"]) { push(r.issues, "product_variants", id, "id", "id ausente"); ok = false; }
        else if (ids.has(id)) { push(r.issues, "product_variants", id, "id", "id duplicado"); ok = false; r.duplicates++; }
        else ids.add(id);
        if (!products.has(String(v["product_id"] ?? ""))) { push(r.issues, "product_variants", id, "product_id", "variant órfã"); ok = false; r.orphans++; }
        if (ok) { r.valid++; migratableVariants.push(v); } else r.invalid++;
      }
      if (r.orphans > 0 || r.duplicates > 0) blockers.push("product_variants: órfãs/duplicadas (ver issues)");
    } catch (e) {
      blockers.push(`product_variants: ${String((e as Error).message ?? e)}`);
    }
    (report["tables"] as Record<string, unknown>)["product_variants"] = r;
  }

  // ---------- BANNERS / SETTINGS / COUPONS ----------
  if (want("banners")) {
    const r = emptyTableReport();
    try {
      const rows = await sbFetch(base, key, "banners", "id,name,desktop_image,mobile_image,title,subtitle,link,sort_order,active");
      r.source = rows.length;
      for (const b of rows) {
        const id = String(b["id"] ?? "?");
        if (!b["desktop_image"] && !b["mobile_image"]) push(r.issues, "banners", id, "imagem", "sem imagem");
        else r.valid++;
        for (const f of ["desktop_image", "mobile_image"]) {
          const cls = classifyImage(b[f]);
          if (cls.kind !== "null") files.push({ table: "banners", id, field: f, kind: cls.kind, detail: (cls.kind === "supabase" ? ((cls.bucket ?? "?") + "/" + (cls.path ?? "?")) : (cls.domain ?? "")).slice(0, 80), raw: String(b[f] ?? "") });
        }
      }
      r.invalid = r.source - r.valid;
      migratableBanners = rows;
    } catch (e) {
      blockers.push(`banners: ${String((e as Error).message ?? e)}`);
    }
    (report["tables"] as Record<string, unknown>)["banners"] = r;
  }
  if (want("settings")) {
    try {
      const rows = await sbFetch(base, key, "settings", "*");
      (report["tables"] as Record<string, unknown>)["settings"] = { source: rows.length, keys: rows.length ? Object.keys(rows[0] ?? {}) : [] };
      const s0 = rows[0] ?? {};
      migratableSettings = s0;
      for (const f of ["logo", "favicon"]) {
        const cls = classifyImage(s0[f]);
        if (cls.kind !== "null") {
          files.push({ table: "settings", id: "1", field: f, kind: cls.kind, detail: (cls.kind === "supabase" ? ((cls.bucket ?? "?") + "/" + (cls.path ?? "?")) : (cls.domain ?? "")).slice(0, 80), raw: String(s0[f] ?? "") });
        }
      }
    } catch (e) {
      (report["tables"] as Record<string, unknown>)["settings"] = { error: String((e as Error).message ?? e).slice(0, 100) };
    }
  }
  if (want("coupons")) {
    try {
      const rows = await sbFetch(base, key, "coupons", "id,code");
      (report["tables"] as Record<string, unknown>)["coupons"] = { source: rows.length, nota: "réplica auxiliar futura; validação segue no backend" };
    } catch (e) {
      (report["tables"] as Record<string, unknown>)["coupons"] = { error: String((e as Error).message ?? e).slice(0, 100), nota: "leitura anon provavelmente negada (correto/esperado)" };
    }
  }

  // ---------- FILES: base64 decode + domínios ----------
  const fileStats = { storage: 0, base64: 0, external: 0, local: 0, valid: 0, invalid: 0, domains: {} as Record<string, number> };
  const kindHist: Record<string, number> = {};
  for (const f of files) kindHist[f.kind] = (kindHist[f.kind] ?? 0) + 1;
  console.log(`files total=${files.length} kinds=${JSON.stringify(kindHist)}`);
  for (const f of files) {
    if (f.kind === "supabase") { fileStats.storage++; fileStats.valid++; }
    else if (f.kind === "base64") fileStats.base64++;
    else if (f.kind === "external") {
      fileStats.external++;
      fileStats.domains[f.detail] = (fileStats.domains[f.detail] ?? 0) + 1;
    } else if (f.kind === "local") { fileStats.local++; fileStats.valid++; }
    else {
      fileStats.invalid++;
      (fileStats as Record<string, unknown>)["invalid_samples"] = [
        ...((fileStats as Record<string, unknown>)["invalid_samples"] as string[] ?? []),
        `${f.table}/${f.id}/${f.field}=${String(f.raw ?? "").slice(0, 60)}`,
      ].slice(0, 10);
    }
  }
  // Decodifica base64 de verdade (amostra limitada por segurança de memória).
  let b64ok = 0, b64bad = 0, b64bytes = 0, b64skipped = 0;
  const b64hashes = new Map<string, number>();
  const b64targets = files.filter((f) => f.kind === "base64");
  const BUDGET = 100 * 1024 * 1024;
  let used = 0;
  for (const f of b64targets) {
    const rawLen = (f.raw ?? "").length;
    if (used + rawLen > BUDGET) { b64skipped++; continue; }
    used += rawLen;
    const parsed = await parseBase64Image(f.raw ?? "");
    if (!parsed.ok) {
      b64bad++;
      fileStats.invalid++;
      continue;
    }
    b64ok++;
    b64bytes += parsed.bytes ?? 0;
    fileStats.valid++;
    f.bytes = parsed.bytes ?? 0;
    f.hash = parsed.hash ?? "";
    const key = r2Key("products", parsed.hash ?? "nohash", parsed.ext ?? "bin");
    f.r2key = key;
    b64hashes.set(parsed.hash ?? "", (b64hashes.get(parsed.hash ?? "") ?? 0) + 1);
    if ((parsed.bytes ?? 0) > 10 * 1024 * 1024) {
      (report["blockers"] as string[]).push(`base64 >10MB em ${f.table}/${f.id}/${f.field}`);
    }
  }
  const dupHashes = [...b64hashes.values()].filter((n) => n > 1).length;
  const TABLE_PREFIX: Record<string, string> = {
    categories: "categories",
    products: "products",
    product_images: "products",
    reviews: "reviews",
    banners: "banners",
    settings: "uploads",
  };
  for (const f of files) {
    if (f.kind === "base64" && f.hash) {
      const m = /^data:([a-z]+\/[a-z0-9.+-]+);/i.exec(f.raw ?? "");
      const ext = mimeToExt((m?.[1] ?? "").toLowerCase()) ?? "bin";
      f.r2key = r2Key(TABLE_PREFIX[f.table] ?? "uploads", f.hash, ext);
    }
  }
  Object.assign(fileStats, {
    base64_decoded_ok: b64ok,
    base64_invalidos: b64bad,
    base64_bytes_total: b64bytes,
    base64_nao_verificados_orcamento: b64skipped,
    base64_hashes_duplicados: dupHashes,
  });
  report["files"] = fileStats;

  // ---------- SAÍDA LEGÍVEL + JSON ----------
  const tables = report["tables"] as Record<string, TableReport | Record<string, unknown>>;
  const line = (s: string) => console.log(s);
  line(`\nMIGRATION MODE: ${args.mode === "dry" ? "DRY-RUN" : "EXECUTE (local)"}`);
  const showTable = (name: string, t: TableReport | undefined) => {
    if (!t || typeof t.source !== "number") { line(`${name}: não consultada`); return; }
    line(`${name}: found=${t.source} valid=${t.valid} migratable=${t.valid} errors=${t.invalid} duplicates=${t.duplicates ?? 0}${t.orphans ? ` orphans=${t.orphans}` : ""}`);
    for (const i of (t.issues ?? []).slice(0, 8)) line(`  ! ${i.id} [${i.field}]: ${i.reason}`);
    if ((t.issues ?? []).length > 8) line(`  ... +${(t.issues ?? []).length - 8} issues`);
  };
  line("");
  showTable("categories", tables["categories"] as TableReport);
  showTable("products", tables["products"] as TableReport);
  showTable("variants", tables["product_variants"] as TableReport);
  showTable("reviews", tables["reviews"] as TableReport);
  showTable("banners", tables["banners"] as TableReport);
  line("");
  line(`R2: storage=${fileStats.storage} base64=${fileStats.base64} (ok=${b64ok} bad=${b64bad} bytes=${b64bytes} skipped=${b64skipped} dupHashes=${dupHashes}) external=${fileStats.external} local=${fileStats.local} invalid=${fileStats.invalid}`);
  for (const [d, n] of Object.entries(fileStats.domains)) line(`  domínio ${d}: ${n}`);
  for (const f of files.filter((x) => x.kind === "supabase")) {
    line(`  storage ${f.table}/${f.id.slice(0, 8)}/${f.field}: bucket=${f.detail.split("/")[0] ?? "?"} path=${(f.detail.split("/").slice(1).join("/") || "?").slice(0, 60)}`);
  }
  line("");
  line(`BLOCKERS: ${blockers.length}`);
  for (const b of blockers) line(`  X ${b}`);
  line(`MIGRATION ALLOWED: ${blockers.length === 0 ? "YES" : "NO"}`);

  mkdirSync(REPORTS, { recursive: true });
  const reportPath =
    args.mode === "dry"
      ? REPORTS + "/migration-dry-run.json"
      : REPORTS + (args.remote ? "/migration-execute-remote.json" : "/migration-execute-local.json");
  // Sem PII: remove raws base64 e comentários (mantém ids + motivos).
  const safeTables: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(tables)) {
    if (v && typeof (v as TableReport).source === "number") {
      const t = v as TableReport;
      safeTables[k] = { source: t.source, valid: t.valid, invalid: t.invalid, duplicates: t.duplicates ?? 0, orphans: t.orphans ?? 0, issues: (t.issues ?? []).slice(0, 50) };
    } else safeTables[k] = v;
  }
  writeFileSync(
    reportPath,
    JSON.stringify({ mode: args.mode, blockers, tables: safeTables, files: fileStats }, null, 1),
  );
  line(`relatório: ${reportPath}`);

  // ---------- EXECUTE (D1 + R2) ----------
  if (args.mode === "execute") {
    const target = args.remote ? "remoto (PRODUÇÃO Cloudflare)" : "local";
    line(`\nAlvo: ${target}`);
    const d1Target = args.remote ? ["--remote"] : ["--local"];
    // R2 remoto: sem --local/--persist-to. Local: isolado em SIM_DIR.
    const SIM_DIR = `${tmpdir()}/florleve-r2-sim`;
    const r2Target: string[] = args.remote ? [] : ["--local", "--persist-to", SIM_DIR];
    if (blockers.length > 0) {
      line("BLOQUEADO: há blockers críticos. Corrija antes do execute real.");
      process.exit(3);
    }
    // Base canônica planejada do CDN (somente para URLs novas geradas aqui;
    // DNS será criado depois — nada resolve ainda, por projeto).
    const CDN_BASE = "https://cdn.florleve.com.br";
    const byRaw = new Map<string, string>();
    for (const f of files) {
      if (f.kind === "base64" && f.hash && f.r2key) byRaw.set(f.raw ?? "", `${CDN_BASE}/${f.r2key}`);
    }
    // NUNCA embute base64 no D1: troca por URL R2 (ou preserva original).
    const imgUrl = (raw: unknown): string | null => {
      const s = String(raw ?? "");
      if (!s) return null;
      return byRaw.get(s) ?? s;
    };
    line("\nGerando SQL D1 (upserts idempotentes)...");
    const stmts: string[] = [];
    const q = (v: unknown): string =>
      v == null ? "NULL" : typeof v === "number" ? (Number.isFinite(v) ? String(v) : "NULL") : typeof v === "boolean" ? (v ? "1" : "0") : `'${String(v).replace(/'/g, "''")}'`;
    const upsert = (table: string, cols: string[], rows: Record<string, unknown>[]) => {
      if (!rows.length) return;
      const upd = cols.map((c) => `${c} = excluded.${c}`).join(", ");
      for (let i = 0; i < rows.length; i += 200) {
        const vals = rows.slice(i, i + 200).map((r) => `(${cols.map((c) => q(r[c])).join(", ")})`).join(",\n");
        stmts.push(`INSERT INTO ${table} (${cols.join(", ")}) VALUES\n${vals}\nON CONFLICT(id) DO UPDATE SET ${upd};`);
      }
    };
    upsert("categories", ["id", "slug", "name", "description", "image", "active", "sort_order", "created_at", "updated_at"],
      migratableCategories.map((c) => ({ ...c, active: c["active"] ? 1 : 0, image: imgUrl(c["image_path"]) })));
    upsert("products", ["id", "slug", "sku", "name", "short_description", "description", "price", "compare_at_price", "category_id", "stock", "status", "rating", "reviews_count", "sold_count", "is_featured", "is_offer", "is_new", "is_best_seller", "has_variants", "is_available", "free_shipping", "installments", "seo_title", "seo_description", "video_url", "checkout_url", "image", "gallery_json", "description_images_json", "created_at", "updated_at"],
      migratableProducts.map((p) => {
        const o: Record<string, unknown> = {};
        for (const k of ["id", "slug", "sku", "name", "short_description", "description", "price", "compare_at_price", "category_id", "stock", "status", "rating", "sold_count", "seo_title", "seo_description", "video_url", "checkout_url", "created_at", "updated_at"] as const) o[k] = p[k] ?? null;
        o["reviews_count"] = p["reviews"] ?? 0;
        for (const k of ["is_featured", "is_offer", "is_new", "is_best_seller", "has_variants", "is_available", "free_shipping"] as const) o[k] = p[k] ? 1 : 0;
        o["installments"] = p["installments"] ?? null;
        // description_images (array Supabase) -> JSON, com URLs R2 quando base64.
        try {
          const di = p["description_images"];
          const list: unknown[] = Array.isArray(di) ? di : JSON.parse(String(di ?? "[]"));
          o["description_images_json"] = JSON.stringify(
            (Array.isArray(list) ? list : [])
              .filter((u): u is string => typeof u === "string" && !!u)
              .map((u) => imgUrl(u) ?? u)
              .slice(0, 4),
          );
        } catch {
          o["description_images_json"] = "[]";
        }
        // Galeria: imagens do produto ordenadas (primária primeiro); base64 vira r2key.
        const imgs = productImageRows
          .filter((im) => String(im["product_id"]) === String(p["id"]))
          .sort((a, b) => Number(b["is_primary"] ?? 0) - Number(a["is_primary"] ?? 0) || Number(a["sort_order"] ?? 0) - Number(b["sort_order"] ?? 0));
        const urls = imgs.map((im) => {
          const raw = String(im["storage_path"] ?? "");
          return imgUrl(raw) ?? raw;
        }).filter(Boolean);
        o["image"] = urls[0] ?? null;
        o["gallery_json"] = JSON.stringify(urls);
        return o;
      }));
    upsert("product_variants", ["id", "product_id", "title", "sku", "price", "compare_at_price", "stock", "option_values_json", "image_url", "is_active"],
      migratableVariants.map((v) => ({
        id: v["id"], product_id: v["product_id"], title: v["title"] ?? "", sku: v["sku"] ?? null,
        price: v["price"] ?? null, compare_at_price: v["compare_at_price"] ?? null, stock: v["stock"] ?? 0,
        option_values_json: typeof v["option_values"] === "string" ? v["option_values"] : JSON.stringify(v["option_values"] ?? {}),
        image_url: v["image_url"] ?? null, is_active: v["is_active"] === false ? 0 : 1,
      })));
    upsert("reviews", ["id", "product_id", "customer_name", "title", "comment", "rating", "approved", "featured", "image_urls_json", "created_at"],
      migratableReviews.map((v) => {
        let photos: unknown[] = [];
        try {
          const ph = v["photos"];
          photos = Array.isArray(ph) ? ph : JSON.parse(String(ph ?? "[]"));
        } catch { photos = []; }
        const mapped = (Array.isArray(photos) ? photos : [])
          .filter((u): u is string => typeof u === "string" && !!u)
          .map((u) => imgUrl(u) ?? u);
        return {
          id: v["id"], product_id: v["product_id"], customer_name: v["customer_name"] ?? "", title: (v["title"] as string) ?? "",
          comment: v["comment"] ?? "", rating: v["rating"], approved: 1, featured: 0,
          image_urls_json: JSON.stringify(mapped), created_at: v["created_at"] ?? null,
        };
      }));
    upsert("banners", ["id", "name", "desktop_image", "mobile_image", "title", "subtitle", "link", "sort_order", "active"],
      migratableBanners.map((b) => ({
        id: b["id"], name: b["name"] ?? "", desktop_image: imgUrl(b["desktop_image"]), mobile_image: imgUrl(b["mobile_image"]),
        title: b["title"] ?? null, subtitle: b["subtitle"] ?? null, link: b["link"] ?? null,
        sort_order: b["sort_order"] ?? 0, active: b["active"] ? 1 : 0,
      })));
    // Settings: só allowlist pública conhecida.
    const ALLOW = new Set(["logo", "favicon", "store_name", "whatsapp", "email", "instagram", "tiktok", "facebook", "about_text"]);
    const ignoredKeys: string[] = [];
    if (migratableSettings) {
      const kv = Object.entries(migratableSettings).filter(
        ([k, v]) => ALLOW.has(k) && v != null && String(v) !== "",
      );
      ignoredKeys.push(
        ...Object.keys(migratableSettings).filter((k) => !ALLOW.has(k) && !["id", "created_at", "updated_at"].includes(k)),
      );
      if (kv.length) {
        stmts.push(
          `INSERT INTO public_settings (key, value) VALUES\n${kv.map(([k, v]) => `('${k.replace(/'/g, "''")}', '${String(k === "logo" || k === "favicon" ? (imgUrl(v) ?? v) : v).replace(/'/g, "''")}')`).join(",\n")}\nON CONFLICT(key) DO UPDATE SET value = excluded.value;`,
        );
      }
      (report["tables"] as Record<string, unknown>)["settings_migratable"] = kv.map(([k]) => k);
      (report["tables"] as Record<string, unknown>)["settings_ignored"] = ignoredKeys;
    }
    // Reviews: fotos base64 viram r2key; demais URLs preservadas.
    // (remapeamento aplicado abaixo na construção do payload de reviews)
    writeFileSync(REPORTS + (args.remote ? "/migration-remote.sql" : "/migration-local.sql"), stmts.join("\n\n") + "\n");
    line(`SQL gerado: ${stmts.length} statements`);
    // cwd=workers: wrangler encontra wrangler.jsonc + estado local.
    const NPX = process.platform === "win32" ? "npx.cmd" : "npx";
    const sqlFile = args.remote ? "reports/migration-remote.sql" : "reports/migration-local.sql";
    execFileSync(NPX, ["-y", "wrangler@latest", "d1", "execute", "florleve-public-db", ...d1Target, "--file", sqlFile], { cwd: WR, stdio: "pipe", timeout: 300000, shell: true });
    line(`D1 ${args.remote ? "remoto" : "local"} aplicado.`);

    // R2: sobe TODOS os base64 decodificados (put -> get -> compara hash).
    // Local: deleta após verificar (isolado). Remoto: MANTÉM (migração real).
    // NOTA OPERACIONAL: execuções via `node`+spawn do wrangler CLI podem
    // reportar sucesso sem persistir (verificado na prática); a verificação
    // independente (get+sha256 por fora do spawn) é obrigatória após o run.
    mkdirSync(SIM_DIR, { recursive: true });
    const samples = files.filter((f) => f.kind === "base64" && f.hash && f.r2key);
    line(`R2: ${samples.length} arquivos base64 com hash+r2key (upload + verificação)`);
    let r2ok = 0, r2fail = 0;
    for (const s of samples) {
      try {
        const m = /^data:([a-z]+\/[a-z0-9.+-]+);base64,(.*)$/is.exec(s.raw ?? "");
        const buf = Buffer.from((m?.[2] ?? "").replace(/\s+/g, ""), "base64");
        const tmpIn = `${SIM_DIR}/in.bin`;
        writeFileSync(tmpIn, buf);
        const mime = m?.[1] ?? "application/octet-stream";
        execFileSync(NPX, ["-y", "wrangler@latest", "r2", "object", "put", `florleve-public/${s.r2key}`, "--file", tmpIn, "--content-type", mime, ...r2Target], { cwd: WR, stdio: "pipe", timeout: 120000, shell: true });
        // Leitura via stdout (pipe) para comparar bytes:
        const got = execFileSync(NPX, ["-y", "wrangler@latest", "r2", "object", "get", `florleve-public/${s.r2key}`, ...r2Target, "--pipe"], { cwd: WR, timeout: 120000, maxBuffer: 64 * 1024 * 1024, shell: true });
        const { createHash } = await import("node:crypto");
        const h1 = createHash("sha256").update(buf).digest("hex");
        const h2 = createHash("sha256").update(got).digest("hex");
        if (h1 === h2 && h1 === s.hash) r2ok++;
        else { r2fail++; line(`  R2 hash divergente em ${s.r2key}`); }
        if (!args.remote) {
          execFileSync(NPX, ["-y", "wrangler@latest", "r2", "object", "delete", `florleve-public/${s.r2key}`, ...r2Target], { cwd: WR, stdio: "pipe", timeout: 120000, shell: true });
        }
      } catch (e) {
        r2fail++;
        line(`  R2 falhou em ${s.r2key}: ${String((e as Error)?.message ?? e).slice(0, 100)}`);
      }
    }
    line(`R2 ${args.remote ? "remoto" : "local"}: ok=${r2ok} falhas=${r2fail} (amostra de ${samples.length})`);
    (report["files"] as Record<string, unknown>)["r2_ok"] = r2ok;
    (report["files"] as Record<string, unknown>)["r2_falhas"] = r2fail;
  }
}

main().catch((e) => {
  console.error("FALHA:", String((e as Error)?.message ?? e).slice(0, 200));
  process.exit(1);
});
