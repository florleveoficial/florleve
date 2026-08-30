import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  Boxes,
  Package,
  PackageCheck,
  ShieldAlert,
  Sparkles,
  Star,
} from "lucide-react";
import { AdminLayout, PageHeader, StatCard } from "@/components/admin/AdminLayout";
import { getAdminCategories, getAdminProducts } from "@/lib/catalog-db";

export const Route = createFileRoute("/admin/")({
  ssr: false,
  loader: async () => {
    const [products, categories] = await Promise.all([getAdminProducts(), getAdminCategories()]);
    return { products, categories };
  },
  head: () => ({
    meta: [
      { title: "Dashboard — Flor Leve Admin" },
      { name: "description", content: "Visão geral da loja Flor Leve." },
    ],
  }),
  component: DashboardPage,
});

function DashboardPage() {
  const { products, categories } = Route.useLoaderData();

  const activeProducts = products.filter((p) => p.status === "active");
  const bestSellers = activeProducts.filter((p) => p.is_best_seller);
  const lowStock = products.filter(
    (product) =>
      product.stock != null &&
      product.stock <= (product.low_stock_threshold ?? 0) &&
      product.stock > 0,
  );
  const soldOut = products.filter((product) => (product.stock ?? 0) === 0);
  const unavailable = products.filter((p) => p.is_available === false || p.status === "inactive");

  return (
    <AdminLayout>
      <PageHeader
        title="Visão geral"
        description="Acompanhe seu catálogo e seus produtos."
        action={
          <Link
            to="/admin/produtos"
            className="inline-flex items-center rounded-full bg-[#6D28D9] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#5B21B6]"
          >
            + Novo produto
          </Link>
        }
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Produtos ativos"
          value={String(activeProducts.length)}
          hint="Disponíveis na loja"
          icon={Package}
        />
        <StatCard
          title="Categorias"
          value={String(categories.length)}
          hint="Cadastradas"
          icon={Boxes}
        />
        <StatCard
          title="Mais vendidos"
          value={String(bestSellers.length)}
          hint="Destacados na vitrine"
          icon={Sparkles}
        />
        <StatCard
          title="Total de produtos"
          value={String(products.length)}
          hint="Cadastrados (inclui inativos)"
          icon={Star}
        />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_1fr]">
        <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h3 className="text-lg font-semibold text-[#1D1921]">Produtos mais vendidos</h3>
              <p className="text-sm text-[#6D7280]">Marcados como mais vendidos no catálogo</p>
            </div>
            <Link
              to="/admin/produtos"
              className="inline-flex items-center gap-1 text-sm font-medium text-[#6D28D9] hover:underline"
            >
              Ver todos <ArrowUpRight className="size-4" />
            </Link>
          </div>

          {bestSellers.length ? (
            <div className="space-y-3">
              {bestSellers.slice(0, 5).map((product) => (
                <div
                  key={product.id}
                  className="flex items-center gap-3 rounded-2xl border border-[#F0EAF7] bg-[#FAF8FC] p-3"
                >
                  <img
                    src={
                      product.product_images?.find((img) => img.is_primary)?.storage_path ||
                      product.product_images?.[0]?.storage_path ||
                      "/banner-01-home.png"
                    }
                    alt={product.name}
                    className="size-12 rounded-xl object-cover"
                  />
                  <div className="flex-1">
                    <p className="font-medium text-[#1D1921]">{product.name}</p>
                    <p className="text-xs text-[#6D7280]">
                      {product.categories?.name ?? "Sem categoria"}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-medium text-[#1D1921]">
                      {new Intl.NumberFormat("pt-BR", {
                        style: "currency",
                        currency: "BRL",
                      }).format(Number(product.price ?? 0))}
                    </p>
                    <p className="text-[11px] text-[#6D7280]">
                      {product.checkout_url ? "Checkout vinculado" : "Sem link de checkout"}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-2xl border border-[#F0EAF7] bg-[#FAF8FC] p-6 text-sm text-[#6D7280]">
              Nenhum produto marcado como mais vendido ainda. Edite um produto e marque a opção
              “Mais vendido”.
            </p>
          )}
        </div>

        <div className="space-y-6">
          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <div className="flex items-center gap-3">
              <div className="grid size-10 place-items-center rounded-2xl bg-[#F3E8FF] text-[#6D28D9]">
                <ShieldAlert className="size-4" />
              </div>
              <div>
                <h3 className="font-semibold text-[#1D1921]">Estoque baixo</h3>
                <p className="text-xs text-[#6D7280]">Produtos em alerta</p>
              </div>
            </div>
            <p className="mt-5 text-3xl font-semibold text-[#1D1921]">{lowStock.length}</p>
            <p className="mt-2 text-xs text-[#6D7280]">Ajuste esses itens em breve</p>
          </div>

          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <div className="flex items-center gap-3">
              <div className="grid size-10 place-items-center rounded-2xl bg-[#F3E8FF] text-[#6D28D9]">
                <PackageCheck className="size-4" />
              </div>
              <div>
                <h3 className="font-semibold text-[#1D1921]">Produtos esgotados/indisponíveis</h3>
                <p className="text-xs text-[#6D7280]">Sem estoque ou fora do ar</p>
              </div>
            </div>
            <p className="mt-5 text-3xl font-semibold text-[#1D1921]">
              {new Set([...soldOut.map((p) => p.id), ...unavailable.map((p) => p.id)]).size}
            </p>
            <p className="mt-2 text-xs text-[#6D7280]">Reabasteça ou vincule o checkout</p>
          </div>

          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <div className="flex items-center gap-3">
              <div className="grid size-10 place-items-center rounded-2xl bg-[#F3E8FF] text-[#6D28D9]">
                <Package className="size-4" />
              </div>
              <div>
                <h3 className="font-semibold text-[#1D1921]">Sem link de checkout</h3>
                <p className="text-xs text-[#6D7280]">
                  Produtos que ainda precisam do link Kaiross
                </p>
              </div>
            </div>
            <p className="mt-5 text-3xl font-semibold text-[#1D1921]">
              {activeProducts.filter((p) => !p.checkout_url).length}
            </p>
            <p className="mt-2 text-xs text-[#6D7280]">
              Vincule o link para o botão comprar funcionar
            </p>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}
