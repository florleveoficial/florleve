import { createFileRoute, Link, notFound } from "@tanstack/react-router";
import { ArrowLeft, Package } from "lucide-react";
import { AdminLayout, PageHeader, StatusBadge } from "@/components/admin/AdminLayout";
import { getAdminData, formatCurrency, formatDate } from "@/lib/admin-data";

export const Route = createFileRoute("/admin/pedidos/$id")({
  ssr: false,
  component: OrderDetailPage,
});

function OrderDetailPage() {
  const { id } = Route.useParams();
  const order = getAdminData().orders.find((item) => item.id === id);

  if (!order) throw notFound();

  return (
    <AdminLayout>
      <PageHeader
        title={`Pedido ${order.id}`}
        description={`Detalhes do pedido de ${order.customer}.`}
      />

      <div className="rounded-3xl border border-[#E9E1F1] bg-white p-6 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#F0EAF7] pb-5">
          <div>
            <p className="text-lg font-semibold text-[#1D1921]">{order.id}</p>
            <p className="text-sm text-[#6D7280]">
              {order.customer} · {order.email}
            </p>
          </div>
          <StatusBadge status={order.status} />
        </div>

        <dl className="mt-5 grid gap-4 sm:grid-cols-2">
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-[#8A8299]">Data</dt>
            <dd className="mt-1 text-sm text-[#1D1921]">{formatDate(order.date)}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-[#8A8299]">
              Pagamento
            </dt>
            <dd className="mt-1 text-sm text-[#1D1921]">{order.payment}</dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-[#8A8299]">Produtos</dt>
            <dd className="mt-1 flex items-center gap-2 text-sm text-[#1D1921]">
              <Package className="size-4 text-[#6D28D9]" /> 2 itens
            </dd>
          </div>
          <div>
            <dt className="text-xs font-medium uppercase tracking-wide text-[#8A8299]">Total</dt>
            <dd className="mt-1 text-lg font-semibold text-[#1D1921]">
              {formatCurrency(order.total)}
            </dd>
          </div>
        </dl>

        <div className="mt-6 border-t border-[#F0EAF7] pt-5">
          <Link
            to="/admin/pedidos"
            className="inline-flex items-center gap-2 text-sm font-medium text-[#6D28D9] hover:underline"
          >
            <ArrowLeft className="size-4" /> Voltar para pedidos
          </Link>
        </div>
      </div>
    </AdminLayout>
  );
}
