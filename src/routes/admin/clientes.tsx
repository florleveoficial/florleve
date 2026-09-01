import { Users } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { AdminLayout, EmptyState, PageHeader } from "@/components/admin/AdminLayout";

export const Route = createFileRoute("/admin/clientes")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Clientes — Flor Leve Admin" },
      { name: "description", content: "Clientes cadastrados da Flor Leve." },
    ],
  }),
  component: ClientsPage,
});

function ClientsPage() {
  return (
    <AdminLayout>
      <PageHeader
        title="Clientes"
        description="Acompanhe os clientes que realmente compraram ou se cadastraram na loja."
      />

      <EmptyState
        icon={Users}
        title="Nenhum cliente cadastrado ainda."
        description="Quando houver clientes reais (compras ou cadastro), eles aparecerão aqui com nome, e-mail, telefone, quantidade de pedidos, total gasto e último pedido."
      />
    </AdminLayout>
  );
}
