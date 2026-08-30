import { useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { AdminLayout, PageHeader, StatusBadge } from "@/components/admin/AdminLayout";
import { Input } from "@/components/ui/input";
import { getAdminProducts } from "@/lib/catalog-db";
import { formatCurrency } from "@/lib/admin-data";

export const Route = createFileRoute("/admin/produtos/")({
  ssr: false,
  loader: async () => {
    const rows = await getAdminProducts();
    return rows;
  },
  head: () => ({
    meta: [
      { title: "Produtos — Flor Leve Admin" },
      { name: "description", content: "Gerencie os produtos da Flor Leve." },
    ],
  }),
  component: AdminProductsPage,
});

function AdminProductsPage() {
  const data = Route.useLoaderData();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("Todos");

  const filteredProducts = useMemo(() => {
    const term = search.toLowerCase();
    return data.filter((product) => {
      const name = String(product.name ?? "").toLowerCase();
      const sku = String(product.sku ?? "").toLowerCase();
      const category = String(product.categories?.name ?? "").toLowerCase();
      const status =
        product.status === "active"
          ? "Ativo"
          : product.status === "draft"
            ? "Rascunho"
            : product.status === "inactive"
              ? "Inativo"
              : "Esgotado";
      const matchesTerm = name.includes(term) || sku.includes(term) || category.includes(term);
      const matchesStatus = statusFilter === "Todos" || status === statusFilter;
      return matchesTerm && matchesStatus;
    });
  }, [data, search, statusFilter]);

  return (
    <AdminLayout>
      <PageHeader
        title="Produtos"
        description="Gerencie todos os produtos da Flor Leve."
        action={
          <Link
            to="/admin/produtos/novo"
            className="inline-flex items-center gap-2 rounded-full bg-[#6D28D9] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#5B21B6]"
          >
            <Plus className="size-4" />
            Novo produto
          </Link>
        }
      />

      <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="relative w-full max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7D728A]" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar produto por nome ou SKU..."
              className="rounded-full border-[#E9E1F1] pl-10"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {["Todos", "Ativo", "Rascunho", "Inativo", "Esgotado"].map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setStatusFilter(option)}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                  statusFilter === option
                    ? "border-[#C4B5FD] bg-[#F3E8FF] text-[#6D28D9]"
                    : "border-[#E9E1F1] bg-white text-[#4B4656]"
                }`}
              >
                {option}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-6 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-[#F9F6FB] text-[#5D5868]">
              <tr>
                {["Produto", "SKU", "Categoria", "Preço", "Estoque", "Status", "Data", "Ações"].map(
                  (header) => (
                    <th key={header} className="px-4 py-3 font-medium">
                      {header}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {filteredProducts.map((product) => (
                <tr key={product.id} className="border-t border-[#F0EAF7] hover:bg-[#FAF8FC]">
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={product.product_images?.[0]?.storage_path || "/banner-01-home.png"}
                        alt={product.name}
                        className="size-11 rounded-xl object-cover"
                      />
                      <div>
                        <p className="font-medium text-[#1D1921]">{product.name}</p>
                        <p className="text-xs text-[#6D7280]">{product.slug}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-4 py-3 text-[#4B4656]">{product.sku ?? "—"}</td>
                  <td className="px-4 py-3 text-[#4B4656]">
                    {product.categories?.name ?? "Sem categoria"}
                  </td>
                  <td className="px-4 py-3 font-medium text-[#1D1921]">
                    {formatCurrency(Number(product.price ?? 0))}
                  </td>
                  <td className="px-4 py-3 text-[#4B4656]">{product.stock ?? 0}</td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      status={
                        product.status === "active"
                          ? "Ativo"
                          : product.status === "draft"
                            ? "Rascunho"
                            : product.status === "inactive"
                              ? "Inativo"
                              : "Esgotado"
                      }
                    />
                  </td>
                  <td className="px-4 py-3 text-[#4B4656]">
                    {new Date(product.created_at).toLocaleDateString("pt-BR")}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <Link
                        to="/admin/produtos/$id"
                        params={{ id: product.id }}
                        className="rounded-lg border border-[#E9E1F1] p-2 text-[#4B4656] hover:bg-[#F7F3FB]"
                      >
                        <Pencil className="size-4" />
                      </Link>
                      <button
                        type="button"
                        className="rounded-lg border border-[#E9E1F1] p-2 text-[#4B4656] hover:bg-[#F7F3FB]"
                        onClick={() =>
                          console.warn("Delete product action is not implemented yet.", product.id)
                        }
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
}
