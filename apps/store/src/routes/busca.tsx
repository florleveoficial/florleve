import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { ProductCard } from "@/components/ProductCard";
import { Button } from "@florleve/shared/components/ui/button";
import { searchCatalogProductsPaginated } from "@florleve/shared/lib/catalog-db";

const PAGE_SIZE = 24;

const searchSchema = z.object({
  q: z.string().optional(),
  page: z.coerce.number().min(1).default(1),
});

export const Route = createFileRoute("/busca")({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ q: search.q ?? "", page: search.page }),
  // Busca pública: cache curto (2 min) por (q, page).
  staleTime: 2 * 60 * 1000,
  loader: async ({ deps }) => {
    if (!deps.q) return { products: [], count: 0, q: "", page: 1 };
    const result = await searchCatalogProductsPaginated(deps.q, deps.page, PAGE_SIZE);
    return { ...result, q: deps.q, page: deps.page };
  },
  head: () => ({
    meta: [
      { title: "Buscar produtos — Flor Leve" },
      {
        name: "description",
        content: "Encontre rapidamente produtos de cabelo, beleza e autocuidado na Flor Leve.",
      },
      { property: "og:title", content: "Buscar produtos — Flor Leve" },
      { property: "og:description", content: "Busque produtos no catálogo da Flor Leve." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: SearchPage,
});

function SearchPage() {
  const { q, products, count, page } = Route.useLoaderData();
  const navigate = Route.useNavigate();

  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));

  function goToPage(p: number) {
    void navigate({ search: (prev) => ({ ...prev, page: p }) });
  }

  return (
    <div className="container-page py-10">
      <h1 className="text-4xl">Buscar</h1>

      {q ? (
        <p className="mt-6 text-sm text-muted-foreground">
          {count} {count === 1 ? "resultado" : "resultados"} para &ldquo;{q}&rdquo;
        </p>
      ) : (
        <p className="mt-6 text-sm text-muted-foreground">
          Digite o nome de um produto ou categoria para começar.
        </p>
      )}

      {q && count === 0 ? (
        <div className="mt-8 rounded-2xl border border-border bg-card p-14 text-center">
          <p className="text-lg font-medium">Nenhum produto encontrado</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Tente outra palavra ou navegue pelas categorias.
          </p>
          <Button asChild className="mt-6">
            <Link to="/produtos">Ver catálogo</Link>
          </Button>
        </div>
      ) : null}

      {products.length ? (
        <>
          <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
            {products.map((p, index) => (
              <ProductCard key={p.slug} product={p} priority={index === 0 && page === 1} />
            ))}
          </div>

          {totalPages > 1 ? (
            <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
              <span className="text-sm text-muted-foreground">
                Página {page} de {totalPages}
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => goToPage(page - 1)}
                >
                  Anterior
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => goToPage(page + 1)}
                >
                  Próxima
                </Button>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
