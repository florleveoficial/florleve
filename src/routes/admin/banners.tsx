import { createFileRoute } from "@tanstack/react-router";
import { AdminLayout, PageHeader, StatusBadge } from "@/components/admin/AdminLayout";
import { getAdminData } from "@/lib/admin-data";

export const Route = createFileRoute("/admin/banners")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Banners — Flor Leve Admin" },
      { name: "description", content: "Gerencie os banners da loja." },
    ],
  }),
  component: BannersPage,
});

function BannersPage() {
  const data = getAdminData();

  return (
    <AdminLayout>
      <PageHeader
        title="Banners"
        description="Controle os banners principais e de campanhas da loja."
      />

      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {data.banners.map((banner) => (
          <div
            key={banner.id}
            className="overflow-hidden rounded-3xl border border-[#E9E1F1] bg-white shadow-[0_10px_24px_rgba(34,24,46,0.03)]"
          >
            <img src={banner.image} alt={banner.name} className="h-40 w-full object-cover" />
            <div className="p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-lg font-semibold text-[#1D1921]">{banner.name}</h3>
                <StatusBadge status={banner.status} />
              </div>
              <div className="mt-4 flex items-center justify-between text-sm text-[#4B4656]">
                <span>{banner.location}</span>
                <span>Ordem {banner.order}</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </AdminLayout>
  );
}
