import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, PageHeader, StatusBadge } from "@/components/admin/AdminLayout";
import { Button } from "@florleve/shared/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@florleve/shared/components/ui/dialog";
import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";
import {
  createProductCategory,
  deleteCategory,
  getAdminCategories,
  updateProductCategory,
} from "@florleve/shared/lib/catalog-db";

export const Route = createFileRoute("/admin/colecoes")({
  ssr: false,
  loader: async () => getAdminCategories(),
  head: () => ({
    meta: [
      { title: "Coleções — Flor Leve Admin" },
      { name: "description", content: "Gerencie as coleções da loja." },
    ],
  }),
  component: CollectionsPage,
});

function CollectionsPage() {
  const initialData = Route.useLoaderData();
  const [data, setData] = useState(initialData);
  const [isOpen, setIsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    slug: "",
    description: "",
    image_path: "",
    active: true,
  });

  const resetForm = () => {
    setForm({ name: "", slug: "", description: "", image_path: "", active: true });
    setEditingId(null);
  };

  const openCreate = () => {
    resetForm();
    setIsOpen(true);
  };

  const openEdit = (collection: (typeof data)[number]) => {
    setEditingId(collection.id);
    setForm({
      name: collection.name,
      slug: collection.slug,
      description: collection.description ?? "",
      image_path: collection.image_path ?? "",
      active: collection.active,
    });
    setIsOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      toast.error("Nome da coleção é obrigatório.");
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
        image_path: form.image_path.trim() || null,
        active: form.active,
      };

      if (editingId) {
        await updateProductCategory(editingId, payload);
        toast.success("Coleção atualizada com sucesso.");
      } else {
        await createProductCategory(payload);
        toast.success("Coleção criada com sucesso.");
      }

      const next = await getAdminCategories();
      setData(next);
      setIsOpen(false);
      resetForm();
    } catch (error) {
      console.error("Erro ao salvar coleção:", error);
      toast.error("Não foi possível salvar a coleção.");
    } finally {
      setSaving(false);
    }
  };

  const removeCollection = async (collectionId: string) => {
    try {
      await deleteCategory(collectionId);
      const next = await getAdminCategories();
      setData(next);
      toast.success("Coleção removida com sucesso.");
    } catch (error) {
      console.error("Erro ao remover coleção:", error);
      toast.error("Não foi possível remover a coleção.");
    }
  };

  return (
    <AdminLayout>
      <PageHeader
        title="Coleções"
        description="Organize os principais agrupamentos da marca."
        action={
          <Button
            type="button"
            onClick={openCreate}
            className="rounded-full bg-[#6D28D9] hover:bg-[#5B21B6]"
          >
            <Plus className="size-4" />
            Nova coleção
          </Button>
        }
      />

      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
        {data.map((collection) => (
          <div
            key={collection.id}
            className="overflow-hidden rounded-3xl border border-[#E9E1F1] bg-white shadow-[0_10px_24px_rgba(34,24,46,0.03)]"
          >
            <img
              src={collection.image_path || "/banner-01-home.png"}
              alt={collection.name}
              className="h-40 w-full object-cover"
            />
            <div className="p-5">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-lg font-semibold text-[#1D1921]">{collection.name}</h3>
                <StatusBadge status={collection.active ? "Ativa" : "Inativa"} />
              </div>
              <p className="mt-3 text-sm text-[#6D7280]">
                {collection.description || "Sem descrição."}
              </p>
              <div className="mt-4 flex items-center justify-between gap-3 text-sm text-[#4B4656]">
                <span>{collection.slug}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEdit(collection)}
                    className="rounded-lg border border-[#E9E1F1] p-2 hover:bg-[#F7F3FB]"
                  >
                    <Pencil className="size-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => void removeCollection(collection.id)}
                    className="rounded-lg border border-[#E9E1F1] p-2 hover:bg-[#F7F3FB]"
                  >
                    <Trash2 className="size-4" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        ))}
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
            {editingId ? "Editar coleção" : "Nova coleção"}
          </DialogTitle>
          <DialogDescription className="mt-1 text-sm text-[#6D7280]">
            {editingId ? "Atualize os dados da coleção." : "Cadastre uma nova coleção para a loja."}
          </DialogDescription>

          <div className="mt-5 space-y-4">
            <div>
              <Label htmlFor="collection-name">Nome</Label>
              <Input
                id="collection-name"
                value={form.name}
                onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                className="mt-2"
              />
            </div>
            <div>
              <Label htmlFor="collection-slug">Slug</Label>
              <Input
                id="collection-slug"
                value={form.slug}
                onChange={(event) => setForm((prev) => ({ ...prev, slug: event.target.value }))}
                className="mt-2"
              />
            </div>
            <div>
              <Label htmlFor="collection-description">Descrição</Label>
              <Input
                id="collection-description"
                value={form.description}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, description: event.target.value }))
                }
                className="mt-2"
              />
            </div>
            <div>
              <Label htmlFor="collection-image">Imagem</Label>
              <Input
                id="collection-image"
                value={form.image_path}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, image_path: event.target.value }))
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
              Coleção ativa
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
