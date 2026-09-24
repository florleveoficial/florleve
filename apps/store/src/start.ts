import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "@florleve/shared/lib/error-page";
import { attachSupabaseAuth } from "@florleve/shared/integrations/supabase/auth-attacher";
import { buildMinimalSitemapXml, buildSitemapXml } from "./lib/sitemap";

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error(error);
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Servir /sitemap.xml sem depender de JavaScript: o Google precisa receber o
// XML no corpo da resposta com content-type correto.
const sitemapMiddleware = createMiddleware().server(async ({ pathname, next }) => {
  if (pathname !== "/sitemap.xml" && pathname !== "/sitemap.xml/") {
    return next();
  }
  try {
    const xml = await buildSitemapXml();
    return new Response(xml, {
      status: 200,
      headers: {
        "content-type": "application/xml; charset=utf-8",
        "cache-control": "public, max-age=3600",
      },
    });
  } catch (error) {
    console.error("[sitemap] falhou, servindo versão mínima:", error);
    return new Response(buildMinimalSitemapXml(), {
      status: 200,
      headers: {
        "content-type": "application/xml; charset=utf-8",
        "cache-control": "public, max-age=300",
      },
    });
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth],
  requestMiddleware: [sitemapMiddleware, errorMiddleware, csrfMiddleware],
}));
