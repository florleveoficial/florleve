import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";
import { normalizeIntegerInput } from "@florleve/shared/lib/utils";

/**
 * Shape normalizado dos campos de um produto (Novo e Editar compartilham a
 * mesma definição). Valores são strings (para inputs controlados) e booleanos
 * para as flags. Os nomes seguem o formato camelCase usado na página de criar.
 */
export type ProductFormValues = {
  name: string;
  slug: string;
  sku: string;
  categoryId: string;
  status: string;
  price: string;
  compareAtPrice: string;
  supplierCost: string;
  installments: string;
  soldCount: string;
  stock: string;
  lowStockThreshold: string;
  shortDescription: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  seoTitleTouched: boolean;
  seoDescriptionTouched: boolean;
  isFeatured: boolean;
  isOffer: boolean;
  isNew: boolean;
  isBestSeller: boolean;
  isAvailable: boolean;
};

export type ProductUpdate = (patch: Partial<ProductFormValues>) => void;

type WithForm = {
  form: ProductFormValues;
  update: ProductUpdate;
};

type CategoryOption = {
  id: string;
  name: string;
};

const SELECT_CLASS =
  "mt-2 h-11 w-full rounded-xl border border-[#E9E1F1] bg-white px-3 text-sm text-[#1D1921] outline-none focus:border-[#C5B0FD]";

export function ProductInfoFields({
  form,
  update,
  categories,
  slugFallback,
}: WithForm & { categories: CategoryOption[]; slugFallback?: string }) {
  return (
    <div className="mt-5 grid gap-4 md:grid-cols-2">
      <div className="md:col-span-2">
        <Label htmlFor="name">Nome do produto *</Label>
        <Input
          id="name"
          value={form.name}
          onChange={(e) => update({ name: e.target.value })}
          placeholder="Ex: Escova Secadora 5 em 1"
          className="mt-2"
        />
      </div>
      <div>
        <Label htmlFor="slug">Slug</Label>
        <Input
          id="slug"
          value={form.slug || slugFallback || ""}
          onChange={(e) => update({ slug: e.target.value })}
          className="mt-2"
        />
      </div>
      <div>
        <Label htmlFor="sku">SKU *</Label>
        <Input
          id="sku"
          value={form.sku}
          onChange={(e) => update({ sku: e.target.value })}
          className="mt-2"
        />
      </div>
      <div>
        <Label htmlFor="category">Categoria</Label>
        <select
          id="category"
          value={form.categoryId}
          onChange={(e) => update({ categoryId: e.target.value })}
          className={SELECT_CLASS}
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
          onChange={(e) => update({ status: e.target.value })}
          className={SELECT_CLASS}
        >
          <option value="active">Ativo</option>
          <option value="draft">Rascunho</option>
          <option value="inactive">Inativo</option>
        </select>
      </div>
    </div>
  );
}

export function ProductPricingFields({ form, update }: WithForm) {
  return (
    <div className="mt-5 grid gap-4 md:grid-cols-2">
      <div>
        <Label htmlFor="price">Preço de venda *</Label>
        <Input
          id="price"
          type="number"
          step="0.01"
          min="0"
          value={form.price}
          onChange={(e) => update({ price: e.target.value })}
          className="mt-2"
        />
      </div>
      <div>
        <Label htmlFor="compareAtPrice">Preço anterior</Label>
        <Input
          id="compareAtPrice"
          type="number"
          step="0.01"
          min="0"
          value={form.compareAtPrice}
          onChange={(e) => update({ compareAtPrice: e.target.value })}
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
          onChange={(e) => update({ supplierCost: e.target.value })}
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
          onChange={(e) => update({ installments: normalizeIntegerInput(e.target.value) })}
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
          onChange={(e) => update({ soldCount: normalizeIntegerInput(e.target.value) })}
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
          value={form.seoTitle || form.name || "Flor Leve"}
          readOnly
          className="mt-2 bg-[#FAF8FC]"
        />
        <p className="mt-1 text-xs text-[#6D7280]">
          Personalize na seção “Listagem em mecanismos de pesquisa”.
        </p>
      </div>
    </div>
  );
}

export function ProductStockFields({ form, update }: WithForm) {
  return (
    <div className="mt-5 space-y-4">
      <div>
        <Label htmlFor="stock">Quantidade</Label>
        <Input
          id="stock"
          type="number"
          min="0"
          value={form.stock}
          onChange={(e) => update({ stock: normalizeIntegerInput(e.target.value) })}
          className="mt-2"
        />
      </div>
      <div>
        <Label htmlFor="lowStockThreshold">Estoque mínimo</Label>
        <Input
          id="lowStockThreshold"
          type="number"
          min="0"
          value={form.lowStockThreshold}
          onChange={(e) => update({ lowStockThreshold: normalizeIntegerInput(e.target.value) })}
          className="mt-2"
        />
        <p className="mt-1 text-xs text-[#6D7280]">
          Alerta interno quando o estoque ficar abaixo deste valor.
        </p>
      </div>
    </div>
  );
}

export function ProductFlagsSection({
  form,
  update,
  categories,
}: WithForm & { categories: CategoryOption[] }) {
  const items: Array<{
    label: string;
    value: boolean;
    setter: (value: boolean) => void;
  }> = [
    {
      label: "Produto em alta (página inicial)",
      value: form.isFeatured,
      setter: (value) => update({ isFeatured: value }),
    },
    {
      label: "Oferta",
      value: form.isOffer,
      setter: (value) => update({ isOffer: value }),
    },
    {
      label: "Novidade",
      value: form.isNew,
      setter: (value) => update({ isNew: value }),
    },
    {
      label: "Mais vendido",
      value: form.isBestSeller,
      setter: (value) => update({ isBestSeller: value }),
    },
    {
      label: "Disponível para compra",
      value: form.isAvailable,
      setter: (value) => update({ isAvailable: value }),
    },
  ];

  return (
    <>
      <div className="mt-4 space-y-3 text-sm text-[#4B4656]">
        <p>
          <span className="font-medium text-[#1D1921]">Categoria:</span>{" "}
          {categories.find((category) => category.id === form.categoryId)?.name ?? "—"}
        </p>
        <p>
          <span className="font-medium text-[#1D1921]">Status:</span>{" "}
          {form.status === "active"
            ? "Ativo"
            : form.status === "draft"
              ? "Rascunho"
              : "Inativo"}
        </p>
        <p>
          <span className="font-medium text-[#1D1921]">Preço:</span> R${" "}
          {Number(form.price || 0).toFixed(2)}
        </p>
      </div>

      <div className="mt-5 space-y-3 text-sm text-[#4B4656]">
        {items.map((item) => (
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
    </>
  );
}