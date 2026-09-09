// Lógica PURA da migração Supabase -> D1/R2 (zero imports: testável em Node).
// Nenhuma escrita aqui — só classificação, validação e construção SQL.

export type ImageKind = "null" | "base64" | "supabase" | "external" | "local";

export interface ClassifiedImage {
  kind: ImageKind;
  raw: string | null;
  domain?: string;
  bucket?: string;
  path?: string;
}

const BASE64_RE = /^data:([a-zA-Z0-9][a-zA-Z0-9/+.=-]*);base64,(.*)$/s;

export function classifyImage(value: unknown): ClassifiedImage {
  if (value == null) return { kind: "null", raw: null };
  const raw = String(value).trim();
  if (!raw) return { kind: "null", raw: null };
  if (raw.startsWith("data:")) {
    return { kind: BASE64_RE.test(raw) ? "base64" : "null", raw };
  }
  if (raw.startsWith("/")) return { kind: "local", raw };
  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return { kind: "null", raw };
    }
    const host = url.hostname.toLowerCase();
    if (host.endsWith(".supabase.co") && url.pathname.includes("/storage/v1/object/")) {
      const marker = "/storage/v1/object/public/";
      const idx = url.pathname.indexOf(marker);
      const rest = idx >= 0 ? url.pathname.slice(idx + marker.length) : url.pathname.replace(/^\//, "");
      const [bucket, ...parts] = rest.split("/");
      return { kind: "supabase", raw, bucket, path: parts.join("/") };
    }
    return { kind: "external", raw, domain: host };
  } catch {
    // Caminho relativo sem barra inicial (ex.: "products/abc.jpg") = Storage.
    if (/^[A-Za-z0-9][\w\-./]*$/.test(raw) && raw.includes("/")) {
      const [bucket, ...parts] = raw.split("/");
      return { kind: "supabase", raw, bucket, path: parts.join("/") };
    }
    return { kind: "null", raw };
  }
}

const MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
  "image/svg+xml": "svg",
};

export interface ParsedBase64 {
  ok: boolean;
  mime?: string;
  ext?: string;
  bytes?: number;
  hash?: string;
  error?: string;
}

export function mimeToExt(mime: string): string | null {
  return MIME_EXT[mime.toLowerCase()] ?? null;
}

export async function parseBase64Image(raw: string): Promise<ParsedBase64> {
  const m = raw.match(BASE64_RE);
  if (!m) return { ok: false, error: "not_base64" };
  const mime = (m[1] ?? "").toLowerCase();
  const ext = mimeToExt(mime);
  if (!ext) return { ok: false, error: `mime_nao_suportado:${mime}` };
  let bytes: Uint8Array;
  try {
    const b64 = (m[2] ?? "").replace(/\s+/g, "");
    if (!b64) return { ok: false, error: "vazio" };
    const bin = atob(b64);
    bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  } catch {
    return { ok: false, error: "corrompido" };
  }
  if (bytes.length === 0) return { ok: false, error: "vazio" };
  const digest = await crypto.subtle.digest("SHA-256", bytes as unknown as ArrayBuffer);
  const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return { ok: true, mime, ext, bytes: bytes.length, hash };
}

/** R2 key determinística (content-addressed): reexecução nunca duplica. */
export function r2Key(prefix: string, hash: string, ext: string): string {
  const safePrefix = prefix.replace(/[^a-z0-9-]/gi, "").toLowerCase() || "uploads";
  return `${safePrefix}/${hash}.${ext}`;
}

export function isValidSlug(value: unknown): boolean {
  return (
    typeof value === "string" &&
    value.length >= 1 &&
    value.length <= 120 &&
    /^[a-z0-9-]+$/i.test(value)
  );
}

export function hasEncodingIssue(value: unknown): boolean {
  if (typeof value !== "string") return false;
  // Surrogates desemparelhados ou U+FFFD indicam corrupção.
  return /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]|\uFFFD/.test(value);
}

/** Escapa literal SQL (SQLite): aspas simples duplicadas; null vira NULL. */
export function esc(value: unknown): string {
  if (value === null || value === undefined) return "NULL";
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "NULL";
    return String(value);
  }
  if (typeof value === "boolean") return value ? "1" : "0";
  return `'${String(value).replace(/'/g, "''")}'`;
}

/** INSERT idempotente (SQLite): preserva IDs, atualiza o resto. */
export function d1Upsert(table: string, cols: string[], rows: unknown[][]): string {
  const update = cols.map((c) => `${c} = excluded.${c}`).join(", ");
  const values = rows.map((r) => `(${r.map(esc).join(", ")})`).join(",\n");
  return `INSERT INTO ${table} (${cols.join(", ")}) VALUES\n${values}\nON CONFLICT(id) DO UPDATE SET ${update};`;
}

export interface ValidationIssue {
  table: string;
  id: string;
  field: string;
  reason: string;
}

export interface TableReport {
  source: number;
  valid: number;
  invalid: number;
  duplicates: number;
  orphans: number;
  issues: ValidationIssue[];
}

export function emptyTableReport(): TableReport {
  return { source: 0, valid: 0, invalid: 0, duplicates: 0, orphans: 0, issues: [] };
}
