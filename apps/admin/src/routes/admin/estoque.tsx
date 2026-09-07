import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Save, Search } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, EmptyState, PageHeader, StatusBadge } from "@/components/admin/AdminLayout";
import { Input } from "@florleve/shared/components/ui/input";
import { getAdminProducts, updateProductStock } from "@florleve/shared/lib/catalog-db";
import { loadProductVariants, updateVariantStock } from "@florleve/shared/lib/product-variants-db";
import { getErrorMessage, logUnknownError } from "@florleve/shared/lib/utils";

type StockStatus = "Disponível" | "Estoque baixo" | "Esgotado" | "Inativo";
type FilterKey = "Todos" | "Estoque baixo" | "Esgotados";

type InventoryRow = {
  id: string;
  productId: string;
  productName: string;
  variantId: string | null;
  variantTitle: string;
  sku: string;
  stock: number;
  min: number;
  status: StockStatus;
};

function deriveStatus(
  productStatus: string,
  stock: number,
  min: number,
  active: boolean,
): StockStatus {
  if (!active || productStatus === "inactive" || productStatus === "draft") return "Inativo";
  if (stock <= 0) return "Esgotado";
  if (stock <= min) return "Estoque baixo";
  return "Disponível";
}

export const Route = createFileRoute("/admin/estoque")({
  ssr: false,
  loader: async () => {
    const products = await getAdminProducts();
    const rows: InventoryRow[] = [];
    for (const product of products) {
      const variants = product.has_variants ? (await loadProductVariants(product.id)).variants : [];
      if (variants.length) {
        for (const variant of variants) {
          rows.push({
            id: `${product.id}::${variant.id}`,
            productId: product.id,
            productName: product.name,
            variantId: variant.id,
            variantTitle: variant.title || "Sem título",
            sku: variant.sku ?? product.sku ?? "",
            stock: variant.stock,
            min: product.low_stock_threshold ?? 0,
            status: deriveStatus(
              product.status,
              variant.stock,
              product.low_stock_threshold ?? 0,
              variant.isActive,
            ),
          });
        }
      } else {
        rows.push({
          id: product.id,
          productId: product.id,
          productName: product.name,
          variantId: null,
          variantTitle: "—",
          sku: product.sku ?? "",
          stock: product.stock ?? 0,
          min: product.low_stock_threshold ?? 0,
          status: deriveStatus(
            product.status,
            product.stock ?? 0,
            product.low_stock_threshold ?? 0,
            true,
          ),
        });
      }
    }
    return rows;
  },
  head: () => ({
    meta: [
      { title: "Estoque — Flor Leve Admin" },
      { name: "description", content: "Controle de estoque da Flor Leve." },
    ],
  }),
  component: InventoryPage,
});

