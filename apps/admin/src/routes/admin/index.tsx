import { createFileRoute } from "@tanstack/react-router";
import { AdminLayout, PageHeader } from "@/components/admin/AdminLayout";
import { DropshippingDashboard } from "@/components/admin/DropshippingDashboard";
import { SalesDashboard } from "@/components/admin/SalesDashboard";
import { DROPSHIPPING_ENABLED } from "@florleve/shared/lib/features";

export const Route = createFileRoute("/admin/")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Dashboard — Flor Leve Admin" },
      { name: "description", content: "Visão geral da loja Flor Leve." },
    ],
  }),
  component: DashboardPage,
});

function DashboardPage() {
  return (
    <AdminLayout>
      <PageHeader
        title="Dashboard de vendas"
        description="Acompanhe o desempenho real da loja e a operação dos pedidos."
      />

      <SalesDashboard />
      {DROPSHIPPING_ENABLED ? (
        <div className="mt-6">
          <DropshippingDashboard />
        </div>
      ) : null}
    </AdminLayout>
  );
}
