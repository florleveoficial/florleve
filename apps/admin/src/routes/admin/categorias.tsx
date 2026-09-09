import { prepareCategoryImage } from '@florleve/shared/lib/category-images';
import { useMemo, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import {
  ArrowDown,
  ArrowUp,
  ImagePlus,
  Link2,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, PageHeader, StatusBadge } from "@/components/admin/AdminLayout";
import { Button } from "@florleve/shared/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@florleve/shared/components/ui/dialog";
import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";
import {
  createProductCategory,
  deleteCategory,
  fileToDataUrl,
  getAdminCategories,
  normalizeCategoriesOrder,
  reorderCategory,
  resolveProductImageUrl,
  updateProductCategory,
} from "@florleve/shared/lib/catalog-db";
import { getErrorMessage, logUnknownError } from "@florleve/shared/lib/utils";

const CATEGORY_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"];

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

type CategoryRow = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  image_path: string | null;
  sort_order: number | null;
  active: boolean;
};

// Controle de ordem reutilizado pela tabela desktop e pelos cards mobile:
// mesma regra de negócio (setas + input com commit no blur).
function CategoryOrderControl({
  orderDisplay,
  max,
  canPrev,
  canNext,
  onPrev,
  onNext,
  onCommit,
}: {
  orderDisplay: number;
  max: number;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onCommit: (targetIndex: number) => void;
}) {
  return (
    <div className="flex items-center gap-1.5">
      <div className="flex flex-col">
        <button
          type="button"
          disabled={!canPrev}
          onClick={onPrev}
          aria-label="Mover para cima"
          className="grid size-5 place-items-center rounded text-[#7D728A] hover:bg-[#F3E8FF] hover:text-[#6D28D9] disabled:opacity-30"
        >
          <ArrowUp className="size-3.5" />
        </button>
        <button
          type="button"
          disabled={!canNext}
          onClick={onNext}
          aria-label="Mover para baixo"
          className="grid size-5 place-items-center rounded text-[#7D728A] hover:bg-[#F3E8FF] hover:text-[#6D28D9] disabled:opacity-30"
        >
          <ArrowDown className="size-3.5" />
        </button>
      </div>
      <input
        type="number"
        min={1}
        max={max}
        defaultValue={orderDisplay}
        key={`${orderDisplay}-${max}`}
        onBlur={(event) => {
          const target = Number(event.target.value);
          if (Number.isInteger(target) && target >= 1 && target <= max) {
            onCommit(target - 1);
          }
        }}
        aria-label="Posição da categoria"
        className="w-[70px] rounded-lg border border-[#E9E1F1] px-2 py-1.5 text-center text-sm text-[#1D1921] focus:border-[#C4B5FD] focus:outline-none"
      />
    </div>
  );
}

