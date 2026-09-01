import { ShoppingBag } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { AdminLayout, EmptyState, PageHeader } from "@/components/admin/AdminLayout";

export const Route = createFileRoute("/admin/pedidos")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Pedidos — Flor Leve Admin" },
      { name: "description", content: "Acompanhe os pedidos da Flor Leve." },
    ],
  }),
  component: OrdersPage,
});

function OrdersPage() {
  return (
    <AdminLayout>
      <PageHeader title="Pedidos" description="Acompanhe todas as compras reais da loja." />

      <EmptyState
        icon={ShoppingBag}
        title="Nenhum pedido ainda"
        description="Quando o checkout (Kaiross) começar a registrar pedidos reais, eles aparecerão aqui com número do pedido, cliente, produtos, variantes, quantidade, valor, pagamento, status, data/hora e rastreio."
      />
    </AdminLayout>
  );
}
