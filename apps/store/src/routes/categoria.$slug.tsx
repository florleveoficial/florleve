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
import { categoryCanonicalUrl, generateSeoTitle, isRealHttpImageUrl, SITE_URL_PRODUCTION } from "@/lib/seo";
import { breadcrumbJsonLd, collectionPageJsonLd } from "@/lib/seo-schema";

const PAGE_SIZE = 24;

const categorySearchSchema = z.object({
  page: z.coerce.number().min(1).optional().catch(1),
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
      const page = deps.page ?? 1;
      const result = await getProductsByCategory(params.slug, page, PAGE_SIZE, context.categoryScope);
      items = result.products;
      count = result.count;
      if (!category && items.length === 0) throw notFound();
    }
    return { category, items, count, page: deps.page ?? 1, slug: params.slug };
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
    const { category, page, slug, items } = loaderData;
    const title = generateSeoTitle(category.name);
    const description =
      category.description ||
      `Confira os produtos de ${category.name} na Flor Leve: cabelo, beleza, autocuidado e organização.`;
    const categoryImage = isRealHttpImageUrl(category.image) ? category.image : null;
    const pageUrl =
      page > 1 ? categoryCanonicalUrl(slug) + `?page=${page}` : categoryCanonicalUrl(slug);
    return {
      links: [{ rel: "canonical", href: pageUrl }],
      meta: [
        { title },
        { name: "description", content: description },
        { name: "robots", content: "index, follow" },
        { property: "og:type", content: "website" },
        { property: "og:site_name", content: "Flor Leve" },
        { property: "og:locale", content: "pt_BR" },
        { property: "og:url", content: pageUrl },
        { property: "og:title", content: title },
        { property: "og:description", content: description },
        ...(categoryImage ? [{ property: "og:image", content: categoryImage }] : []),
        { name: "twitter:card", content: "summary_large_image" },
        { name: "twitter:title", content: title },
        { name: "twitter:description", content: description },
        ...(categoryImage ? [{ name: "twitter:image", content: categoryImage }] : []),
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
  const pageUrl =
    page > 1 ? categoryCanonicalUrl(slug) + `?page=${page}` : categoryCanonicalUrl(slug);
  const title = generateSeoTitle(category.name);
  const description =
    category.description ||
    `Confira os produtos de ${category.name} na Flor Leve: cabelo, beleza, autocuidado e organização.`;
  const breadcrumbSchema = breadcrumbJsonLd([
    { name: "Início", path: "/" },
    { name: category.name, path: `/categoria/${slug}` },
  ]);
  const collectionItems = (items ?? []).map((p: Product) => ({
    name: p.name,
    url: `${SITE_URL_PRODUCTION}/produtos/${p.slug}`,
    image: p.image,
    price: p.price,
    priceCurrency: "BRL",
    availability: p.isAvailable === false ? "https://schema.org/OutOfStock" : "https://schema.org/InStock",
  }));
  const collectionSchema = collectionPageJsonLd({
    name: title,
    description,
    canonicalUrl: pageUrl,
    items: collectionItems,
  });

  function goToPage(p: number) {
    void navigate({ search: { page: p } });
  }

  if (!category) return null;

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbSchema) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(collectionSchema) }}
      />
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
  </>
);
}
