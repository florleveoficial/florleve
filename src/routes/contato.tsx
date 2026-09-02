import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { Mail, MessageCircle, Send, FileText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { getStoreSettings, getWhatsAppUrl, type StoreSettings } from "@/lib/settings-db";

export const Route = createFileRoute("/contato")({
  head: () => ({
    meta: [
      { title: "Contato — Flor Leve" },
      {
        name: "description",
        content:
          "Fale com a equipe da Flor Leve: dúvidas sobre produtos, pedidos, pagamentos e entregas.",
      },
      { property: "og:title", content: "Contato — Flor Leve" },
      { property: "og:description", content: "Fale com a equipe da Flor Leve." },
    ],
  }),
  component: ContactPage,
});

type ContactMethod = "whatsapp" | "email" | "form";

function ContactPage() {
  const [contactMethod, setContactMethod] = useState<ContactMethod>("whatsapp");
  const [settings, setSettings] = useState<StoreSettings | null>(null);

  useEffect(() => {
    getStoreSettings()
      .then(setSettings)
      .catch(() => setSettings(null));
  }, []);

  const whatsapp = settings?.whatsapp?.trim() || "";
  const email = settings?.email?.trim() || "";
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
          Na Flor Leve, queremos tornar sua experiência de compra simples e tranquila. Nossa equipe
          está disponível para ajudar com dúvidas sobre produtos, pedidos, pagamentos e entregas.
        </p>
        <p className="mt-2 text-sm leading-7 text-[#746C7C] sm:text-base">
          Escolha abaixo a melhor forma de falar com a gente.
        </p>

        <div className="mx-auto mt-9 grid max-w-2xl grid-cols-2 gap-2 rounded-2xl border border-[#DDD6FE] bg-white p-2 shadow-[0_8px_25px_rgba(109,40,217,0.05)]">
          <ContactTab
            active={contactMethod === "whatsapp"}
            icon={<MessageCircle className="size-5" />}
            onClick={() => setContactMethod("whatsapp")}
          >
            WhatsApp
          </ContactTab>
          <ContactTab
            active={contactMethod === "email"}
            icon={<Mail className="size-5" />}
            onClick={() => setContactMethod("email")}
          >
            E-mail
          </ContactTab>
          <ContactTab
            active={contactMethod === "form"}
            className="col-span-2"
            icon={<FileText className="size-5" />}
            onClick={() => setContactMethod("form")}
          >
            Formulário de Contato
          </ContactTab>
        </div>

        <div className="mx-auto mt-10 max-w-2xl">
          {contactMethod === "whatsapp" ? (
            <section aria-labelledby="whatsapp-title">
              <MessageCircle className="mx-auto size-8 text-[#7C3AED]" />
              <h2 id="whatsapp-title" className="mt-3 text-2xl font-semibold sm:text-3xl">
                WhatsApp
              </h2>
              <p className="mt-3 text-base text-[#746C7C]">
                {whatsapp || "WhatsApp não configurado no momento."}
              </p>
              {whatsappLink ? (
                <Button asChild className="mt-7 h-12 rounded-xl px-8 text-base font-bold">
                  <a href={whatsappLink} target="_blank" rel="noopener noreferrer">
                    Entrar em Contato
                  </a>
                </Button>
              ) : null}
            </section>
          ) : null}

          {contactMethod === "email" ? (
            <section aria-labelledby="email-title">
              <Mail className="mx-auto size-8 text-[#7C3AED]" />
              <h2 id="email-title" className="mt-3 text-2xl font-semibold sm:text-3xl">
                E-mail
              </h2>
              <p className="mt-3 break-all text-base text-[#746C7C]">
                {email || "E-mail não configurado no momento."}
              </p>
              {email ? (
                <Button asChild className="mt-7 h-12 rounded-xl px-8 text-base font-bold">
                  <a
                    href={`mailto:${email}?subject=${encodeURIComponent("Atendimento Flor Leve")}`}
                  >
                    Enviar e-mail
                  </a>
                </Button>
              ) : null}
            </section>
          ) : null}

          {contactMethod === "form" ? (
            <ContactForm
              onUnavailable={() => toast.info("O envio do formulário ainda não está conectado.")}
            />
          ) : null}
        </div>
      </div>
    </main>
  );
}

function ContactTab({
  active,
  children,
  className = "",
  icon,
  onClick,
}: {
  active: boolean;
  children: string;
  className?: string;
  icon: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`flex min-h-12 items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold transition-colors sm:text-base ${
        active
          ? "bg-[#7C3AED] text-white"
          : "text-[#746C7C] hover:bg-[#F8F3FF] hover:text-[#7C3AED]"
      } ${className}`}
    >
      {icon}
      {children}
    </button>
  );
}

function ContactForm({ onUnavailable }: { onUnavailable: () => void }) {
  return (
    <form
      className="space-y-5 rounded-2xl border border-[#EDE9FE] bg-white p-5 text-left shadow-[0_8px_25px_rgba(109,40,217,0.05)] sm:p-7"
      onSubmit={(event) => {
        event.preventDefault();
        onUnavailable();
      }}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="contact-name">Nome</Label>
          <Input id="contact-name" name="name" required placeholder="Seu nome" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="contact-email">E-mail</Label>
          <Input
            id="contact-email"
            name="email"
            type="email"
            required
            placeholder="voce@email.com"
          />
        </div>
      </div>
      <div className="grid gap-5 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="contact-whatsapp">WhatsApp</Label>
          <Input id="contact-whatsapp" name="whatsapp" type="tel" placeholder="Seu WhatsApp" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="contact-subject">Assunto</Label>
          <Input id="contact-subject" name="subject" required placeholder="Como podemos ajudar?" />
        </div>
      </div>
      <div className="space-y-2">
        <Label htmlFor="contact-message">Mensagem</Label>
        <Textarea
          id="contact-message"
          name="message"
          required
          rows={6}
          placeholder="Escreva sua mensagem..."
        />
      </div>
      <Button
        type="submit"
        className="h-12 w-full rounded-xl text-base font-bold sm:w-auto sm:px-8"
      >
        <Send className="mr-2 size-4" />
        Enviar mensagem
      </Button>
    </form>
  );
}
