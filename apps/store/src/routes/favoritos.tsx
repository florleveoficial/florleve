import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { ProductCard } from "@/components/ProductCard";
import { Button } from "@florleve/shared/components/ui/button";
import type { Product } from "@florleve/shared/lib/catalog";
import { getProductsBySlugs } from "@florleve/shared/lib/catalog-db";
import { useStore } from "@florleve/shared/lib/store";

function readFavoriteSlugs(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem("florleve.favorites");
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return [...new Set((Array.isArray(parsed) ? parsed : []).filter((s): s is string => typeof s === "string"))];
  } catch {
    return [];
  }
}

export const Route = createFileRoute("/favoritos")({
  head: () => ({
    meta: [
      { title: "Meus favoritos — Flor Leve" },
      {
        name: "description",
        content: "Os produtos da Flor Leve que você salvou para comprar depois.",
      },
      { property: "og:title", content: "Meus favoritos — Flor Leve" },
      { property: "og:description", content: "Produtos salvos na sua lista de favoritos." },
      { name: "robots", content: "noindex" },
    ],
  }),
  loader: async () => {
    const slugs = readFavoriteSlugs();
    const products = slugs.length > 0 ? await getProductsBySlugs(slugs) : [];
    return { products };
  },
  component: FavoritesPage,
});

function FavoritesPage() {
  const loader = Route.useLoaderData();
  const { favorites } = useStore();
  const [extraProducts, setExtraProducts] = useState<Product[]>([]);
  const allProducts = [...loader.products, ...extraProducts.filter((p) => !loader.products.some((l) => l.slug === p.slug))];
  const items = allProducts.filter((p) => favorites.includes(p.slug));

  useEffect(() => {
    const known = new Set(allProducts.map((p) => p.slug));
    const missing = [...new Set(favorites.filter((s) => !known.has(s)))];
    if (!missing.length) return;
    let cancelled = false;
    void getProductsBySlugs(missing).then((fetched) => {
      if (!cancelled && fetched.length)
        setExtraProducts((prev) => [...prev, ...fetched.filter((p) => !prev.some((e) => e.slug === p.slug))]);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [favorites]);

  return (
    <div className="container-page py-10">
      <h1 className="text-4xl">Meus favoritos</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {items.length} {items.length === 1 ? "produto salvo" : "produtos salvos"}
      </p>

      {items.length === 0 ? (
        <div className="mt-10 rounded-2xl border border-border bg-card p-14 text-center">
          <p className="text-lg font-medium">Você ainda não salvou nenhum produto</p>
          <p className="mt-2 text-sm text-muted-foreground">
            Toque no coração dos produtos para guardá-los aqui.
          </p>
          <Button asChild className="mt-6">
            <Link to="/produtos">Explorar produtos</Link>
          </Button>
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {items.map((p, index) => (
            <ProductCard key={p.slug} product={p} priority={index === 0} />
          ))}
        </div>
      )}
    </div>
  );
}
