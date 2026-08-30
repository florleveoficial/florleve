import { createFileRoute } from "@tanstack/react-router";
import { Save } from "lucide-react";
import { AdminLayout, PageHeader } from "@/components/admin/AdminLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getAdminData, saveAdminData } from "@/lib/admin-data";

export const Route = createFileRoute("/admin/configuracoes")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Configurações — Flor Leve Admin" },
      { name: "description", content: "Configuração geral da loja." },
    ],
  }),
  component: SettingsPage,
});

function SettingsPage() {
  const data = getAdminData();
  const settings = data.settings;

  const handleSave = () => {
    saveAdminData({ ...data, settings });
  };

  return (
    <AdminLayout>
      <PageHeader title="Configurações" description="Ajuste as configurações gerais da sua loja." />

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-3xl border border-[#E9E1F1] bg-white p-6">
          <div className="space-y-5">
            <div>
              <Label htmlFor="store-name">Nome da loja</Label>
              <Input
                id="store-name"
                value={settings.storeName ?? settings.name}
                onChange={(e) => {
                  settings.storeName = e.target.value;
                  settings.name = e.target.value;
                }}
                className="mt-2"
              />
            </div>
            <div>
              <Label htmlFor="store-email">E-mail comercial</Label>
              <Input
                id="store-email"
                value={settings.email}
                onChange={(e) => {
                  settings.email = e.target.value;
                }}
                className="mt-2"
              />
            </div>
            <div>
              <Label htmlFor="store-phone">Telefone</Label>
              <Input
                id="store-phone"
                value={settings.phone}
                onChange={(e) => {
                  settings.phone = e.target.value;
                }}
                className="mt-2"
              />
            </div>
          </div>
        </div>

        <div className="rounded-3xl border border-[#E9E1F1] bg-white p-6">
          <div className="space-y-5">
            <div>
              <Label htmlFor="currency">Moeda</Label>
              <Input
                id="currency"
                value={settings.currency}
                onChange={(e) => {
                  settings.currency = e.target.value;
                }}
                className="mt-2"
              />
            </div>
            <div>
              <Label htmlFor="shipping">Frete grátis acima de</Label>
              <Input
                id="shipping"
                value={settings.freeShippingAbove}
                onChange={(e) => {
                  settings.freeShippingAbove = Number(e.target.value);
                }}
                className="mt-2"
              />
            </div>
            <div>
              <Label htmlFor="tax">Imposto</Label>
              <Input
                id="tax"
                value={settings.tax}
                onChange={(e) => {
                  settings.tax = Number(e.target.value);
                }}
                className="mt-2"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="mt-6 flex justify-end">
        <Button className="rounded-full" onClick={handleSave}>
          <Save className="size-4" />
          Salvar configurações
        </Button>
      </div>
    </AdminLayout>
  );
}
