import { createFileRoute, Link } from "@tanstack/react-router";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { AdminLayout, PageHeader, StatusBadge } from "@/components/admin/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getAdminData, saveAdminData } from "@/lib/admin-data";

export const Route = createFileRoute("/admin/categorias")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Categorias — Flor Leve Admin" },
      { name: "description", content: "Gerencie as categorias da loja." },
    ],
  }),
  component: CategoriesPage,
});

function CategoriesPage() {
  const data = getAdminData();

  const removeCategory = (id: string) => {
    const next = { ...data, categories: data.categories.filter((item) => item.id !== id) };
    saveAdminData(next);
  };

  return (
    <AdminLayout>
      <PageHeader
        title="Categorias"
        description="Gerencie as categorias da Flor Leve."
        action={
          <Button asChild className="rounded-full">
            <Link to="/admin/produtos/novo" className="flex items-center gap-2">
              <Plus className="size-4" />
              Nova categoria
            </Link>
          </Button>
        }
      />

      <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7D728A]" />
          <Input placeholder="Buscar categoria..." className="rounded-full border-[#E9E1F1] pl-10" />
        </div>

        <div className="mt-6 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-[#F9F6FB] text-[#5D5868]">
              <tr>
                {['Imagem', 'Nome', 'Slug', 'Produtos', 'Status', 'Ações'].map((header) => (
                  <th key={header} className="px-4 py-3 font-medium">{header}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {data.categories.map((category) => (
                <tr key={category.id} className="border-t border-[#F0EAF7] hover:bg-[#FAF8FC]">
                  <td className="px-4 py-3"><img src={category.image} alt={category.name} className="size-12 rounded-xl object-cover" /></td>
                  <td className="px-4 py-3 font-medium text-[#1D1921]">{category.name}</td>
                  <td className="px-4 py-3 text-[#4B4656]">{category.slug}</td>
                  <td className="px-4 py-3 text-[#4B4656]">{category.products}</td>
                  <td className="px-4 py-3"><StatusBadge status={category.status} /></td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button type="button" className="rounded-lg border border-[#E9E1F1] p-2 text-[#4B4656] hover:bg-[#F7F3FB]"><Pencil className="size-4" /></button>
                      <button type="button" className="rounded-lg border border-[#E9E1F1] p-2 text-[#4B4656] hover:bg-[#F7F3FB]" onClick={() => removeCategory(category.id)}><Trash2 className="size-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AdminLayout>
  );
}
