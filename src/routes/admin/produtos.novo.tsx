import { useMemo, useState } from "react";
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
  createProduct,
  fileToDataUrl,
  getAdminCategories,
  isProductSlugTaken,
} from "@/lib/catalog-db";

export const Route = createFileRoute("/admin/produtos/novo")({
  ssr: false,
  loader: async () => ({
    categories: await getAdminCategories(),
  }),
  head: () => ({
    meta: [
      { title: "Novo produto — Flor Leve Admin" },
      { name: "description", content: "Adicionar um novo produto à Flor Leve." },
    ],
  }),
  component: NewProductPage,
});

function NewProductPage() {
  const navigate = useNavigate();
  const { categories } = Route.useLoaderData();
  const [saving, setSaving] = useState(false);
  const [productImages, setProductImages] = useState<File[]>([]);
  const [descriptionImages, setDescriptionImages] = useState<string[]>([]);
  const [form, setForm] = useState({
    name: "",
    sku: "",
    categoryId: categories[0]?.id ?? "",
    price: "129.90",
    compareAtPrice: "",
    rating: "5.0",
    reviews: "",
    soldCount: "",
    stock: "25",
    lowStockThreshold: "8",
    status: "active",
    slug: "",
    shortDescription: "",
    description: "",
    installments: "",
    checkoutUrl: "",
    isFeatured: false,
    isOffer: false,
    isNew: false,
    isBestSeller: false,
    isAvailable: true,
  });

  const slugValue = useMemo(() => {
    return (
      form.name
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9\s-]/g, "")
        .trim()
        .replace(/\s+/g, "-") || "novo-produto"
    );
  }, [form.name]);

  const addDescriptionImages = (files: FileList | null) => {
    const selected = Array.from(files ?? []).slice(0, 4 - descriptionImages.length);
    if (!selected.length) return;
    void Promise.all(selected.map(fileToDataUrl)).then((urls) => {
      setDescriptionImages((prev) => [...prev, ...urls].slice(0, 4));
    });
  };

  const removeDescriptionImage = (index: number) => {
    setDescriptionImages((prev) => prev.filter((_, i) => i !== index));
  };

  const addProductImages = (files: FileList | null) => {
    const selected = Array.from(files ?? []).slice(0, 5 - productImages.length);
    if (!selected.length) return;
    setProductImages((prev) => [...prev, ...selected].slice(0, 5));
  };

  const removeProductImage = (index: number) => {
    setProductImages((prev) => prev.filter((_, i) => i !== index));
  };

  const goBackToList = () => {
    void navigate({ to: "/admin/produtos" });
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      toast.error("Nome do produto é obrigatório.");
      return;
    }

    if (!form.sku.trim()) {
      toast.error("SKU é obrigatório.");
      return;
    }

    if (!form.categoryId) {
      toast.error("Crie pelo menos uma categoria antes de cadastrar um produto.");
      return;
    }

    const priceValue = Number(form.price);
    if (!priceValue || Number.isNaN(priceValue) || priceValue <= 0) {
      toast.error("Preço deve ser maior que zero.");
      return;
    }

    setSaving(true);

    try {
      let finalSlug = form.slug.trim() || slugValue;
      if (await isProductSlugTaken(finalSlug)) {
        let counter = 1;
        let candidate = `${finalSlug}-${counter}`;
        while (await isProductSlugTaken(candidate)) {
          counter++;
          candidate = `${finalSlug}-${counter}`;
        }
        finalSlug = candidate;
      }

      const rawDescription =
        form.description.trim() || form.shortDescription.trim() || form.name.trim();
      const description = await sanitizeRichText(rawDescription);

      const savedProduct = await createProduct({
        name: form.name.trim(),
        slug: finalSlug,
        sku: form.sku.trim(),
        category_id: form.categoryId,
        price: priceValue,
        compare_at_price: form.compareAtPrice ? Number(form.compareAtPrice) : null,
        stock: Number(form.stock || 0),
        low_stock_threshold: Number(form.lowStockThreshold || 0),
        track_inventory: true,
        allow_backorder: false,
        status: form.status,
        short_description: form.shortDescription.trim() || form.name.trim(),
        description,
        description_images: descriptionImages.slice(0, 4),
        is_featured: form.isFeatured,
        is_offer: form.isOffer,
        is_new: form.isNew,
        is_best_seller: form.isBestSeller,
        checkout_url: form.checkoutUrl.trim() || null,
        is_available: form.isAvailable,
        installments: form.installments ? Number(form.installments) : null,
        rating: form.rating ? Number(form.rating) : 5,
        reviews: form.reviews ? Number(form.reviews) : 0,
        sold_count: form.soldCount ? Number(form.soldCount) : null,
        seo_title: form.name.trim(),
        seo_description: form.shortDescription.trim() || form.name.trim(),
      });

      const imageUrls = (
        await Promise.all(productImages.map((file) => fileToDataUrl(file)))
      ).filter(Boolean);

      for (const [index, imageUrl] of imageUrls.entries()) {
        await addProductImage(savedProduct.id, imageUrl, index === 0, index);
      }

      toast.success("Produto cadastrado com sucesso.");
      goBackToList();
    } catch (error) {
      console.error("Erro ao cadastrar produto:", error);
      const errorMessage = error instanceof Error ? error.message : String(error);
      const normalizedMessage = errorMessage.toLowerCase();
      if (normalizedMessage.includes("duplicate") || normalizedMessage.includes("unique")) {
        toast.error("Já existe um produto com este slug. Tente um nome diferente.");
      } else if (
        normalizedMessage.includes("row-level security") ||
        normalizedMessage.includes("permission denied")
      ) {
        toast.error("Você precisa estar logado como administrador para cadastrar produtos.");
      } else {
        toast.error(`Não foi possível salvar o produto: ${errorMessage}`);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout>
      <PageHeader title="Adicionar produto" description="Crie um novo produto para a Flor Leve." />

      <div className="grid gap-6 xl:grid-cols-[1.7fr_0.9fr]">
        <div className="space-y-6">
          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <h2 className="text-lg font-semibold text-[#1D1921]">Informações</h2>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <div className="md:col-span-2">
                <Label htmlFor="name">Nome do produto *</Label>
                <Input
                  id="name"
                  value={form.name}
                  onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))}
                  placeholder="Ex: Escova Secadora 5 em 1"
                  className="mt-2"
                />
              </div>
              <div>
                <Label htmlFor="slug">Slug</Label>
                <Input
                  id="slug"
                  value={form.slug || slugValue}
                  onChange={(e) => setForm((prev) => ({ ...prev, slug: e.target.value }))}
                  className="mt-2"
                />
              </div>
              <div>
                <Label htmlFor="sku">SKU *</Label>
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
                  value={form.categoryId}
                  onChange={(e) => setForm((prev) => ({ ...prev, categoryId: e.target.value }))}
                  className="mt-2 h-11 w-full rounded-xl border border-[#E9E1F1] bg-white px-3 text-sm text-[#1D1921] outline-none focus:border-[#C5B0FD]"
                >
                  {categories.length === 0 ? (
                    <option value="">Nenhuma categoria cadastrada</option>
                  ) : (
                    categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))
                  )}
                </select>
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
            </div>
          </div>

          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <h2 className="text-lg font-semibold text-[#1D1921]">Fotos do produto</h2>
            <div className="mt-5 rounded-2xl border border-dashed border-[#D1C2E6] bg-[#FAF8FC] p-6 text-center">
              <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-[#F3E8FF] text-[#6D28D9]">
                <ImagePlus className="size-5" />
              </div>
              <p className="mt-4 text-sm text-[#4B4656]">
                Envie até 5 fotos do produto ({productImages.length}/5)
              </p>
              <input
                type="file"
                accept="image/*"
                multiple
                disabled={productImages.length >= 5}
                onChange={(event) => addProductImages(event.target.files)}
                className="mt-4 block w-full rounded-xl border border-[#E9E1F1] bg-white px-3 py-2 text-sm text-[#1D1921] file:mr-3 file:rounded-full file:border-0 file:bg-[#F3E8FF] file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-[#6D28D9] disabled:cursor-not-allowed disabled:opacity-50"
              />
              <p className="mt-1 text-xs text-[#6D7280]">
                A primeira foto será a imagem principal da vitrine. As demais aparecem na galeria da
                página do produto.
              </p>
              {productImages.length ? (
                <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {productImages.map((file, index) => (
                    <div
                      key={`${file.name}-${index}`}
                      className="group relative overflow-hidden rounded-xl border border-[#E9E1F1]"
                    >
                      <img
                        src={URL.createObjectURL(file)}
                        alt={`Foto do produto ${index + 1}`}
                        className="aspect-square w-full object-cover"
                      />
                      {index === 0 ? (
                        <span className="absolute left-1 top-1 rounded-full bg-[#6D28D9] px-2 py-0.5 text-[10px] font-semibold text-white">
                          Principal
                        </span>
                      ) : null}
                      <button
                        type="button"
                        onClick={() => removeProductImage(index)}
                        aria-label={`Remover foto ${index + 1}`}
                        className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-black/60 text-white transition-colors hover:bg-black/80"
                      >
                        <X className="size-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          </div>

          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <h2 className="text-lg font-semibold text-[#1D1921]">Preço e detalhes</h2>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <div>
                <Label htmlFor="price">Preço de venda *</Label>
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
                <Label htmlFor="compareAtPrice">Preço anterior</Label>
                <Input
                  id="compareAtPrice"
                  type="number"
                  step="0.01"
                  value={form.compareAtPrice}
                  onChange={(e) => setForm((prev) => ({ ...prev, compareAtPrice: e.target.value }))}
                  className="mt-2"
                />
              </div>
              <div>
                <Label htmlFor="installments">Parcelas</Label>
                <Input
                  id="installments"
                  type="number"
                  min="1"
                  value={form.installments}
                  onChange={(e) => setForm((prev) => ({ ...prev, installments: e.target.value }))}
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
                <Label htmlFor="soldCount">Quantidade vendida</Label>
                <Input
                  id="soldCount"
                  type="number"
                  min="0"
                  value={form.soldCount}
                  onChange={(e) => setForm((prev) => ({ ...prev, soldCount: e.target.value }))}
                  className="mt-2"
                />
                <p className="mt-1 text-xs text-[#6D7280]">
                  Aparece como “X vendidos” na página do produto.
                </p>
              </div>
              <div>
                <Label htmlFor="seo-title">Título SEO</Label>
                <Input
                  id="seo-title"
                  value={form.name || "Flor Leve"}
                  readOnly
                  className="mt-2 bg-[#FAF8FC]"
                />
              </div>
              <div className="md:col-span-2">
                <Label htmlFor="checkoutUrl">Link de checkout (Kaiross)</Label>
                <Input
                  id="checkoutUrl"
                  type="url"
                  value={form.checkoutUrl}
                  onChange={(e) => setForm((prev) => ({ ...prev, checkoutUrl: e.target.value }))}
                  placeholder="https://sualoja.kaiross.com.br/checkout/..."
                  className="mt-2"
                />
                <p className="mt-1 text-xs text-[#6D7280]">
                  Cole o link de pagamento gerado na plataforma Kaiross. O botão “Comprar” levará o
                  cliente direto a esse link.
                </p>
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <h2 className="text-lg font-semibold text-[#1D1921]">Descrição</h2>
            <div className="mt-5 space-y-4">
              <div>
                <Label htmlFor="shortDescription">Descrição curta</Label>
                <textarea
                  id="shortDescription"
                  value={form.shortDescription}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, shortDescription: e.target.value }))
                  }
                  rows={3}
                  className="mt-2 w-full rounded-xl border border-[#E9E1F1] bg-white px-3 py-2 text-sm text-[#1D1921] outline-none focus:border-[#C5B0FD]"
                  placeholder="Resumo do produto para a vitrine"
                />
              </div>

              <div>
                <Label>Descrição completa</Label>
                <DescriptionEditor
                  value={form.description}
                  onChange={(html) => setForm((prev) => ({ ...prev, description: html }))}
                />
                <p className="mt-1 text-xs text-[#6D7280]">
                  Editor visual com formatação, imagens, GIFs e modo HTML. O conteúdo é salvo com
                  formatação completa na página do produto.
                </p>
              </div>

              <div>
                <Label htmlFor="descriptionImages">
                  Imagens da descrição ({descriptionImages.length}/4)
                </Label>
                <input
                  id="descriptionImages"
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={descriptionImages.length >= 4}
                  onChange={(event) => addDescriptionImages(event.target.files)}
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
            </div>
          </div>
        </div>

        <div className="space-y-6">
          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <h2 className="text-lg font-semibold text-[#1D1921]">Estoque</h2>
            <div className="mt-5 space-y-4">
              <div>
                <Label htmlFor="stock">Quantidade</Label>
                <Input
                  id="stock"
                  type="number"
                  value={form.stock}
                  onChange={(e) => setForm((prev) => ({ ...prev, stock: e.target.value }))}
                  className="mt-2"
                />
              </div>
              <div>
                <Label htmlFor="lowStockThreshold">Estoque mínimo</Label>
                <Input
                  id="lowStockThreshold"
                  type="number"
                  value={form.lowStockThreshold}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, lowStockThreshold: e.target.value }))
                  }
                  className="mt-2"
                />
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <h2 className="text-lg font-semibold text-[#1D1921]">Resumo e organização</h2>
            <div className="mt-4 space-y-3 text-sm text-[#4B4656]">
              <p>
                <span className="font-medium text-[#1D1921]">Categoria:</span>{" "}
                {categories.find((category) => category.id === form.categoryId)?.name ?? "—"}
              </p>
              <p>
                <span className="font-medium text-[#1D1921]">Status:</span> {form.status}
              </p>
              <p>
                <span className="font-medium text-[#1D1921]">Preço:</span> R${" "}
                {Number(form.price || 0).toFixed(2)}
              </p>
            </div>

            <div className="mt-5 space-y-3 text-sm text-[#4B4656]">
              {[
                {
                  label: "Produto em alta (página inicial)",
                  value: form.isFeatured,
                  setter: (value: boolean) => setForm((prev) => ({ ...prev, isFeatured: value })),
                },
                {
                  label: "Oferta",
                  value: form.isOffer,
                  setter: (value: boolean) => setForm((prev) => ({ ...prev, isOffer: value })),
                },
                {
                  label: "Novidade",
                  value: form.isNew,
                  setter: (value: boolean) => setForm((prev) => ({ ...prev, isNew: value })),
                },
                {
                  label: "Mais vendido",
                  value: form.isBestSeller,
                  setter: (value: boolean) => setForm((prev) => ({ ...prev, isBestSeller: value })),
                },
                {
                  label: "Disponível para compra",
                  value: form.isAvailable,
                  setter: (value: boolean) => setForm((prev) => ({ ...prev, isAvailable: value })),
                },
              ].map((item) => (
                <label key={item.label} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={item.value}
                    onChange={(e) => item.setter(e.target.checked)}
                  />
                  {item.label}
                </label>
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-end gap-3 border-t border-[#E9E1F1] pt-6">
        <Button variant="outline" className="rounded-full" onClick={goBackToList}>
          Cancelar
        </Button>
        <Button className="rounded-full" onClick={() => void handleSave()} disabled={saving}>
          <Save className="size-4" />
          {saving ? "Salvando..." : "Salvar produto"}
        </Button>
      </div>
    </AdminLayout>
  );
}
