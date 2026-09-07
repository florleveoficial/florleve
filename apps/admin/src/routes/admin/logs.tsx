import { useState } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { AdminLayout, PageHeader } from "@/components/admin/AdminLayout";
import { useAuth } from "@florleve/shared/lib/auth";
import { DROPSHIPPING_ENABLED } from "@florleve/shared/lib/features";
import { formatLongOrderDate } from "@/lib/admin-orders";
import { getSyncLogs, getWebhookEvents } from "@/lib/suppliers";

export const Route = createFileRoute("/admin/logs")({
  ssr: false,
  beforeLoad: () => {
    if (!DROPSHIPPING_ENABLED) throw redirect({ to: "/admin" });
  },
  loader: async () => ({
    webhooks: await getWebhookEvents(50),
    syncs: await getSyncLogs(100),
  }),
  head: () => ({ meta: [{ title: "Logs — Flor Leve Admin" }] }),
  component: LogsPage,
});

function LogsPage() {
  const initial = Route.useLoaderData();
  const { isAdmin } = useAuth();
  const [tab, setTab] = useState<"webhooks" | "sync">("webhooks");
  const [kind, setKind] = useState("all");
  const [result, setResult] = useState("all");
  const [query, setQuery] = useState("");

  const filteredSyncs = initial.syncs.filter((log) => {
    if (kind !== "all" && log.kind !== kind) return false;
    if (result === "ok" && !log.success) return false;
    if (result === "error" && log.success) return false;
    if (query.trim()) {
      const term = query.trim().toLowerCase();
      const haystack =
        `${log.action} ${log.entity ?? ""} ${log.entity_id ?? ""} ${log.message ?? ""} ${log.error ?? ""}`.toLowerCase();
      if (!haystack.includes(term)) return false;
    }
    return true;
  });

  if (!isAdmin) {
    return (
      <AdminLayout>
        <div className="rounded-xl border border-[#FECACA] bg-white p-8 text-center">
          <h1 className="text-lg font-semibold text-[#991B1B]">Acesso restrito</h1>
          <p className="mt-2 text-sm text-[#6B7280]">Somente administradores podem ver os logs.</p>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <PageHeader
        title="Logs"
        description="Webhooks do Mercado Pago, importações, sincronizações e operações com fornecedores."
      />
      <div className="mb-4 flex gap-2">
        <button
          type="button"
          onClick={() => setTab("webhooks")}
          className={`rounded-xl px-4 py-2 text-sm font-semibold ${
            tab === "webhooks" ? "bg-[#1D1921] text-white" : "bg-white text-[#6D7280]"
          }`}
        >
          Webhooks ({initial.webhooks.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("sync")}
          className={`rounded-xl px-4 py-2 text-sm font-semibold ${
            tab === "sync" ? "bg-[#1D1921] text-white" : "bg-white text-[#6D7280]"
          }`}
        >
          Operações ({initial.syncs.length})
        </button>
      </div>
      {tab === "sync" ? (
        <div className="mb-4 flex flex-wrap gap-2">
          <select
            value={kind}
            onChange={(event) => setKind(event.target.value)}
            className="h-10 rounded-xl border border-[#E5DFE8] bg-white px-3 text-sm"
            aria-label="Filtrar por tipo"
          >
            <option value="all">Todos os tipos</option>
            <option value="import">Importação</option>
            <option value="sync">Sincronização</option>
            <option value="supplier_order">Pedido fornecedor</option>
            <option value="supplier_payment">Pagamento fornecedor</option>
            <option value="tracking">Rastreio</option>
            <option value="price">Preço</option>
            <option value="webhook">Webhook</option>
            <option value="other">Outros</option>
          </select>
          <select
            value={result}
            onChange={(event) => setResult(event.target.value)}
            className="h-10 rounded-xl border border-[#E5DFE8] bg-white px-3 text-sm"
            aria-label="Filtrar por resultado"
          >
            <option value="all">Todos os resultados</option>
            <option value="ok">Sucesso</option>
            <option value="error">Erro</option>
          </select>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Buscar ação, entidade, ID..."
            className="h-10 min-w-[200px] flex-1 rounded-xl border border-[#E5DFE8] bg-white px-3 text-sm"
          />
        </div>
      ) : null}
      <div className="overflow-x-auto rounded-xl border border-[#ECE7F2] bg-white">
        {tab === "webhooks" ? (
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#ECE7F2] text-[#9B929F]">
                <th className="px-4 py-3 font-semibold">Data</th>
                <th className="px-4 py-3 font-semibold">Evento</th>
                <th className="px-4 py-3 font-semibold">Pagamento</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Erro</th>
              </tr>
            </thead>
            <tbody>
              {initial.webhooks.map((event) => (
                <tr key={event.id} className="border-b border-[#F3EFF6] last:border-0">
                  <td className="px-4 py-3 whitespace-nowrap">
                    {formatLongOrderDate(event.created_at)}
                  </td>
                  <td className="px-4 py-3 font-mono">{event.event_id}</td>
                  <td className="px-4 py-3 font-mono">{event.payment_id ?? "—"}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 font-semibold ${
                        event.status === "processed"
                          ? "bg-[#ECFDF5] text-[#047857]"
                          : event.status === "error"
                            ? "bg-[#FEF2F2] text-[#B91C1C]"
                            : "bg-[#F3F4F6] text-[#6B7280]"
                      }`}
                    >
                      {event.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[#B91C1C]">{event.error ?? "—"}</td>
                </tr>
              ))}
              {initial.webhooks.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-[#6D7280]">
                    Nenhum webhook registrado ainda.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        ) : (
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead>
              <tr className="border-b border-[#ECE7F2] text-[#9B929F]">
                <th className="px-4 py-3 font-semibold">Data</th>
                <th className="px-4 py-3 font-semibold">Tipo</th>
                <th className="px-4 py-3 font-semibold">Ação</th>
                <th className="px-4 py-3 font-semibold">Resultado</th>
                <th className="px-4 py-3 font-semibold">Detalhe</th>
              </tr>
            </thead>
            <tbody>
              {filteredSyncs.map((log) => (
                <tr key={log.id} className="border-b border-[#F3EFF6] last:border-0">
                  <td className="px-4 py-3 whitespace-nowrap">
                    {formatLongOrderDate(log.created_at)}
                  </td>
                  <td className="px-4 py-3 font-mono">{log.kind}</td>
                  <td className="px-4 py-3">{log.action}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 font-semibold ${
                        log.success ? "bg-[#ECFDF5] text-[#047857]" : "bg-[#FEF2F2] text-[#B91C1C]"
                      }`}
                    >
                      {log.success ? "ok" : "erro"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[#6D7280]">
                    {[log.message, log.error].filter(Boolean).join(" · ") || "—"}
                  </td>
                </tr>
              ))}
              {filteredSyncs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-[#6D7280]">
                    Nenhuma operação encontrada para os filtros.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        )}
      </div>
    </AdminLayout>
  );
}
