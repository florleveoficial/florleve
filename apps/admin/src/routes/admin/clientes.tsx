import { useEffect, useState } from "react";
import { Users } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { AdminLayout, EmptyState, PageHeader } from "@/components/admin/AdminLayout";
import { supabase } from "@florleve/shared/integrations/supabase/client";

export const Route = createFileRoute("/admin/clientes")({
  ssr: false,
  head: () => ({ meta: [{ title: "Clientes — Flor Leve Admin" }] }),
  component: ClientsPage,
});

type Client = {
  id: string;
  email: string;
  full_name: string | null;
  phone: string | null;
  created_at: string;
};

function ClientsPage() {
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const loadClients = async () => {
      // The admin RLS policy controls access to customer records.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      // Teto de segurança: a tela lista todos sem paginação (paginação real
      // com .range() seria a próxima etapa — ver relatório).
      const { data, error } = await (supabase as any)
        .from("customers")
        .select("id, email, full_name, phone, created_at")
        .order("created_at", { ascending: false })
        .limit(500);
      if (active) {
        if (error) console.error("Could not load clients", error);
        setClients((data as Client[]) ?? []);
        setLoading(false);
      }
    };
    void loadClients();
    return () => {
      active = false;
    };
  }, []);

  return (
    <AdminLayout>
      <PageHeader title="Clientes" description="Clientes que finalizaram compras na loja." />
      {loading ? (
        <p className="rounded-2xl border border-[#E9E1F1] bg-white p-8 text-sm text-[#7D728A]">
          Carregando clientes...
        </p>
      ) : clients.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Nenhum cliente cadastrado ainda."
          description="Os clientes aparecerão aqui quando uma compra for registrada."
        />
      ) : (
        <>
          {/* Desktop table */}
          <div className="hidden overflow-x-auto rounded-2xl border border-[#E9E1F1] bg-white lg:block">
            <table className="w-full min-w-[620px] text-left text-sm">
              <thead className="border-b border-[#E9E1F1] bg-[#FBF9FD] text-xs uppercase tracking-wide text-[#7D728A]">
                <tr>
                  <th className="px-5 py-3">Cliente</th>
                  <th className="px-5 py-3">Telefone</th>
                  <th className="px-5 py-3">Cadastro</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EFE8F7]">
                {clients.map((client) => (
                  <tr key={client.id}>
                    <td className="px-5 py-4">
                      <p className="font-medium">{client.full_name || "Cliente"}</p>
                      <p className="text-xs text-[#8B8294]">{client.email}</p>
                    </td>
                    <td className="px-5 py-4">{client.phone || "Não informado"}</td>
                    <td className="px-5 py-4 text-[#7D728A]">
                      {new Date(client.created_at).toLocaleDateString("pt-BR")}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile cards */}
          <div className="grid gap-3 lg:hidden">
            {clients.map((client) => (
              <div key={client.id} className="rounded-2xl border border-[#E9E1F1] bg-white p-4">
                <p className="font-medium text-[#1D1921]">{client.full_name || "Cliente"}</p>
                <p className="mt-0.5 text-xs text-[#8B8294]">{client.email}</p>
                <div className="mt-2 flex items-center justify-between text-xs text-[#4B4656]">
                  <span>{client.phone || "Não informado"}</span>
                  <span className="text-[#7D728A]">
                    {new Date(client.created_at).toLocaleDateString("pt-BR")}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </AdminLayout>
  );
}
