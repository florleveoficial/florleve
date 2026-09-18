import { prepareVariantImages } from '@florleve/shared/lib/variant-images';
import { prepareDescriptionImages } from '@florleve/shared/lib/description-images';
import { lazy, Suspense, useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { FileText, Save, X } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, PageHeader } from "@/components/admin/AdminLayout";
import MediaGallery, { makeMediaUid, type MediaItem } from "@/components/admin/MediaGallery";
import { ProductReviewSource } from "@/components/admin/ProductReviewSource";
import { TextImportReviewsModal } from "@/components/admin/TextImportReviewsModal";
import VariantsSection from "@/components/admin/VariantsSection";
import { SeoSection } from "@/components/admin/SeoSection";
import {
  ProductFlagsSection,
  ProductInfoFields,
  ProductPricingFields,
  ProductStockFields,
  type ProductFormValues,
} from "@/components/admin/ProductFields";

const DescriptionEditor = lazy(() =>
  import("@florleve/shared/components/DescriptionEditor").then((m) => ({ default: m.DescriptionEditor })),
);

import { Button } from "@florleve/shared/components/ui/button";
import { Label } from "@florleve/shared/components/ui/label";
import { sanitizeRichText } from "@florleve/shared/lib/rich-text";
import { generateSeoDescription, generateSeoTitle } from "@florleve/shared/lib/seo";
import { getErrorMessage, logUnknownError, parseIntegerInput } from "@florleve/shared/lib/utils";
import { getPriceRules, simulatePrice, type PriceRule } from "@/lib/suppliers";
import { updateProductReviewStats } from "@/lib/reviews-db";
import { formatPrice } from "@florleve/shared/lib/catalog";
import { supabase } from "@florleve/shared/integrations/supabase/client";
import {
  clearProductVariants,
  loadProductVariants,
  saveProductVariants,
  validateVariants,
  type VariantSectionData,
} from "@florleve/shared/lib/product-variants-db";
import {
  addProductImage,
  deleteProductImage,
  fileToDataUrl,
  resolveProductImageUrl,
  getAdminCategories,
  getAdminProductById,
  getAdminProductImages,
  isProductSlugTaken,
  saveProductImageOrder,
  updateProduct,
  updateProductImage,
} from "@florleve/shared/lib/catalog-db";

export type SupplierLink = {
  id: string;
  supplier_product_id: string;
  supplier_url: string | null;
  last_cost: number | null;
  last_sync_at: string | null;
  sync_status: string;
  sync_error: string | null;
  supplier_name: string | null;
  supplier_slug: string | null;
};

