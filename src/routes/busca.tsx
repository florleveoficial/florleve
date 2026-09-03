import { createFileRoute, Link } from "@tanstack/react-router";
import { z } from "zod";
import { ProductCard } from "@/components/ProductCard";
import { Button } from "@/components/ui/button";
import { searchCatalogProducts } from "@/lib/catalog-db";

const searchSchema = z.object({ q: z.string().optional() });

export const Route = createFileRoute("/busca")({
  validateSearch: searchSchema,
  loaderDeps: ({ search }) => ({ q: search.q ?? "" }),
  loader: ({ deps }) => searchCatalogProducts(deps.q),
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
  const { q } = Route.useSearch();
  const results = Route.useLoaderData();

  return (
    <div className="container-page py-10">
      <h1 className="text-4xl">Buscar</h1>

      {q ? (
        <p className="mt-6 text-sm text-muted-foreground">
          {results.length} {results.length === 1 ? "resultado" : "resultados"} para “{q}”
        </p>
      ) : (
        <p className="mt-6 text-sm text-muted-foreground">
          Digite o nome de um produto ou categoria para começar.
        </p>
      )}

      {q && results.length === 0 ? (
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

      {results.length ? (
        <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {results.map((p, index) => (
            <ProductCard key={p.slug} product={p} priority={index === 0} />
          ))}
        </div>
      ) : null}
    </div>
  );
}
