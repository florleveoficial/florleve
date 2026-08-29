import { useMemo, useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { ImagePlus, Save, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, PageHeader } from "@/components/admin/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getAdminData, saveAdminData, createId, type AdminProduct } from "@/lib/admin-data";

export const Route = createFileRoute("/admin/produtos/novo")({
  ssr: false,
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
  const data = getAdminData();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    sku: "",
    category: "Cabelo",
    price: "129.90",
    compareAtPrice: "",
    stock: "25",
    lowStockThreshold: "8",
    status: "Ativo",
    image: "/banner-01-home.png",
    slug: "",
  });

  const slugValue = useMemo(() => {
    return form.name
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9\s-]/g, "")
      .trim()
      .replace(/\s+/g, "-") || "novo-produto";
  }, [form.name]);

  const handleSave = () => {
    if (!form.name.trim()) {
      toast.error("Nome do produto é obrigatório.");
      return;
    }

    if (!form.sku.trim()) {
      toast.error("SKU é obrigatório.");
      return;
    }

    const value = Number(form.price);
    if (!value || value <= 0) {
      toast.error("Preço deve ser maior que zero.");
      return;
    }

    setSaving(true);
    const product: AdminProduct = {
      id: createId("prod"),
      name: form.name.trim(),
      slug: form.slug || slugValue,
      sku: form.sku.trim(),
      category: form.category,
      price: value,
      compareAtPrice: form.compareAtPrice ? Number(form.compareAtPrice) : undefined,
      stock: Number(form.stock || 0),
      lowStockThreshold: Number(form.lowStockThreshold || 0),
      status: form.status as AdminProduct["status"],
      image: form.image,
      featured: false,
      offer: !!form.compareAtPrice,
      newArrival: false,
      bestSeller: false,
      createdAt: new Date().toISOString(),
    };

    const next = { ...data, products: [product, ...data.products] };
    saveAdminData(next);
    setSaving(false);
    toast.success("Produto cadastrado com sucesso.");
    void navigate({ to: "/admin/produtos" });
  };

  return (
    <AdminLayout>
      <PageHeader
        title="Adicionar produto"
        description="Crie um novo produto para a Flor Leve."
      />

      <div className="grid gap-6 xl:grid-cols-[1.7fr_0.9fr]">
        <div className="space-y-6">
          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <h2 className="text-lg font-semibold text-[#1D1921]">Informações</h2>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <div className="md:col-span-2">
                <Label htmlFor="name">Nome do produto *</Label>
                <Input id="name" value={form.name} onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))} placeholder="Ex: Escova Secadora 5 em 1" className="mt-2" />
              </div>
              <div>
                <Label htmlFor="slug">Slug</Label>
                <Input id="slug" value={form.slug || slugValue} onChange={(e) => setForm((prev) => ({ ...prev, slug: e.target.value }))} className="mt-2" />
              </div>
              <div>
                <Label htmlFor="sku">SKU</Label>
                <Input id="sku" value={form.sku} onChange={(e) => setForm((prev) => ({ ...prev, sku: e.target.value }))} className="mt-2" />
              </div>
              <div>
                <Label htmlFor="category">Categoria</Label>
                <select id="category" value={form.category} onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))} className="mt-2 h-11 w-full rounded-xl border border-[#E9E1F1] bg-white px-3 text-sm text-[#1D1921] outline-none focus:border-[#C5B0FD]">
                  <option>Cabelo</option>
                  <option>Beleza</option>
                  <option>Autocuidado</option>
                  <option>Acessórios</option>
                  <option>Organização</option>
                </select>
              </div>
              <div>
                <Label htmlFor="status">Status</Label>
                <select id="status" value={form.status} onChange={(e) => setForm((prev) => ({ ...prev, status: e.target.value }))} className="mt-2 h-11 w-full rounded-xl border border-[#E9E1F1] bg-white px-3 text-sm text-[#1D1921] outline-none focus:border-[#C5B0FD]">
                  <option>Ativo</option>
                  <option>Rascunho</option>
                  <option>Inativo</option>
                </select>
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <h2 className="text-lg font-semibold text-[#1D1921]">Imagens do produto</h2>
            <div className="mt-5 rounded-2xl border border-dashed border-[#D1C2E6] bg-[#FAF8FC] p-6 text-center">
              <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-[#F3E8FF] text-[#6D28D9]">
                <ImagePlus className="size-5" />
              </div>
              <p className="mt-4 text-sm text-[#4B4656]">Arraste imagens aqui</p>
              <p className="mt-1 text-xs text-[#6D7280]">ou selecionar imagens</p>
              <Button variant="outline" className="mt-4 rounded-full">Selecionar imagens</Button>
            </div>
          </div>

          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <h2 className="text-lg font-semibold text-[#1D1921]">Preço</h2>
            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <div>
                <Label htmlFor="price">Preço de venda *</Label>
                <Input id="price" type="number" step="0.01" value={form.price} onChange={(e) => setForm((prev) => ({ ...prev, price: e.target.value }))} className="mt-2" />
              </div>
              <div>
                <Label htmlFor="compareAtPrice">Preço anterior</Label>
                <Input id="compareAtPrice" type="number" step="0.01" value={form.compareAtPrice} onChange={(e) => setForm((prev) => ({ ...prev, compareAtPrice: e.target.value }))} className="mt-2" />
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
                <Input id="stock" type="number" value={form.stock} onChange={(e) => setForm((prev) => ({ ...prev, stock: e.target.value }))} className="mt-2" />
              </div>
              <div>
                <Label htmlFor="lowStockThreshold">Estoque mínimo</Label>
                <Input id="lowStockThreshold" type="number" value={form.lowStockThreshold} onChange={(e) => setForm((prev) => ({ ...prev, lowStockThreshold: e.target.value }))} className="mt-2" />
              </div>
            </div>
          </div>

          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <h2 className="text-lg font-semibold text-[#1D1921]">Organização</h2>
            <div className="mt-4 space-y-3 text-sm text-[#4B4656]">
              <label className="flex items-center gap-2"><input type="checkbox" /> Destaque</label>
              <label className="flex items-center gap-2"><input type="checkbox" /> Oferta</label>
              <label className="flex items-center gap-2"><input type="checkbox" /> Novidade</label>
              <label className="flex items-center gap-2"><input type="checkbox" /> Mais vendido</label>
            </div>
          </div>

          <div className="rounded-3xl border border-[#E9E1F1] bg-white p-5 shadow-[0_10px_24px_rgba(34,24,46,0.03)]">
            <h2 className="text-lg font-semibold text-[#1D1921]">SEO</h2>
            <div className="mt-4 space-y-3">
              <div>
                <Label htmlFor="seo-title">Título SEO</Label>
                <Input id="seo-title" value={form.name || "Flor Leve"} className="mt-2" />
              </div>
              <div>
                <Label htmlFor="seo-description">Descrição SEO</Label>
                <Input id="seo-description" value="Produto de beleza e autocuidado Flor Leve" className="mt-2" />
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="mt-8 flex flex-wrap items-center justify-end gap-3 border-t border-[#E9E1F1] pt-6">
        <Button variant="outline" className="rounded-full">Cancelar</Button>
        <Button variant="secondary" className="rounded-full">Salvar rascunho</Button>
        <Button className="rounded-full" onClick={handleSave} disabled={saving}>
          <Save className="size-4" />
          {saving ? "Salvando..." : "Salvar produto"}
        </Button>
      </div>
    </AdminLayout>
  );
}
