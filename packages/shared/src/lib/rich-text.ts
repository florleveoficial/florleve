const ALLOWED_TAGS = [
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "div",
  "span",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "sub",
  "sup",
  "ul",
  "ol",
  "li",
  "br",
  "a",
  "img",
  "figure",
  "figcaption",
  "blockquote",
  "code",
  "pre",
  "hr",
  // Estrutura avançada (cole/edite HTML no modo HTML sem destruição).
  "style",
  "section",
  "article",
  "header",
  "footer",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "td",
  "th",
  "caption",
  "picture",
  "source",
  "video",
  "audio",
  // Embeds de vídeo/áudio externos (YouTube, Vimeo, Spotify...).
  "iframe",
];

const ALLOWED_ATTR = [
  "src",
  "srcset",
  "sizes",
  "alt",
  "title",
  "href",
  "target",
  "rel",
  "width",
  "height",
  "loading",
  "decoding",
  "class",
  "id",
  "style",
  "align",
  "colspan",
  "rowspan",
  "colgroup",
  "scope",
  "headers",
  "media",
  "type",
  "controls",
  "playsinline",
  "poster",
  // Mídia/embed segura (YouTube, Vimeo, áudio/vídeo).
  "allow",
  "allowfullscreen",
  "frameborder",
  "scrolling",
  "autoplay",
  "loop",
  "muted",
  "preload",
  "objectfit",
  "sandbox",
];

const STYLE_BLOCK_RE = /<style\b[^>]*>[\s\S]*?<\/style>/gi;

