import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Map as MapIcon, Search } from "lucide-react";
import { toast } from "sonner";
import { Area, AreaChart, Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { AdminLayout, PageHeader } from "@/components/admin/AdminLayout";

const LiveMap = lazy(() =>
  import("@/components/admin/LiveMap").then((m) => ({ default: m.LiveMap })),
);

import type { LiveMapPoint } from "@/components/admin/LiveMap";

import { supabase } from "@florleve/shared/integrations/supabase/client";
import { formatPrice } from "@florleve/shared/lib/catalog";
import { getLiveData, locationLabel, periodLabel, type LivePeriod } from "@/lib/live-analytics";
import { stateCentroid } from "@florleve/shared/lib/analytics";
import { logUnknownError } from "@florleve/shared/lib/utils";
import { cn } from "@florleve/shared/lib/utils";

export const Route = createFileRoute("/admin/live")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Live View — Flor Leve Admin" },
      { name: "description", content: "Analytics em tempo real da Flor Leve." },
    ],
  }),
  component: LiveViewPage,
});

const PERIODS: { value: LivePeriod; label: string }[] = [
  { value: "today", label: "Hoje" },
  { value: "7d", label: "7 dias" },
  { value: "30d", label: "30 dias" },
  { value: "90d", label: "90 dias" },
];

function Sparkline({ data, color }: { data: { label: string; value: number }[]; color: string }) {
  if (!data.some((point) => point.value > 0)) {
    return <p className="mt-2 text-xs text-[#8A8299]">Sem movimento no período</p>;
  }
  return (
    <div className="mt-2 h-12 w-full min-w-0">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 0, left: 0 }}>
          <Tooltip formatter={(value) => [value, ""]} labelFormatter={(label) => String(label)} />
          <Area
            type="monotone"
            dataKey="value"
            stroke={color}
            fill={color}
            fillOpacity={0.25}
            strokeWidth={2}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function variationMessage(series: { value: number }[]): string | null {
  const total = series.reduce((sum, point) => sum + point.value, 0);
  if (!total) return null;
  const half = Math.floor(series.length / 2);
  const first = series.slice(0, half).reduce((sum, point) => sum + point.value, 0);
  const second = series.slice(half).reduce((sum, point) => sum + point.value, 0);
  if (!first) return second > 0 ? "+100%" : null;
  const pct = Math.round(((second - first) / first) * 100);
  return `${pct >= 0 ? "+" : ""}${pct}%`;
}

