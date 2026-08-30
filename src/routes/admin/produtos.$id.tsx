import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ImagePlus, Save, X } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, PageHeader } from "@/components/admin/AdminLayout";
import { DescriptionEditor } from "@/components/DescriptionEditor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sanitizeRichText } from "@/lib/rich-text";
import {
  addProductImage,
  fileToDataUrl,
  getAdminCategories,
  getAdminProductById,
  updateProduct,
  updateProductImage,
} from "@/lib/catalog-db";

export const Route = createFileRoute("/admin/produtos/$id")({
  ssr: false,
  loader: async ({ params }) => {
    const [product, categories] = await Promise.all([
      getAdminProductById(params.id),
      getAdminCategories(),
    ]);
    return { product, categories };
  },
  head: () => ({
    meta: [
      { title: "Editar produto — Flor Leve Admin" },
      { name: "description", content: "Editar produto da Flor Leve." },
    ],
  }),
  component: EditProductPage,
});

function EditProductPage() {
  const navigate = useNavigate();
  const { product, categories } = Route.useLoaderData();
  const [saving, setSaving] = useState(false);
  const primaryImage =
    product?.product_images?.find((img) => img.is_primary) ?? product?.product_images?.[0] ?? null;
  const [mainImageFile, setMainImageFile] = useState<File | null>(null);
  const [mainImageSrc, setMainImageSrc] = useState<string | null>(
    primaryImage?.storage_path ?? null,
  );
  const [form, setForm] = useState({
    name: product?.name ?? "",
    sku: product?.sku ?? "",
    price: String(product?.price ?? 0),
    rating: String(product?.rating ?? 5),
    reviews: String(product?.reviews ?? 0),
    sold_count: String(product?.sold_count ?? ""),
    stock: String(product?.stock ?? 0),
    low_stock_threshold: String(product?.low_stock_threshold ?? 0),
    category_id: product?.category_id ?? categories[0]?.id ?? "",
    status: product?.status ?? "active",
    short_description: product?.short_description ?? "",
    description: product?.description ?? "",
    checkout_url: product?.checkout_url ?? "",
    is_available: product?.is_available ?? true,
    is_featured: product?.is_featured ?? false,
  });
  const [descriptionImages, setDescriptionImages] = useState<string[]>(() =>
    Array.isArray(product?.description_images)
      ? (product.description_images as unknown[]).filter(
          (item): item is string => typeof item === "string",
        )
      : [],
  );

  if (!product) {
    return (
      <AdminLayout>
        <PageHeader
          title="Produto não encontrado"
          description="O produto solicitado não foi localizado."
        />
      </AdminLayout>
    );
  }

  const addDescriptionImages = async (files: FileList | null) => {
    const selected = Array.from(files ?? []).slice(0, 4 - descriptionImages.length);
    if (!selected.length) return;
    const urls = await Promise.all(selected.map(fileToDataUrl));
    setDescriptionImages((prev) => [...prev, ...urls].slice(0, 4));
  };

  const removeDescriptionImage = (index: number) => {
    setDescriptionImages((prev) => prev.filter((_, i) => i !== index));
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      toast.error("Nome do produto é obrigatório.");
      return;
    }

    if (!form.category_id) {
      toast.error("Selecione uma categoria.");
      return;
    }

    setSaving(true);
    try {
      const rawDescription =
        form.description.trim() || form.short_description.trim() || form.name.trim();
      const description = await sanitizeRichText(rawDescription);

      await updateProduct(product.id, {
        name: form.name.trim(),
        sku: form.sku.trim(),
        price: Number(form.price || 0),
        rating: form.rating ? Number(form.rating) : 5,
        reviews: form.reviews ? Number(form.reviews) : 0,
        sold_count: form.sold_count ? Number(form.sold_count) : null,
        stock: Number(form.stock || 0),
        low_stock_threshold: Number(form.low_stock_threshold || 0),
        category_id: form.category_id,
        status: form.status,
        short_description: form.short_description.trim() || form.name.trim(),
        description,
        description_images: descriptionImages.slice(0, 4),
        checkout_url: form.checkout_url.trim() || null,
        is_available: form.is_available,
        is_featured: form.is_featured,
      });

      if (mainImageFile) {
        const imageUrl = await fileToDataUrl(mainImageFile);
        if (primaryImage?.id) {
          await updateProductImage(primaryImage.id, imageUrl);
        } else {
          await addProductImage(product.id, imageUrl, true, 0);
        }
      }

      toast.success("Produto atualizado com sucesso.");
      void navigate({ to: "/admin/produtos" });
    } catch (error) {
      console.error("Erro ao atualizar produto:", error);
      toast.error("Não foi possível atualizar o produto.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout>
      <PageHeader title="Editar produto" description="Atualize as informações deste produto." />

      <div className="rounded-3xl border border-[#E9E1F1] bg-white p-6">
        <div className="mb-6 grid gap-4 md:grid-cols-[12rem_1fr]">
          <div className="overflow-hidden rounded-2xl border border-[#E9E1F1]">
            <img
              src={mainImageSrc ?? "/banner-01-home.png"}
              alt="Imagem principal do produto"
              className="aspect-square h-full w-full object-cover"
            />
          </div>
          <div className="self-center">
            <Label htmlFor="mainImage">Imagem principal</Label>
            <p className="mt-1 text-xs text-[#6D7280]">
              Envie uma foto para aparecer na vitrine e na página do produto.
            </p>
            <input
              id="mainImage"
              type="file"
              accept="image/*"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                setMainImageFile(file);
                if (file) {
                  setMainImageSrc(URL.createObjectURL(file));
                }
              }}
              className="mt-3 block w-full rounded-xl border border-[#E9E1F1] bg-white px-3 py-2 text-sm text-[#1D1921] file:mr-3 file:rounded-full file:border-0 file:bg-[#F3E8FF] file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-[#6D28D9]"
            />
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2">
            <Label htmlFor="name">Nome</Label>
            <Input
              id="name"
              value={form.name}
              onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
              className="mt-2"
            />
          </div>
          <div>
            <Label htmlFor="sku">SKU</Label>
            <Input
              id="sku"
              value={form.sku}
              onChange={(e) => setForm((prev) => ({ ...prev, sku: e.target.value }))}
              className="mt-2"
            />
          </div>
          <div>
            <Label htmlFor="category">Categoria</Label>
            <select
              id="category"
              value={form.category_id}
              onChange={(e) => setForm((prev) => ({ ...prev, category_id: e.target.value }))}
              className="mt-2 h-11 w-full rounded-xl border border-[#E9E1F1] bg-white px-3 text-sm text-[#1D1921] outline-none focus:border-[#C5B0FD]"
            >
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="price">Preço</Label>
            <Input
              id="price"
              type="number"
              step="0.01"
              value={form.price}
              onChange={(e) => setForm((prev) => ({ ...prev, price: e.target.value }))}
              className="mt-2"
            />
          </div>
          <div>
            <Label htmlFor="rating">Avaliação (0 a 5)</Label>
            <Input
              id="rating"
              type="number"
              step="0.1"
              min="0"
              max="5"
              value={form.rating}
              onChange={(e) => setForm((prev) => ({ ...prev, rating: e.target.value }))}
              className="mt-2"
            />
          </div>
          <div>
            <Label htmlFor="reviews">Quantidade de avaliações</Label>
            <Input
              id="reviews"
              type="number"
              min="0"
              value={form.reviews}
              onChange={(e) => setForm((prev) => ({ ...prev, reviews: e.target.value }))}
              className="mt-2"
            />
          </div>
          <div>
            <Label htmlFor="sold-count">Quantidade vendida</Label>
            <Input
              id="sold-count"
              type="number"
              min="0"
              value={form.sold_count}
              onChange={(e) => setForm((prev) => ({ ...prev, sold_count: e.target.value }))}
              className="mt-2"
            />
          </div>
          <div>
            <Label htmlFor="stock">Estoque</Label>
            <Input
              id="stock"
              type="number"
              value={form.stock}
              onChange={(e) => setForm((prev) => ({ ...prev, stock: e.target.value }))}
              className="mt-2"
            />
          </div>
          <div>
            <Label htmlFor="low-stock">Alerta de estoque</Label>
            <Input
              id="low-stock"
              type="number"
              value={form.low_stock_threshold}
              onChange={(e) =>
                setForm((prev) => ({ ...prev, low_stock_threshold: e.target.value }))
              }
              className="mt-2"
            />
          </div>
          <div>
            <Label htmlFor="status">Status</Label>
            <select
              id="status"
              value={form.status}
              onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value }))}
              className="mt-2 h-11 w-full rounded-xl border border-[#E9E1F1] bg-white px-3 text-sm text-[#1D1921] outline-none focus:border-[#C5B0FD]"
            >
              <option value="active">Ativo</option>
              <option value="draft">Rascunho</option>
              <option value="inactive">Inativo</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <Label htmlFor="short-description">Descrição curta</Label>
            <Input
              id="short-description"
              value={form.short_description}
              onChange={(e) => setForm((prev) => ({ ...prev, short_description: e.target.value }))}
              className="mt-2"
            />
          </div>
          <div className="md:col-span-2">
            <Label>Descrição</Label>
            <DescriptionEditor
              value={form.description}
              onChange={(html) => setForm((prev) => ({ ...prev, description: html }))}
            />
          </div>
          <div className="md:col-span-2">
            <Label htmlFor="descriptionImages">
              Imagens da descrição ({descriptionImages.length}/4)
            </Label>
            <input
              id="descriptionImages"
              type="file"
              accept="image/*"
              multiple
              disabled={descriptionImages.length >= 4}
              onChange={(event) => void addDescriptionImages(event.target.files)}
              className="mt-2 block w-full rounded-xl border border-[#E9E1F1] bg-white px-3 py-2 text-sm text-[#1D1921] file:mr-3 file:rounded-full file:border-0 file:bg-[#F3E8FF] file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-[#6D28D9] disabled:cursor-not-allowed disabled:opacity-50"
            />
            <p className="mt-1 text-xs text-[#6D7280]">
              Essas imagens aparecem dentro da descrição do produto. Máximo de 4.
            </p>
            {descriptionImages.length ? (
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {descriptionImages.map((image, index) => (
                  <div
                    key={image}
                    className="group relative overflow-hidden rounded-xl border border-[#E9E1F1]"
                  >
                    <img
                      src={image}
                      alt={`Imagem da descrição ${index + 1}`}
                      className="aspect-square w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => removeDescriptionImage(index)}
                      aria-label={`Remover imagem ${index + 1}`}
                      className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80"
                    >
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
          <div className="md:col-span-2">
            <Label htmlFor="checkoutUrl">Link de checkout (Kaiross)</Label>
            <Input
              id="checkoutUrl"
              type="url"
              value={form.checkout_url}
              onChange={(e) => setForm((prev) => ({ ...prev, checkout_url: e.target.value }))}
              placeholder="https://sualoja.kaiross.com.br/checkout/..."
              className="mt-2"
            />
            <p className="mt-1 text-xs text-[#6D7280]">
              Cole o link de pagamento gerado na plataforma Kaiross. O botão “Comprar” levará o
              cliente direto a esse link.
            </p>
          </div>
          <div className="md:col-span-2 flex flex-wrap gap-x-8 gap-y-2">
            <label className="flex items-center gap-2 text-sm text-[#1D1921]">
              <input
                type="checkbox"
                checked={form.is_available}
                onChange={(e) => setForm((prev) => ({ ...prev, is_available: e.target.checked }))}
              />
              Disponível para compra
            </label>
            <label className="flex items-center gap-2 text-sm text-[#1D1921]">
              <input
                type="checkbox"
                checked={form.is_featured}
                onChange={(e) => setForm((prev) => ({ ...prev, is_featured: e.target.checked }))}
              />
              Produto em alta (aparece na página inicial)
            </label>
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-3">
          <Button
            variant="outline"
            className="rounded-full"
            onClick={() => void navigate({ to: "/admin/produtos" })}
          >
            Cancelar
          </Button>
          <Button className="rounded-full" onClick={() => void handleSave()} disabled={saving}>
            <Save className="size-4" />
            {saving ? "Salvando..." : "Salvar alterações"}
          </Button>
        </div>
      </div>
    </AdminLayout>
  );
}
