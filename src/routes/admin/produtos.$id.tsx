import { useMemo } from "react";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Save } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, PageHeader } from "@/components/admin/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getAdminData, saveAdminData } from "@/lib/admin-data";

export const Route = createFileRoute("/admin/produtos/$id")({
  ssr: false,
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
  const { id } = Route.useParams();
  const data = getAdminData();
  const product = useMemo(() => data.products.find((item) => item.id === id), [id, data.products]);

  if (!product) {
    return (
      <AdminLayout>
        <PageHeader title="Produto não encontrado" description="O produto solicitado não foi localizado." />
      </AdminLayout>
    );
  }

  const handleSave = () => {
    const updated = data.products.map((item) => (item.id === id ? product : item));
    saveAdminData({ ...data, products: updated });
    toast.success("Produto atualizado com sucesso.");
    void navigate({ to: "/admin/produtos" });
  };

  return (
    <AdminLayout>
      <PageHeader title="Editar produto" description="Atualize as informações deste produto." />

      <div className="rounded-3xl border border-[#E9E1F1] bg-white p-6">
        <div className="grid gap-4 md:grid-cols-2">
          <div>
            <Label htmlFor="name">Nome</Label>
            <Input id="name" value={product.name} onChange={(e) => {
              product.name = e.target.value;
            }} className="mt-2" />
          </div>
          <div>
            <Label htmlFor="sku">SKU</Label>
            <Input id="sku" value={product.sku} onChange={(e) => {
              product.sku = e.target.value;
            }} className="mt-2" />
          </div>
          <div>
            <Label htmlFor="price">Preço</Label>
            <Input id="price" type="number" step="0.01" value={product.price} onChange={(e) => {
              product.price = Number(e.target.value);
            }} className="mt-2" />
          </div>
          <div>
            <Label htmlFor="stock">Estoque</Label>
            <Input id="stock" type="number" value={product.stock} onChange={(e) => {
              product.stock = Number(e.target.value);
            }} className="mt-2" />
          </div>
        </div>

        <div className="mt-6 flex justify-end gap-3">
          <Button variant="outline" className="rounded-full" onClick={() => void navigate({ to: "/admin/produtos" })}>Cancelar</Button>
          <Button className="rounded-full" onClick={handleSave}>
            <Save className="size-4" />
            Salvar alterações
          </Button>
        </div>
      </div>
    </AdminLayout>
  );
}
