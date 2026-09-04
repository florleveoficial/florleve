import { useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { BadgePercent, Copy, Edit3, Eye, Plus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, PageHeader, StatCard, StatusBadge } from "@/components/admin/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatPrice, type Product } from "@/lib/catalog";
import { getProductDiscountPercent } from "@/lib/checkout";
import {
  createOrderBump,
  deleteOrderBump,
  getAdminOrderBumps,
  setOrderBumpActive,
  updateOrderBump,
  type OrderBump,
  type OrderBumpAudience,
  type OrderBumpDiscountType,
} from "@/lib/order-bumps-db";
import { getPublicProducts } from "@/lib/catalog-db";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/admin/order-bumps")({
  ssr: false,
  loader: async () => {
    const [bumps, products] = await Promise.all([getAdminOrderBumps(), getPublicProducts()]);
    return { bumps, products };
  },
  head: () => ({ meta: [{ title: "Order Bump — Flor Leve Admin" }] }),
  component: OrderBumpsPage,
});

type FormState = {
  id?: string;
  productId: string;
  title: string;
  headline: string;
  description: string;
  customImage: string;
  useCustomImage: boolean;
  discountType: OrderBumpDiscountType;
  discountValue: string;
  salePrice: string;
  buttonText: string;
  badgeText: string;
  showDiscount: boolean;
  position: string;
  active: boolean;
  paymentMethods: string[];
  audienceType: OrderBumpAudience;
  minimumCartValue: string;
  conditionProductIds: string[];
  hideIfInCart: boolean;
};

function emptyForm(): FormState {
  return {
    productId: "",
    title: "",
    headline: "",
    description: "",
    customImage: "",
    useCustomImage: false,
    discountType: "percentage",
    discountValue: "0",
    salePrice: "0",
    buttonText: "APROVEITAR OFERTA",
    badgeText: "",
    showDiscount: true,
    position: "1",
    active: false,
    paymentMethods: ["pix"],
    audienceType: "all",
    minimumCartValue: "0",
    conditionProductIds: [],
    hideIfInCart: true,
  };
}

function fromBump(bump: OrderBump): FormState {
  return {
    id: bump.id,
    productId: bump.product_id,
    title: bump.title,
    headline: bump.headline,
    description: bump.description,
    customImage: bump.custom_image ?? "",
    useCustomImage: Boolean(bump.custom_image),
    discountType: bump.discount_type,
    discountValue: String(bump.discount_value),
    salePrice: String(bump.sale_price),
    buttonText: bump.button_text,
    badgeText: bump.badge_text ?? "",
    showDiscount: bump.show_discount,
    position: String(bump.position),
    active: bump.active,
    paymentMethods: bump.payment_methods,
    audienceType: bump.audience_type,
    minimumCartValue: String(bump.minimum_cart_value),
    conditionProductIds: bump.condition_product_ids ?? [],
    hideIfInCart: bump.hide_if_in_cart,
  };
}

