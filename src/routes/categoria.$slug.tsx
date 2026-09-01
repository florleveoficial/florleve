import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ProductCard } from "@/components/ProductCard";
import { Button } from "@/components/ui/button";
import {
  getBestSellers,
  getNovelties,
  getOffers,
  getProductsByCategorySlug,
  getPublicCategories,
} from "@/lib/catalog-db";
import type { Product } from "@/lib/catalog";

export const Route = createFileRoute("/categoria/$slug")({
  loader: async ({ params }) => {
    const categories = await getPublicCategories();
    let category = categories.find((item) => item.slug === params.slug);
    let items: Product[] = [];

    if (params.slug === "mais-vendidos") {
      category = {
        slug: "mais-vendidos",
        name: "Mais vendidos",
        description: "Os queridinhos da nossa loja.",
        image: null,
      };
      items = await getBestSellers();
    } else if (params.slug === "novidades") {
      category = {
        slug: "novidades",
        name: "Novidades",
        description: "Os lançamentos que acabaram de chegar.",
        image: null,
      };
      items = await getNovelties();
    } else if (params.slug === "ofertas") {
      category = {
        slug: "ofertas",
        name: "Ofertas",
        description: "Aproveite nossas melhores ofertas.",
        image: null,
      };
      items = await getOffers();
    } else {
      items = await getProductsByCategorySlug(params.slug);
      if (!category) throw notFound();
    }
    return { category, items };
  },
  head: ({ loaderData }) => {
    if (!loaderData) {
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
  notFoundComponent: CategoryNotFound,
  component: CategoryPage,
});

function CategoryNotFound() {
  return (
    <div className="container-page py-24 text-center">
      <h1 className="text-3xl">Categoria não encontrada</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        O endereço acessado não corresponde a nenhuma categoria da loja.
      </p>
      <Button asChild className="mt-6">
        <Link to="/produtos">Ver todos os produtos</Link>
      </Button>
    </div>
  );
}

function CategoryPage() {
  const { category, items } = Route.useLoaderData();

  return (
    <div className="container-page py-10">
      <nav aria-label="Você está aqui" className="mb-6 text-xs text-muted-foreground">
        <Link to="/" className="hover:text-primary">
          Início
        </Link>
        <span className="px-2">/</span>
        <Link to="/produtos" className="hover:text-primary">
          Produtos
        </Link>
        <span className="px-2">/</span>
        <span className="text-foreground">{category.name}</span>
      </nav>

      <header className="mb-10 max-w-2xl">
        <h1 className="text-4xl">{category.name}</h1>
        <p className="mt-2 text-sm text-muted-foreground">{category.description}</p>
      </header>

      {items.length ? (
        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          {items.map((p, index) => (
            <ProductCard key={p.slug} product={p} priority={index === 0} />
          ))}
        </div>
      ) : (
        <div className="rounded-2xl border border-border bg-card p-12 text-center">
          <p className="text-sm text-muted-foreground">
            {category.slug === "novidades"
              ? "Ainda não temos novidades disponíveis. Volte em breve."
              : category.slug === "ofertas"
                ? "Ainda não temos ofertas disponíveis. Volte em breve."
                : "Ainda não temos produtos nesta categoria. Volte em breve."}
          </p>
          <Button asChild variant="outline" className="mt-6">
            <Link to="/produtos">Ver todos os produtos</Link>
          </Button>
        </div>
      )}
    </div>
  );
}
