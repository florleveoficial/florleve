// Helpers PUROS da importação por texto (sem imports: testáveis em Node).
// Espelham as regras do parser do Admin (apps/admin/src/lib/review-text-parse.ts).

export const TEXT_IMPORT_MAX_BATCH = 200;
export const TEXT_IMPORT_MAX_NAME = 60;
export const TEXT_IMPORT_MAX_TITLE = 150;
export const TEXT_IMPORT_MAX_COMMENT = 600;
export const TEXT_IMPORT_MIN_COMMENT = 10;

export type TextImportItem = {
  name: unknown;
  title: unknown;
  rating: unknown;
  comment: unknown;
};

export type ValidTextItem = {
  name: string;
  title: string;
  rating: number;
  comment: string;
  hash: string;
};

export function cleanText(value: unknown, max: number): string {
  const text = String(value ?? "")
    .replace(/<[^>]*>/g, "")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .replace(/[ \t]+/g, " ")
    .trim();
  return text.length > max ? text.slice(0, max).trim() : text;
}

export function normalizeForHash(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export function isUuid(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)
  );
}

export function validateTextItem(raw: TextImportItem): { ok: true; name: string; title: string; rating: number; comment: string } | { ok: false } {
  const name = cleanText(raw.name, TEXT_IMPORT_MAX_NAME);
  const title = cleanText(raw.title ?? "", TEXT_IMPORT_MAX_TITLE);
  const rating = Number(raw.rating);
  const comment = cleanText(raw.comment ?? "", TEXT_IMPORT_MAX_COMMENT);
  if (!name || !Number.isInteger(rating) || rating < 1 || rating > 5) return { ok: false };
  if (comment.length < TEXT_IMPORT_MIN_COMMENT) return { ok: false };
  return { ok: true, name, title, rating, comment };
}

export async function hashTextItem(
  productId: string,
  v: { name: string; title: string; rating: number; comment: string },
): Promise<string> {
  const basis = [
    productId,
    normalizeForHash(v.name),
    normalizeForHash(v.title),
    String(v.rating),
    normalizeForHash(v.comment),
  ].join("|");
  return sha256Hex(basis);
}

export type ImportTally = {
  found: number;
  selected: number;
  imported: number;
  duplicates: number;
  errors: number;
};

/** Contabiliza o resultado do upsert: retornadas = inseridas. */
export function tallyUpsertResult(
  found: number,
  selected: number,
  inBatchDupes: number,
  errors: number,
  attempted: number,
  returned: number,
): ImportTally {
  return {
    found,
    selected,
    imported: returned,
    duplicates: found - selected + inBatchDupes + (attempted - returned),
    errors,
  };
}