// Card mobile (somente <640px): mesmos dados e ações da tabela desktop.
function CategoryCard({
  category,
  orderDisplay,
  max,
  canPrev,
  canNext,
  onPrev,
  onNext,
  onCommitOrder,
  onEdit,
  onDelete,
}: {
  category: CategoryRow;
  orderDisplay: number;
  max: number;
  canPrev: boolean;
  canNext: boolean;
  onPrev: () => void;
  onNext: () => void;
  onCommitOrder: (targetIndex: number) => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const description = category.description?.trim() ?? "";
  const longDescription = description.length > 140;
  return (
    <article className="min-w-0 rounded-2xl border border-[#F0EAF7] bg-white p-4">
      <div className="flex min-w-0 items-center gap-3">
        {category.image_path ? (
          <img
            src={resolveProductImageUrl(category.image_path)}
            alt={category.name}
            loading="lazy"
            className="size-11 shrink-0 rounded-xl border border-[#F0EAF7] object-cover"
          />
        ) : (
          <span className="grid size-11 shrink-0 place-items-center rounded-xl border border-[#F0EAF7] bg-[#F7F3FB] text-[#C4B8D6]">
            <ImagePlus className="size-4" />
          </span>
        )}
        <div className="min-w-0 flex-1">
          <p className="break-words text-[15px] font-semibold leading-snug text-[#1D1921]">
            {category.name}
          </p>
          <p className="mt-0.5 truncate text-xs text-[#8A8299]">{category.slug}</p>
        </div>
      </div>

      <div className="mt-3 flex items-center gap-2">
        <span className="text-xs font-medium text-[#6D7280]">Ordem:</span>
        <CategoryOrderControl
          orderDisplay={orderDisplay}
          max={max}
          canPrev={canPrev}
          canNext={canNext}
          onPrev={onPrev}
          onNext={onNext}
          onCommit={onCommitOrder}
        />
      </div>

      {description ? (
        <div className="mt-3">
          <p className="text-xs font-medium text-[#6D7280]">Descrição</p>
          <p
            className={
              expanded
                ? "mt-1 whitespace-pre-line break-words text-sm leading-relaxed text-[#4B4656]"
                : "mt-1 line-clamp-3 break-words text-sm leading-relaxed text-[#4B4656]"
            }
          >
            {description}
          </p>
          {longDescription ? (
            <button
              type="button"
              onClick={() => setExpanded((current) => !current)}
              className="mt-1 text-xs font-semibold text-primary hover:underline"
            >
              {expanded ? "Ver menos" : "Ver mais"}
            </button>
          ) : null}
        </div>
      ) : null}

      <div className="mt-3">
        <StatusBadge status={category.active ? "Ativa" : "Inativa"} />
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[#F4EFFA] pt-3">
        <Button
          type="button"
          variant="outline"
          onClick={onEdit}
          className="h-11 w-full rounded-full"
        >
          <Pencil className="size-4" />
          Editar
        </Button>
        <Button
          type="button"
          variant="outline"
          onClick={onDelete}
          className="h-11 w-full rounded-full text-red-600 hover:bg-red-50 hover:text-red-700"
        >
          <Trash2 className="size-4" />
          Excluir
        </Button>
      </div>
    </article>
  );
}

function CategoriesPage() {
  const initialData = Route.useLoaderData();
  const [data, setData] = useState(initialData ?? []);
  const [search, setSearch] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<{
    name: string;
    slug: string;
    description: string;
    image_path: string;
    sort_order: number;
    active: boolean;
  }>({
    name: "",
    slug: "",
    description: "",
    image_path: "",
    sort_order: 1,
    active: true,
  });
  const [isImageUploading, setIsImageUploading] = useState(false);
  const [showUrlDialog, setShowUrlDialog] = useState(false);
  const [urlDraft, setUrlDraft] = useState("");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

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
    setForm({
      name: "",
      slug: "",
      description: "",
      image_path: "",
      sort_order: 1,
      active: true,
    });
    setUrlDraft("");
    setEditingId(null);
  };

  const openCreate = () => {
    resetForm();
    setForm((prev) => ({ ...prev, sort_order: data.length + 1 }));
    setIsOpen(true);
  };

  const openEdit = (category: (typeof data)[number]) => {
    setEditingId(category.id);
    setForm({
      name: category.name,
      slug: category.slug,
      description: category.description ?? "",
      image_path: category.image_path ?? "",
      sort_order: (category.sort_order ?? 0) + 1,
      active: category.active,
    });
    setUrlDraft("");
    setIsOpen(true);
  };

  const handleSelectImage = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!CATEGORY_IMAGE_TYPES.includes(file.type)) {
      toast.error("Formato não suportado. Use JPG, PNG, WebP ou GIF.");
      return;
    }
    setIsImageUploading(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      if (!dataUrl || dataUrl.startsWith("blob:")) {
        throw new Error("Não foi possível obter uma imagem permanente.");
      }
      setForm((prev) => ({ ...prev, image_path: dataUrl }));
    } catch (error) {
      logUnknownError("category-image-upload", error);
      toast.error(`Não foi possível enviar a imagem da categoria: ${getErrorMessage(error)}`);
    } finally {
      setIsImageUploading(false);
    }
  };

  const handleAddUrl = () => {
    const url = urlDraft.trim();
    if (!/^https?:\/\//i.test(url)) {
      toast.error("Informe uma URL válida começando com http:// ou https://.");
      return;
    }
    setForm((prev) => ({ ...prev, image_path: url }));
    setShowUrlDialog(false);
    setUrlDraft("");
  };

  const handleRemoveImage = () => {
    setForm((prev) => ({ ...prev, image_path: "" }));
    setUrlDraft("");
  };

  const previewSrc = form.image_path
    ? resolveProductImageUrl(form.image_path) || "/banner-01-home.png"
    : null;

  const handleSave = async () => {
    if (isImageUploading) {
      toast.error("Aguarde o processamento da imagem antes de salvar.");
      return;
    }

    if (!form.name.trim()) {
      toast.error("Nome da categoria é obrigatório.");
      return;
    }

    setSaving(true);
    try {
      const originalImage = editingId ? data.find(category => category.id === editingId)?.image_path : undefined;
      const imagePath = await prepareCategoryImage(form.image_path, originalImage);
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
        ...(imagePath !== undefined ? { image_path: imagePath } : {}),
        sort_order: Math.max(0, form.sort_order - 1),
        active: form.active,
      };

      if (editingId) {
        const originalOrder = data.find((category) => category.id === editingId)?.sort_order ?? 0;
        await updateProductCategory(editingId, payload);
        if (payload.sort_order !== originalOrder) {
          await reorderCategory(editingId, payload.sort_order);
        }
        await normalizeCategoriesOrder();
        toast.success("Categoria atualizada com sucesso.");
      } else {
        await createProductCategory(payload);
        await normalizeCategoriesOrder();
        toast.success("Categoria criada com sucesso.");
      }

      const nextRows = await getAdminCategories();
      setData(nextRows);
      setIsOpen(false);
      resetForm();
    } catch (error) {
      logUnknownError("save-category", error);
      toast.error(`Não foi possível salvar a categoria: ${getErrorMessage(error)}`);
    } finally {
      setSaving(false);
    }
  };

  const removeCategory = async (categoryId: string) => {
    try {
      await deleteCategory(categoryId);
      await normalizeCategoriesOrder();
      const nextRows = await getAdminCategories();
      setData(nextRows);
      toast.success("Categoria removida com sucesso.");
    } catch (error) {
      logUnknownError("remove-category", error);
      toast.error(`Não foi possível remover a categoria: ${getErrorMessage(error)}`);
    }
  };

  const handleReorder = async (categoryId: string, targetIndex: number) => {
    try {
      await reorderCategory(categoryId, targetIndex);
      await normalizeCategoriesOrder();
      const nextRows = await getAdminCategories();
      setData(nextRows);
    } catch (error) {
      logUnknownError("reorder-category", error);
      toast.error(`Não foi possível reordenar a categoria: ${getErrorMessage(error)}`);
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
            className="w-full rounded-full bg-[#6D28D9] hover:bg-[#5B21B6] sm:w-auto"
          >
            <Plus className="size-4" />
            Nova categoria
          </Button>
        }
      />

      <div className="overflow-x-hidden rounded-3xl border border-[#E9E1F1] bg-white p-4 shadow-[0_10px_24px_rgba(34,24,46,0.03)] sm:p-5">
        <div className="relative w-full sm:max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#7D728A]" />
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Buscar categoria..."
            className="rounded-full border-[#E9E1F1] pl-10"
          />
        </div>

        <div className="mt-6 hidden overflow-x-auto sm:block">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-[#F9F6FB] text-[#5D5868]">
              <tr>
                {["Nome", "Ordem", "Slug", "Descrição", "Status", "Ações"].map((header) => (
                  <th key={header} className="px-4 py-3 font-medium">
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {filteredData.map((category) => {
                const fullIndex = data.findIndex((item) => item.id === category.id);
                const orderDisplay =
                  fullIndex >= 0 ? fullIndex + 1 : (category.sort_order ?? 0) + 1;
                return (
                  <tr key={category.id} className="border-t border-[#F0EAF7] hover:bg-[#FAF8FC]">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        {category.image_path ? (
                          <img
                            src={resolveProductImageUrl(category.image_path)}
                            alt={category.name}
                            className="size-11 rounded-xl border border-[#F0EAF7] object-cover"
                          />
                        ) : (
                          <span className="grid size-11 place-items-center rounded-xl border border-[#F0EAF7] bg-[#F7F3FB] text-[#C4B8D6]">
                            <ImagePlus className="size-4" />
                          </span>
                        )}
                        <span className="font-medium text-[#1D1921]">{category.name}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <CategoryOrderControl
                        orderDisplay={orderDisplay}
                        max={data.length}
                        canPrev={fullIndex > 0}
                        canNext={fullIndex < data.length - 1}
                        onPrev={() => void handleReorder(category.id, fullIndex - 1)}
                        onNext={() => void handleReorder(category.id, fullIndex + 1)}
                        onCommit={(targetIndex) => void handleReorder(category.id, targetIndex)}
                      />
                    </td>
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
                );
              })}
            </tbody>
          </table>
        </div>

        <div className="mt-4 space-y-3 sm:hidden">
          {filteredData.map((category) => {
            const fullIndex = data.findIndex((item) => item.id === category.id);
            const orderDisplay = fullIndex >= 0 ? fullIndex + 1 : (category.sort_order ?? 0) + 1;
            return (
              <CategoryCard
                key={category.id}
                category={category}
                orderDisplay={orderDisplay}
                max={data.length}
                canPrev={fullIndex > 0}
                canNext={fullIndex < data.length - 1}
                onPrev={() => void handleReorder(category.id, fullIndex - 1)}
                onNext={() => void handleReorder(category.id, fullIndex + 1)}
                onCommitOrder={(targetIndex) => void handleReorder(category.id, targetIndex)}
                onEdit={() => openEdit(category)}
                onDelete={() => void removeCategory(category.id)}
              />
            );
          })}
        </div>
      </div>

      <Dialog
        open={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          if (!open) resetForm();
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto rounded-[28px] border-[#E9E1F1] bg-white p-6">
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
            <div>
              <Label>Imagem da categoria</Label>
              <div className="mt-2 overflow-hidden rounded-[12px] border border-[#E9E1F1] bg-[#FAF8FC]">
                {previewSrc ? (
                  <img
                    src={previewSrc}
                    alt="Pré-visualização da categoria"
                    className="aspect-[4/5] max-h-64 w-full object-cover"
                  />
                ) : (
                  <div className="grid aspect-[4/5] max-h-64 w-full place-items-center text-[#A79EB5]">
                    {isImageUploading ? "Enviando imagem..." : "Sem imagem"}
                  </div>
                )}
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".jpg,.jpeg,.png,.webp,.gif,image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  onChange={(event) => void handleSelectImage(event)}
                />
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-full"
                  disabled={isImageUploading || saving}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImagePlus className="size-4" />
                  {isImageUploading ? "Enviando..." : "Escolher imagem"}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="rounded-full"
                  disabled={saving}
                  onClick={() => setShowUrlDialog(true)}
                >
                  <Link2 className="size-4" />
                  Adicionar por URL
                </Button>
                {form.image_path ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="rounded-full text-red-600 hover:bg-red-50 hover:text-red-700"
                    disabled={saving}
                    onClick={handleRemoveImage}
                  >
                    <X className="size-4" />
                    Remover imagem
                  </Button>
                ) : null}
              </div>
            </div>
            <div>
              <Label htmlFor="category-order">Ordem</Label>
                <Input
                  id="category-order"
                  type="number"
                  min={1}
                  max={Math.max(1, data.length)}
                value={form.sort_order}
                onChange={(event) =>
                  setForm((prev) => ({
                    ...prev,
                    sort_order: Number(event.target.value) || prev.sort_order,
                  }))
                }
                className="mt-2 w-24"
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
              disabled={saving || isImageUploading}
            >
              {saving ? "Salvando..." : editingId ? "Salvar" : "Cadastrar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showUrlDialog} onOpenChange={setShowUrlDialog}>
        <DialogContent className="max-h-[90vh] overflow-y-auto rounded-[24px] border-[#E9E1F1] bg-white p-6">
          <DialogHeader>
            <DialogTitle className="text-xl font-semibold text-[#1D1921]">
              Adicionar por URL
            </DialogTitle>
            <DialogDescription className="text-sm text-[#6D7280]">
              Informe a URL da imagem da categoria.
            </DialogDescription>
          </DialogHeader>
          <div className="mt-4">
            <Label htmlFor="category-image-url">URL da imagem</Label>
            <Input
              id="category-image-url"
              type="url"
              placeholder="https://..."
              value={urlDraft}
              onChange={(event) => setUrlDraft(event.target.value)}
              className="mt-2"
            />
          </div>
          <DialogFooter className="mt-6 gap-2">
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              onClick={() => {
                setShowUrlDialog(false);
                setUrlDraft("");
              }}
            >
              Cancelar
            </Button>
            <Button
              type="button"
              className="rounded-full"
              disabled={!urlDraft.trim()}
              onClick={handleAddUrl}
            >
              Adicionar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
