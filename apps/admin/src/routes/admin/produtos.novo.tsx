import { prepareVariantImages } from '@florleve/shared/lib/variant-images';
import { prepareDescriptionImages } from '@florleve/shared/lib/description-images';
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Check, Hourglass, Save, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, PageHeader } from "@/components/admin/AdminLayout";
import MediaGallery, { type MediaItem } from "@/components/admin/MediaGallery";
import VariantsSection from "@/components/admin/VariantsSection";
import { SeoSection } from "@/components/admin/SeoSection";

const DescriptionEditor = lazy(() =>
  import("@florleve/shared/components/DescriptionEditor").then((m) => ({ default: m.DescriptionEditor })),
);

import { Button } from "@florleve/shared/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@florleve/shared/components/ui/dialog";
import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";
import { sanitizeRichText } from "@florleve/shared/lib/rich-text";
import { generateSeoDescription, generateSeoTitle } from "@florleve/shared/lib/seo";
import { getErrorMessage, logUnknownError } from "@florleve/shared/lib/utils";
import {
  clearNewProductDraft,
  loadNewProductDraft,
  saveNewProductDraft,
} from "@/lib/product-draft";
import {
  saveProductVariants,
  validateVariants,
  type VariantSectionData,
} from "@florleve/shared/lib/product-variants-db";
import {
  addProductImage,
  createProduct,
  fileToDataUrl,
  resolveProductImageUrl,
  getAdminCategories,
  getAdminProductImages,
  isProductSlugTaken,
} from "@florleve/shared/lib/catalog-db";

