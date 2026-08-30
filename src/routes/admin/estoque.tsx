import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, PageHeader, StatusBadge } from "@/components/admin/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getAdminProducts, updateProductStock } from "@/lib/catalog-db";

export const Route = createFileRoute("/admin/estoque")({
  ssr: false,
  loader: async () => getAdminProducts(),
  head: () => ({
    meta: [
      { title: "Estoque — Flor Leve Admin" },
      { name: "description", content: "Controle de estoque da Flor Leve." },
    ],
  }),
  component: InventoryPage,
});

type InventoryRow = NonNullable<Awaited<ReturnType<typeof getAdminProducts>>>[number];

function ProductStockCard({
  product,
  onSave,
}: {
  product: InventoryRow;
  onSave: (productId: string, stock: number, lowStockThreshold: number) => Promise<void>;
}) {
  const [stock, setStock] = useState(String(product.stock ?? 0));
  const [lowStockThreshold, setLowStockThreshold] = useState(
    String(product.low_stock_threshold ?? 0),
  );

  const status =
    product.status === "active"
      ? "Ativo"
      : product.status === "draft"
        ? "Rascunho"
        : product.status === "inactive"
          ? "Inativo"
          : "Esgotado";

  return (
    <div className="rounded-2xl border border-[#F0EAF7] bg-[#FAF8FC] p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-[#1D1921]">{product.name}</p>
          <p className="text-xs text-[#6D7280]">{product.sku ?? "—"}</p>
        </div>
        <StatusBadge status={status} />
      </div>

      <div className="mt-4 space-y-3 text-sm text-[#4B4656]">
        <div>
          <label className="mb-1 block text-xs font-medium text-[#6D7280]">Disponível</label>
          <Input
            value={stock}
            onChange={(event) => setStock(event.target.value)}
            type="number"
            className="h-10"
          />
        </div>
        <div>
          <label className="mb-1 block text-xs font-medium text-[#6D7280]">Alerta mínimo</label>
          <Input
            value={lowStockThreshold}
            onChange={(event) => setLowStockThreshold(event.target.value)}
            type="number"
            className="h-10"
          />
        </div>
        <div className="flex items-center justify-between">
          <span>Categoria</span>
          <span>{product.categories?.name ?? "Sem categoria"}</span>
        </div>
        <Button
          type="button"
          className="w-full rounded-full"
          onClick={() =>
            void onSave(product.id, Number(stock || 0), Number(lowStockThreshold || 0))
          }
        >
          <Save className="size-4" />
          Salvar
        </Button>
      </div>
    </div>
  );
}

function InventoryPage() {
  const initialData = Route.useLoaderData();
  const [data, setData] = useState(initialData);

  const updateStock = async (
    productId: string,
    stock: number,
    lowStockThreshold: number | null,
  ) => {
    try {
      await updateProductStock(productId, stock, lowStockThreshold);
      const next = await getAdminProducts();
      setData(next);
      toast.success("Estoque atualizado com sucesso.");
    } catch (error) {
      console.error("Erro ao atualizar estoque:", error);
      toast.error("Não foi possível atualizar o estoque.");
    }
  };

  return (
    <AdminLayout>
      <PageHeader
        title="Estoque"
        description="Monitore níveis de produto, alertas e disponibilidade."
      />

      <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5">
        <div className="grid gap-4 md:grid-cols-3">
          {data.map((product) => (
            <ProductStockCard key={product.id} product={product} onSave={updateStock} />
          ))}
        </div>
      </div>
    </AdminLayout>
  );
}
