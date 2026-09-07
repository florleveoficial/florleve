import { useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { ProductCard } from "@/components/ProductCard";
import { Button } from "@florleve/shared/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@florleve/shared/components/ui/select";
import { getPublicCategories, getPublicProductsPaginated } from "@florleve/shared/lib/catalog-db";
import { cn } from "@florleve/shared/lib/utils";

const PAGE_SIZE = 24;

const productsSearchSchema = z.object({
  page: z.coerce.number().min(1).default(1),
  category: z.string().optional(),
});

export const Route = createFileRoute("/produtos")({
  validateSearch: productsSearchSchema,
  loaderDeps: ({ search }) => ({ page: search.page, category: search.category }),
  // Catálogo público paginado: cache de 5 min por (page, category).
  staleTime: 5 * 60 * 1000,
    loader: async ({ deps }) => {
    const [categories, result] = await Promise.all([
      getPublicCategories(),
      deps.category && deps.category !== "todos"
        ? import("@florleve/shared/lib/catalog-db").then((m) =>
            m.getProductsByCategorySlugPaginated(deps.category!, deps.page, PAGE_SIZE),
          )
        : getPublicProductsPaginated(deps.page, PAGE_SIZE),
    ]);
    return { categories, ...result, page: deps.page, category: deps.category ?? "todos" };
  },
  head: () => ({
    meta: [
      { title: "Todos os produtos — Flor Leve" },
      {
        name: "description",
        content:
          "Veja todos os produtos da Flor Leve: cabelo, beleza, autocuidado, acessórios e organização, com filtros por categoria e preço.",
      },
      { property: "og:title", content: "Todos os produtos — Flor Leve" },
      {
        property: "og:description",
        content: "Catálogo completo da Flor Leve com filtros por categoria e ordenação.",
      },
    ],
  }),
  component: ProductsPage,
});

function ProductsPage() {
  const { categories, products, count, page, category } = Route.useLoaderData();
  const [sort, setSort] = useState("relevancia");
  const navigate = useNavigate({ from: Route.fullPath });

  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));

  const sorted = [...products].sort((a, b) => {
    if (sort === "menor") return a.price - b.price;
    if (sort === "maior") return b.price - a.price;
    if (sort === "avaliacao") return b.rating - a.rating;
    return 0;
  });

  function goToPage(p: number) {
    void navigate({ search: (prev) => ({ ...prev, page: p }) });
  }

  function setCategory(slug: string) {
    void navigate({ search: { page: 1, category: slug === "todos" ? undefined : slug } });
  }

  return (
    <div className="container-page py-10">
      <nav aria-label="Você está aqui" className="mb-6 text-xs text-muted-foreground">
        <Link to="/" className="hover:text-primary">
          Início
        </Link>
        <span className="px-2">/</span>
        <span className="text-foreground">Produtos</span>
      </nav>

      <header className="mb-8">
        <h1 className="text-4xl">Todos os produtos</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {count} {count === 1 ? "produto encontrado" : "produtos encontrados"}
        </p>
      </header>

      <div className="mb-8 flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-2">
          {[
            { slug: "todos", name: "Todos" },
            ...categories.filter((c) => c.slug !== "mais-vendidos"),
          ].map((c) => (
            <button
              key={c.slug}
              type="button"
              onClick={() => setCategory(c.slug)}
              className={cn(
                "rounded-full border border-border px-4 py-2 text-sm transition-colors",
                category === c.slug
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-card hover:bg-accent",
              )}
            >
              {c.name}
            </button>
          ))}
        </div>

        <div className="ml-auto w-52">
          <Select value={sort} onValueChange={setSort}>
            <SelectTrigger aria-label="Ordenar por">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="relevancia">Relevância</SelectItem>
              <SelectItem value="menor">Menor preço</SelectItem>
              <SelectItem value="maior">Maior preço</SelectItem>
              <SelectItem value="avaliacao">Melhor avaliados</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {sorted.map((p, index) => (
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
    </div>
  );
}
