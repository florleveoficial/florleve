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
  "video",
  "source",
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
  "align",
  "colspan",
  "rowspan",
  "controls",
  "allow",
  "allowfullscreen",
  "frameborder",
  "referrerpolicy",
  "type",
];

const ALLOWED_IFRAME_ORIGINS = [
  "www.youtube.com",
  "youtube.com",
  "www.youtube-nocookie.com",
  "player.vimeo.com",
  "vimeo.com",
  "www.facebook.com",
  "facebook.com",
  "www.instagram.com",
  "instagram.com",
  "platform.twitter.com",
  "twitter.com",
];

function isAllowedIframeOrigin(src: string): boolean {
  try {
    const url = new URL(src);
    const hostname = url.hostname.replace(/^www\./, "");
    return ALLOWED_IFRAME_ORIGINS.some((allowed) => {
      const allowedHost = allowed.replace(/^www\./, "");
      return hostname === allowedHost || hostname.endsWith("." + allowedHost);
    });
  } catch {
    return false;
  }
}

let dompurifyReady = false;

function unescapeHtmlEntities(html: string): string {
  if (typeof document === "undefined") return html;
  const textarea = document.createElement("textarea");
  textarea.innerHTML = html;
  return textarea.value;
}

function looksLikeDoubleEscaped(html: string): boolean {
  const trimmed = html.trim();
  if (!trimmed) return false;

  const entityTagPattern = /<\/?[a-z]+>/gi;
  const entityTagMatches = trimmed.match(entityTagPattern);
  if (!entityTagMatches) return false;

  const entityTagCount = entityTagMatches.length;
  const realTagCount = (trimmed.match(/<\/?[a-z][^>]*>/gi) ?? []).length;

  return entityTagCount > realTagCount && entityTagCount >= 2;
}