export const Route = createFileRoute("/admin/produtos/$id")({
  ssr: false,
  loader: async ({ params }) => {
    const [product, categories, priceRules] = await Promise.all([
      getAdminProductById(params.id),
      getAdminCategories(),
      getPriceRules().catch(() => [] as PriceRule[]),
    ]);
    const variants = product
      ? await loadProductVariants(product.id)
      : { options: [], variants: [] };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: supplierLink } = await (supabase as any)
      .from("supplier_products")
      .select(
        "id, supplier_product_id, supplier_url, last_cost, last_sync_at, sync_status, sync_error, suppliers(name, slug)",
      )
      .eq("product_id", params.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    const link: SupplierLink | null = supplierLink
      ? {
          id: supplierLink.id,
          supplier_product_id: supplierLink.supplier_product_id,
          supplier_url: supplierLink.supplier_url,
          last_cost: supplierLink.last_cost == null ? null : Number(supplierLink.last_cost),
          last_sync_at: supplierLink.last_sync_at,
          sync_status: supplierLink.sync_status,
          sync_error: supplierLink.sync_error,
          supplier_name: supplierLink.suppliers?.name ?? null,
          supplier_slug: supplierLink.suppliers?.slug ?? null,
        }
      : null;
    return { product, categories, variants, priceRules, supplierLink: link };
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
  const { product, categories, variants, priceRules, supplierLink } = Route.useLoaderData();
  const [saving, setSaving] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [variantsData, setVariantsData] = useState<VariantSectionData>(() => ({
    enabled: !!product?.has_variants,
    options: variants.options.map((option) => ({
      id: option.id,
      name: option.name,
      position: 0,
      values: option.values.map((value) => value.value),
    })),
    variants: variants.variants.map((variant) => ({
      id: variant.id,
      title: variant.title,
      optionValues: variant.optionValues,
      sku: variant.sku ?? "",
      barcode: variant.barcode ?? "",
      price: variant.price,
      compareAtPrice: variant.compareAtPrice,
      cost: variant.cost,
      stock: variant.stock,
      imageUrl: variant.imageUrl ?? "",
      weight: variant.weight,
      length: variant.length,
      width: variant.width,
      height: variant.height,
      isActive: variant.isActive,
      position: variant.position,
    })),
  }));
  const initialMedia = useMemo<MediaItem[]>(
    () =>
      (product?.product_images ?? [])
        .slice()
        .sort((a, b) => a.sort_order - b.sort_order)
        .map((image) => ({
          id: image.id,
          uid: makeMediaUid(),
          url: image.storage_path,
          isPrimary:
            !!image.is_primary ||
            image.id === product?.product_images?.find((i) => i.is_primary)?.id,
          sortOrder: image.sort_order,
          storagePath: image.storage_path,
        })),
    [product],
  );
  const [mediaImages, setMediaImages] = useState<MediaItem[]>(initialMedia);
  const galleryUrls = useMemo(
    () =>
      mediaImages
        .filter((item) => !item.loading && !item.url.startsWith("blob:"))
        .map((item) => item.url),
    [mediaImages],
  );
  const [initialMediaIds, setInitialMediaIds] = useState<Set<string>>(
    () => new Set(initialMedia.map((image) => image.id).filter((id): id is string => id != null)),
  );
  const [form, setForm] = useState<ProductFormValues>(() => ({
    name: product?.name ?? "",
    slug: product?.slug ?? "",
    sku: product?.sku ?? "",
    categoryId: product?.category_id ?? categories[0]?.id ?? "",
    status: product?.status ?? "active",
    price: String(product?.price ?? ""),
    compareAtPrice: product?.compare_at_price != null ? String(product.compare_at_price) : "",
    supplierCost: product?.cost_price != null ? String(product.cost_price) : "",
    installments: product?.installments != null ? String(product.installments) : "",
    soldCount: String(product?.sold_count ?? ""),
    stock: String(product?.stock ?? 0),
    lowStockThreshold: String(product?.low_stock_threshold ?? 0),
    shortDescription: product?.short_description ?? "",
    description: product?.description ?? "",
    seoTitle: product?.seo_title ?? "",
    seoDescription: product?.seo_description ?? "",
    seoTitleTouched: Boolean(product?.seo_title?.trim()),
    seoDescriptionTouched: Boolean(product?.seo_description?.trim()),
    isFeatured: product?.is_featured ?? false,
    isOffer: product?.is_offer ?? false,
    isNew: product?.is_new ?? false,
    isBestSeller: product?.is_best_seller ?? false,
    isAvailable: product?.is_available ?? true,
  }));
  const [descriptionImages, setDescriptionImages] = useState<string[]>(() =>
    Array.isArray(product?.description_images)
      ? (product.description_images as unknown[]).filter(
          (item): item is string => typeof item === "string",
        )
      : [],
  );
  const [processingDescriptionImages, setProcessingDescriptionImages] = useState(false);
  const [textImportOpen, setTextImportOpen] = useState(false);

  const updateForm = (patch: Partial<ProductFormValues>) =>
    setForm((prev) => ({ ...prev, ...patch }));

  const slugValue = useMemo(() => {
    return (
      form.name
        .trim()
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9\s-]/g, "")
        .trim()
        .replace(/\s+/g, "-") || "produto"
    );
  }, [form.name]);

  const costNumber = Number(form.supplierCost) || 0;
  const priceNumber = Number(form.price || 0);
  const pricing = useMemo(
    () => simulatePrice(costNumber, priceRules),

    [costNumber, priceRules],
  );
  const currentProfit = priceNumber - costNumber;
  const currentMargin = priceNumber > 0 ? (currentProfit / priceNumber) * 100 : 0;

  const handlePublish = async (nextStatus: "active" | "draft") => {
    if (!product || publishing) return;
    setPublishing(true);
    try {
      await updateProduct(product.id, { status: nextStatus });
      setForm((prev) => ({ ...prev, status: nextStatus }));
      toast.success(nextStatus === "active" ? "Produto publicado." : "Produto despublicado.");
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setPublishing(false);
    }
  };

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
      toast.error("Selecione uma categoria.");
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
      let finalSlug = form.slug.trim() || slugValue;
      if (finalSlug !== product.slug && (await isProductSlugTaken(finalSlug))) {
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
      const descriptionPaths = await prepareDescriptionImages(descriptionImages, product.id);
      setDescriptionImages(descriptionPaths);

      const previousCost = product.cost_price == null ? null : Number(product.cost_price);
      const nextCost = form.supplierCost ? Number(form.supplierCost) : null;
      try {
        await updateProduct(product.id, {
          name: form.name.trim(),
          slug: finalSlug,
          sku: form.sku.trim(),
          category_id: form.categoryId || null,
          price: priceValue,
          compare_at_price: form.compareAtPrice ? Number(form.compareAtPrice) : null,
          cost_price: form.supplierCost ? Number(form.supplierCost) : null,
          stock: parseIntegerInput(form.stock) ?? 0,
          low_stock_threshold: parseIntegerInput(form.lowStockThreshold) ?? 0,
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
          installments: parseIntegerInput(form.installments),
          sold_count: parseIntegerInput(form.soldCount) ?? 0,
          seo_title:
            (form.seoTitleTouched ? form.seoTitle.trim() : generateSeoTitle(form.name)) || null,
          seo_description:
            (form.seoDescriptionTouched
              ? form.seoDescription.trim()
              : generateSeoDescription(form.name, form.description)) || null,
        });
      } catch (error) {
        throw new Error(`Erro ao salvar os dados do produto: ${getErrorMessage(error)}`);
      }

      if (previousCost !== nextCost) {
        try {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          await (supabase as any).from("sync_logs").insert({
            kind: "price",
            action: "cost_changed",
            entity: "product",
            entity_id: product.id,
            success: true,
            message: `Custo ${previousCost ?? "—"} → ${nextCost ?? "—"}`,
          });
        } catch (logError) {
          logUnknownError("product-cost-log", logError);
        }
        if (pricing.belowMinMargin) {
          try {
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            await (supabase as any).from("sync_logs").insert({
              kind: "price",
              action: "margin_alert",
              entity: "product",
              entity_id: product.id,
              success: false,
              message: "Margem abaixo do mínimo configurado.",
            });
          } catch (logError) {
            logUnknownError("product-margin-log", logError);
          }
        }
      }

      try {
        if (variantsData.enabled) {
          const preparedVariants = await prepareVariantImages(variantsData.variants, product.id);
          await saveProductVariants(product.id, variantsData.options, preparedVariants);
        } else {
          await clearProductVariants(product.id);
        }
      } catch (error) {
        logUnknownError("update-product-variants", error);
        throw error;
      }

      try {
        const removedIds = [...initialMediaIds].filter(
          (id) => !mediaImages.some((image) => image.id === id),
        );
        for (const id of removedIds) {
          await deleteProductImage(id);
        }

        const nextMedia = mediaImages.map((image, index) => ({
          ...image,
          sortOrder: index,
        }));
        const persistedImages = await getAdminProductImages(product.id);
        const persistedCounts = new Map<string, number>();
        persistedImages.forEach((image) =>
          persistedCounts.set(
            image.storage_path,
            (persistedCounts.get(image.storage_path) ?? 0) + 1,
          ),
        );
        const desiredCounts = new Map<string, number>();
        for (const image of nextMedia) {
          if (image.id) continue;
          const path = image.url;
          const occurrence = (desiredCounts.get(path) ?? 0) + 1;
          desiredCounts.set(path, occurrence);
          if (occurrence <= (persistedCounts.get(path) ?? 0)) continue;
          const savedImage = await addProductImage(
            product.id,
            image.file ?? path,
            image.sortOrder === 0,
            image.sortOrder,
          );
          image.id = savedImage.id;
          image.storagePath = savedImage.storage_path;
          image.url = savedImage.storage_path;
          setMediaImages((current) =>
            current.map((item) =>
              item.uid === image.uid
                ? {
                    ...item,
                    id: savedImage.id,
                    storagePath: savedImage.storage_path,
                    url: savedImage.storage_path,
                  }
                : item,
            ),
          );
        }

        for (const image of nextMedia) {
          if (!image.id) continue;
          const previousPath = image.storagePath ?? image.url;
          if (image.url === previousPath) continue;
          const updated = await updateProductImage(image.id, image.url);
          image.storagePath = updated.storage_path;
          image.url = updated.storage_path;
          setMediaImages((current) =>
            current.map((item) =>
              item.uid === image.uid
                ? { ...item, storagePath: updated.storage_path, url: updated.storage_path }
                : item,
            ),
          );
        }

        const dbImages = await getAdminProductImages(product.id);
        const orderedIds = nextMedia
          .map((image) => image.id ?? dbImages.find((row) => row.storage_path === image.url)?.id)
          .filter((id): id is string => id != null);
        if (orderedIds.length) {
          await saveProductImageOrder(product.id, orderedIds, orderedIds[0]);
        }
      } catch (error) {
        logUnknownError("update-product-images", error);
        throw new Error(`Erro ao salvar as mídias: ${getErrorMessage(error)}`);
      }

      toast.success("Produto atualizado com sucesso.");
      void navigate({ to: "/admin/produtos" });
    } catch (error) {
      logUnknownError("update-product", error);
      const errorMessage = getErrorMessage(error).toLowerCase();
      if (errorMessage.includes("duplicate") || errorMessage.includes("unique")) {
        toast.error("Já existe um produto com este slug. Tente um nome diferente.");
      } else {
        toast.error(getErrorMessage(error));
      }
    } finally {
      setSaving(false);
    }
  };

  const categoryOptions = categories.map((category) => ({ id: category.id, name: category.name }));

  return (
    <AdminLayout>
      <PageHeader
        title="Editar produto"
        description="Atualize as informações deste produto."
        action={
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              className="rounded-full"
              onClick={() => setTextImportOpen(true)}
            >
              <FileText className="size-4" />
              Importar por texto
            </Button>
            <Button
              onClick={() => void handlePublish(form.status === "active" ? "draft" : "active")}
              disabled={publishing}
              variant={form.status === "active" ? "outline" : undefined}
            >
              {publishing ? "Aguarde..." : form.status === "active" ? "Despublicar" : "Publicar"}
            </Button>
          </div>
        }
      />

      {supplierLink ? (
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-2xl border border-[#E9E1F1] bg-[#FAF7FF] px-4 py-3 text-xs text-[#6D7280]">
          <span>
            Fornecedor:{" "}
            <strong className="text-[#1D1921]">{supplierLink.supplier_name ?? "—"}</strong>
          </span>
          <span>
            ID externo:{" "}
            <strong className="font-mono text-[#1D1921]">{supplierLink.supplier_product_id}</strong>
          </span>
          <span>
            Última sincronização:{" "}
            <strong className="text-[#1D1921]">
              {supplierLink.last_sync_at
                ? new Date(supplierLink.last_sync_at).toLocaleString("pt-BR")
                : "nunca"}
            </strong>
          </span>
          {supplierLink.sync_status === "error" ? (
            <span className="font-medium text-[#B91C1C]">
              Erro: {supplierLink.sync_error ?? "falha na sincronização"}
            </span>
          ) : null}
          {supplierLink.supplier_url ? (
            <a
              href={supplierLink.supplier_url}
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[#6D28D9] hover:underline"
            >
              Abrir URL original
            </a>
          ) : null}
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[1.7fr_0.9fr]">
        <div className="space-y-6">
          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <h2 className="text-lg font-semibold text-[#1D1921]">Informações</h2>
            <ProductInfoFields form={form} update={updateForm} categories={categoryOptions} />
          </div>

          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <h2 className="text-lg font-semibold text-[#1D1921]">Fotos do produto</h2>
            <div className="mt-5">
              <MediaGallery items={mediaImages} onChange={setMediaImages} layout="uniform" />
            </div>
          </div>

          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <h2 className="text-lg font-semibold text-[#1D1921]">Preço e detalhes</h2>
            <ProductPricingFields form={form} update={updateForm} />
          </div>

          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <h2 className="text-lg font-semibold text-[#1D1921]">Variantes</h2>
            <div className="mt-5">
              <VariantsSection
                initialEnabled={!!product.has_variants}
                initialOptions={variantsData.options}
                initialVariants={variantsData.variants}
                productName={product.name}
                productPrice={priceNumber}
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
                    onChange={(html) => updateForm({ description: html })}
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
            <ProductStockFields form={form} update={updateForm} />
          </div>

          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <h2 className="text-lg font-semibold text-[#1D1921]">Resumo e organização</h2>
            <ProductFlagsSection form={form} update={updateForm} categories={categoryOptions} />
          </div>

          <div className="rounded-3xl border border-[#E9E1F1] bg-gradient-to-br from-white to-[#FAF7FF] p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <h2 className="text-lg font-semibold text-[#1D1921]">Precificação</h2>
            <dl className="mt-4 grid gap-3 text-sm">
              <div className="flex justify-between rounded-xl bg-[#FAF8FC] px-3 py-2">
                <dt className="text-[#6D7280]">Custo do produto</dt>
                <dd className="font-semibold">{formatPrice(costNumber)}</dd>
              </div>
              <div className="flex justify-between rounded-xl bg-[#FAF8FC] px-3 py-2">
                <dt className="text-[#6D7280]">Frete</dt>
                <dd className="text-[#9B929F]">Não informado pelo fornecedor</dd>
              </div>
              <div className="flex justify-between rounded-xl bg-[#FAF8FC] px-3 py-2">
                <dt className="text-[#6D7280]">Impostos/encargos</dt>
                <dd className="text-[#9B929F]">A calcular</dd>
              </div>
              <div className="flex justify-between rounded-xl bg-[#F3E8FF] px-3 py-2">
                <dt className="font-semibold text-[#6D28D9]">Custo total estimado</dt>
                <dd className="font-bold text-[#6D28D9]">{formatPrice(costNumber)}</dd>
              </div>
              <div className="flex justify-between rounded-xl bg-[#FAF8FC] px-3 py-2">
                <dt className="text-[#6D7280]">Preço de venda atual</dt>
                <dd className="font-semibold">{formatPrice(priceNumber)}</dd>
              </div>
              <div className="flex justify-between rounded-xl bg-[#FAF8FC] px-3 py-2">
                <dt className="text-[#6D7280]">Regra aplicável</dt>
                <dd className="font-medium">{pricing.rule?.name ?? "Padrão (×2)"}</dd>
              </div>
              <div className="flex justify-between rounded-xl bg-[#ECFDF5] px-3 py-2">
                <dt className="font-semibold text-[#047857]">Preço sugerido</dt>
                <dd className="font-bold text-[#047857]">{formatPrice(pricing.finalPrice)}</dd>
              </div>
              <div className="flex justify-between rounded-xl bg-[#FAF8FC] px-3 py-2">
                <dt className="text-[#6D7280]">Lucro / margem atuais</dt>
                <dd className="font-medium">
                  {formatPrice(Math.round(currentProfit * 100) / 100)} ·{" "}
                  {(Math.round(currentMargin * 100) / 100).toFixed(2).replace(".", ",")}%
                </dd>
              </div>
            </dl>
            {pricing.belowMinMargin ? (
              <p className="mt-3 rounded-xl bg-[#FEF2F2] p-3 text-xs font-medium text-[#B91C1C]">
                Margem abaixo do mínimo configurado.
              </p>
            ) : null}
            <Button
              type="button"
              variant="outline"
              className="mt-4"
              onClick={() =>
                setForm((prev) => ({ ...prev, price: String(pricing.finalPrice.toFixed(2)) }))
              }
            >
              Aplicar preço sugerido ({formatPrice(pricing.finalPrice)})
            </Button>
          </div>
        </div>
      </div>

      <div className="mt-6" id="product-review-source">
        <ProductReviewSource
          productId={product.id}
          products={[{ id: product.id, name: product.name, image: "", active: true }]}
          onOpenTextImport={() => setTextImportOpen(true)}
        />
      </div>

      <div className="mt-6 rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
        <SeoSection
          name={form.name}
          description={form.description}
          slug={form.slug || slugValue}
          seoTitle={form.seoTitle}
          seoDescription={form.seoDescription}
          titleTouched={form.seoTitleTouched}
          descriptionTouched={form.seoDescriptionTouched}
          onTitleChange={(value) =>
            updateForm({ seoTitle: value, seoTitleTouched: true })
          }
          onDescriptionChange={(value) =>
            updateForm({ seoDescription: value, seoDescriptionTouched: true })
          }
          onRestoreTitle={() => updateForm({ seoTitle: "", seoTitleTouched: false })}
          onRestoreDescription={() =>
            updateForm({ seoDescription: "", seoDescriptionTouched: false })
          }
          onSlugChange={(value) => updateForm({ slug: value })}
        />
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-end gap-3 border-t border-[#E9E1F1] pt-6">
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

      <TextImportReviewsModal
        productId={product.id}
        productName={product.name ?? ""}
        open={textImportOpen}
        onOpenChange={setTextImportOpen}
        onImported={() => {
          void updateProductReviewStats(product.id);
        }}
      />
    </AdminLayout>
  );
}