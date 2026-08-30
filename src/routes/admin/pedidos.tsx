import { createFileRoute, Link } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { AdminLayout, PageHeader, StatusBadge } from "@/components/admin/AdminLayout";
import { Input } from "@/components/ui/input";
import { getAdminData, formatCurrency } from "@/lib/admin-data";

export const Route = createFileRoute("/admin/pedidos")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Pedidos — Flor Leve Admin" },
      { name: "description", content: "Gerencie os pedidos da Flor Leve." },
    ],
  }),
  component: OrdersPage,
});

function OrdersPage() {
  const data = getAdminData();

  return (
    <AdminLayout>
      <PageHeader title="Pedidos" description="Acompanhe todas as compras da loja." />

      <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7D728A]" />
          <Input
            placeholder="Buscar pedido, cliente ou e-mail..."
            className="rounded-full border-[#E9E1F1] pl-10"
          />
        </div>

        <div className="mt-6 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-[#F9F6FB] text-[#5D5868]">
              <tr>
                {[
                  "Pedido",
                  "Cliente",
                  "Produtos",
                  "Data",
                  "Pagamento",
                  "Total",
                  "Status",
                  "Ações",
                ].map((header) => (
                  <th key={header} className="px-4 py-3 font-medium">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.orders.map((order) => (
                <tr key={order.id} className="border-t border-[#F0EAF7] hover:bg-[#FAF8FC]">
                  <td className="px-4 py-3 font-medium text-[#1D1921]">{order.id}</td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-[#1D1921]">{order.customer}</p>
                    <p className="text-xs text-[#6D7280]">{order.email}</p>
                  </td>
                  <td className="px-4 py-3 text-[#4B4656]">2 itens</td>
                  <td className="px-4 py-3 text-[#4B4656]">
                    {new Date(order.date).toLocaleDateString("pt-BR")}
                  </td>
                  <td className="px-4 py-3 text-[#4B4656]">{order.payment}</td>
                  <td className="px-4 py-3 font-medium text-[#1D1921]">
                    {formatCurrency(order.total)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={order.status} />
                  </td>
                  <td className="px-4 py-3">
                    <Link
                      to="/admin/pedidos/$id"
                      params={{ id: order.id }}
                      className="text-sm font-medium text-[#6D28D9] hover:underline"
                    >
                      Ver
                    </Link>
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