function normalizeHtml(html: string): string {
  if (typeof DOMParser === "undefined" || typeof document === "undefined") {
    return html;
  }

  let normalized = html;

  normalized = normalized.replace(/<!--[\s\S]*?-->/g, "");

  const parser = new DOMParser();
  const doc = parser.parseFromString(normalized, "text/html");

  function cleanNode(node: Node) {
    if (node.nodeType === Node.TEXT_NODE) {
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return;
    }

    const element = node as HTMLElement;
    const tagName = element.tagName.toLowerCase();

    const allowedTagsSet = new Set(ALLOWED_TAGS);
    if (!allowedTagsSet.has(tagName)) {
      const parent = element.parentNode;
      if (parent) {
        while (element.firstChild) {
          parent.insertBefore(element.firstChild, element);
        }
        parent.removeChild(element);
      }
      return;
    }

    const allowedAttrsSet = new Set(ALLOWED_ATTR);
    const attrsToRemove: string[] = [];
    for (const attr of element.attributes) {
      const attrName = attr.name.toLowerCase();
      if (!allowedAttrsSet.has(attrName)) {
        attrsToRemove.push(attr.name);
      } else if (attrName === "href" || attrName === "src") {
        const value = attr.value.trim().toLowerCase();
        if (value.startsWith("javascript:") || value.startsWith("data:text/html")) {
          attrsToRemove.push(attr.name);
        } else if (attrName === "src" && tagName === "iframe") {
          if (!isAllowedIframeOrigin(attr.value)) {
            attrsToRemove.push(attr.name);
          }
        }
      } else if (attrName === "style") {
        const styleValue = attr.value;
        if (/expression\s*\(/i.test(styleValue) || /javascript:/i.test(styleValue)) {
          attrsToRemove.push(attr.name);
        }
      } else if (attrName.startsWith("on")) {
        attrsToRemove.push(attr.name);
      }
    }
    attrsToRemove.forEach((name) => element.removeAttribute(name));

    if (tagName === "a") {
      element.setAttribute("rel", "noopener noreferrer");
      element.setAttribute("target", "_blank");
    }
    if (tagName === "img") {
      element.setAttribute("loading", "lazy");
      element.setAttribute("decoding", "async");
      if (!element.hasAttribute("alt")) {
        element.setAttribute("alt", "");
      }
      element.style.maxWidth = "100%";
      element.style.height = "auto";
    }
    if (tagName === "video") {
      element.style.maxWidth = "100%";
    }
    if (tagName === "iframe") {
      element.setAttribute("allowfullscreen", "true");
      element.setAttribute("frameborder", "0");
      element.setAttribute("referrerpolicy", "origin");
    }

    const voidTags = new Set(["br", "hr", "img", "source"]);
    const hasMediaChildren = element.querySelector("img, video, iframe") !== null;
    const hasElementChildren = element.children.length > 0;
    const hasTextContent = element.textContent?.trim().length > 0;

    if (!voidTags.has(tagName) && !hasTextContent && !hasMediaChildren && !hasElementChildren) {
      const parent = element.parentNode;
      if (parent && (tagName === "span" || tagName === "div" || tagName === "p")) {
        while (element.firstChild) {
          parent.insertBefore(element.firstChild, element);
        }
        parent.removeChild(element);
        return;
      }
    }
  }

  const walker = document.createTreeWalker(doc.body, NodeFilter.SHOW_ELEMENT);
  const nodesToClean: Element[] = [];
  while (walker.nextNode()) {
    nodesToClean.push(walker.currentNode as Element);
  }
  nodesToClean.forEach(cleanNode);

  normalized = doc.body.innerHTML;

  normalized = normalized.replace(/<span><\/span>/g, "");
  normalized = normalized.replace(/<span>\s*<\/span>/g, "");
  normalized = normalized.replace(/<div><\/div>/g, "");
  normalized = normalized.replace(/<div>\s*<\/div>/g, "");
  normalized = normalized.replace(/<p><\/p>/g, "");
  normalized = normalized.replace(/<p>\s*<\/p>/g, "");

  normalized = normalized.replace(/<p>\s*(<h[1-6][^>]*>)/g, "$1");
  normalized = normalized.replace(/(<\/h[1-6]>)\s*<\/p>/g, "$1");
  normalized = normalized.replace(/<p>\s*(<ul[^>]*>)/g, "$1");
  normalized = normalized.replace(/(<\/ul>)\s*<\/p>/g, "$1");
  normalized = normalized.replace(/<p>\s*(<ol[^>]*>)/g, "$1");
  normalized = normalized.replace(/(<\/ol>)\s*<\/p>/g, "$1");
  normalized = normalized.replace(/<p>\s*(<blockquote[^>]*>)/g, "$1");
  normalized = normalized.replace(/(<\/blockquote>)\s*<\/p>/g, "$1");

  normalized = normalized.replace(/\s+/g, " ").trim();

  return normalized;
}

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
        (node as HTMLElement).style.maxWidth = "100%";
        (node as HTMLElement).style.height = "auto";
      }
      if (node.tagName === "VIDEO") {
        (node as HTMLElement).style.maxWidth = "100%";
      }
      if (node.tagName === "IFRAME") {
        node.setAttribute("allowfullscreen", "true");
        node.setAttribute("frameborder", "0");
        node.setAttribute("referrerpolicy", "origin");
        const src = node.getAttribute("src");
        if (src && !isAllowedIframeOrigin(src)) {
          node.removeAttribute("src");
        }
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
      video: ["src", "controls", "width", "height", "poster", "preload"],
      source: ["src", "type"],
      iframe: ["src", "allow", "allowfullscreen", "frameborder", "referrerpolicy", "width", "height"],
      "*": ["class", "align", "colspan", "rowspan"],
    },
    allowedSchemes: ["http", "https", "mailto", "tel", "data"],
    allowedSchemesByTag: { img: ["http", "https", "data"], video: ["http", "https", "data"], iframe: ["http", "https"] },
    transformTags: {
      a: (_tagName, attribs) => ({
        tagName: "a",
        attribs: { ...attribs, rel: "noopener noreferrer", target: "_blank" },
      }),
      img: (_tagName, attribs) => ({
        tagName: "img",
        attribs: { ...attribs, loading: "lazy", decoding: "async" },
      }),
      video: (_tagName, attribs) => ({
        tagName: "video",
        attribs: { ...attribs, controls: "true" },
      }),
      iframe: (_tagName, attribs) => {
        const src = attribs["src"];
        if (src && !isAllowedIframeOrigin(src)) {
          return { tagName: "span", attribs: { class: "blocked-iframe", "data-blocked-src": src } };
        }
        return {
          tagName: "iframe",
          attribs: { ...attribs, allowfullscreen: "true", frameborder: "0", referrerpolicy: "origin" },
        };
      },
    },
  });
}

export async function sanitizeRichText(html: string): Promise<string> {
  let source = html ?? "";

  if (typeof window !== "undefined" && looksLikeDoubleEscaped(source)) {
    source = unescapeHtmlEntities(source);
  }

  if (typeof window !== "undefined") {
    const sanitized = await sanitizeInBrowser(source);
    return normalizeHtml(sanitized);
  }
  const sanitized = await sanitizeOnServer(source);
  return normalizeHtml(sanitized);
}

export { normalizeHtml, unescapeHtmlEntities, looksLikeDoubleEscaped, isAllowedIframeOrigin };