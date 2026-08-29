import { createFileRoute, Link } from "@tanstack/react-router";
import {
  ArrowUpRight,
  BarChart3,
  Boxes,
  DollarSign,
  Package,
  PackageCheck,
  ShieldAlert,
  ShoppingCart,
  Sparkles,
  Star,
  TrendingUp,
  Users,
} from "lucide-react";
import { AdminLayout, PageHeader, StatCard } from "@/components/admin/AdminLayout";
import { getAdminData } from "@/lib/admin-data";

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
  const data = getAdminData();
  const totalSales = data.orders.reduce((acc, order) => acc + order.total, 0);
  const lowStock = data.products.filter((product) => product.stock <= product.lowStockThreshold && product.stock > 0).length;
  const soldOut = data.products.filter((product) => product.stock === 0).length;

  return (
    <AdminLayout>
      <PageHeader
        title="Visão geral"
        description="Acompanhe o desempenho da sua loja."
        action={
          <Link to="/admin/produtos" className="inline-flex items-center rounded-full bg-[#6D28D9] px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-[#5B21B6]">
            + Novo produto
          </Link>
        }
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
        <StatCard title="Vendas hoje" value="R$ 0,00" hint="Sem pedidos hoje" icon={DollarSign} />
        <StatCard title="Vendas no mês" value={new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(totalSales)} hint="Últimos 30 dias" icon={TrendingUp} />
        <StatCard title="Pedidos" value={String(data.orders.length)} hint="Total em análise" icon={ShoppingCart} />
        <StatCard title="Clientes" value={String(data.clients.length)} hint="Cadastros ativos" icon={Users} />
        <StatCard title="Produtos" value={String(data.products.length)} hint="Produtos cadastrados" icon={Package} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h2 className="text-lg font-semibold text-[#1D1921]">Resumo de vendas</h2>
              <p className="text-sm text-[#6D7280]">Comparativo recente da loja</p>
            </div>
            <div className="flex items-center gap-2 rounded-full bg-[#F3E8FF] px-2.5 py-1 text-xs font-semibold text-[#6D28D9]">
              <BarChart3 className="size-3.5" />
              7 dias
            </div>
          </div>

          <div className="flex h-64 items-end gap-3 rounded-2xl bg-[#FAF8FC] p-4">
            {[42, 58, 48, 75, 62, 93, 86].map((value, index) => (
              <div key={index} className="flex flex-1 flex-col items-center gap-2">
                <div className="w-full rounded-t-2xl bg-[#D8B4FE]" style={{ height: `${value}%` }} />
                <span className="text-[10px] text-[#6D7280]">{["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"][index]}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-6">
          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <div className="flex items-center gap-3">
              <div className="grid size-10 place-items-center rounded-2xl bg-[#F3E8FF] text-[#6D28D9]">
                <ShieldAlert className="size-4" />
              </div>
              <div>
                <h3 className="font-semibold text-[#1D1921]">Estoque baixo</h3>
                <p className="text-xs text-[#6D7280]">Produtos em alerta</p>
              </div>
            </div>
            <p className="mt-5 text-3xl font-semibold text-[#1D1921]">{lowStock}</p>
            <p className="mt-2 text-xs text-[#6D7280]">Ajuste esses itens em breve</p>
          </div>

          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <div className="flex items-center gap-3">
              <div className="grid size-10 place-items-center rounded-2xl bg-[#F3E8FF] text-[#6D28D9]">
                <PackageCheck className="size-4" />
              </div>
              <div>
                <h3 className="font-semibold text-[#1D1921]">Produtos esgotados</h3>
                <p className="text-xs text-[#6D7280]">Sem estoque</p>
              </div>
            </div>
            <p className="mt-5 text-3xl font-semibold text-[#1D1921]">{soldOut}</p>
            <p className="mt-2 text-xs text-[#6D7280]">Reabasteça os itens marcados</p>
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-2">
        <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h3 className="text-lg font-semibold text-[#1D1921]">Pedidos recentes</h3>
              <p className="text-sm text-[#6D7280]">Últimas movimentações</p>
            </div>
            <Link to="/admin/pedidos" className="inline-flex items-center gap-1 text-sm font-medium text-[#6D28D9] hover:underline">
              Ver todos os pedidos <ArrowUpRight className="size-4" />
            </Link>
          </div>

          <div className="space-y-3">
            {data.orders.slice(0, 5).map((order) => (
              <div key={order.id} className="flex items-center justify-between rounded-2xl border border-[#F0EAF7] bg-[#FAF8FC] p-3">
                <div>
                  <p className="font-medium text-[#1D1921]">{order.id}</p>
                  <p className="text-xs text-[#6D7280]">{order.customer}</p>
                </div>
                <div className="text-right">
                  <p className="font-medium text-[#1D1921]">{new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(order.total)}</p>
                  <p className="text-[11px] text-[#6D7280]">{order.status}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h3 className="text-lg font-semibold text-[#1D1921]">Produtos mais vendidos</h3>
              <p className="text-sm text-[#6D7280]">Melhores desempenho</p>
            </div>
          </div>

          <div className="space-y-3">
            {data.products.slice(0, 3).map((product) => (
              <div key={product.id} className="flex items-center gap-3 rounded-2xl border border-[#F0EAF7] bg-[#FAF8FC] p-3">
                <img src={product.image} alt={product.name} className="size-12 rounded-xl object-cover" />
                <div className="flex-1">
                  <p className="font-medium text-[#1D1921]">{product.name}</p>
                  <p className="text-xs text-[#6D7280]">{product.stock} vendidos</p>
                </div>
                <p className="text-sm font-semibold text-[#1D1921]">{new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(product.price * 12)}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}
