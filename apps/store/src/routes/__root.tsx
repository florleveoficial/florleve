import { createCategoryScope } from "@/lib/category-scope";
import { getCategories } from "@/lib/repositories";
import { SITE_NAME, SITE_URL_PRODUCTION } from "@/lib/seo";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  useRouterState,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { useEffect, type ReactNode } from "react";
import { MessageCircle } from "lucide-react";

import appCss from "../styles.css?url";
import { reportLovableError } from "@florleve/shared/lib/lovable-error-reporting";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { SiteBranding } from "@florleve/shared/components/SiteBranding";
import { Toaster } from "@florleve/shared/components/ui/sonner";
import { StoreProvider } from "@florleve/shared/lib/store";
import { AuthProvider } from "@florleve/shared/lib/auth";
import { GlobalPageLoader } from "@florleve/shared/components/GlobalPageLoader";

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Página não encontrada</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          A página que você procura não existe ou foi movida.
        </p>
        <div className="mt-6">
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Voltar para a loja
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  console.error(error);
  const router = useRouter();
  useEffect(() => {
    reportLovableError(error, { boundary: "tanstack_root_error_component" });
  }, [error]);

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  beforeLoad: () => ({ categoryScope: createCategoryScope() }),
  loader: async ({ context }) => ({
    categories: await getCategories(context.categoryScope).catch(() => []),
  }),
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "Flor Leve — Cabelo, Beleza e Autocuidado" },
      {
        name: "description",
        content:
          "Flor Leve: loja de cabelo, beleza, autocuidado, acessórios e organização com curadoria leve.",
      },
      { name: "author", content: "Flor Leve" },
      // Padrão global: páginas públicas indexáveis. Páginas privadas/utilitárias
      // sobrescrevem (busca, carrinho, checkout, conta, etc.) com noindex.
      { name: "robots", content: "index, follow" },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: SITE_NAME },
      { property: "og:locale", content: "pt_BR" },
      { property: "og:url", content: SITE_URL_PRODUCTION },
      { property: "og:title", content: "Flor Leve — Cabelo, Beleza e Autocuidado" },
      {
        property: "og:description",
        content: "Produtos de cabelo, beleza e autocuidado escolhidos com carinho.",
      },
      { property: "og:image", content: `${SITE_URL_PRODUCTION}/florleve.png` },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Flor Leve — Cabelo, Beleza e Autocuidado" },
      {
        name: "twitter:description",
        content: "Produtos de cabelo, beleza e autocuidado escolhidos com carinho.",
      },
      { name: "twitter:image", content: `${SITE_URL_PRODUCTION}/florleve.png` },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      {
        rel: "stylesheet",
        href: "https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap",
      },
      { rel: "icon", href: "/favicon.ico", type: "image/x-icon" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR">
      <head>
        <HeadContent />
      </head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const isCheckout = pathname.startsWith("/checkout");
  const showMobileSearch =
    pathname === "/" ||
    pathname.startsWith("/produto/") ||
    pathname.startsWith("/produtos/") ||
    pathname === "/busca";
  const isProductPage = pathname.startsWith("/produto/") || pathname.startsWith("/produtos/");

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <StoreProvider>
          <GlobalPageLoader />
          <SiteBranding />
          <div
            className={`flex min-h-screen flex-col ${isProductPage ? "min-w-0 overflow-x-clip" : ""}`}
          >
            {isCheckout ? null : <Header />}
            <main
              className={`${isCheckout ? "min-h-screen" : `flex-1 ${showMobileSearch ? "pt-[calc(100vw*295/2172+129px)]" : "pt-[calc(100vw*295/2172+77px)]"} lg:pt-[calc(100vw*96/1710+146px)]`} ${isProductPage ? "min-w-0 overflow-x-clip" : ""}`}
            >
              <Outlet />
            </main>
            {isCheckout ? null : <Footer />}
          </div>
          {isCheckout ? null : (
            <a
              href="https://wa.me/5561999128290?text=Ol%C3%A1!%20Vim%20pelo%20site%20da%20Flor%20Leve%20e%20preciso%20de%20atendimento."
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Falar no WhatsApp"
              className="fixed right-4 bottom-4 z-50 flex size-14 items-center justify-center rounded-full bg-[#25D366] text-white shadow-lg transition-transform hover:scale-105"
            >
              <MessageCircle className="size-7" />
            </a>
          )}
          <Toaster position="top-center" />
        </StoreProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}
