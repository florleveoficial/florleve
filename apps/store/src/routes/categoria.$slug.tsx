import { createFileRoute, Link, notFound, useNavigate } from "@tanstack/react-router";
import { z } from "zod";
import { ProductCard } from "@/components/ProductCard";
import { Button } from "@florleve/shared/components/ui/button";
import {
  getBestSellers,
  getNovelties,
  getOffers,
} from "@florleve/shared/lib/catalog-db";
import { getCategories, getProductsByCategory } from "@/lib/repositories";
import type { Product } from "@florleve/shared/lib/catalog";

const PAGE_SIZE = 24;

const categorySearchSchema = z.object({
  page: z.coerce.number().min(1).default(1),
});

export const Route = createFileRoute("/categoria/$slug")({
  validateSearch: categorySearchSchema,
  loaderDeps: ({ search }) => ({ page: search.page }),
  // Vitrine pública: cache de 5 min por (slug, page).
  staleTime: 5 * 60 * 1000,
  loader: async ({ params, deps, context }) => {
    const categories = await getCategories(context.categoryScope);
    let category = categories.find((item) => item.slug === params.slug);
    let items: Product[] = [];
    let count = 0;

    if (params.slug === "mais-vendidos") {
      category = {
        slug: "mais-vendidos",
        name: "Mais vendidos",
        description: "Os queridinhos da nossa loja.",
        image: null,
      };
      items = await getBestSellers(8);
      count = items.length;
    } else if (params.slug === "novidades") {
      category = {
        slug: "novidades",
        name: "Novidades",
        description: "Os lançamentos que acabaram de chegar.",
        image: null,
      };
      items = await getNovelties(4);
      count = items.length;
    } else if (params.slug === "ofertas") {
      category = {
        slug: "ofertas",
        name: "Ofertas",
        description: "Aproveite nossas melhores ofertas.",
        image: null,
      };
      items = await getOffers(4);
      count = items.length;
    } else {
      const result = await getProductsByCategory(params.slug, deps.page, PAGE_SIZE, context.categoryScope);
      items = result.products;
      count = result.count;
      if (!category && items.length === 0) throw notFound();
    }
    return { category, items, count, page: deps.page, slug: params.slug };
  },
  head: ({ loaderData }) => {
    if (!loaderData?.category) {
      return {
        meta: [
          { title: "Categoria não encontrada — Flor Leve" },
          { name: "robots", content: "noindex" },
        ],
      };
    }
    const title = `${loaderData.category.name} — Flor Leve`;
    return {
      meta: [
        { title },
        { name: "description", content: loaderData.category.description },
        { property: "og:title", content: title },
        { property: "og:description", content: loaderData.category.description },
      ],
    };
  },
  component: CategoryPage,
});

function CategoryPage() {
  const { category, items, count, page, slug } = Route.useLoaderData();
  const navigate = Route.useNavigate();

  const isSpecial = ["mais-vendidos", "novidades", "ofertas"].includes(slug);
  const totalPages = Math.max(1, Math.ceil(count / PAGE_SIZE));

  function goToPage(p: number) {
    void navigate({ search: { page: p } });
  }

  if (!category) return null;

  return (
    <div className="container-page py-10">
      <nav aria-label="Você está aqui" className="mb-6 text-xs text-muted-foreground">
        <Link to="/" className="hover:text-primary">
          Início
        </Link>
        <span className="px-2">/</span>
        <span className="text-foreground">{category.name}</span>
      </nav>

      <header className="mb-8">
        <h1 className="text-4xl">{category.name}</h1>
        {category.description ? (
          <p className="mt-2 text-sm text-muted-foreground">{category.description}</p>
        ) : null}
        {!isSpecial ? (
          <p className="mt-2 text-sm text-muted-foreground">
            {count} {count === 1 ? "produto" : "produtos"}
          </p>
        ) : null}
      </header>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card p-14 text-center">
          <p className="text-lg font-medium">Nenhum produto encontrado</p>
          <Button asChild className="mt-6">
            <Link to="/produtos">Ver catálogo</Link>
          </Button>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {items.map((p, index) => (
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
      )}
    </div>
  );
}
