import { useEffect, useMemo, useRef, useState } from "react";
import { useRouterState } from "@tanstack/react-router";
import { getStoreSettings } from "@/lib/settings-db";
import {
  FALLBACK_FAVICON_HREF,
  FALLBACK_FAVICON_TYPE,
  SETTINGS_CHANGED_EVENT,
  applyFavicon,
  buildVersionedFaviconHref,
  getFaviconMimeType,
  resolveFaviconUrl,
} from "@/lib/site-branding";

// Diagnóstico temporário: ative com localStorage "florleve:debug-branding"="1"
// e recarregue. Mostra mount, valor do banco e href aplicado. Desligado por
// padrão (zero ruído no console em produção).
function debugLog(...args: unknown[]): void {
  try {
    if (
      typeof window !== "undefined" &&
      window.localStorage.getItem("florleve:debug-branding") === "1"
    ) {
      console.log("[SiteBranding]", ...args);
    }
  } catch {
    // localStorage indisponível: segue silencioso.
  }
}

// Aplica o favicon configurado no Admin (settings.favicon) na aba do
// navegador. Monta uma única vez na raiz: vale para loja, admin e checkout.
// - 1 fetch ao montar (+1 quando o Admin salvar, via evento — nunca por render)
// - reaplica o valor atual ao navegar (sem fetch), caso o head seja refeito
// - fallback /favicon.ico enquanto carrega ou se não houver favicon salvo
export function SiteBranding() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const [favicon, setFavicon] = useState<string | null>(null);
  const [version, setVersion] = useState<string>("");
  const lastApplied = useRef<string | null>(null);

  useEffect(() => {
    debugLog("mounted");
    let cancelled = false;
    async function load() {
      try {
        const settings = await getStoreSettings();
        debugLog("settings do banco:", {
          faviconPreview: (settings.favicon || "").slice(0, 80) || "(vazio)",
          faviconLength: (settings.favicon || "").length,
          updatedAt: settings.updatedAt || "(sem updated_at)",
        });
        if (cancelled) return;
        setFavicon(resolveFaviconUrl(settings.favicon) || null);
        setVersion(settings.updatedAt || "");
      } catch {
        if (!cancelled) {
          setFavicon(null);
          setVersion("");
        }
      }
    }
    void load();
    const onSettingsChanged = () => {
      debugLog("settings-changed recebido, recarregando");
      void load();
    };
    window.addEventListener(SETTINGS_CHANGED_EVENT, onSettingsChanged);
    return () => {
      cancelled = true;
      window.removeEventListener(SETTINGS_CHANGED_EVENT, onSettingsChanged);
    };
  }, []);

  const href = useMemo(
    () => (favicon ? buildVersionedFaviconHref(favicon, version) : FALLBACK_FAVICON_HREF),
    [favicon, version],
  );

  useEffect(() => {
    if (lastApplied.current === href) return;
    const type = favicon ? (getFaviconMimeType(favicon) ?? undefined) : FALLBACK_FAVICON_TYPE;
    debugLog("aplicando favicon:", { href: href.slice(0, 120), type });
    if (applyFavicon(href, type)) lastApplied.current = href;
    debugLog(
      "tag rel=icon no DOM:",
      document.querySelector('link[rel="icon"]')?.getAttribute("href")?.slice(0, 120),
    );
  }, [favicon, href, pathname]);

  return null;
}
