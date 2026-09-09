import { prepareBannerImages } from '@florleve/shared/lib/banner-images';
import { useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowDown, ArrowUp, ImagePlus, Link2, Pencil, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, EmptyState, PageHeader, StatusBadge } from "@/components/admin/AdminLayout";
import { Button } from "@florleve/shared/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@florleve/shared/components/ui/dialog";
import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";
import {
  createBanner,
  deleteBanner,
  getAdminBanners,
  reorderBanner,
  updateBanner,
} from "@florleve/shared/lib/banners-db";
import { fileToDataUrl, resolveProductImageUrl } from "@florleve/shared/lib/catalog-db";
import { getErrorMessage, logUnknownError } from "@florleve/shared/lib/utils";

export const Route = createFileRoute("/admin/banners")({
  ssr: false,
  loader: async () => getAdminBanners(),
  head: () => ({
    meta: [
      { title: "Banners — Flor Leve Admin" },
      { name: "description", content: "Gerencie os banners da loja." },
    ],
  }),
  component: BannersPage,
});

const emptyForm = {
  name: "",
  title: "",
  link: "",
  image: "",
  mobileImage: "",
  active: true,
};

function BannersPage() {
  const initial = Route.useLoaderData();
  const [rows, setRows] = useState(initial);
  const [isOpen, setIsOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [imageProcessing, setImageProcessing] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [showUrlDialog, setShowUrlDialog] = useState(false);
  const [urlDraft, setUrlDraft] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const refresh = async () => {
    const next = await getAdminBanners();
    setRows(next);
  };

  const openCreate = () => {
    setEditingId(null);
    setForm(emptyForm);
    setIsOpen(true);
  };

  const openEdit = (banner: (typeof rows)[number]) => {
    setEditingId(banner.id);
    setForm({
      name: banner.name,
      title: banner.title,
      link: banner.link,
      image: banner.image,
      mobileImage: banner.mobileImage,
      active: banner.active,
    });
    setIsOpen(true);
  };

  const handleImageFile = async (file: File) => {
    setImageProcessing(true);
    try {
      const dataUrl = await fileToDataUrl(file);
      setForm((prev) => ({ ...prev, image: dataUrl }));
    } catch (error) {
      logUnknownError("banner-image-file", error);
      toast.error("Não foi possível carregar a imagem.");
    } finally {
      setImageProcessing(false);
    }
  };

  const handleAddUrl = () => {
    const url = urlDraft.trim();
    if (!/^https?:\/\/\S+$/i.test(url)) {
      toast.error("URL inválida. Use um link http(s) válido.");
      return;
    }
    setForm((prev) => ({ ...prev, image: url }));
    setUrlDraft("");
    setShowUrlDialog(false);
  };

  const handleSave = async () => {
    if (imageProcessing) {
      toast.error("Aguarde o processamento da imagem antes de salvar.");
      return;
    }

    if (!form.name.trim()) {
      toast.error("Informe um nome interno para o banner.");
      return;
    }
    if (!form.image.trim()) {
      toast.error("Adicione uma imagem para o banner.");
      return;
    }
    setSaving(true);
    try {
      const images = await prepareBannerImages(form.image.trim(), form.mobileImage.trim(), editingId ?? undefined);
      setForm(prev => ({ ...prev, ...images }));
      const payload = {
        name: form.name.trim(),
        title: form.title.trim(),
        link: form.link.trim(),
        image: images.image,
        mobileImage: images.mobileImage,
        active: form.active,
      };
      if (editingId) {
        await updateBanner(editingId, payload);
        toast.success("Banner atualizado com sucesso.");
      } else {
        await createBanner(payload);
        toast.success("Banner criado com sucesso.");
      }
      await refresh();
      setIsOpen(false);
    } catch (error) {
      logUnknownError("banner-save", error);
      toast.error(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (bannerId: string) => {
    try {
      await deleteBanner(bannerId);
      await refresh();
      toast.success("Banner removido.");
    } catch (error) {
      logUnknownError("banner-delete", error);
      toast.error(getErrorMessage(error));
    }
  };

  const reorder = async (bannerId: string, index: number) => {
    try {
      await reorderBanner(bannerId, index);
      await refresh();
    } catch (error) {
      logUnknownError("banner-reorder", error);
      toast.error(getErrorMessage(error));
    }
  };

  const resetModal = () => {
    setEditingId(null);
    setForm(emptyForm);
    setUrlDraft("");
    setShowUrlDialog(false);
  };

  return (
    <AdminLayout>
      <PageHeader
        title="Banners"
        description="Imagens exibidas na loja, com posição e link."
        action={
          <Button
            type="button"
            onClick={openCreate}
            className="rounded-full bg-[#6D28D9] hover:bg-[#5B21B6]"
          >
            <Plus className="size-4" />
            Novo banner
          </Button>
        }
      />

      <div className="rounded-xl border border-[#ECE7F2] bg-white p-5">
        {rows.length ? (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-[#F9F6FB] text-[#5D5868]">
                <tr>
                  {["Banner", "Imagem", "Título", "Link", "Ordem", "Status", "Ações"].map((h) => (
                    <th key={h} className="px-4 py-3 font-medium">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((banner, index) => (
                  <tr key={banner.id} className="border-t border-[#F0EAF7] hover:bg-[#FAF8FC]">
                    <td className="px-4 py-3 font-medium text-[#1D1921]">{banner.name}</td>
                    <td className="px-4 py-3">
                      <img
                        src={resolveProductImageUrl(banner.image) || "/banner-01-home.png"}
                        alt=""
                        className="h-14 w-28 rounded-lg border border-[#F0EAF7] object-cover"
                      />
                    </td>
                    <td className="px-4 py-3 text-[#4B4656]">{banner.title || "—"}</td>
                    <td className="max-w-[220px] truncate px-4 py-3 text-[#4B4656]">
                      {banner.link || "—"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5">
                        <div className="flex flex-col">
                          <button
                            type="button"
                            disabled={index <= 0}
                            onClick={() => void reorder(banner.id, index - 1)}
                            className="grid size-5 place-items-center rounded text-[#7D728A] hover:bg-[#F3E8FF] hover:text-[#6D28D9] disabled:opacity-30"
                          >
                            <ArrowUp className="size-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={index >= rows.length - 1}
                            onClick={() => void reorder(banner.id, index + 1)}
                            className="grid size-5 place-items-center rounded text-[#7D728A] hover:bg-[#F3E8FF] hover:text-[#6D28D9] disabled:opacity-30"
                          >
                            <ArrowDown className="size-3.5" />
                          </button>
                        </div>
                        <span className="w-6 text-center text-[#4B4656]">{index + 1}</span>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={banner.active ? "Ativo" : "Inativo"} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => openEdit(banner)}
                          className="rounded-lg border border-[#E9E1F1] p-2 text-[#4B4656] hover:bg-[#F7F3FB]"
                        >
                          <Pencil className="size-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void remove(banner.id)}
                          className="rounded-lg border border-[#E9E1F1] p-2 text-[#4B4656] hover:bg-[#F7F3FB] hover:text-red-600"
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
        ) : (
          <EmptyState
            icon={ImagePlus}
            title="Nenhum banner ainda."
            description="Crie banners para exibir imagens na loja, por exemplo na primeira dobra da home."
            action={
              <Button
                type="button"
                onClick={openCreate}
                className="rounded-full bg-[#6D28D9] hover:bg-[#5B21B6]"
              >
                <Plus className="size-4" />
                Novo banner
              </Button>
            }
          />
        )}
      </div>

      <Dialog
        open={isOpen}
        onOpenChange={(open) => {
          setIsOpen(open);
          if (!open) resetModal();
        }}
      >
        <DialogContent className="max-w-xl rounded-2xl border-[#E9E1F1] bg-white p-6">
          <DialogTitle className="text-lg font-semibold text-[#1D1921]">
            {editingId ? "Editar banner" : "Novo banner"}
          </DialogTitle>
          <DialogDescription className="mt-1 text-sm text-[#6D7280]">
            Preencha os dados do banner. A ordem define a posição na loja.
          </DialogDescription>

          <div className="mt-5 space-y-4">
            <div>
              <Label htmlFor="banner-name">Nome interno</Label>
              <Input
                id="banner-name"
                value={form.name}
                onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                className="mt-2"
                placeholder="Ex.: Banner principal"
              />
            </div>

            <div>
              <Label>Imagem</Label>
              <div className="mt-2 flex items-start gap-3">
                {form.image ? (
                  <img
                    src={resolveProductImageUrl(form.image)}
                    alt=""
                    className="h-24 w-40 rounded-lg border border-[#F0EAF7] object-cover"
                  />
                ) : (
                  <div className="grid h-24 w-40 place-items-center rounded-lg border border-dashed border-[#E3DCEB] bg-[#FAF8FC] text-[#C4B8D6]">
                    <ImagePlus className="size-6" />
                  </div>
                )}
                <div className="flex-1 space-y-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleImageFile(file);
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full rounded-full"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    Escolher imagem
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full rounded-full"
                    onClick={() => setShowUrlDialog(true)}
                  >
                    <Link2 className="size-4" />
                    Adicionar por URL
                  </Button>
                </div>
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Label htmlFor="banner-title">Título exibido</Label>
                <Input
                  id="banner-title"
                  value={form.title}
                  onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                  className="mt-2"
                />
              </div>
              <div>
                <Label htmlFor="banner-link">Link de destino</Label>
                <Input
                  id="banner-link"
                  value={form.link}
                  onChange={(e) => setForm((prev) => ({ ...prev, link: e.target.value }))}
                  className="mt-2"
                  placeholder="https://..."
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm text-[#4B4656]">
              <input
                type="checkbox"
                checked={form.active}
                onChange={(e) => setForm((prev) => ({ ...prev, active: e.target.checked }))}
              />
              Banner ativo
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
              disabled={saving || imageProcessing}
            >
              {saving ? "Salvando..." : editingId ? "Salvar" : "Criar"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={showUrlDialog} onOpenChange={setShowUrlDialog}>
        <DialogContent className="max-w-md rounded-2xl border-[#E9E1F1] bg-white p-6">
          <DialogTitle className="text-lg font-semibold text-[#1D1921]">
            Adicionar imagem por URL
          </DialogTitle>
          <DialogDescription className="mt-1 text-sm text-[#6D7280]">
            Cole o endereço da imagem (https://).
          </DialogDescription>
          <Input
            value={urlDraft}
            onChange={(e) => setUrlDraft(e.target.value)}
            className="mt-4"
            placeholder="https://..."
          />
          <div className="mt-6 flex justify-end gap-3">
            <Button
              type="button"
              variant="outline"
              className="rounded-full"
              onClick={() => setShowUrlDialog(false)}
            >
              Cancelar
            </Button>
            <Button type="button" className="rounded-full" onClick={handleAddUrl}>
              Adicionar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
