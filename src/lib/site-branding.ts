// Branding dinâmico da loja (favicon da aba do navegador).
// Fonte oficial: tabela `settings`, campo `favicon` (id = 1), gerenciado em
// /admin/configuracoes. Nenhum sistema paralelo, nenhuma tabela nova.
// O link `rel="icon"` declarado no head da rota raiz vira fallback enquanto
// as configurações carregam; este módulo atualiza a MESMA tag (sem duplicar).

export const SETTINGS_CHANGED_EVENT = "florleve:settings-changed";

export const FALLBACK_FAVICON_HREF = "/favicon.ico";
export const FALLBACK_FAVICON_TYPE = "image/x-icon";

// Normaliza o valor bruto do campo settings.favicon.
// Aceita data-URL (upload do Admin), URL https/http e caminho relativo.
// Rejeita blob: (temporária, expira), vazio e formatos desconhecidos.
export function resolveFaviconUrl(raw: string | null | undefined): string {
  if (!raw) return "";
  const url = raw.trim();
  if (!url) return "";
  if (url.startsWith("blob:")) return "";
  if (url.startsWith("data:image/")) return url;
  if (url.startsWith("https://") || url.startsWith("http://")) return url;
  if (url.startsWith("/")) return url;
  return "";
}

// Detecta o MIME para o atributo `type` do link. Retorna undefined quando
// não dá para detectar — nesse caso o atributo é omitido e o navegador
// identifica pelo conteúdo (nunca bloqueamos por isso).
export function getFaviconMimeType(url: string): string | undefined {
  const dataMatch = /^data:(image\/[a-zA-Z0-9.+-]+)(?:;base64)?,/i.exec(url);
  const dataMime = dataMatch?.[1];
  if (dataMime) return normalizeMime(dataMime);
  const path = (url.split("?")[0] ?? "").split("#")[0]?.toLowerCase() ?? "";
  if (path.endsWith(".svg")) return "image/svg+xml";
  if (path.endsWith(".png")) return "image/png";
  if (path.endsWith(".jpg") || path.endsWith(".jpeg")) return "image/jpeg";
  if (path.endsWith(".webp")) return "image/webp";
  if (path.endsWith(".gif")) return "image/gif";
  if (path.endsWith(".ico")) return "image/x-icon";
  return undefined;
}

function normalizeMime(mime: string): string {
  const lower = mime.toLowerCase();
  if (lower === "image/jpg") return "image/jpeg";
  if (lower === "image/x-icon" || lower === "image/vnd.microsoft.icon") return "image/x-icon";
  return lower;
}

// Hash estável (djb2) do conteúdo/URL: muda SOMENTE quando o favicon muda.
// Nunca usa Date.now() — isso destruiria o cache a cada renderização.
export function hashString(value: string): string {
  let hash = 5381;
  for (let i = 0; i < value.length; i++) {
    hash = ((hash << 5) + hash + value.charCodeAt(i)) >>> 0;
  }
  return hash.toString(16);
}

// Cache busting: data-URLs já mudam junto com o conteúdo (usa como está);
// URLs http(s)/relativas ganham `?v=<versão>` (ou `&v=`) para o navegador
// buscar o novo arquivo quando o Admin trocar a imagem.
// A versão preferida é o `updated_at` da linha settings (muda a cada save);
// sem versão, usa-se um hash estável da URL (nunca Date.now()).
export function buildVersionedFaviconHref(url: string, version?: string | number | null): string {
  if (!url || url.startsWith("data:")) return url;
  const rawVersion =
    typeof version === "number"
      ? String(version)
      : typeof version === "string" && version.trim()
        ? version.trim()
        : hashString(url);
  const separator = url.includes("?") ? "&" : "?";
  return `${url}${separator}v=${encodeURIComponent(rawVersion)}`;
}

// Takeover total das tags de ícone: considera `rel="icon"` e o legado
// `rel="shortcut icon"`. Mantém a primeira como tag principal (rel="icon"),
// REMOVE as demais para nenhuma tag antiga concorrer, e só toca no DOM
// quando href/type realmente mudaram.
export function applyFavicon(href: string, type?: string): boolean {
  if (typeof document === "undefined") return false;
  if (!href) return false;
  const existing = Array.from(
    document.querySelectorAll<HTMLLinkElement>('link[rel="icon"], link[rel="shortcut icon"]'),
  );
  let link = existing[0] ?? null;
  if (!link) {
    link = document.createElement("link");
    document.head.appendChild(link);
  }
  for (const extra of existing.slice(1)) extra.remove();
  let changed = false;
  if (link.getAttribute("rel") !== "icon") {
    link.setAttribute("rel", "icon");
    changed = true;
  }
  if (link.getAttribute("href") !== href) {
    link.setAttribute("href", href);
    changed = true;
  }
  const currentType = link.getAttribute("type");
  if (type) {
    if (currentType !== type) {
      link.setAttribute("type", type);
      changed = true;
    }
  } else if (currentType !== null) {
    link.removeAttribute("type");
    changed = true;
  }
  void changed;
  return true;
}

export function notifySettingsChanged(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(SETTINGS_CHANGED_EVENT));
}
