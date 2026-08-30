import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Pencil, Plus, Search, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, PageHeader, StatusBadge } from "@/components/admin/AdminLayout";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  createProductCategory,
  deleteCategory,
  getAdminCategories,
  updateProductCategory,
} from "@/lib/catalog-db";

export const Route = createFileRoute("/admin/categorias")({
  ssr: false,
  loader: async () => getAdminCategories(),
  head: () => ({
    meta: [
      { title: "Categorias — Flor Leve Admin" },
      { name: "description", content: "Gerencie as categorias da loja." },
    ],
  }),
  component: CategoriesPage,
});

function CategoriesPage() {
  const initialData = Route.useLoaderData();
  const [data, setData] = useState(initialData);
  const [search, setSearch] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    slug: "",
    description: "",
    active: true,
  });

  const filteredData = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return data;
    return data.filter((category) =>
      [category.name, category.slug, category.description].some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(term),
      ),
    );
  }, [data, search]);

  const resetForm = () => {
    setForm({ name: "", slug: "", description: "", active: true });
    setEditingId(null);
  };

  const openCreate = () => {
    resetForm();
    setIsOpen(true);
  };

  const openEdit = (category: (typeof data)[number]) => {
    setEditingId(category.id);
    setForm({
      name: category.name,
      slug: category.slug,
      description: category.description ?? "",
      active: category.active,
    });
    setIsOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      toast.error("Nome da categoria é obrigatório.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        slug:
          form.slug.trim() ||
          form.name
            .trim()
            .toLowerCase()
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-z0-9\s-]/g, "")
            .trim()
            .replace(/\s+/g, "-"),
        description: form.description.trim(),
        active: form.active,
      };

      if (editingId) {
        await updateProductCategory(editingId, payload);
        toast.success("Categoria atualizada com sucesso.");
      } else {
        await createProductCategory(payload);
        toast.success("Categoria criada com sucesso.");
      }

      const nextRows = await getAdminCategories();
      setData(nextRows);
      setIsOpen(false);
      resetForm();
    } catch (error) {
      console.error("Erro ao salvar categoria:", error);
      toast.error("Não foi possível salvar a categoria.");
    } finally {
      setSaving(false);
    }
  };

  const removeCategory = async (categoryId: string) => {
    try {
      await deleteCategory(categoryId);
      const nextRows = await getAdminCategories();
      setData(nextRows);
      toast.success("Categoria removida com sucesso.");
    } catch (error) {
      console.error("Erro ao remover categoria:", error);
      toast.error("Não foi possível remover a categoria.");
    }
  };

  return (
    <AdminLayout>
      <PageHeader
        title="Categorias"
        description="Gerencie as categorias da Flor Leve."
        action={
          <Button
            type="button"
            onClick={openCreate}
            className="rounded-full bg-[#6D28D9] hover:bg-[#5B21B6]"
          >
            <Plus className="size-4" />
            Nova categoria
          </Button>
        }
      />

      <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
        <div className="relative max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7D728A]" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar categoria..."
            className="rounded-full border-[#E9E1F1] pl-10"
          />
        </div>

        <div className="mt-6 overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-[#F9F6FB] text-[#5D5868]">
              <tr>
                {["Nome", "Slug", "Descrição", "Status", "Ações"].map((header) => (
                  <th key={header} className="px-4 py-3 font-medium">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredData.map((category) => (
                <tr key={category.id} className="border-t border-[#F0EAF7] hover:bg-[#FAF8FC]">
                  <td className="px-4 py-3 font-medium text-[#1D1921]">{category.name}</td>
                  <td className="px-4 py-3 text-[#4B4656]">{category.slug}</td>
                  <td className="px-4 py-3 text-[#4B4656] max-w-xs">
                    {category.description || "—"}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={category.active ? "Ativa" : "Inativa"} />
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => openEdit(category)}
                        className="rounded-lg border border-[#E9E1F1] p-2 text-[#4B4656] hover:bg-[#F7F3FB]"
                      >
                        <Pencil className="size-4" />
                      </button>
                      <button
                        type="button"
                        className="rounded-lg border border-[#E9E1F1] p-2 text-[#4B4656] hover:bg-[#F7F3FB]"
                        onClick={() => void removeCategory(category.id)}
                      >
                        <Trash2 className="size-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog
        open={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          if (!open) resetForm();
        }}
      >
        <DialogContent className="max-w-xl rounded-[28px] border-[#E9E1F1] bg-white p-6">
          <DialogTitle className="text-2xl font-semibold text-[#1D1921]">
            {editingId ? "Editar categoria" : "Nova categoria"}
          </DialogTitle>
          <DialogDescription className="mt-1 text-sm text-[#6D7280]">
            {editingId
              ? "Atualize os dados da categoria."
              : "Cadastre uma nova categoria para a loja."}
          </DialogDescription>

          <div className="mt-5 space-y-4">
            <div>
              <Label htmlFor="category-name">Nome</Label>
              <Input
                id="category-name"
                value={form.name}
                onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                className="mt-2"
              />
            </div>
            <div>
              <Label htmlFor="category-slug">Slug</Label>
              <Input
                id="category-slug"
                value={form.slug}
                onChange={(event) => setForm((prev) => ({ ...prev, slug: event.target.value }))}
                className="mt-2"
              />
            </div>
            <div>
              <Label htmlFor="category-description">Descrição</Label>
              <Input
                id="category-description"
                value={form.description}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, description: event.target.value }))
                }
                className="mt-2"
              />
            </div>
            <label className="flex items-center gap-2 text-sm text-[#4B4656]">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(event) => setForm((prev) => ({ ...prev, active: event.target.checked }))}
              />
              Categoria ativa
            </label>
          </div>

          <div className="mt-6 flex justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              onClick={() => setIsOpen(false)}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              className="rounded-full"
              onClick={() => void handleSave()}
              disabled={saving}
            >
              {saving ? "Salvando..." : editingId ? "Salvar" : "Cadastrar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
