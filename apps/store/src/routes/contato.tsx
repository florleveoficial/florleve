import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { MessageCircle } from "lucide-react";
import { Button } from "@florleve/shared/components/ui/button";
import { getStoreSettings, DEFAULT_SETTINGS, getWhatsAppUrl, type StoreSettings } from "@florleve/shared/lib/settings-db";

export const Route = createFileRoute("/contato")({
  head: () => ({
    meta: [
      { title: "Contato — Flor Leve" },
      {
        name: "description",
        content: "Fale em tempo real com a equipe de atendimento da Flor Leve.",
      },
    ],
  }),
  component: ContactPage,
});

function ContactPage() {
  const [settings, setSettings] = useState<StoreSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    getStoreSettings()
      .then(setSettings)
      .catch(() => setSettings(null));
  }, []);

  const whatsapp = settings?.whatsapp?.trim() || "";
  const whatsappUrl = getWhatsAppUrl(whatsapp);
  const whatsappLink = whatsappUrl
    ? `${whatsappUrl}?text=${encodeURIComponent("Olá! Vim pelo site da Flor Leve e preciso de atendimento.")}`
    : "";

  return (
    <main className="container-page flex justify-center py-12 sm:py-16">
      <div className="w-full max-w-3xl text-center">
        <p className="eyebrow">Atendimento Flor Leve</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">
          Atendimento ao Cliente
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-sm leading-7 text-[#746C7C] sm:text-base">
          Nossa equipe está disponível para ajudar com dúvidas sobre produtos, pedidos, pagamentos e
          entregas.
        </p>

        <section className="mx-auto mt-10 max-w-2xl" aria-labelledby="whatsapp-title">
          <MessageCircle className="mx-auto size-8 text-[#7C3AED]" />
          <h2 id="whatsapp-title" className="mt-3 text-2xl font-semibold sm:text-3xl">
            WhatsApp
          </h2>
          <p className="mt-3 text-base text-[#746C7C]">
            {whatsapp || "WhatsApp não configurado no momento."}
          </p>
          <p className="mt-2 text-sm text-[#746C7C]">
            Atendimento de segunda a sexta, das 9h às 18h.
          </p>
          <p className="mt-1 text-sm text-[#746C7C]">
            E-mail:{" "}
            <a href="mailto:contato@florleve.com.br" className="font-medium text-[#7C3AED]">
              contato@florleve.com.br
            </a>
          </p>
          {whatsappLink ? (
            <Button asChild className="mt-7 h-12 rounded-xl px-8 text-base font-bold">
              <a href={whatsappLink} target="_blank" rel="noopener noreferrer">
                Entrar em contato
              </a>
            </Button>
          ) : null}
        </section>
      </div>
    </main>
  );
}