function OrderBumpsPage() {
  const initial = Route.useLoaderData();
  const { isAdmin } = useAuth();
  const [bumps, setBumps] = useState(initial.bumps);
  const [form, setForm] = useState<FormState | null>(null);
  const [query, setQuery] = useState("");
  const [saving, setSaving] = useState(false);
  const selectedProduct = initial.products.find((product) => product.id === form?.productId);
  const activeCount = bumps.filter((bump) => bump.active).length;

  const filteredProducts = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return initial.products;
    return initial.products.filter(
      (product) =>
        product.name.toLowerCase().includes(term) || product.sku?.toLowerCase().includes(term),
    );
  }, [initial.products, query]);

  if (!isAdmin) {
    return (
      <AdminLayout>
        <div className="rounded-xl border border-[#FECACA] bg-white p-8 text-center">
          <h1 className="text-lg font-semibold text-[#991B1B]">Acesso restrito</h1>
          <p className="mt-2 text-sm text-[#6B7280]">
            Somente administradores podem gerenciar Order Bumps.
          </p>
        </div>
      </AdminLayout>
    );
  }

  const set = (patch: Partial<FormState>) =>
    setForm((current) => (current ? { ...current, ...patch } : current));

  const selectProduct = (product: Product) => {
    const currentPrice = product.price;
    set({
      productId: product.id,
      title: form?.title || product.name,
      salePrice: form?.salePrice && form.salePrice !== "0" ? form.salePrice : String(currentPrice),
    });
    setQuery("");
  };

  const handleDiscountChange = (value: string) => {
    if (!form || !selectedProduct || form.discountType !== "percentage") {
      set({ discountValue: value });
      return;
    }
    const percentage = Number(value) || 0;
    const salePrice = Math.max(0, selectedProduct.price * (1 - percentage / 100));
    set({ discountValue: value, salePrice: salePrice.toFixed(2) });
  };

  const save = async () => {
    if (!form || !selectedProduct) {
      toast.error("Selecione um produto para a oferta.");
      return;
    }
    const salePrice = Number(form.salePrice);
    if (!Number.isFinite(salePrice) || salePrice < 0) {
      toast.error("Informe um preço promocional válido.");
      return;
    }
    const allMethods = form.paymentMethods.includes("all");
    const payload = {
      product_id: form.productId,
      title: form.title.trim() || selectedProduct.name,
      headline: form.headline.trim(),
      description: form.description.trim(),
      custom_image: form.useCustomImage && form.customImage.trim() ? form.customImage.trim() : null,
      discount_type: form.discountType,
      discount_value: Number(form.discountValue) || 0,
      sale_price: salePrice,
      button_text: form.buttonText.trim() || "APROVEITAR OFERTA",
      badge_text: form.badgeText.trim() || null,
      show_discount: form.showDiscount,
      position: Math.max(1, Number(form.position) || 1),
      active: form.active,
      payment_methods: allMethods
        ? ["pix", "card", "boleto"]
        : form.paymentMethods.filter((method) => method !== "all"),
      audience_type: form.audienceType,
      minimum_cart_value: Number(form.minimumCartValue) || 0,
      hide_if_in_cart: form.hideIfInCart,
    };
    setSaving(true);
    try {
      const saved = form.id
        ? await updateOrderBump(form.id, payload, form.conditionProductIds)
        : await createOrderBump(payload, form.conditionProductIds);
      setBumps((current) => {
        const next = current.filter((bump) => bump.id !== saved.id);
        return [...next, { ...saved, product: selectedProduct }].sort(
          (a, b) => a.position - b.position,
        );
      });
      setForm(null);
      toast.success(form.id ? "Oferta atualizada." : "Order Bump criado com sucesso.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível salvar a oferta.");
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (bump: OrderBump) => {
    try {
      await setOrderBumpActive(bump.id, !bump.active);
      setBumps((current) =>
        current.map((item) => (item.id === bump.id ? { ...item, active: !item.active } : item)),
      );
      toast.success(bump.active ? "Oferta desativada." : "Oferta ativada.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível alterar o status.");
    }
  };

  const remove = async (bump: OrderBump) => {
    if (!window.confirm(`Excluir a oferta “${bump.title}”?`)) return;
    try {
      await deleteOrderBump(bump.id);
      setBumps((current) => current.filter((item) => item.id !== bump.id));
      toast.success("Order Bump excluído.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível excluir a oferta.");
    }
  };

  return (
    <AdminLayout>
      <PageHeader
        title="Order Bump"
        description="Gerencie as ofertas adicionais exibidas durante o checkout."
        action={
          <Button onClick={() => setForm(emptyForm())}>
            <Plus className="size-4" /> Criar oferta
          </Button>
        }
      />

      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Ofertas ativas"
          value={String(activeCount)}
          hint="Disponíveis no checkout"
          icon={BadgePercent}
        />
        <StatCard
          title="Adicionados ao carrinho"
          value="0"
          hint="Analytics em preparação"
          icon={Plus}
        />
        <StatCard
          title="Vendas com Order Bump"
          value="0"
          hint="Sem vendas registradas"
          icon={BadgePercent}
        />
        <StatCard
          title="Receita adicional"
          value="R$ 0,00"
          hint="Sem vendas registradas"
          icon={BadgePercent}
        />
      </div>

      {form ? (
        <div className="mb-6 grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
          <div className="rounded-xl border border-[#ECE7F2] bg-white p-5 sm:p-6">
            <div className="mb-5 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold">
                  {form.id ? "Editar oferta" : "Criar oferta"}
                </h2>
                <p className="mt-1 text-sm text-[#6D7280]">
                  Use um produto já cadastrado no catálogo.
                </p>
              </div>
              <Button variant="outline" onClick={() => setForm(null)}>
                Cancelar
              </Button>
            </div>
            <div className="space-y-5">
              <div>
                <Label>Produto do Order Bump</Label>
                <Input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={selectedProduct?.name || "Pesquisar produto..."}
                  className="mt-2"
                />
                {query ? (
                  <div className="mt-2 max-h-44 overflow-y-auto rounded-lg border border-[#E9E1F1] bg-white">
                    {filteredProducts.slice(0, 8).map((product) => (
                      <button
                        key={product.id}
                        type="button"
                        onClick={() => selectProduct(product)}
                        className="flex w-full items-center gap-3 border-b border-[#F2EDF7] px-3 py-2 text-left text-sm last:border-0 hover:bg-[#FAF7FD]"
                      >
                        <img
                          src={product.image || "/placeholder.svg"}
                          alt=""
                          className="size-10 rounded-md object-contain"
                        />
                        <span className="min-w-0">
                          <span className="block truncate font-medium">{product.name}</span>
                          <span className="text-xs text-[#6D7280]">
                            {formatPrice(product.price)} {product.sku ? `· ${product.sku}` : ""}
                          </span>
                        </span>
                      </button>
                    ))}
                  </div>
                ) : null}
                {selectedProduct ? (
                  <p className="mt-2 text-sm text-[#6D28D9]">Selecionado: {selectedProduct.name}</p>
                ) : null}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  label="Título"
                  value={form.title}
                  onChange={(value) => set({ title: value })}
                />
                <Field
                  label="Título promocional"
                  value={form.headline}
                  onChange={(value) => set({ headline: value })}
                />
              </div>
              <div>
                <Label htmlFor="bump-description">Descrição</Label>
                <Textarea
                  id="bump-description"
                  value={form.description}
                  onChange={(event) => set({ description: event.target.value })}
                  maxLength={250}
                  rows={3}
                  className="mt-2"
                  placeholder="Drenagem facial simples em casa!"
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <Label>Tipo de desconto</Label>
                  <select
                    value={form.discountType}
                    onChange={(event) =>
                      set({ discountType: event.target.value as OrderBumpDiscountType })
                    }
                    className="mt-2 flex h-11 w-full rounded-xl border border-[#E5E1E8] bg-white px-3 text-sm"
                  >
                    <option value="percentage">Porcentagem</option>
                    <option value="fixed">Valor fixo</option>
                    <option value="custom">Preço personalizado</option>
                  </select>
                </div>
                <Field
                  label="Desconto / valor"
                  value={form.discountValue}
                  onChange={handleDiscountChange}
                  type="number"
                />
                <Field
                  label="Preço promocional"
                  value={form.salePrice}
                  onChange={(value) => set({ salePrice: value })}
                  type="number"
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-3">
                <Field
                  label="Texto do badge"
                  value={form.badgeText}
                  onChange={(value) => set({ badgeText: value })}
                  placeholder="50% OFF"
                />
                <Field
                  label="Texto do botão"
                  value={form.buttonText}
                  onChange={(value) => set({ buttonText: value })}
                />
                <Field
                  label="Posição"
                  value={form.position}
                  onChange={(value) => set({ position: value })}
                  type="number"
                />
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Label>Mostrar para</Label>
                  <select
                    value={form.audienceType}
                    onChange={(event) =>
                      set({ audienceType: event.target.value as OrderBumpAudience })
                    }
                    className="mt-2 flex h-11 w-full rounded-xl border border-[#E5E1E8] bg-white px-3 text-sm"
                  >
                    <option value="all">Todos os pedidos</option>
                    <option value="products">Produtos específicos</option>
                    <option value="minimum_cart_value">Valor mínimo do carrinho</option>
                  </select>
                </div>
                <Field
                  label="Valor mínimo do carrinho"
                  value={form.minimumCartValue}
                  onChange={(value) => set({ minimumCartValue: value })}
                  type="number"
                />
              </div>
              {form.audienceType === "products" ? (
                <div>
                  <Label>Exibir somente se o carrinho contiver</Label>
                  <div className="mt-2 max-h-44 space-y-1 overflow-y-auto rounded-xl border border-[#E5E1E8] p-2">
                    {initial.products.map((product) => {
                      const checked = form.conditionProductIds.includes(product.id);
                      return (
                        <label
                          key={product.id}
                          className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-[#FAF7FD]"
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(event) =>
                              set({
                                conditionProductIds: event.target.checked
                                  ? [...form.conditionProductIds, product.id]
                                  : form.conditionProductIds.filter((id) => id !== product.id),
                              })
                            }
                            className="size-4 accent-[#7C3AED]"
                          />
                          <span className="min-w-0 flex-1 truncate">{product.name}</span>
                          <span className="shrink-0 text-xs text-[#8A8299]">
                            {formatPrice(product.price)}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                  {!form.conditionProductIds.length ? (
                    <p className="mt-1 text-xs text-[#8A8299]">
                      Selecione ao menos um produto gatilho, senão a oferta não será exibida.
                    </p>
                  ) : null}
                </div>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2">
                <CheckRow
                  checked={form.useCustomImage}
                  onChange={(checked) => set({ useCustomImage: checked })}
                  label="Usar imagem personalizada"
                />
                <CheckRow
                  checked={form.showDiscount}
                  onChange={(checked) => set({ showDiscount: checked })}
                  label="Mostrar desconto"
                />
                <CheckRow
                  checked={form.active}
                  onChange={(checked) => set({ active: checked })}
                  label="Order Bump ativo"
                />
                <CheckRow
                  checked={form.hideIfInCart}
                  onChange={(checked) => set({ hideIfInCart: checked })}
                  label="Não mostrar se já estiver no carrinho"
                />
              </div>
              {form.useCustomImage ? (
                <Field
                  label="URL da imagem personalizada"
                  value={form.customImage}
                  onChange={(value) => set({ customImage: value })}
                  placeholder="https://..."
                />
              ) : null}
              <div>
                <Label>Exibir no checkout</Label>
                <p className="mt-1 text-xs text-[#8A8299]">
                  As ofertas são exibidas na etapa Pix do checkout.
                </p>
                <div className="mt-2 flex flex-wrap gap-4">
                  {["pix", "card", "boleto"].map((method) => (
                    <CheckRow
                      key={method}
                      checked={
                        form.paymentMethods.includes(method) || form.paymentMethods.includes("all")
                      }
                      onChange={(checked) =>
                        set({
                          paymentMethods: checked
                            ? [...form.paymentMethods.filter((item) => item !== "all"), method]
                            : form.paymentMethods.filter(
                                (item) => item !== method && item !== "all",
                              ),
                        })
                      }
                      label={method === "pix" ? "Pix" : method === "card" ? "Cartão" : "Boleto"}
                    />
                  ))}
                </div>
              </div>
              <Button onClick={() => void save()} disabled={saving}>
                <Save className="size-4" /> {saving ? "Salvando..." : "Salvar oferta"}
              </Button>
            </div>
          </div>
          <BumpPreview product={selectedProduct} form={form} />
        </div>
      ) : null}

      <div className="space-y-4">
        {bumps.length ? (
          bumps.map((bump) => (
            <BumpRow
              key={bump.id}
              bump={bump}
              onEdit={() => setForm(fromBump(bump))}
              onToggle={() => void toggle(bump)}
              onDelete={() => void remove(bump)}
              onDuplicate={() => {
                const duplicate = fromBump(bump);
                delete duplicate.id;
                setForm({
                  ...duplicate,
                  title: `${bump.title} (cópia)`,
                  position: String(bumps.length + 1),
                });
              }}
            />
          ))
        ) : (
          <div className="rounded-xl border border-dashed border-[#E3DCEB] bg-white px-6 py-14 text-center">
            <BadgePercent className="mx-auto size-8 text-[#8A6FC9]" />
            <p className="mt-3 font-medium">Nenhuma oferta cadastrada.</p>
            <p className="mt-1 text-sm text-[#8A8299]">
              Crie seu primeiro Order Bump para exibi-lo no checkout.
            </p>
          </div>
        )}
      </div>
    </AdminLayout>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  placeholder,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  placeholder?: string;
}) {
  return (
    <div>
      <Label>{label}</Label>
      <Input
        type={type}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="mt-2"
      />
    </div>
  );
}

function CheckRow({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-2 text-sm text-[#4B4656]">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="size-4 accent-[#7C3AED]"
      />
      {label}
    </label>
  );
}

function BumpPreview({ product, form }: { product: Product | undefined; form: FormState }) {
  const image = form.useCustomImage && form.customImage ? form.customImage : product?.image;
  const discount = product ? getProductDiscountPercent(product.price, Number(form.salePrice)) : 0;
  return (
    <div className="h-fit rounded-xl border border-[#ECE7F2] bg-[#F7F5F9] p-4">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <Eye className="size-4 text-[#6D28D9]" /> Preview
      </div>
      <div className="overflow-hidden rounded-xl bg-[#343434] p-4 text-white">
        <div className="flex gap-3">
          <div className="grid size-20 shrink-0 place-items-center rounded bg-white">
            <img
              src={image || "/placeholder.svg"}
              alt=""
              className="max-h-full max-w-full object-contain"
            />
          </div>
          <div className="min-w-0">
            <p className="line-clamp-2 text-sm font-semibold">
              {form.title || product?.name || "Nome do produto"}
            </p>
            <p className="mt-2 text-xs text-white/60 line-through">
              {product ? formatPrice(product.price) : "R$ 0,00"}
            </p>
            <p className="text-lg font-bold">{formatPrice(Number(form.salePrice) || 0)}</p>
          </div>
        </div>
        <div className="my-4 border-t border-dashed border-cyan-300/70" />
        <p className="font-semibold">{form.headline || "Título promocional"}</p>
        <p className="mt-2 text-sm text-white/80">{form.description || "Descrição da oferta"}</p>
        <button
          type="button"
          className="mt-5 w-full rounded-full bg-cyan-400 px-3 py-3 text-sm font-bold text-white"
        >
          {form.buttonText || "APROVEITAR OFERTA"}
        </button>
      </div>
      {form.showDiscount && (form.badgeText || discount > 0) ? (
        <p className="mt-3 text-xs font-medium text-[#6D28D9]">
          Badge: {form.badgeText || `${discount}% OFF`}
        </p>
      ) : null}
    </div>
  );
}

function BumpRow({
  bump,
  onEdit,
  onToggle,
  onDelete,
  onDuplicate,
}: {
  bump: OrderBump;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
  onDuplicate: () => void;
}) {
  const discount = getProductDiscountPercent(bump.product?.price ?? 0, bump.sale_price);
  return (
    <article className="rounded-xl border border-[#ECE7F2] bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center">
        <div className="grid size-24 shrink-0 place-items-center rounded-lg bg-[#FAF8FC] p-2">
          <img
            src={bump.custom_image || bump.product?.image || "/placeholder.svg"}
            alt=""
            className="max-h-full max-w-full object-contain"
          />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold text-[#1D1921]">{bump.title}</h2>
            <StatusBadge status={bump.active ? "ativo" : "inativo"} />
          </div>
          <p className="mt-1 text-sm text-[#6D7280]">
            Produto: {bump.product?.name || "Produto não encontrado"}
          </p>
          <p className="mt-2 text-sm">
            <span className="text-[#8A8299] line-through">
              {formatPrice(bump.product?.price ?? 0)}
            </span>
            <span className="ml-2 font-semibold text-[#1D1921]">
              {formatPrice(bump.sale_price)}
            </span>
            {discount > 0 ? (
              <span className="ml-2 font-medium text-[#6D28D9]">{discount}% OFF</span>
            ) : null}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs text-[#6D7280] sm:grid-cols-3 lg:w-[250px]">
          <span>
            Posição: <strong className="text-[#1D1921]">{bump.position}</strong>
          </span>
          <span>
            Vendas: <strong className="text-[#1D1921]">0</strong>
          </span>
          <span>
            Pix:{" "}
            <strong className="text-[#1D1921]">
              {bump.payment_methods.includes("pix") ? "sim" : "não"}
            </strong>
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" onClick={onEdit}>
            <Edit3 className="size-3.5" /> Editar
          </Button>
          <Button size="sm" variant="outline" onClick={onDuplicate}>
            <Copy className="size-3.5" /> Duplicar
          </Button>
          <Button size="sm" variant="outline" onClick={onToggle}>
            {bump.active ? "Desativar" : "Ativar"}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="text-red-600 hover:text-red-700"
            onClick={onDelete}
          >
            <Trash2 className="size-3.5" /> Excluir
          </Button>
        </div>
      </div>
    </article>
  );
}
