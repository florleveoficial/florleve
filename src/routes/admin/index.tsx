import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { CreditCard, DollarSign, RefreshCw, ShieldAlert, ShoppingBag, Wallet } from "lucide-react";
import {
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { AdminLayout, EmptyState, PageHeader } from "@/components/admin/AdminLayout";
import { formatCurrency } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import {
  getDashboardMetrics,
  groupCounts,
  groupRevenue,
  orderRevenue,
  abandonedSessionCount,
  summarize,
  type DashboardMetrics,
  type DashboardPeriod,
} from "@/lib/admin-dashboard";

const DASHBOARD_PERIOD_STORAGE_KEY = "florleve_dashboard_period";
const DASHBOARD_START_DATE_STORAGE_KEY = "florleve_dashboard_start_date";
const DASHBOARD_END_DATE_STORAGE_KEY = "florleve_dashboard_end_date";
type DashboardFilter = { period: DashboardPeriod | "custom"; date: string; dateTo: string };

function readDashboardFilter(): DashboardFilter {
  const fallback: DashboardFilter = { period: "today", date: "", dateTo: "" };
  if (typeof window === "undefined") return fallback;
  try {
    const period = window.localStorage.getItem(DASHBOARD_PERIOD_STORAGE_KEY);
    if (!period) return fallback;
    const validPeriod = ["yesterday", "today", "month", "30days", "lastmonth", "all", "custom"];
    if (!validPeriod.includes(period)) return fallback;
    return {
      period: period as DashboardFilter["period"],
      date: window.localStorage.getItem(DASHBOARD_START_DATE_STORAGE_KEY) ?? "",
      dateTo: window.localStorage.getItem(DASHBOARD_END_DATE_STORAGE_KEY) ?? "",
    };
  } catch {
    return fallback;
  }
}

function persistDashboardFilter(filter: DashboardFilter) {
  try {
    window.localStorage.setItem(DASHBOARD_PERIOD_STORAGE_KEY, filter.period);
    if (filter.period === "custom") {
      window.localStorage.setItem(DASHBOARD_START_DATE_STORAGE_KEY, filter.date);
      window.localStorage.setItem(DASHBOARD_END_DATE_STORAGE_KEY, filter.dateTo);
    } else {
      window.localStorage.removeItem(DASHBOARD_START_DATE_STORAGE_KEY);
      window.localStorage.removeItem(DASHBOARD_END_DATE_STORAGE_KEY);
    }
  } catch {
    // Storage can be unavailable in private browsing or restricted contexts.
  }
}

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

export function DashboardPage() {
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

export function SalesDashboard() {
  console.log("[FLOR LEVE DASHBOARD VERSION]", "sales-dashboard-v2");
  const [filter, setFilter] = useState<DashboardFilter>(readDashboardFilter);
  const [data, setData] = useState<DashboardMetrics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const { period, date, dateTo } = filter;
  const queryPeriod = period === "custom" ? "today" : period;

  const load = useCallback(async () => {
    setLoading(true);
    setError(false);
    try {
      setData(await getDashboardMetrics(queryPeriod, date, dateTo));
    } catch (loadError) {
      console.error("[DASHBOARD ERROR]", loadError);
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [date, dateTo, queryPeriod]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const refreshTimer = { current: 0 };
    const scheduleRefresh = () => {
      window.clearTimeout(refreshTimer.current);
      refreshTimer.current = window.setTimeout(() => void load(), 300);
    };
    const channel = supabase
      .channel("admin-dashboard-orders")
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, scheduleRefresh)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "checkout_sessions" },
        scheduleRefresh,
      )
      .subscribe((status) => {
        if (status === "SUBSCRIBED") console.info("[DASHBOARD REALTIME]", { status: "connected" });
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("[DASHBOARD REALTIME]", { status });
        }
      });
    const interval = window.setInterval(scheduleRefresh, 60000);
    return () => {
      void supabase.removeChannel(channel);
      window.clearTimeout(refreshTimer.current);
      window.clearInterval(interval);
    };
  }, [load]);

  const orders = data?.orders ?? [];
  const current = summarize(orders);
  const previous = summarize(data?.previousOrders ?? []);
  const abandoned = abandonedSessionCount(data?.checkoutSessions ?? []);
  const change = (value: number, oldValue: number) =>
    oldValue
      ? `${value >= oldValue ? "+" : ""}${Math.round(((value - oldValue) / oldValue) * 100)}% vs. período anterior`
      : value > 0
        ? "Novo no período"
        : "0% vs. período anterior";
  const revenueChart = groupRevenue(orders, queryPeriod, date, dateTo);
  const chartData = revenueChart.length
    ? revenueChart
    : [{ label: "Sem dados", revenue: 0, orders: 0 }];
  const chartScale = getChartScale(chartData.map((point) => point.revenue));
  const payments = groupCounts(
    orders.filter((order) => orderRevenue(order) > 0),
    "payment_method",
  );
  const statuses = groupCounts(orders, "payment_status");
  const fulfillment = [
    { value: "Em separação", count: current.fulfillment.preparing },
    { value: "Enviado", count: current.fulfillment.shipped },
    { value: "Entregue", count: current.fulfillment.delivered },
    { value: "Devolvido", count: current.fulfillment.returned },
  ];
  const colors = ["#7C3AED", "#A78BFA", "#C4B5FD", "#DDD6FE", "#EDE9FE"];

  return (
    <div className="space-y-6" data-dashboard-version="sales-dashboard-v2">
      {error ? (
        <div className="rounded-xl border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-sm text-[#92400E]">
          Alguns dados não puderam ser atualizados. Os valores exibidos são os últimos dados válidos
          ou zero.
          <button className="ml-2 underline" onClick={() => void load()}>
            Tentar novamente
          </button>
        </div>
      ) : null}
      {loading ? <p className="text-xs text-[#8A8299]">Atualizando dados de vendas...</p> : null}
      <div className="flex flex-col gap-3 rounded-2xl border border-[#ECE7F2] bg-white p-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-2">
          {(["yesterday", "today", "month", "30days", "lastmonth", "all"] as DashboardPeriod[]).map(
            (item) => (
              <button
                key={item}
                onClick={() => {
                  const nextFilter = { period: item, date: "", dateTo: "" } as const;
                  setFilter(nextFilter);
                  persistDashboardFilter(nextFilter);
                }}
                className={`rounded-lg px-3 py-2 text-xs font-medium ${period === item && !date ? "bg-[#6D28D9] text-white" : "text-[#6D6473] hover:bg-[#F6F1FB]"}`}
              >
                {
                  {
                    yesterday: "Ontem",
                    today: "Hoje",
                    month: "Mês atual",
                    "30days": "Últimos 30 dias",
                    lastmonth: "Último mês",
                    all: "Todo período",
                  }[item]
                }
              </button>
            ),
          )}
        </div>
        <label className="flex items-center gap-2 px-2 text-xs text-[#6D6473]">
          Data inicial{" "}
          <input
            type="date"
            value={date}
            onChange={(event) => {
              const nextFilter = { period: "custom" as const, date: event.target.value, dateTo };
              setFilter(nextFilter);
              persistDashboardFilter(nextFilter);
            }}
            className="rounded-lg border border-[#E8E2EA] px-2 py-2 text-xs"
          />
          <span>até</span>
          <input
            type="date"
            value={dateTo}
            onChange={(event) => {
              const nextFilter = { period: "custom" as const, date, dateTo: event.target.value };
              setFilter(nextFilter);
              persistDashboardFilter(nextFilter);
            }}
            className="rounded-lg border border-[#E8E2EA] px-2 py-2 text-xs"
            aria-label="Data final"
          />
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
        <DashboardCard
          icon={DollarSign}
          title="Total faturado"
          value={formatCurrency(current.revenue)}
          hint={change(current.revenue, previous.revenue)}
        />
        <DashboardCard
          icon={Wallet}
          title="Líquido do vendedor"
          value={formatCurrency(current.net)}
          hint="Após custo do fornecedor e taxas de cartão"
        />
        <DashboardCard
          icon={ShoppingBag}
          title="Vendas"
          value={String(current.approved)}
          hint={change(current.approved, previous.approved)}
        />
        <DashboardCard
          icon={CreditCard}
          title="Ticket médio"
          value={formatCurrency(current.averageTicket)}
          hint={change(current.averageTicket, previous.averageTicket)}
        />
        <DashboardCard
          icon={RefreshCw}
          title="Pedidos pendentes"
          value={String(current.pending)}
          hint="Aguardando pagamento"
        />
        <DashboardCard
          icon={ShoppingBag}
          title="Carrinhos abandonados"
          value={String(abandoned)}
          hint="Inatividade superior a 1 hora"
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.6fr_1fr]">
        <section className="rounded-2xl border border-[#ECE7F2] bg-white p-5">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-sm font-medium text-[#6D7280]">Saldo Total</h2>
              <p className="mt-3 text-2xl font-semibold tracking-tight text-[#1D1921]">
                {formatCurrency(current.revenue)}
              </p>
              <p className="mt-1 text-xs text-[#8A8299]">Somente pedidos aprovados</p>
            </div>
            <div className="flex shrink-0 items-center gap-2 pt-1 text-xs text-[#6D6473]">
              <span className="size-2.5 rounded-full bg-[#FF6B1A]" aria-hidden="true" />
              <span>Vendido</span>
            </div>
          </div>
          <div className="mt-5 h-[280px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 8, right: 4, left: 4, bottom: 0 }}>
                <CartesianGrid vertical={false} stroke="#EEE7DF" strokeDasharray="3 4" />
                <XAxis
                  dataKey="label"
                  tickLine={false}
                  axisLine={false}
                  minTickGap={12}
                  tick={{ fill: "#8A8299", fontSize: 10 }}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  width={42}
                  domain={[0, chartScale.max]}
                  ticks={chartScale.ticks}
                  allowDecimals
                  tickFormatter={formatChartAxis}
                  tick={{ fill: "#8A8299", fontSize: 10 }}
                />
                <Tooltip
                  formatter={(value) => [formatCurrency(Number(value) || 0), "Vendido"]}
                  contentStyle={{
                    border: "1px solid #ECE7F2",
                    borderRadius: "10px",
                    boxShadow: "0 8px 24px rgba(29, 25, 33, 0.08)",
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="revenue"
                  name="Vendido"
                  stroke="#FF6B1A"
                  strokeWidth={2}
                  dot={{ r: 2, fill: "#FF6B1A", strokeWidth: 0 }}
                  activeDot={{ r: 4, fill: "#FF6B1A", strokeWidth: 0 }}
                  isAnimationActive={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </section>
        <Panel title="Status dos pedidos" subtitle="Todos os pedidos no período">
          <SimpleList rows={fulfillment} />
        </Panel>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        <DashboardCard
          icon={RefreshCw}
          title="Aguardando pagamento"
          value={String(current.pending)}
          hint="Pedidos pendentes"
        />
        <DashboardCard
          icon={RefreshCw}
          title="Reembolsos"
          value={formatCurrency(current.refundedAmount)}
          hint={`${current.refunded} pedido(s) com status reembolsado`}
        />
        <DashboardCard
          icon={ShieldAlert}
          title="Chargebacks"
          value={formatCurrency(current.chargebackAmount)}
          hint={`${current.chargebacks} pedido(s) com status chargeback`}
        />
        <DashboardCard
          icon={Wallet}
          title="Margem estimada"
          value={formatCurrency(current.margin)}
          hint="Após taxas e custos salvos"
          details={[
            `Custo fornecedores  ${formatCurrency(current.supplierCosts)}`,
            `Taxas de cartão  ${formatCurrency(current.paymentFees)}`,
            `Margem  ${current.marginPercentage.toFixed(2).replace(".", ",")}%`,
          ]}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-2">
        <Panel
          title="Métodos de pagamento"
          subtitle="Somente métodos presentes em pedidos aprovados"
        >
          {payments.length ? (
            <>
              <ResponsiveContainer width="100%" height={280}>
                <PieChart>
                  <Pie
                    data={payments}
                    dataKey="count"
                    nameKey="value"
                    innerRadius={65}
                    outerRadius={95}
                    paddingAngle={3}
                  >
                    {payments.map((entry, index) => (
                      <Cell key={entry.value} fill={colors[index % colors.length]} />
                    ))}
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
              <div className="mt-2 space-y-2">
                {payments.map((payment) => (
                  <div key={payment.value} className="flex items-center justify-between text-sm">
                    <span className="text-[#5E5665]">{payment.value}</span>
                    <span className="font-medium text-[#1D1921]">
                      {current.approved
                        ? ((payment.count / current.approved) * 100).toFixed(1)
                        : "0.0"}
                      % · {payment.count} venda(s)
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <EmptyState
              icon={CreditCard}
              title="Sem pagamentos"
              description="Pix, boleto e cartão aparecerão quando houver vendas aprovadas."
            />
          )}
        </Panel>
        <Panel title="Status de pagamento" subtitle="O campo real payment_status de orders">
          <SimpleList rows={statuses} />
        </Panel>
      </div>
    </div>
  );
}

function DashboardCard({
  icon: Icon,
  title,
  value,
  hint,
  details,
}: {
  icon: typeof DollarSign;
  title: string;
  value: string;
  hint: string;
  details?: string[];
}) {
  return (
    <div className="rounded-xl border border-[#ECE7F2] bg-white p-4">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-[#6D7280]">{title}</span>
        <div className="grid size-9 place-items-center rounded-lg bg-[#F6F1FB] text-[#6D28D9]">
          <Icon className="size-4" />
        </div>
      </div>
      <p className="mt-3 text-2xl font-semibold text-[#1D1921]">{value}</p>
      <p className="mt-1 text-xs text-[#8A8299]">{hint}</p>
      {details ? (
        <div className="mt-3 space-y-1 border-t border-[#F0EAF7] pt-2 text-[11px] text-[#6D6473]">
          {details.map((detail) => (
            <p key={detail}>{detail}</p>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function getChartScale(values: number[]) {
  const maximum = Math.max(0, ...values.filter((value) => Number.isFinite(value)));
  if (maximum === 0) return { max: 4, ticks: [0, 1, 2, 3, 4] };

  const roughStep = maximum / 4;
  const magnitude = 10 ** Math.floor(Math.log10(roughStep));
  const normalized = roughStep / magnitude;
  const step = (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude;
  const max = Math.ceil(maximum / step) * step;
  return {
    max,
    ticks: Array.from({ length: Math.round(max / step) + 1 }, (_, index) => index * step),
  };
}

function formatChartAxis(value: number) {
  if (value === 0) return "R$ 0";
  if (Math.abs(value) >= 1000) return `R$ ${(value / 1000).toFixed(1).replace(".", ",")} mil`;
  return `R$ ${Number.isInteger(value) ? value : value.toFixed(2).replace(".", ",")}`;
}

function Panel({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-[#ECE7F2] bg-white p-5">
      <h2 className="font-semibold text-[#1D1921]">{title}</h2>
      <p className="mb-4 mt-1 text-sm text-[#8A8299]">{subtitle}</p>
      {children}
    </section>
  );
}
function SimpleList({ rows }: { rows: Array<{ value: string; count: number }> }) {
  return rows.length ? (
    <div className="space-y-3">
      {rows.map((row) => (
        <div
          key={row.value}
          className="flex items-center justify-between rounded-xl bg-[#FAF8FC] px-3 py-2.5 text-sm"
        >
          <span className="text-[#4B4656]">{row.value}</span>
          <span className="font-semibold text-[#1D1921]">{row.count}</span>
        </div>
      ))}
    </div>
  ) : (
    <p className="rounded-xl bg-[#FAF8FC] p-6 text-sm text-[#8A8299]">Nenhum pedido no período.</p>
  );
}
