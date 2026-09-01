import { createFileRoute } from "@tanstack/react-router";
import { Boxes, Package, ShieldAlert, Sparkles } from "lucide-react";
import {
  AdminLayout,
  EmptyState,
  PageHeader,
  StatCard,
  StatusBadge,
} from "@/components/admin/AdminLayout";
import { getAdminCategories, getAdminProducts, resolveProductImageUrl } from "@/lib/catalog-db";
import { getPendingReviewsCount } from "@/lib/reviews-db";
import { formatCurrency } from "@/lib/utils";

export const Route = createFileRoute("/admin/")({
  ssr: false,
  loader: async () => {
    const [products, categories, pendingReviews] = await Promise.all([
      getAdminProducts(),
      getAdminCategories(),
      getPendingReviewsCount(),
    ]);
    return { products, categories, pendingReviews };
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
  const { products, categories, pendingReviews } = Route.useLoaderData();

  const activeProducts = products.filter((p) => p.status === "active");
  const bestSellers = activeProducts.filter((p) => p.is_best_seller);
  const lowStock = products.filter(
    (p) =>
      p.status === "active" &&
      p.stock != null &&
      p.stock > 0 &&
      p.stock <= (p.low_stock_threshold ?? 0),
  );
  const soldOut = products.filter((p) => p.status === "active" && (p.stock ?? 0) === 0);
  const noCheckout = activeProducts.filter((p) => !p.checkout_url);
  const needsAttention = new Set([
    ...lowStock.map((p) => p.id),
    ...soldOut.map((p) => p.id),
    ...noCheckout.map((p) => p.id),
  ]);

  const attachment = [...lowStock, ...soldOut, ...noCheckout]
    .filter((p, index, arr) => arr.findIndex((x) => x.id === p.id) === index)
    .slice(0, 6);

  return (
    <AdminLayout>
      <PageHeader
        title="Visão geral"
        description="Dados reais do seu catálogo. Sem visitantes ou receita: ainda não há integração de pedidos."
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Produtos ativos"
          value={String(activeProducts.length)}
          hint="Disponíveis na loja"
          icon={Package}
        />
        <StatCard
          title="Total de produtos"
          value={String(products.length)}
          hint="Inclui rascunhos e inativos"
          icon={Boxes}
        />
        <StatCard
          title="Categorias"
          value={String(categories.length)}
          hint="Cadastradas"
          icon={Sparkles}
        />
        <StatCard
          title="Precisam de atenção"
          value={String(needsAttention.size)}
          hint="Estoque baixo, esgotados ou sem checkout"
          icon={ShieldAlert}
        />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_1fr]">
        <div className="rounded-xl border border-[#ECE7F2] bg-white p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h3 className="text-base font-semibold text-[#1D1921]">Precisa de atenção</h3>
              <p className="text-sm text-[#6D7280]">Itens para revisar: estoque e checkout</p>
            </div>
            <div className="flex gap-2">
              <StatusBadge status={`Estoque baixo: ${lowStock.length}`} />
            </div>
          </div>

          {attachment.length ? (
            <div className="space-y-3">
              {attachment.map((product) => (
                <div
                  key={product.id}
                  className="flex items-center gap-3 rounded-xl border border-[#F0EAF7] bg-[#FAF8FC] p-3"
                >
                  <img
                    src={
                      resolveProductImageUrl(
                        product.product_images?.find((i) => i.is_primary)?.storage_path,
                      ) || "/banner-01-home.png"
                    }
                    alt={product.name}
                    className="size-11 rounded-lg object-cover"
                  />
                  <div className="flex-1">
                    <p className="font-medium text-[#1D1921]">{product.name}</p>
                    <p className="text-xs text-[#6D7280]">
                      {product.stock && product.stock > 0
                        ? `${product.stock} em estoque`
                        : "Esgotado"}
                      {!product.checkout_url ? " · sem checkout" : ""}
                    </p>
                  </div>
                  <StatusBadge
                    status={
                      !product.checkout_url
                        ? "Inativo"
                        : (product.stock ?? 0) === 0
                          ? "Esgotado"
                          : "Estoque baixo"
                    }
                  />
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-[#F0EAF7] bg-[#FAF8FC] p-6 text-sm text-[#6D7280]">
              Nenhum produto precisa de atenção no momento.
            </p>
          )}

          <div className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-xl border border-[#ECE7F2] bg-white p-4">
              <p className="text-xs text-[#6D7280]">Sem link de checkout</p>
              <p className="mt-1 text-xl font-semibold text-[#1D1921]">{noCheckout.length}</p>
            </div>
            <div className="rounded-xl border border-[#ECE7F2] bg-white p-4">
              <p className="text-xs text-[#6D7280]">Avaliações pendentes</p>
              <p className="mt-1 text-xl font-semibold text-[#1D1921]">{pendingReviews}</p>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-[#ECE7F2] bg-white p-5">
          <div>
            <h3 className="text-base font-semibold text-[#1D1921]">Mais vendidos</h3>
            <p className="text-sm text-[#6D7280]">Produtos ativos marcados como mais vendidos</p>
          </div>

          {bestSellers.length ? (
            <div className="mt-4 space-y-3">
              {bestSellers.slice(0, 5).map((product) => (
                <div
                  key={product.id}
                  className="flex items-center gap-3 rounded-xl border border-[#F0EAF7] bg-[#FAF8FC] p-3"
                >
                  <img
                    src={
                      resolveProductImageUrl(
                        product.product_images?.find((i) => i.is_primary)?.storage_path,
                      ) || "/banner-01-home.png"
                    }
                    alt={product.name}
                    className="size-11 rounded-lg object-cover"
                  />
                  <div className="flex-1">
                    <p className="font-medium text-[#1D1921]">{product.name}</p>
                    <p className="text-xs text-[#6D7280]">
                      {product.categories?.name ?? "Sem categoria"}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-medium text-[#1D1921]">{formatCurrency(product.price)}</p>
                    <p
                      className={`text-xs ${product.checkout_url ? "text-[#6D7280]" : "text-amber-700"}`}
                    >
                      {product.checkout_url ? "Checkout vinculado" : "Sem link de checkout"}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Package}
              title="Nenhum produto marcado como mais vendido."
              description="Edite um produto e marque a opção “Mais vendido” para destacá-lo aqui."
            />
          )}
        </div>
      </div>
    </AdminLayout>
  );
}
