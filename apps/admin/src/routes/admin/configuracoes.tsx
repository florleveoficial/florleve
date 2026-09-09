import { useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { ImagePlus, Save } from "lucide-react";
import { toast } from "sonner";
import { AdminLayout, PageHeader } from "@/components/admin/AdminLayout";
import { Button } from "@florleve/shared/components/ui/button";
import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";
import { fileToDataUrl } from "@florleve/shared/lib/catalog-db";
import { uploadBrandingFile } from "@/lib/branding-upload";
import {
  DEFAULT_SETTINGS,
  getStoreSettings,
  saveStoreSettings,
  type StoreSettings,
} from "@florleve/shared/lib/settings-db";
import { notifySettingsChanged } from "@florleve/shared/lib/site-branding";
import { getErrorMessage, logUnknownError } from "@florleve/shared/lib/utils";

export const Route = createFileRoute("/admin/configuracoes")({
  ssr: false,
  loader: async () => getStoreSettings(),
  head: () => ({
    meta: [
      { title: "Configurações — Flor Leve Admin" },
      { name: "description", content: "Configurações gerais da loja Flor Leve." },
    ],
  }),
  component: SettingsPage,
});

function Field({
  id,
  label,
  value,
  onChange,
  placeholder,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  return (
    <div>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-2"
        placeholder={placeholder}
      />
    </div>
  );
}

function SettingsPage() {
  const initial = Route.useLoaderData();
  const [form, setForm] = useState<StoreSettings>(initial);
  const [saving, setSaving] = useState(false);
  const [processingImages, setProcessingImages] = useState(0);
  const [imagePreviews, setImagePreviews] = useState<Partial<Record<"logo" | "favicon", string>>>({});
  const [failedImages, setFailedImages] = useState<Partial<Record<"logo" | "favicon", boolean>>>({});
  const logoRef = useRef<HTMLInputElement>(null);
  const faviconRef = useRef<HTMLInputElement>(null);

  const set = (patch: Partial<StoreSettings>) => setForm((prev) => ({ ...prev, ...patch }));

  // Preview stays separate from values eligible for persistence.
  const handleBrandingFile = async (file: File, kind: "favicon" | "logo") => {
    setProcessingImages((count) => count + 1);
    setFailedImages(prev => ({ ...prev, [kind]: true }));
    try {
      // Unsupported preview formats (e.g. ICO) must not block a valid upload.
      const preview = await fileToDataUrl(file).catch(() => null);
      if (preview) setImagePreviews(prev => ({ ...prev, [kind]: preview }));
      const publicUrl = await uploadBrandingFile(file, kind);
      set({ [kind]: publicUrl } as Partial<StoreSettings>);
      setImagePreviews(prev => ({ ...prev, [kind]: publicUrl }));
      setFailedImages(prev => ({ ...prev, [kind]: false }));
    } catch (uploadError) {
      logUnknownError(`settings-${kind}-upload`, uploadError);
      toast.error("Não foi possível enviar a imagem ao Storage. Selecione o arquivo novamente para tentar; o branding não foi salvo.");
    } finally {
      setProcessingImages((count) => Math.max(0, count - 1));
    }
  };

  const handleLogoFile = async (file: File) => {
    await handleBrandingFile(file, "logo");
  };

  const handleFaviconFile = async (file: File) => {
    await handleBrandingFile(file, "favicon");
  };

  const handleSave = async () => {
    if (processingImages > 0) {
      toast.error("Aguarde o processamento das imagens antes de salvar.");
      return;
    }

    if (failedImages.logo || failedImages.favicon) {
      toast.error("Conclua o envio das imagens antes de salvar as configurações.");
      return;
    }
    setSaving(true);
    try {
      await saveStoreSettings({
        logo: form.logo ?? "",
        favicon: form.favicon ?? "",
        storeName: form.storeName ?? DEFAULT_SETTINGS.storeName,
        whatsapp: form.whatsapp ?? "",
        email: form.email ?? "",
        instagram: form.instagram ?? "",
        tiktok: form.tiktok ?? "",
        facebook: form.facebook ?? "",
        aboutText: form.aboutText ?? "",
        paymentFeeCreditOneTime: Number(form.paymentFeeCreditOneTime ?? 0),
        paymentFeeCreditInstallments: Number(form.paymentFeeCreditInstallments ?? 0),
        paymentFeeDebit: Number(form.paymentFeeDebit ?? 0),
      });
      toast.success("Configurações salvas com sucesso.");
      // Avisa a loja (mesma SPA) para recarregar o favicon/nome sem reload.
      notifySettingsChanged();
    } catch (error) {
      logUnknownError("settings-save", error);
      toast.error(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AdminLayout>
      <PageHeader title="Configurações" description="Ajuste as configurações gerais da sua loja." />

      <div className="space-y-6">
        <section className="rounded-xl border border-[#ECE7F2] bg-white p-5">
          <h2 className="mb-4 text-base font-semibold text-[#1D1921]">Loja</h2>
          <div className="space-y-5">
            <Field
              id="store-name"
              label="Nome da loja"
              value={form.storeName ?? ""}
              onChange={(v) => set({ storeName: v })}
            />

            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <Label>Logo</Label>
                <div className="mt-2 flex items-center gap-3">
                  {(imagePreviews.logo || form.logo) ? (
                    <img
                      src={imagePreviews.logo || form.logo}
                      alt="Logo"
                      className="h-12 w-12 rounded-lg border border-[#F0EAF7] object-contain"
                    />
                  ) : (
                    <div className="grid h-12 w-12 place-items-center rounded-lg border border-dashed border-[#E3DCEB] bg-[#FAF8FC] text-[#C4B8D6]">
                      <ImagePlus className="size-5" />
                    </div>
                  )}
                  <input
                    ref={logoRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/svg+xml"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleLogoFile(file);
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="rounded-full"
                    onClick={() => logoRef.current?.click()}
                  >
                    Escolher logo
                  </Button>
                </div>
              </div>

              <div>
                <Label>Favicon</Label>
                <div className="mt-2 flex items-center gap-3">
                  {(imagePreviews.favicon || form.favicon) ? (
                    <img
                      src={imagePreviews.favicon || form.favicon}
                      alt="Favicon"
                      className="h-8 w-8 rounded border border-[#F0EAF7] object-contain"
                    />
                  ) : (
                    <div className="grid h-8 w-8 place-items-center rounded border border-dashed border-[#E3DCEB] bg-[#FAF8FC] text-[#C4B8D6]">
                      <ImagePlus className="size-4" />
                    </div>
                  )}
                  <input
                    ref={faviconRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/svg+xml,image/x-icon"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleFaviconFile(file);
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="rounded-full"
                    onClick={() => faviconRef.current?.click()}
                  >
                    Escolher favicon
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-[#ECE7F2] bg-white p-5">
          <h2 className="mb-1 text-base font-semibold text-[#1D1921]">Financeiro</h2>
          <p className="mb-4 text-sm text-[#6D7280]">
            Taxas usadas para estimar a margem dos pedidos. Elas ficam congeladas em novos pedidos.
          </p>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <Field
              id="fee-credit-one-time"
              label="Cartão de crédito à vista (%)"
              value={String(form.paymentFeeCreditOneTime ?? 0)}
              onChange={(value) =>
                set({ paymentFeeCreditOneTime: Number(value.replace(",", ".")) || 0 })
              }
            />
            <Field
              id="fee-credit-installments"
              label="Cartão de crédito parcelado (%)"
              value={String(form.paymentFeeCreditInstallments ?? 0)}
              onChange={(value) =>
                set({ paymentFeeCreditInstallments: Number(value.replace(",", ".")) || 0 })
              }
            />
            <Field
              id="fee-debit"
              label="Cartão de débito (%)"
              value={String(form.paymentFeeDebit ?? 0)}
              onChange={(value) => set({ paymentFeeDebit: Number(value.replace(",", ".")) || 0 })}
            />
          </div>
        </section>

        <section className="rounded-xl border border-[#ECE7F2] bg-white p-5">
          <h2 className="mb-4 text-base font-semibold text-[#1D1921]">Contato</h2>
          <div className="grid gap-5 sm:grid-cols-2">
            <Field
              id="contact-email"
              label="E-mail"
              value={form.email ?? ""}
              onChange={(v) => set({ email: v })}
              placeholder="contato@florleve.com"
            />
            <Field
              id="contact-whatsapp"
              label="WhatsApp"
              value={form.whatsapp ?? ""}
              onChange={(v) => set({ whatsapp: v })}
              placeholder="+55 (11) 99999-0000"
            />
          </div>
        </section>

        <section className="rounded-xl border border-[#ECE7F2] bg-white p-5">
          <h2 className="mb-4 text-base font-semibold text-[#1D1921]">Redes sociais</h2>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            <Field
              id="social-instagram"
              label="Instagram"
              value={form.instagram ?? ""}
              onChange={(v) => set({ instagram: v })}
            />
            <Field
              id="social-facebook"
              label="Facebook"
              value={form.facebook ?? ""}
              onChange={(v) => set({ facebook: v })}
            />
            <Field
              id="social-tiktok"
              label="TikTok"
              value={form.tiktok ?? ""}
              onChange={(v) => set({ tiktok: v })}
            />
          </div>
        </section>

        <div className="flex justify-end">
          <Button
            className="rounded-full"
            onClick={() => void handleSave()}
            disabled={saving || processingImages > 0}
          >
            <Save className="size-4" />
            {saving ? "Salvando..." : "Salvar configurações"}
          </Button>
        </div>
      </div>
    </AdminLayout>
  );
}