function LiveViewPage() {
  const [period, setPeriod] = useState<LivePeriod>("today");
  const [tab, setTab] = useState<"orders" | "visitors">("visitors");
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [data, setData] = useState<Awaited<ReturnType<typeof getLiveData>> | null>(null);
  const fitRef = useRef<(() => void) | null>(null);
  const refreshTimer = useRef<number | null>(null);

  const load = useCallback(
    async (silent = false) => {
      if (silent) setRefreshing(true);
      else setLoading(true);
      try {
        setData(await getLiveData(period));
      } catch (error) {
        logUnknownError("live-view-load", error);
        if (!silent) toast.error("Não foi possível carregar o Live View.");
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [period],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // Realtime único: sessões + pedidos, com debounce e cleanup.
  useEffect(() => {
    const schedule = () => {
      if (refreshTimer.current) window.clearTimeout(refreshTimer.current);
      refreshTimer.current = window.setTimeout(() => void load(true), 2000);
    };
    const channel = supabase
      .channel("live-view")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "analytics_sessions" },
        schedule,
      )
      .on("postgres_changes", { event: "*", schema: "public", table: "orders" }, schedule)
      .subscribe();
    return () => {
      if (refreshTimer.current) window.clearTimeout(refreshTimer.current);
      void supabase.removeChannel(channel);
    };
  }, [load]);

  const term = query.trim().toLowerCase();
  const points: LiveMapPoint[] = useMemo(() => {
    const list: LiveMapPoint[] = [];
    if (!data) return list;
    if (tab === "orders") {
      for (const order of data.approvedOrders.slice(0, 100)) {
        const centroid = stateCentroid(order.shipping_state);
        if (!centroid) continue;
        const label = `${order.shipping_city ?? order.shipping_state ?? "Pedido"} · ${formatPrice(order.total)}`;
        if (term && !label.toLowerCase().includes(term)) continue;
        list.push({ lat: centroid.lat, lng: centroid.lng, kind: "order", label });
      }
      return list;
    }
    for (const session of data.visitorsNow) {
      if (typeof session.latitude !== "number" || typeof session.longitude !== "number") continue;
      const label = locationLabel(session);
      if (term && !label.toLowerCase().includes(term)) continue;
      list.push({ lat: session.latitude, lng: session.longitude, kind: "visitor", label });
    }
    return list;
  }, [data, tab, term]);

  const sessionsVariation = data ? variationMessage(data.sessionsSeries) : null;
  const newVsReturning = useMemo(() => {
    if (!data) return [];
    return [
      { name: "Novos", value: data.newCustomers },
      { name: "Recorrentes", value: data.returningCustomers },
    ];
  }, [data]);
  const hasCustomerData = (data?.newCustomers ?? 0) + (data?.returningCustomers ?? 0) > 0;
  const maxLocation = data?.byLocation[0]?.count ?? 0;

  return (
    <AdminLayout>
      <PageHeader
        title="🌐 Live View"
        description={`Analytics em tempo real · ${data ? periodLabel(period).toLowerCase() : ""}${refreshing ? " · atualizando…" : ""}`}
      />

      <div className="mb-4 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(["orders", "visitors"] as const).map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setTab(value)}
              className={cn(
                "rounded-full border px-4 py-2 text-sm transition-colors",
                tab === value
                  ? "border-[#6D28D9] bg-[#6D28D9] text-white"
                  : "border-[#E9E1F1] text-[#5D5868] hover:bg-[#F7F3FB]",
              )}
            >
              {value === "orders" ? "Pedidos" : "Visitantes agora"}
            </button>
          ))}
          <div className="ml-auto flex min-w-0 flex-1 items-center gap-2 sm:max-w-xs">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7D728A]" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Pesquisar local"
                aria-label="Pesquisar local"
                className="h-10 w-full min-w-0 rounded-full border border-[#E9E1F1] bg-white pl-10 pr-3 text-sm"
              />
            </div>
            <button
              type="button"
              onClick={() => fitRef.current?.()}
              title="Ajustar mapa"
              aria-label="Ajustar mapa"
              className="grid size-10 shrink-0 place-items-center rounded-full border border-[#E9E1F1] bg-white text-[#6D28D9] hover:bg-[#F7F3FB]"
            >
              <MapIcon className="size-4" />
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {PERIODS.map((option) => (
            <button
              key={option.value}
              type="button"
              onClick={() => setPeriod(option.value)}
              className={cn(
                "rounded-full border px-3.5 py-1.5 text-xs transition-colors",
                period === option.value
                  ? "border-[#0284C7] bg-[#0284C7] text-white"
                  : "border-[#E9E1F1] text-[#5D5868] hover:bg-[#F7F3FB]",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {loading || !data ? (
        <div className="grid gap-3">
          <div className="h-[300px] animate-pulse rounded-xl bg-white sm:h-[420px]" />
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[0, 1, 2, 3].map((key) => (
              <div key={key} className="h-28 animate-pulse rounded-xl bg-white" />
            ))}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="overflow-hidden rounded-xl border border-[#ECE7F2] bg-white">
            <Suspense
              fallback={
                <div className="flex h-64 items-center justify-center text-sm text-[#8A8299]">
                  Carregando mapa...
                </div>
              }
            >
              <LiveMap points={points} onMapReady={(fit) => (fitRef.current = fit)} />
            </Suspense>
            {!points.length ? (
              <p className="border-t border-[#F0EAF7] px-4 py-2 text-xs text-[#8A8299]">
                Sem localizações para exibir — visitantes aparecem aqui em tempo real.
              </p>
            ) : null}
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-xl border border-[#ECE7F2] bg-white p-4">
              <p className="text-sm text-[#6D7280]">Visitantes agora</p>
              <p className="mt-1 text-2xl font-semibold text-[#1D1921]">
                {data.visitorsNow.length}
              </p>
            </div>
            <div className="rounded-xl border border-[#ECE7F2] bg-white p-4">
              <p className="text-sm text-[#6D7280]">Total de vendas</p>
              <p className="mt-1 text-2xl font-semibold text-[#1D1921]">
                {formatPrice(data.salesTotal)}
              </p>
            </div>
            <div className="rounded-xl border border-[#ECE7F2] bg-white p-4">
              <p className="text-sm text-[#6D7280]">Sessões</p>
              <p className="mt-1 text-2xl font-semibold text-[#1D1921]">
                {data.sessions.length}
                {sessionsVariation ? (
                  <span className="ml-2 align-middle text-xs font-medium text-[#0284C7]">
                    {sessionsVariation}
                  </span>
                ) : null}
              </p>
              <Sparkline data={data.sessionsSeries} color="#0284C7" />
            </div>
            <div className="rounded-xl border border-[#ECE7F2] bg-white p-4">
              <p className="text-sm text-[#6D7280]">Pedidos</p>
              <p className="mt-1 text-2xl font-semibold text-[#1D1921]">
                {data.approvedOrders.length}
              </p>
              <Sparkline data={data.ordersSeries} color="#16A34A" />
            </div>
          </div>

          <div className="rounded-xl border border-[#ECE7F2] bg-white p-4 sm:p-5">
            <h2 className="font-semibold text-[#1D1921]">Comportamento do cliente</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {[
                { label: "Carrinhos ativos", value: data.funnel.cart },
                { label: "No checkout", value: data.funnel.checkout },
                { label: "Comprado", value: data.funnel.purchased },
              ].map((item) => (
                <div key={item.label} className="rounded-xl bg-[#F8F5FC] p-4 text-center">
                  <p className="text-2xl font-bold text-[#6D28D9]">{item.value}</p>
                  <p className="mt-1 text-xs text-[#6D7280]">{item.label}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-xl border border-[#ECE7F2] bg-white p-4 sm:p-5">
              <h2 className="font-semibold text-[#1D1921]">Sessões por local</h2>
              {data.byLocation.length ? (
                <ul className="mt-4 space-y-2.5">
                  {data.byLocation.map((row) => (
                    <li key={row.label} className="min-w-0">
                      <p className="truncate text-xs text-[#4B4656]">{row.label}</p>
                      <div className="mt-1 flex items-center gap-2">
                        <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-[#F0EAF7]">
                          <div
                            className="h-full rounded-full bg-[#0284C7]"
                            style={{
                              width: `${maxLocation ? (row.count / maxLocation) * 100 : 0}%`,
                            }}
                          />
                        </div>
                        <span className="w-8 shrink-0 text-right text-xs font-semibold text-[#1D1921]">
                          {row.count}
                        </span>
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-sm text-[#8A8299]">Nenhum dado para este período</p>
              )}
            </div>

            <div className="rounded-xl border border-[#ECE7F2] bg-white p-4 sm:p-5">
              <h2 className="font-semibold text-[#1D1921]">Clientes novos x recorrentes</h2>
              {hasCustomerData ? (
                <div className="mx-auto mt-2 h-44 w-full max-w-[280px]">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={newVsReturning}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={45}
                        outerRadius={70}
                        paddingAngle={3}
                      >
                        {newVsReturning.map((entry, index) => (
                          <Cell key={entry.name} fill={index === 0 ? "#0284C7" : "#6D28D9"} />
                        ))}
                      </Pie>
                      <Tooltip formatter={(value) => [value, ""]} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div className="mt-1 flex justify-center gap-4 text-xs text-[#4B4656]">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="size-2.5 rounded-full bg-[#0284C7]" />
                      Novos ({data.newCustomers})
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="size-2.5 rounded-full bg-[#6D28D9]" />
                      Recorrentes ({data.returningCustomers})
                    </span>
                  </div>
                </div>
              ) : (
                <p className="mt-4 text-sm text-[#8A8299]">Nenhum dado para este período</p>
              )}
            </div>
          </div>

          <div className="rounded-xl border border-[#ECE7F2] bg-white p-4 sm:p-5">
            <h2 className="font-semibold text-[#1D1921]">Total de vendas por produto</h2>
            {data.byProduct.length ? (
              <ul className="mt-4 space-y-3">
                {data.byProduct.map((row) => (
                  <li key={row.name} className="min-w-0">
                    <div className="flex min-w-0 items-baseline justify-between gap-3">
                      <p className="min-w-0 truncate text-sm font-medium text-[#1D1921]">
                        {row.name}
                      </p>
                      <p className="shrink-0 text-sm font-semibold text-[#1D1921]">
                        {formatPrice(row.total)}{" "}
                        <span className="font-normal text-[#8A8299]">
                          · {row.qty} un · {row.share.toFixed(1).replace(".", ",")}%
                        </span>
                      </p>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-[#F0EAF7]">
                      <div
                        className="h-full rounded-full bg-[#16A34A]"
                        style={{ width: `${Math.min(100, row.share)}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-4 text-sm text-[#8A8299]">Nenhum dado para este período</p>
            )}
          </div>
        </div>
      )}
    </AdminLayout>
  );
}
