import { useState } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, PageHeader } from "@/components/admin/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getAdminCategories, getAdminProductById, updateProduct } from "@/lib/catalog-db";

export const Route = createFileRoute("/admin/produtos/$id")({
  ssr: false,
  loader: async ({ params }) => {
    const [product, categories] = await Promise.all([getAdminProductById(params.id), getAdminCategories()]);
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
  const [form, setForm] = useState({
    name: product?.name ?? "",
    sku: product?.sku ?? "",
    price: String(product?.price ?? 0),
    stock: String(product?.stock ?? 0),
    low_stock_threshold: String(product?.low_stock_threshold ?? 0),
    category_id: product?.category_id ?? categories[0]?.id ?? "",
    status: product?.status ?? "active",
    short_description: product?.short_description ?? "",
    description: product?.description ?? "",
  });

  if (!product) {
    return (
      <AdminLayout>
        <PageHeader title="Produto não encontrado" description="O produto solicitado não foi localizado." />
      </AdminLayout>
    );
  }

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
      await updateProduct(product.id, {
        name: form.name.trim(),
        sku: form.sku.trim(),
        price: Number(form.price || 0),
        stock: Number(form.stock || 0),
        low_stock_threshold: Number(form.low_stock_threshold || 0),
        category_id: form.category_id,
        status: form.status,
        short_description: form.short_description.trim() || form.name.trim(),
        description: form.description.trim() || form.short_description.trim() || form.name.trim(),
      });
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
        <div className="grid gap-4 md:grid-cols-2">
          <div className="md:col-span-2">
            <Label htmlFor="name">Nome</Label>
            <Input id="name" value={form.name} onChange={(e) => setForm((prev) => ({ ...prev, name: e.target.value }))} className="mt-2" />
          </div>
          <div>
            <Label htmlFor="sku">SKU</Label>
            <Input id="sku" value={form.sku} onChange={(e) => setForm((prev) => ({ ...prev, sku: e.target.value }))} className="mt-2" />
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
                <option key={category.id} value={category.id}>{category.name}</option>
              ))}
            </select>
          </div>
          <div>
            <Label htmlFor="price">Preço</Label>
            <Input id="price" type="number" step="0.01" value={form.price} onChange={(e) => setForm((prev) => ({ ...prev, price: e.target.value }))} className="mt-2" />
          </div>
          <div>
            <Label htmlFor="stock">Estoque</Label>
            <Input id="stock" type="number" value={form.stock} onChange={(e) => setForm((prev) => ({ ...prev, stock: e.target.value }))} className="mt-2" />
          </div>
          <div>
            <Label htmlFor="low-stock">Alerta de estoque</Label>
            <Input id="low-stock" type="number" value={form.low_stock_threshold} onChange={(e) => setForm((prev) => ({ ...prev, low_stock_threshold: e.target.value }))} className="mt-2" />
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
            <Input id="short-description" value={form.short_description} onChange={(e) => setForm((prev) => ({ ...prev, short_description: e.target.value }))} className="mt-2" />
          </div>
          <div className="md:col-span-2">
            <Label htmlFor="description">Descrição</Label>
            <textarea
              id="description"
              value={form.description}
              onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
              rows={5}
              className="mt-2 w-full rounded-xl border border-[#E9E1F1] bg-white px-3 py-2 text-sm text-[#1D1921] outline-none focus:border-[#C5B0FD]"
            />
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-3">
          <Button variant="outline" className="rounded-full" onClick={() => void navigate({ to: "/admin/produtos" })}>Cancelar</Button>
          <Button className="rounded-full" onClick={() => void handleSave()} disabled={saving}>
            <Save className="size-4" />
            {saving ? "Salvando..." : "Salvar alterações"}
          </Button>
        </div>
      </div>
    </AdminLayout>
  );
}