const WINDOW_ATTACK_RE = /((?:@import|@charset|@namespace)\b[^;]*;)|(\bexpression\s*\()|\b(?:-moz-binding|behavior|binding)\s*:\s*url\s*\([^)]*\)|url\s*\(\s*(["']?)\s*javascript\s*:/gi;

/**
 * Remove declarações/at-rules perigosas de dentro de blocos <style>.
 * Tanto DOMPurify quanto sanitize-html tratam o conteúdo de <style> como texto
 * bruto e não o sanitizam; aqui neutralizamos @import, @charset, @namespace,
 * expression(), behavior/-moz-binding e url(javascript:).
 */
export function sanitizeCssText(css: string): string {
  return (css ?? "").replace(WINDOW_ATTACK_RE, "");
}

function sanitizeCssBlocks(html: string): string {
  if (!/<style\b/i.test(html ?? "")) return html;
  return (html ?? "").replace(STYLE_BLOCK_RE, (block) =>
    block.replace(
      /^(<style\b[^>]*>)([\s\S]*?)(<\/style>)$/i,
      (_match, open: string, css: string, close: string) =>
        `${open}${sanitizeCssText(css)}${close}`,
    ),
  );
}

/**
 * Re-escopa o CSS de <style> de uma descrição para que ele só se aplique a
 * elementos dentro do wrapper da descrição (ex.: `.product-description`), em
 * vez de valer para a página inteira da loja. Seletores como `body`, `html`,
 * `:root` ou `*` deixam de atingir o chrome global da loja.
 */
const DESCRIPTION_SCOPE = ".product-description";

export function scopeDescriptionStyles(html: string): string {
  if (!/<style\b/i.test(html ?? "")) return html;
  return (html ?? "").replace(STYLE_BLOCK_RE, (block) =>
    block.replace(
      /^(<style\b[^>]*>)([\s\S]*?)(<\/style>)$/i,
      (_match, open: string, css: string, close: string) =>
        `${open}${scopeCssText(css)}${close}`,
    ),
  );
}

function scopeCssText(css: string): string {
  return splitTopLevelBlocks(sanitizeCssText(css))
    .map(scopeTopLevelBlock)
    .join("\n");
}

function splitTopLevelBlocks(css: string): string[] {
  const blocks: string[] = [];
  let braceDepth = 0;
  let parenDepth = 0;
  let quote: string | null = null;
  let start = 0;
  const source = css ?? "";
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "(") parenDepth++;
    else if (ch === ")") parenDepth--;
    if (parenDepth === 0 && ch === "{") {
      braceDepth++;
    } else if (parenDepth === 0 && ch === "}") {
      braceDepth--;
      if (braceDepth === 0) {
        blocks.push(source.slice(start, i + 1));
        start = i + 1;
      }
    }
  }
  const rest = source.slice(start).trim();
  if (rest) blocks.push(rest);
  return blocks;
}

function scopeTopLevelBlock(block: string): string {
  const content = (block ?? "").trim();
  if (!content) return "";
  if (content.startsWith("@")) {
    const conditional = /^(@(?:media|supports|container|layer)\b[^{]*)\{([\s\S]*)\}$/i.exec(
      content,
    );
    if (conditional) {
      const inner = scopeCssText(conditional[2] ?? "");
      return `${(conditional[1] ?? "").trim()} {\n${inner}\n}`;
    }
    return content;
  }
  return scopeBlockRule(content);
}

function scopeBlockRule(content: string): string {
  const open = findRuleOpenBrace(content);
  if (open === -1) return "";
  const selector = content.slice(0, open).trim();
  const tail = content.slice(open + 1);
  const close = tail.lastIndexOf("}");
  if (close === -1) return "";
  const body = tail.slice(0, close).trim();
  if (!selector) return "";
  const selectors = splitSelectors(selector)
    .map((selectorItem) => selectorItem.trim())
    .filter(Boolean)
    .map((selectorItem) => `${DESCRIPTION_SCOPE} ${selectorItem}`);
  if (!selectors.length) return "";
  return `${selectors.join(",\n")} {\n${body}\n}`;
}

function splitSelectors(selectorList: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let quote: string | null = null;
  const source = selectorList ?? "";
  let start = 0;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth--;
    if (ch === "," && depth === 0) {
      out.push(source.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(source.slice(start).trim());
  return out;
}

function findRuleOpenBrace(source: string): number {
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (quote) {
      if (ch === "\\") i++;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }
    if (ch === "(") depth++;
    else if (ch === ")") depth--;
    if (depth === 0 && ch === "{") return i;
  }
  return -1;
}

let dompurifyReady = false;

async function sanitizeInBrowser(html: string) {
  const { default: DOMPurify } = await import("dompurify");
  if (!dompurifyReady) {
    dompurifyReady = true;
    DOMPurify.addHook("afterSanitizeAttributes", (node) => {
      if (node.tagName === "A") {
        const rel = node.getAttribute("rel") ?? "";
        node.setAttribute("rel", [rel, "noopener", "noreferrer"].filter(Boolean).join(" "));
      }
      if (node.tagName === "IMG") {
        node.setAttribute("loading", "lazy");
        node.setAttribute("decoding", "async");
      }
    });
  }
  return sanitizeCssBlocks(
    DOMPurify.sanitize(html, {
      ALLOWED_TAGS,
      ALLOWED_ATTR,
      ALLOW_DATA_ATTR: false,
      ALLOW_ARIA_ATTR: false,
    }),
  );
}

async function sanitizeOnServer(html: string) {
  const { default: sanitizeHtml } = await import("sanitize-html");
  return sanitizeCssBlocks(
    sanitizeHtml(html, {
      allowedTags: ALLOWED_TAGS as string[],
      allowedAttributes: {
        a: ["href", "target", "rel", "title"],
        img: ["src", "srcset", "sizes", "alt", "title", "width", "height", "loading", "decoding"],
        iframe: ["src", "width", "height", "title", "allow", "allowfullscreen", "frameborder", "loading", "referrerpolicy"],
        embed: ["src", "width", "height", "type"],
        object: ["data", "width", "height", "type"],
        "*": ["class", "id", "style", "align", "colspan", "rowspan", "scope", "headers", "media", "type"],
        video: ["src", "controls", "poster", "playsinline", "autoplay", "loop", "muted", "preload", "width", "height"],
        audio: ["src", "controls", "autoplay", "loop", "muted", "preload"],
        source: ["src", "srcset", "media", "type"],
      },
      allowedSchemes: ["http", "https", "mailto", "tel", "data"],
      transformTags: {
        a: (_tagName, attribs) => ({
          tagName: "a",
          attribs: { ...attribs, rel: "noopener noreferrer" },
        }),
        img: (_tagName, attribs) => ({
          tagName: "img",
          attribs: { ...attribs, loading: "lazy", decoding: "async" },
        }),
      },
    }),
  );
}

export async function sanitizeRichText(html: string): Promise<string> {
  const source = html ?? "";
  if (typeof window !== "undefined") {
    return sanitizeInBrowser(source);
  }
  return sanitizeOnServer(source);
}
