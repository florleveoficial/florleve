// Núcleo PURO da importação por texto (sem imports: testável em Node).
// Regras: nome/título/nota/comentário, ** opcional, ⭐/★, rating 1-5,
// UTF-8 preservado, limites de tamanho, sanitização anti-XSS.

export const TEXT_IMPORT_MAX_BATCH = 200;
// Limites = constraints REAIS de public.store_reviews:
//   customer_name 2..60, comment 10..600 (CHECKs). title é TEXT sem CHECK.
export const TEXT_IMPORT_MAX_NAME = 60;
export const TEXT_IMPORT_MAX_TITLE = 150;
export const TEXT_IMPORT_MAX_COMMENT = 600;
export const TEXT_IMPORT_MIN_COMMENT = 10;

export type ParsedTextReview = {
  key: string;
  name: string;
  title: string;
  rating: number;
  comment: string;
  selected: boolean;
};

export type ParseOutcome = {
  items: ParsedTextReview[];
  invalid: number;
};

export type ImportResult = {
  found: number;
  selected: number;
  imported: number;
  duplicates: number;
  errors: number;
};

let keyCounter = 0;
function nextKey(): string {
  keyCounter += 1;
  return `tx-${Date.now().toString(36)}-${keyCounter}`;
}

function stripStars(value: string): string {
  return value.replace(/\*/g, "").trim();
}

function sanitizeText(value: string): string {
  return (
    value
      // Remove tags HTML/JS (o React já escapa na renderização; isto é defesa extra).
      .replace(/<[^>]*>/g, "")
      .replace(/[\u200B-\u200D\uFEFF]/g, "")
      .replace(/[ \t]+/g, " ")
      .trim()
  );
}

function truncate(value: string, max: number): string {
  return value.length > max ? value.slice(0, max).trim() : value;
}

const HEADER_RE = /^\*{0,2}\s*\d{1,3}\.\s*(.+?)\*{0,2}\s*$/;
const TITLE_RE = /^\*{0,2}\s*t[ií]tulo\s*:\s*(.+?)\*{0,2}\s*$/i;
const NOTE_RE = /nota\s*:?\s*([1-5])\b/i;

function countStars(line: string): number | null {
  const marks = line.match(/[⭐★]/g);
  if (marks && marks.length >= 1 && marks.length <= 5) return marks.length;
  const slash = line.match(/([1-5])\s*\/\s*5/);
  if (slash) return Number(slash[1]);
  const note = line.match(NOTE_RE);
  if (note) return Number(note[1]);
  return null;
}

type RawEntry = { headerName: string; lines: string[] };

function splitEntries(lines: string[]): RawEntry[] {
  const entries: RawEntry[] = [];
  let current: RawEntry | null = null;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const header = line.match(HEADER_RE);
    if (header && header[1]) {
      current = { headerName: stripStars(header[1]), lines: [] };
      entries.push(current);
    } else if (current) {
      current.lines.push(line);
    }
  }
  return entries;
}

function parseEntry(entry: RawEntry): ParsedTextReview | null {
  let title = "";
  let rating: number | null = null;
  const commentLines: string[] = [];

  for (const rawLine of entry.lines) {
    const line = stripStars(rawLine);
    if (!line) continue;
    const titleMatch = line.match(TITLE_RE);
    if (titleMatch && titleMatch[1] && !title) {
      title = titleMatch[1].trim();
      continue;
    }
    if (rating == null) {
      const stars = countStars(line);
      if (stars != null) {
        rating = stars;
        // Linha SÓ de estrelas não vira comentário; se houver texto junto, preserva.
        const rest = line
          .replace(/[⭐★]/g, "")
          .replace(/([1-5])\s*\/\s*5/, "")
          .replace(NOTE_RE, "")
          .trim();
        if (rest) commentLines.push(rest);
        continue;
      }
    }
    commentLines.push(line);
  }

  const name = truncate(sanitizeText(entry.headerName), TEXT_IMPORT_MAX_NAME);
  const cleanTitle = truncate(sanitizeText(title), TEXT_IMPORT_MAX_TITLE);
  const comment = truncate(
    sanitizeText(commentLines.join("\n").replace(/\n{3,}/g, "\n\n")),
    TEXT_IMPORT_MAX_COMMENT,
  );

  if (!name || rating == null || rating < 1 || rating > 5 || !comment) return null;
  if (comment.length < TEXT_IMPORT_MIN_COMMENT) return null;
  return { key: nextKey(), name, title: cleanTitle, rating, comment, selected: true };
}

/**
 * Converte o bloco colado em avaliações. Aceita com ou sem `**`,
 * `⭐` ou `★`, linhas vazias e ordem flexível (nome no cabeçalho
 * numerado, título/nota/comentário nas linhas seguintes).
 */
export function parseReviewText(raw: string): ParseOutcome {
  const lines = raw.split(/\r?\n/);
  let entries = splitEntries(lines);

  // Fallback: texto sem numeração vira uma única tentativa
  // (primeira linha = nome, resto segue as mesmas regras).
  if (entries.length === 0) {
    const nonEmpty = lines.map((l) => l.trim()).filter(Boolean);
    if (nonEmpty.length >= 2) {
      const [first, ...rest] = nonEmpty as [string, ...string[]];
      entries = [{ headerName: stripStars(first), lines: rest }];
    }
  }

  const items: ParsedTextReview[] = [];
  let invalid = 0;
  for (const entry of entries) {
    const parsed = parseEntry(entry);
    if (parsed) items.push(parsed);
    else invalid += 1;
  }
  return { items, invalid };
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

/** Hash determinístico: product + autor + título + nota + comentário (normalizados). */
export async function makeReviewHash(
  productId: string,
  name: string,
  title: string,
  rating: number,
  comment: string,
): Promise<string> {
  const basis = [
    productId,
    normalizeForHash(name),
    normalizeForHash(title),
    String(rating),
    normalizeForHash(comment),
  ].join("|");
  return sha256Hex(basis);
}
