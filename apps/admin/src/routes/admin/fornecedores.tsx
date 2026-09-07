import { useState } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, PageHeader } from "@/components/admin/AdminLayout";
import { Button } from "@florleve/shared/components/ui/button";
import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";
import { useAuth } from "@florleve/shared/lib/auth";
import { DROPSHIPPING_ENABLED } from "@florleve/shared/lib/features";
import { getSupplierProvider, getSuppliers, updateSupplier, type Supplier } from "@/lib/suppliers";

export const Route = createFileRoute("/admin/fornecedores")({
  ssr: false,
  beforeLoad: () => {
    if (!DROPSHIPPING_ENABLED) throw redirect({ to: "/admin" });
  },
  loader: async () => ({ suppliers: await getSuppliers() }),
  head: () => ({ meta: [{ title: "Fornecedores — Flor Leve Admin" }] }),
  component: SuppliersPage,
});

function SuppliersPage() {
  const initial = Route.useLoaderData();
  const { isAdmin } = useAuth();
  const [suppliers, setSuppliers] = useState<Supplier[]>(initial.suppliers);
  const [editing, setEditing] = useState<Record<string, { name: string; storeUrl: string }>>({});
  const [saving, setSaving] = useState<string | null>(null);

  if (!isAdmin) {
    return (
      <AdminLayout>
        <div className="rounded-xl border border-[#FECACA] bg-white p-8 text-center">
          <h1 className="text-lg font-semibold text-[#991B1B]">Acesso restrito</h1>
          <p className="mt-2 text-sm text-[#6B7280]">
            Somente administradores podem gerenciar fornecedores.
          </p>
        </div>
      </AdminLayout>
    );
  }

  async function save(supplier: Supplier) {
    const draft = editing[supplier.id];
    if (!draft) return;
    setSaving(supplier.id);
    try {
      await updateSupplier(supplier.id, {
        name: draft.name.trim() || supplier.name,
        store_url: draft.storeUrl.trim() || null,
      });
      setSuppliers((current) =>
        current.map((item) =>
          item.id === supplier.id
            ? {
                ...item,
                name: draft.name.trim() || item.name,
                store_url: draft.storeUrl.trim() || null,
              }
            : item,
        ),
      );
      toast.success("Fornecedor atualizado.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar.");
    } finally {
      setSaving(null);
    }
  }

  return (
    <AdminLayout>
      <PageHeader
        title="Fornecedores"
        description="Gerencie as origens dos produtos da operação de dropshipping."
      />
      <div className="mb-4 rounded-xl border border-[#ECE7F2] bg-white p-5 shadow-sm">
        <h2 className="font-semibold text-[#1D1921]">Conexão AliExpress</h2>
        <p className="mt-1 text-sm text-[#6D7280]">
          Status: <strong>API AliExpress não configurada</strong>. Quando as credenciais oficiais
          (APP KEY / OAuth) estiverem disponíveis, elas devem ser salvas exclusivamente em segredos
          do servidor (Supabase secrets / variáveis de ambiente da Edge Function) — nunca nesta tela
          e nunca em tabelas do banco.
        </p>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-[#6D7280]">
          <li>Conta vinculada: nenhuma</li>
          <li>Última sincronização: nunca</li>
          <li>Importação e compra seguem no fluxo manual assistido</li>
        </ul>
      </div>
      <div className="space-y-4">
        {suppliers.map((supplier) => {
          const provider = getSupplierProvider(supplier.slug);
          const capabilities = provider?.capabilities();
          const draft = editing[supplier.id] ?? {
            name: supplier.name,
            storeUrl: supplier.store_url ?? "",
          };
          return (
            <article
              key={supplier.id}
              className="rounded-xl border border-[#ECE7F2] bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-semibold text-[#1D1921]">{supplier.name}</h2>
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                    supplier.status === "connected"
                      ? "bg-[#ECFDF5] text-[#047857]"
                      : "bg-[#F3F4F6] text-[#6B7280]"
                  }`}
                >
                  {supplier.status === "connected" ? "Conectado" : "Desconectado"}
                </span>
              </div>
              <p className="mt-2 text-sm text-[#6D7280]">
                Integração por API não configurada. A operação com este fornecedor é manual
                assistida: compra no site do fornecedor, pedido colado no pedido da loja e rastreio
                sincronizado manualmente. Nenhum dado é inventado pelo sistema.
              </p>
              {capabilities ? (
                <ul className="mt-3 grid gap-1 text-xs text-[#6D7280] sm:grid-cols-2">
                  <li>API oficial: não</li>
                  <li>Busca de produtos: não</li>
                  <li>Sincronizar estoque/preço: não</li>
                  <li>Criar pedido automático: não</li>
                </ul>
              ) : null}
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <Label>Nome</Label>
                  <Input
                    value={draft.name}
                    onChange={(event) =>
                      setEditing((current) => ({
                        ...current,
                        [supplier.id]: { ...draft, name: event.target.value },
                      }))
                    }
                    className="mt-2"
                  />
                </div>
                <div>
                  <Label>URL da loja</Label>
                  <Input
                    value={draft.storeUrl}
                    onChange={(event) =>
                      setEditing((current) => ({
                        ...current,
                        [supplier.id]: { ...draft, storeUrl: event.target.value },
                      }))
                    }
                    placeholder="https://..."
                    className="mt-2"
                  />
                </div>
              </div>
              <Button
                onClick={() => void save(supplier)}
                disabled={saving === supplier.id}
                className="mt-4"
              >
                <Save className="size-4" />
                {saving === supplier.id ? "Salvando..." : "Salvar"}
              </Button>
            </article>
          );
        })}
        {suppliers.length === 0 ? (
          <p className="rounded-xl border border-dashed border-[#E3DCEB] bg-white p-8 text-center text-sm text-[#6D7280]">
            Nenhum fornecedor cadastrado.
          </p>
        ) : null}
      </div>
    </AdminLayout>
  );
}
