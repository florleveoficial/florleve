import { createFileRoute, redirect } from "@tanstack/react-router";
import { Plug } from "lucide-react";
import { AdminLayout, PageHeader } from "@/components/admin/AdminLayout";
import { useAuth } from "@florleve/shared/lib/auth";
import { DROPSHIPPING_ENABLED } from "@florleve/shared/lib/features";
import {
  ALIEXPRESS_CAPABILITIES,
  ALIEXPRESS_FLAGS,
  INTEGRATION_STATUS,
  type CapabilityStatus,
} from "@/lib/aliexpress";

export const Route = createFileRoute("/admin/integracoes")({
  ssr: false,
  beforeLoad: () => {
    if (!DROPSHIPPING_ENABLED) throw redirect({ to: "/admin" });
  },
  head: () => ({ meta: [{ title: "Integrações — Flor Leve Admin" }] }),
  component: IntegrationsPage,
});

const STATUS_STYLE: Record<CapabilityStatus, string> = {
  AVAILABLE: "bg-[#ECFDF5] text-[#047857]",
  UNAVAILABLE: "bg-[#F3F4F6] text-[#6B7280]",
  REQUIRES_APPROVAL: "bg-[#FFFBEB] text-[#92400E]",
  REQUIRES_CREDENTIALS: "bg-[#FFFBEB] text-[#92400E]",
  UNKNOWN: "bg-[#F3F4F6] text-[#6B7280]",
};

const STATUS_LABEL: Record<CapabilityStatus, string> = {
  AVAILABLE: "Disponível",
  UNAVAILABLE: "Indisponível",
  REQUIRES_APPROVAL: "Requer aprovação",
  REQUIRES_CREDENTIALS: "Requer credenciais",
  UNKNOWN: "Desconhecido",
};

function IntegrationsPage() {
  const { isAdmin } = useAuth();

  if (!isAdmin) {
    return (
      <AdminLayout>
        <div className="rounded-xl border border-[#FECACA] bg-white p-8 text-center">
          <h1 className="text-lg font-semibold text-[#991B1B]">Acesso restrito</h1>
          <p className="mt-2 text-sm text-[#6B7280]">
            Somente administradores podem ver as integrações.
          </p>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <PageHeader title="Integrações" description="Status das conexões externas da operação." />
      <div className="space-y-4">
        <section className="rounded-xl border border-[#ECE7F2] bg-white p-5 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <Plug className="size-5 text-[#6D28D9]" />
            <h2 className="font-semibold text-[#1D1921]">AliExpress</h2>
            <span className="rounded-full bg-[#F3F4F6] px-2.5 py-1 text-[11px] font-semibold text-[#6B7280]">
              Desconectado
            </span>
          </div>
          <dl className="mt-3 grid gap-2 text-xs text-[#6D7280] sm:grid-cols-2">
            <div className="flex justify-between rounded-lg bg-[#FAF8FC] px-3 py-2">
              <dt>Conta vinculada</dt>
              <dd className="font-medium text-[#1D1921]">nenhuma</dd>
            </div>
            <div className="flex justify-between rounded-lg bg-[#FAF8FC] px-3 py-2">
              <dt>Última verificação</dt>
              <dd className="font-medium text-[#1D1921]">
                {new Date(INTEGRATION_STATUS.checkedAt).toLocaleString("pt-BR")}
              </dd>
            </div>
          </dl>
          <div className="mt-3 rounded-xl bg-[#FFFBEB] p-3 text-xs leading-relaxed text-[#92400E]">
            AliExpress não conectado. Para conectar: criar conta de desenvolvedor na Open Platform
            oficial, aprovar um app (tipo Self Developer) e salvar APP KEY + APP SECRET
            exclusivamente nos segredos do servidor (Supabase Secrets) — nunca nesta tela.
          </div>
        </section>

        <section className="rounded-xl border border-[#ECE7F2] bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-[#1D1921]">Capabilities</h2>
          <p className="mt-1 text-xs text-[#6D7280]">
            Refletem o estado real: nada está disponível sem credenciais aprovadas.
          </p>
          <ul className="mt-3 divide-y divide-[#F3EFF6]">
            {ALIEXPRESS_CAPABILITIES.map((capability) => (
              <li key={capability.key} className="flex items-start justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#1D1921]">{capability.label}</p>
                  <p className="mt-0.5 text-xs text-[#6D7280]">
                    {capability.apiName ? (
                      <span className="font-mono">{capability.apiName}</span>
                    ) : (
                      "sem operação oficial confirmada"
                    )}{" "}
                    · {capability.note}
                  </p>
                </div>
                <span
                  className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-semibold ${STATUS_STYLE[capability.status]}`}
                >
                  {STATUS_LABEL[capability.status]}
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-xl border border-[#ECE7F2] bg-white p-5 shadow-sm">
          <h2 className="font-semibold text-[#1D1921]">Feature flags</h2>
          <ul className="mt-2 grid gap-2 text-xs text-[#6D7280] sm:grid-cols-2">
            <li>
              Importação de produtos:{" "}
              <strong>{ALIEXPRESS_FLAGS.productImport ? "ativada" : "desativada"}</strong>
            </li>
            <li>
              Sincronização automática:{" "}
              <strong>{ALIEXPRESS_FLAGS.autoSync ? "ativada" : "desativada"}</strong>
            </li>
            <li>
              Criação de pedidos:{" "}
              <strong>{ALIEXPRESS_FLAGS.orderCreation ? "ativada" : "desativada"}</strong>
            </li>
            <li>
              Sincronização de rastreio:{" "}
              <strong>{ALIEXPRESS_FLAGS.trackingSync ? "ativada" : "desativada"}</strong>
            </li>
          </ul>
          <p className="mt-2 text-xs text-[#6D7280]">
            Criação automática de pedido permanece desativada até validação explícita.
          </p>
        </section>
      </div>
    </AdminLayout>
  );
}