export const Route = createFileRoute("/admin/produtos/novo")({
  ssr: false,
  validateSearch: (search: Record<string, unknown>) => ({
    fresh: typeof search["fresh"] === "string" && search["fresh"] ? search["fresh"] : undefined,
  }),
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
  const { fresh } = Route.useSearch();
  return <NewProductForm key={fresh ?? "start"} />;
}

function NewProductForm() {
  const navigate = useNavigate();
  const { categories } = Route.useLoaderData();
  const [saving, setSaving] = useState(false);
  const initialDraft = useMemo(() => loadNewProductDraft(), []);
  const [draftHydrated, setDraftHydrated] = useState(false);
  const [draftStatus, setDraftStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [discardOpen, setDiscardOpen] = useState(false);
  const hydratedRef = useRef(false);
  const createdProductIdRef = useRef<string | null>(null);

  const [mediaImages, setMediaImages] = useState<MediaItem[]>(
    () => initialDraft?.mediaImages ?? [],
  );
  const [descriptionImages, setDescriptionImages] = useState<string[]>(
    () => initialDraft?.descriptionImages ?? [],
  );
  const [processingDescriptionImages, setProcessingDescriptionImages] = useState(false);
  const [variantsData, setVariantsData] = useState<VariantSectionData>(
    () => initialDraft?.variantsData ?? { enabled: false, options: [], variants: [] },
  );
  const [form, setForm] = useState(() => {
    if (!initialDraft?.form) {
      return {
        name: "",
        sku: "",
        categoryId: categories[0]?.id ?? "",
        price: "129.90",
        compareAtPrice: "",
        supplierCost: "",
        rating: "5.0",
        reviews: "",
        soldCount: "",
        stock: "25",
        lowStockThreshold: "8",
        status: "active",
        slug: "",
        shortDescription: "",
        description: "",
        seoTitle: "",
        seoDescription: "",
        seoTitleTouched: false,
        seoDescriptionTouched: false,
        installments: "",
        isFeatured: false,
        isOffer: false,
        isNew: false,
        isBestSeller: false,
        isAvailable: true,
      };
    }
    const d = initialDraft.form;
    const validCategory = categories.some((c) => c.id === d.categoryId);
    return {
      name: typeof d.name === "string" ? d.name : "",
      sku: typeof d.sku === "string" ? d.sku : "",
      categoryId: d.categoryId && validCategory ? String(d.categoryId) : (categories[0]?.id ?? ""),
      price: typeof d.price === "string" ? d.price : d.price != null ? String(d.price) : "129.90",
      compareAtPrice:
        typeof d.compareAtPrice === "string"
          ? d.compareAtPrice
          : d.compareAtPrice != null
            ? String(d.compareAtPrice)
            : "",
      supplierCost:
        typeof d.supplierCost === "string"
          ? d.supplierCost
          : d.supplierCost != null
            ? String(d.supplierCost)
            : "",
      rating: typeof d.rating === "string" ? d.rating : d.rating != null ? String(d.rating) : "5.0",
      reviews:
        typeof d.reviews === "string" ? d.reviews : d.reviews != null ? String(d.reviews) : "",
      soldCount:
        typeof d.soldCount === "string"
          ? d.soldCount
          : d.soldCount != null
            ? String(d.soldCount)
            : "",
      stock: typeof d.stock === "string" ? d.stock : d.stock != null ? String(d.stock) : "25",
      lowStockThreshold:
        typeof d.lowStockThreshold === "string"
          ? d.lowStockThreshold
          : d.lowStockThreshold != null
            ? String(d.lowStockThreshold)
            : "8",
      status: typeof d.status === "string" ? d.status : "active",
      slug: typeof d.slug === "string" ? d.slug : "",
      shortDescription: typeof d.shortDescription === "string" ? d.shortDescription : "",
      description: typeof d.description === "string" ? d.description : "",
      seoTitle: typeof d.seoTitle === "string" ? d.seoTitle : "",
      seoDescription: typeof d.seoDescription === "string" ? d.seoDescription : "",
      seoTitleTouched: typeof d.seoTitleTouched === "boolean" ? d.seoTitleTouched : false,
      seoDescriptionTouched:
        typeof d.seoDescriptionTouched === "boolean" ? d.seoDescriptionTouched : false,
      installments:
        typeof d.installments === "string"
          ? d.installments
          : d.installments != null
            ? String(d.installments)
            : "",
      isFeatured: typeof d.isFeatured === "boolean" ? d.isFeatured : false,
      isOffer: typeof d.isOffer === "boolean" ? d.isOffer : false,
      isNew: typeof d.isNew === "boolean" ? d.isNew : false,
      isBestSeller: typeof d.isBestSeller === "boolean" ? d.isBestSeller : false,
      isAvailable: typeof d.isAvailable === "boolean" ? d.isAvailable : true,
    };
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

  const galleryUrls = useMemo(
    () =>
      mediaImages
        .filter((item) => !item.loading && !item.url.startsWith("blob:"))
        .map((item) => item.url),
    [mediaImages],
  );

  const addDescriptionImages = async (files: FileList | null) => {
    const selected = Array.from(files ?? []).slice(0, 4 - descriptionImages.length);
    if (!selected.length) return;
    setProcessingDescriptionImages(true);
    try {
      const urls = await Promise.all(selected.map(fileToDataUrl));
      setDescriptionImages((prev) => [...prev, ...urls].slice(0, 4));
    } catch (error) {
      logUnknownError("product-description-images", error);
      toast.error("Não foi possível processar as imagens da descrição.");
    } finally {
      setProcessingDescriptionImages(false);
    }
  };

  const removeDescriptionImage = (index: number) => {
    setDescriptionImages((prev) => prev.filter((_, i) => i !== index));
  };

  useEffect(() => {
    if (!hydratedRef.current) {
      hydratedRef.current = true;
      setDraftHydrated(true);
    }
  }, []);

  useEffect(() => {
    if (!draftHydrated) return;

    setDraftStatus("saving");

    const timeout = setTimeout(() => {
      try {
        saveNewProductDraft({
          form,
          descriptionImages,
          mediaImages,
          variantsData,
        });
        setDraftStatus("saved");
      } catch {
        setDraftStatus("error");
      }
    }, 500);

    return () => clearTimeout(timeout);
  }, [draftHydrated, form, descriptionImages, mediaImages, variantsData]);

  const goBackToList = () => {
    void navigate({ to: "/admin/produtos" });
  };

  const handleDiscardDraft = () => {
    clearNewProductDraft();
    createdProductIdRef.current = null;
    setDiscardOpen(false);
    setMediaImages([]);
    setDescriptionImages([]);
    setVariantsData({ enabled: false, options: [], variants: [] });
    setForm({
      name: "",
      sku: "",
      categoryId: categories[0]?.id ?? "",
      price: "129.90",
      compareAtPrice: "",
      supplierCost: "",
      rating: "5.0",
      reviews: "",
      soldCount: "",
      stock: "25",
      lowStockThreshold: "8",
      status: "active",
      slug: "",
      shortDescription: "",
      description: "",
      seoTitle: "",
      seoDescription: "",
      seoTitleTouched: false,
      seoDescriptionTouched: false,
      installments: "",
      isFeatured: false,
      isOffer: false,
      isNew: false,
      isBestSeller: false,
      isAvailable: true,
    });
    toast.success("Rascunho descartado.");
  };

  const handleSave = async () => {
    if (processingDescriptionImages) {
      toast.error("Aguarde o processamento das imagens da descrição antes de salvar.");
      return;
    }

    if (mediaImages.some((item) => item.loading || item.url.startsWith("blob:"))) {
      toast.error("Aguarde o processamento das imagens antes de salvar.");
      return;
    }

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

    const variantsError = validateVariants(variantsData);
    if (variantsError) {
      toast.error(variantsError);
      return;
    }

    setSaving(true);

    try {
      let savedProduct: { id: string };

      if (createdProductIdRef.current) {
        savedProduct = { id: createdProductIdRef.current };
      } else {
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
      const descriptionPaths = await prepareDescriptionImages(descriptionImages);
      setDescriptionImages(descriptionPaths);

        savedProduct = await createProduct({
          name: form.name.trim(),
          slug: finalSlug,
          sku: form.sku.trim(),
          category_id: form.categoryId,
          price: priceValue,
          compare_at_price: form.compareAtPrice ? Number(form.compareAtPrice) : null,
          cost_price: form.supplierCost ? Number(form.supplierCost) : null,
          stock: Number(form.stock || 0),
          low_stock_threshold: Number(form.lowStockThreshold || 0),
          track_inventory: true,
          allow_backorder: false,
          status: form.status,
          short_description: form.shortDescription.trim() || form.name.trim(),
          description,
          description_images: descriptionPaths,
          is_featured: form.isFeatured,
          is_offer: form.isOffer,
          is_new: form.isNew,
          is_best_seller: form.isBestSeller,
          has_variants: variantsData.enabled,
          is_available: form.isAvailable,
          installments: form.installments ? Number(form.installments) : null,
          rating: form.rating ? Number(form.rating) : 5,
          reviews: form.reviews ? Number(form.reviews) : 0,
          sold_count: form.soldCount ? Number(form.soldCount) : 0,
          seo_title:
            (form.seoTitleTouched ? form.seoTitle.trim() : generateSeoTitle(form.name)) || null,
          seo_description:
            (form.seoDescriptionTouched
              ? form.seoDescription.trim()
              : generateSeoDescription(form.name, form.description)) || null,
        });

        createdProductIdRef.current = savedProduct.id;
      }

      try {
        const persistedImages = await getAdminProductImages(savedProduct.id);
        const persistedCounts = new Map<string, number>();
        persistedImages.forEach((image) =>
          persistedCounts.set(
            image.storage_path,
            (persistedCounts.get(image.storage_path) ?? 0) + 1,
          ),
        );
        const desiredCounts = new Map<string, number>();
        for (const [index, item] of mediaImages.entries()) {
          if (item.id) continue;
          const path = item.url;
          const occurrence = (desiredCounts.get(path) ?? 0) + 1;
          desiredCounts.set(path, occurrence);
          if (occurrence <= (persistedCounts.get(path) ?? 0)) continue;
          const savedImage = await addProductImage(savedProduct.id, item.file ?? path, index === 0, index);
          setMediaImages((current) => current.map((image) => image.uid === item.uid
            ? { ...image, id: savedImage.id }
            : image));
        }
      } catch (error) {
        logUnknownError("saved-product-images", error);
        throw new Error(
          `O produto foi criado, mas houve um erro ao salvar as mídias: ${getErrorMessage(error)}`,
        );
      }

      if (variantsData.enabled) {
        const preparedVariants = await prepareVariantImages(variantsData.variants, savedProduct.id);
          await saveProductVariants(savedProduct.id, variantsData.options, preparedVariants);
      }

      toast.success("Produto cadastrado com sucesso.");
      createdProductIdRef.current = null;
      clearNewProductDraft();
      goBackToList();
    } catch (error) {
      logUnknownError("create-product", error);
      const errorMessage = getErrorMessage(error).toLowerCase();
      if (errorMessage.includes("duplicate") || errorMessage.includes("unique")) {
        toast.error("Já existe um produto com este slug. Tente um nome diferente.");
      } else if (
        errorMessage.includes("row-level security") ||
        errorMessage.includes("permission denied") ||
        errorMessage.includes("não autenticado") ||
        errorMessage.includes("auth")
      ) {
        toast.error("Você precisa estar logado como administrador para cadastrar produtos.");
      } else {
        toast.error(`Não foi possível salvar o produto: ${getErrorMessage(error)}`);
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
            <div className="mt-5">
              <MediaGallery items={mediaImages} onChange={setMediaImages} />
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
                <Label htmlFor="supplierCost">Custo do fornecedor</Label>
                <Input
                  id="supplierCost"
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.supplierCost}
                  onChange={(e) => setForm((prev) => ({ ...prev, supplierCost: e.target.value }))}
                  className="mt-2"
                />
                <p className="mt-1 text-xs text-[#6D7280]">
                  Usado apenas para calcular sua margem. O cliente não vê este valor.
                </p>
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
            </div>
          </div>

          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <h2 className="text-lg font-semibold text-[#1D1921]">Variantes</h2>
            <div className="mt-5">
              <VariantsSection
                initialEnabled={false}
                initialOptions={[]}
                initialVariants={[]}
                productName={form.name.trim() || "Novo produto"}
                productPrice={Number(form.price || 0)}
                gallery={galleryUrls}
                onData={setVariantsData}
              />
            </div>
          </div>

          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <h2 className="text-lg font-semibold text-[#1D1921]">Descrição</h2>
            <div className="mt-5 space-y-4">
              <div>
                <Label>Descrição completa</Label>
                <Suspense
                  fallback={
                    <div className="flex h-48 items-center justify-center rounded-xl border border-dashed text-sm text-[#6D7280]">
                      Carregando editor...
                    </div>
                  }
                >
                  <DescriptionEditor
                    value={form.description}
                    onChange={(html) => setForm((prev) => ({ ...prev, description: html }))}
                  />
                </Suspense>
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
                  disabled={descriptionImages.length >= 4 || processingDescriptionImages}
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
                          src={resolveProductImageUrl(image)}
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

      <div className="mt-8">
        <SeoSection
          name={form.name}
          description={form.description}
          slug={form.slug || slugValue}
          seoTitle={form.seoTitle}
          seoDescription={form.seoDescription}
          titleTouched={form.seoTitleTouched}
          descriptionTouched={form.seoDescriptionTouched}
          onTitleChange={(value) =>
            setForm((prev) => ({ ...prev, seoTitle: value, seoTitleTouched: true }))
          }
          onDescriptionChange={(value) =>
            setForm((prev) => ({ ...prev, seoDescription: value, seoDescriptionTouched: true }))
          }
          onRestoreTitle={() =>
            setForm((prev) => ({ ...prev, seoTitle: "", seoTitleTouched: false }))
          }
          onRestoreDescription={() =>
            setForm((prev) => ({ ...prev, seoDescription: "", seoDescriptionTouched: false }))
          }
          onSlugChange={(value) => setForm((prev) => ({ ...prev, slug: value }))}
        />
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-[#E9E1F1] pt-6">
        <div className="flex flex-wrap items-center gap-3">
          {draftHydrated && (
            <span className="inline-flex items-center gap-1.5 text-xs text-[#6B5872]">
              {draftStatus === "saving" ? (
                <>
                  <Hourglass className="size-3.5 animate-spin" />
                  Salvando rascunho...
                </>
              ) : draftStatus === "error" ? (
                <>
                  <X className="size-3.5 text-red-600" />
                  Não foi possível salvar o rascunho
                </>
              ) : (
                <>
                  <Check className="size-3.5 text-green-600" />
                  Rascunho salvo automaticamente
                </>
              )}
            </span>
          )}
          {draftHydrated && (
            <Button
              variant="outline"
              size="sm"
              className="rounded-full"
              onClick={() => setDiscardOpen(true)}
            >
              <Trash2 className="size-3.5" />
              Descartar rascunho
            </Button>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button variant="outline" className="rounded-full" onClick={goBackToList}>
            Cancelar
          </Button>
          <Button className="rounded-full" onClick={() => void handleSave()} disabled={saving}>
            <Save className="size-4" />
            {saving ? "Salvando..." : "Salvar produto"}
          </Button>
        </div>
      </div>

      <Dialog open={discardOpen} onOpenChange={setDiscardOpen}>
        <DialogContent className="max-w-md">
          <DialogTitle>Descartar rascunho?</DialogTitle>
          <p className="text-sm text-[#6B5872]">
            Todo o progresso não salvo (formulário, variantes e mídias) será perdido. Esta ação não
            pode ser desfeita.
          </p>
          <div className="mt-4 flex justify-end gap-3">
            <Button
              variant="outline"
              className="rounded-full"
              onClick={() => setDiscardOpen(false)}
            >
              Cancelar
            </Button>
            <Button variant="destructive" className="rounded-full" onClick={handleDiscardDraft}>
              Sim, descartar
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </AdminLayout>
  );
}
