import { createFileRoute } from "@tanstack/react-router";
import { AdminLayout, PageHeader, StatusBadge } from "@/components/admin/AdminLayout";
import { getAdminData } from "@/lib/admin-data";

export const Route = createFileRoute("/admin/estoque")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Estoque — Flor Leve Admin" },
      { name: "description", content: "Controle de estoque da Flor Leve." },
    ],
  }),
  component: InventoryPage,
});

function InventoryPage() {
  const data = getAdminData();

  return (
    <AdminLayout>
      <PageHeader title="Estoque" description="Monitore níveis de produto, alertas e disponibilidade." />

      <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5">
        <div className="grid gap-4 md:grid-cols-3">
          {data.products.map((product) => (
            <div key={product.id} className="rounded-2xl border border-[#F0EAF7] bg-[#FAF8FC] p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-medium text-[#1D1921]">{product.name}</p>
                  <p className="text-xs text-[#6D7280]">{product.sku}</p>
                </div>
                <StatusBadge status={product.status} />
              </div>

              <div className="mt-4 space-y-2 text-sm text-[#4B4656]">
                <div className="flex items-center justify-between">
                  <span>Disponível</span>
                  <span className="font-medium text-[#1D1921]">{product.stock}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Alerta mínimo</span>
                  <span>{product.lowStockThreshold}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Categoria</span>
                  <span>{product.category}</span>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </AdminLayout>
  );
}
