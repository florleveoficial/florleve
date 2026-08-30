import { createFileRoute } from "@tanstack/react-router";
import { AdminLayout, PageHeader, StatusBadge } from "@/components/admin/AdminLayout";
import { getAdminData } from "@/lib/admin-data";

export const Route = createFileRoute("/admin/cupons")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Cupons — Flor Leve Admin" },
      { name: "description", content: "Gerencie cupons e campanhas da loja." },
    ],
  }),
  component: CouponsPage,
});

function CouponsPage() {
  const data = getAdminData();

  return (
    <AdminLayout>
      <PageHeader title="Cupons" description="Crie ofertas e campanhas promocionais para a loja." />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {data.coupons.map((coupon) => (
          <div
            key={coupon.id}
            className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-xs uppercase tracking-[0.18em] text-[#7D728A]">Cupom</p>
                <h3 className="mt-2 text-xl font-semibold text-[#1D1921]">{coupon.code}</h3>
              </div>
              <StatusBadge status={coupon.status} />
            </div>

            <div className="mt-5 space-y-2 text-sm text-[#4B4656]">
              <div className="flex items-center justify-between">
                <span>Tipo</span>
                <span>{coupon.type}</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Valor</span>
                <span>{coupon.value}%</span>
              </div>
              <div className="flex items-center justify-between">
                <span>Uso</span>
                <span>
                  {coupon.uses}/{coupon.maxUses}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </AdminLayout>
  );
}
