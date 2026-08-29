import { createFileRoute } from "@tanstack/react-router";
import { AdminLayout, PageHeader, StatusBadge } from "@/components/admin/AdminLayout";
import { getAdminData } from "@/lib/admin-data";

export const Route = createFileRoute("/admin/colecoes")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Coleções — Flor Leve Admin" },
      { name: "description", content: "Gerencie as coleções da loja." },
    ],
  }),
  component: CollectionsPage,
});

function CollectionsPage() {
  const data = getAdminData();

  return (
    <AdminLayout>
      <PageHeader title="Coleções" description="Organize os principais agrupamentos da marca." />

      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {data.categories.map((category) => (
          <div key={category.id} className="overflow-hidden rounded-3xl border border-[#E9E1F1] bg-white shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <img src={category.image} alt={category.name} className="h-40 w-full object-cover" />
            <div className="p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-lg font-semibold text-[#1D1921]">{category.name}</h3>
                <StatusBadge status={category.status} />
              </div>
              <p className="mt-3 text-sm text-[#6D7280]">{category.description}</p>
              <div className="mt-4 flex items-center justify-between text-sm text-[#4B4656]">
                <span>{category.products} produtos</span>
                <span className="font-medium text-[#6D28D9]">Editar</span>
              </div>
            </div>
          </div>
        ))}
      </div>
    </AdminLayout>
  );
}
