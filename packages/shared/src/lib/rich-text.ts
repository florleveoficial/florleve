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
  "align",
  "colspan",
  "rowspan",
];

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
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    ALLOW_ARIA_ATTR: false,
  });
}

async function sanitizeOnServer(html: string) {
  const { default: sanitizeHtml } = await import("sanitize-html");
  return sanitizeHtml(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ["href", "target", "rel", "title"],
      img: ["src", "srcset", "sizes", "alt", "title", "width", "height", "loading", "decoding"],
      "*": ["class", "align", "colspan", "rowspan"],
    },
    allowedSchemes: ["http", "https", "mailto", "tel", "data"],
    allowedSchemesByTag: { img: ["http", "https", "data"] },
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
  });
}

export async function sanitizeRichText(html: string): Promise<string> {
  const source = html ?? "";
  if (typeof window !== "undefined") {
    return sanitizeInBrowser(source);
  }
  return sanitizeOnServer(source);
}
