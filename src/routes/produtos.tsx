import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ProductCard } from "@/components/ProductCard";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { getPublicCategories, getPublicProducts } from "@/lib/catalog-db";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/produtos")({
  loader: async () => {
    const [categories, products] = await Promise.all([getPublicCategories(), getPublicProducts()]);
    return { categories, products };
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
  const { categories, products } = Route.useLoaderData();
  const [active, setActive] = useState<string>("todos");
  const [sort, setSort] = useState("relevancia");

  const list = useMemo(() => {
    const out = active === "todos" ? [...products] : products.filter((p) => p.category === active);
    if (sort === "menor") out.sort((a, b) => a.price - b.price);
    if (sort === "maior") out.sort((a, b) => b.price - a.price);
    if (sort === "avaliacao") out.sort((a, b) => b.rating - a.rating);
    return out;
  }, [active, products, sort]);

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
          {list.length} {list.length === 1 ? "produto encontrado" : "produtos encontrados"}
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
              onClick={() => setActive(c.slug)}
              className={cn(
                "rounded-full border border-border px-4 py-2 text-sm transition-colors",
                active === c.slug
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
        {list.map((p, index) => (
          <ProductCard key={p.slug} product={p} priority={index === 0} />
        ))}
      </div>
    </div>
  );
}
