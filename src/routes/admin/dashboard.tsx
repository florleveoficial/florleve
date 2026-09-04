import { createFileRoute } from "@tanstack/react-router";
import { AdminLayout, PageHeader } from "@/components/admin/AdminLayout";
import { SalesDashboard } from "@/components/admin/SalesDashboard";

export const Route = createFileRoute("/admin/dashboard")({
  ssr: false,
  head: () => ({ meta: [{ title: "Dashboard de vendas — Flor Leve Admin" }] }),
  component: SalesDashboardRoute,
});

function SalesDashboardRoute() {
  return (
    <AdminLayout>
      <PageHeader
        title="Dashboard de vendas"
        description="Acompanhe o desempenho real da loja e a operação dos pedidos."
      />
      <SalesDashboard />
    </AdminLayout>
  );
}