function InventoryPage() {
  const initial = Route.useLoaderData();
  const [rows, setRows] = useState(initial);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterKey>("Todos");
  const [edits, setEdits] = useState<Record<string, number>>({});
  const [savingId, setSavingId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const term = search.toLowerCase();
    return rows.filter((row) => {
      const matchesTerm =
        row.productName.toLowerCase().includes(term) ||
        row.variantTitle.toLowerCase().includes(term) ||
        row.sku.toLowerCase().includes(term);
      const matchesFilter =
        filter === "Todos" ||
        (filter === "Estoque baixo" && row.status === "Estoque baixo") ||
        (filter === "Esgotados" && row.status === "Esgotado");
      return matchesTerm && matchesFilter;
    });
  }, [rows, search, filter]);

  const counts = useMemo(
    () => ({
      baixo: rows.filter((r) => r.status === "Estoque baixo").length,
      esgotados: rows.filter((r) => r.status === "Esgotado").length,
    }),
    [rows],
  );

  const setStock = (rowId: string, value: number) =>
    setEdits((prev) => ({ ...prev, [rowId]: value }));

  const saveRow = async (row: InventoryRow) => {
    const value = Number(edits[row.id]);
    if (!Number.isInteger(value) || value < 0) {
      toast.error("Informe um estoque válido (número inteiro ≥ 0).");
      return;
    }
    setSavingId(row.id);
    try {
      if (row.variantId) {
        await updateVariantStock(row.variantId, value);
      } else {
        await updateProductStock(row.productId, value, row.min > 0 ? row.min : null);
      }
      setRows((current) =>
        current.map((r) =>
          r.id === row.id
            ? {
                ...r,
                stock: value,
                status: deriveStatus(
                  r.status === "Inativo" ? "inactive" : "active",
                  value,
                  r.min,
                  r.status !== "Inativo",
                ),
              }
            : r,
        ),
      );
      setEdits((prev) => {
        const next = { ...prev };
        delete next[row.id];
        return next;
      });
      toast.success("Estoque atualizado.");
    } catch (error) {
      logUnknownError("inventory-save", error);
      toast.error(getErrorMessage(error));
    } finally {
      setSavingId(null);
    }
  };

  return (
    <AdminLayout>
      <PageHeader
        title="Estoque"
        description="Controle os níveis de estoque por produto e por variante."
      />

      <div className="rounded-xl border border-[#ECE7F2] bg-white p-5">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="relative w-full max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7D728A]" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Buscar por produto, variante ou SKU..."
              className="rounded-full border-[#E9E1F1] pl-10"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                "Todos",
                `Estoque baixo (${counts.baixo})`,
                `Esgotados (${counts.esgotados})`,
              ] as const
            ).map((option) => {
              const key = option.startsWith("Estoque")
                ? ("Estoque baixo" as FilterKey)
                : option.startsWith("Esgotados")
                  ? ("Esgotados" as FilterKey)
                  : ("Todos" as FilterKey);
              return (
                <button
                  key={option}
                  type="button"
                  onClick={() => setFilter(key)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-medium transition-colors ${
                    filter === key
                      ? "border-[#C4B5FD] bg-[#F3E8FF] text-[#6D28D9]"
                      : "border-[#E9E1F1] bg-white text-[#4B4656]"
                  }`}
                >
                  {option}
                </button>
              );
            })}
          </div>
        </div>

        {filtered.length ? (
          <div className="mt-5 overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-[#F9F6FB] text-[#5D5868]">
                <tr>
                  {[
                    "Produto",
                    "Variante",
                    "SKU",
                    "Estoque atual",
                    "Estoque mínimo",
                    "Status",
                    "Ações",
                  ].map((h) => (
                    <th key={h} className="px-4 py-3 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => {
                  const edited = edits[row.id];
                  const current = edited !== undefined ? edited : row.stock;
                  return (
                    <tr key={row.id} className="border-t border-[#F0EAF7] hover:bg-[#FAF8FC]">
                      <td className="px-4 py-3 font-medium text-[#1D1921]">{row.productName}</td>
                      <td className="px-4 py-3 text-[#4B4656]">
                        {row.variantId ? (
                          row.variantTitle
                        ) : (
                          <span className="text-[#8A8299]">Sem variantes</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[#4B4656]">{row.sku || "—"}</td>
                      <td className="px-4 py-3">
                        <Input
                          type="number"
                          min={0}
                          value={current}
                          disabled={row.status === "Inativo"}
                          onChange={(e) =>
                            setStock(row.id, e.target.value ? Number(e.target.value) : 0)
                          }
                          className="h-9 w-24"
                        />
                      </td>
                      <td className="px-4 py-3 text-[#4B4656]">{row.min}</td>
                      <td className="px-4 py-3">
                        <StatusBadge status={row.status} />
                      </td>
                      <td className="px-4 py-3">
                        {edited !== undefined && edited !== row.stock ? (
                          <button
                            type="button"
                            disabled={savingId === row.id}
                            onClick={() => void saveRow(row)}
                            className="inline-flex items-center gap-1 rounded-full bg-[#6D28D9] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#5B21B6] disabled:opacity-50"
                          >
                            <Save className="size-3.5" />
                            {savingId === row.id ? "Salvando..." : "Salvar"}
                          </button>
                        ) : (
                          <span className="text-xs text-[#8A8299]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="mt-5">
            <EmptyState
              title={rows.length ? "Nenhum item encontrado." : "Nenhum produto cadastrado ainda."}
              description={
                rows.length
                  ? "Ajuste a busca ou o filtro."
                  : "Cadastre produtos para acompanhar o estoque aqui."
              }
              icon={Save}
            />
          </div>
        )}
      </div>
    </AdminLayout>
  );
}
