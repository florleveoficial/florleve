Rimport { Tag } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { AdminLayout, EmptyState, PageHeader } from "@/components/admin/AdminLayout";

export const Route = createFileRoute("/admin/cupons")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Cupons — Flor Leve Admin" },
      { name: "description", content: "Cupons de desconto da Flor Leve." },
    ],
  }),
  component: CouponsPage,
});

function CouponsPage() {
  return (
    <AdminLayout>
      <PageHeader title="Cupons" description="Crie e gerencie cupons de desconto reais." />

      <div className="space-y-4">
        <div className="rounded-xl border border-[#ECE7F2] bg-white p-4 text-sm text-[#4B4656]">
          <p className="font-medium text-[#1D1921]">Aplicação no checkout</p>
          <p className="mt-1">
            O checkout ativo (Kaiross via{" "}
            <code className="rounded bg-[#F6F1FB] px-1 text-xs text-[#6D28D9]">checkout_url</code>)
            não aplica descontos próprios da Flor Leve ainda. O desconto de cupom somente terá
            efeito quando houver integração que aplique {` { code, tipo, valor } `} na cobrança. Até
            lá, nenhum cupom é criado sem efeito real.
          </p>
        </div>

        <EmptyState
          icon={Tag}
          title="Nenhum cupom cadastrado ainda."
          description="Quando o checkout suportar descontos da Flor Leve, você poderá cadastrar aqui o código, tipo, valor, validade, limite de uso e status, e o desconto será aplicado de fato na cobrança."
        />
      </div>
    </AdminLayout>
  );
}
