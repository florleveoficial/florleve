import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, type ReactNode } from "react";
import { CheckCheck, MessageCircle, Send, UserRound } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getStoreSettings, getWhatsAppUrl, type StoreSettings } from "@/lib/settings-db";
import {
  createChatConversation,
  ensureChatSession,
  getChatAvailability,
  getChatMessages,
  sendChatMessage,
  type ChatConversation,
  type ChatMessage,
} from "@/lib/chat-db";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";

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

type ContactMethod = "whatsapp" | "chat";

function ContactPage() {
  const [contactMethod, setContactMethod] = useState<ContactMethod>("chat");
  const [settings, setSettings] = useState<StoreSettings | null>(null);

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

        <div className="mx-auto mt-9 grid max-w-2xl grid-cols-2 gap-2 rounded-2xl border border-[#DDD6FE] bg-white p-2 shadow-[0_8px_25px_rgba(109,40,217,0.05)]">
          <ContactTab
            active={contactMethod === "chat"}
            icon={<MessageCircle className="size-5" />}
            onClick={() => setContactMethod("chat")}
          >
            Chat ao vivo
          </ContactTab>
          <ContactTab
            active={contactMethod === "whatsapp"}
            icon={<MessageCircle className="size-5" />}
            onClick={() => setContactMethod("whatsapp")}
          >
            WhatsApp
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
                    Entrar em contato
                  </a>
                </Button>
              ) : null}
            </section>
          ) : (
            <LiveChat />
          )}
        </div>
      </div>
    </main>
  );
}

function ContactTab({
  active,
  children,
  icon,
  onClick,
}: {
  active: boolean;
  children: string;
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
      }`}
    >
      {icon}
      {children}
    </button>
  );
}

function LiveChat() {
  const { profile, displayName } = useAuth();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [conversation, setConversation] = useState<ChatConversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [online, setOnline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    setName(
      profile
        ? `${profile.first_name} ${profile.last_name}`.trim()
        : displayName === "cliente"
          ? ""
          : displayName,
    );
    setPhone(profile?.phone ?? "");
  }, [displayName, profile]);

  useEffect(() => {
    getChatAvailability().then(setOnline);
  }, []);

  useEffect(() => {
    const conversationId = conversation?.id;
    if (!conversationId) return;

    let active = true;
    getChatMessages(conversationId)
      .then((next) => {
        if (active) setMessages(next);
      })
      .catch(() => setError("Não foi possível carregar as mensagens."));

    const channel = supabase
      .channel(`customer-chat-${conversationId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "chat_messages",
          filter: `conversation_id=eq.${conversationId}`,
        },
        (payload) => {
          const next = payload.new as ChatMessage;
          setMessages((current) =>
            current.some((item) => item.id === next.id) ? current : [...current, next],
          );
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "chat_conversations",
          filter: `id=eq.${conversationId}`,
        },
        (payload) => setConversation(payload.new as ChatConversation),
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [conversation?.id]);

  async function startConversation() {
    if (!name.trim() || !phone.trim()) {
      setError("Informe seu nome e WhatsApp para iniciar.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await ensureChatSession();
      const created = await createChatConversation(name, phone);
      setConversation(created);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível iniciar o atendimento.");
    } finally {
      setBusy(false);
    }
  }

  async function submitMessage(event: React.FormEvent) {
    event.preventDefault();
    if (!conversation || !draft.trim() || sending) return;
    setSending(true);
    setError("");
    try {
      const sent = await sendChatMessage(conversation.id, draft.trim());
      setMessages((current) =>
        current.some((item) => item.id === sent.id) ? current : [...current, sent],
      );
      setDraft("");
    } catch (cause) {
      toast.error(cause instanceof Error ? cause.message : "Não foi possível enviar a mensagem.");
    } finally {
      setSending(false);
    }
  }

  if (!conversation) {
    return (
      <section className="mx-auto w-full max-w-lg rounded-2xl border border-[#EDE9FE] bg-white p-5 text-left shadow-[0_8px_25px_rgba(109,40,217,0.08)] sm:p-7">
        <div className="text-center">
          <MessageCircle className="mx-auto size-9 text-[#7C3AED]" />
          <h2 className="mt-3 text-2xl font-semibold text-[#28232E]">Chat ao vivo</h2>
          <p className="mt-2 text-sm text-[#746C7C]">Fale com nossa equipe de atendimento.</p>
          <p
            className={`mt-3 text-xs font-semibold ${online ? "text-[#15803D]" : "text-[#8A8299]"}`}
          >
            {online ? "● Atendimento online" : "Responderemos assim que possível"}
          </p>
        </div>
        <div className="mt-6 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="chat-name">Nome *</Label>
            <Input
              id="chat-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Seu nome"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="chat-phone">WhatsApp *</Label>
            <Input
              id="chat-phone"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              placeholder="Seu WhatsApp"
              type="tel"
            />
          </div>
          {error ? <p className="text-sm text-red-600">{error}</p> : null}
          <Button
            type="button"
            onClick={startConversation}
            disabled={busy}
            className="h-12 w-full rounded-xl text-base font-bold"
          >
            {busy ? "Iniciando..." : "Iniciar conversa"}
          </Button>
        </div>
      </section>
    );
  }

  return (
    <section className="mx-auto flex h-[min(650px,75vh)] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[#EDE9FE] bg-[#F8F6FB] text-left shadow-[0_8px_25px_rgba(109,40,217,0.08)]">
      <header className="shrink-0 border-b border-[#E9E1F1] bg-white px-4 py-4 sm:px-5">
        <div className="flex items-center gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-full bg-[#EDE9FE] text-[#7C3AED]">
            <UserRound className="size-5" />
          </div>
          <div className="min-w-0">
            <h2 className="font-semibold text-[#28232E]">Atendimento Flor Leve</h2>
            <p className={`text-xs font-medium ${online ? "text-[#15803D]" : "text-[#8A8299]"}`}>
              {online ? "Online" : "Aguardando atendente"}
            </p>
          </div>
        </div>
      </header>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4 sm:p-5">
        {!messages.length ? (
          <p className="rounded-xl bg-white p-3 text-sm text-[#746C7C]">
            Recebemos sua mensagem. Nossa equipe responderá assim que possível.
          </p>
        ) : null}
        {messages.map((item) => (
          <div
            key={item.id}
            className={`flex ${item.sender_type === "customer" ? "justify-end" : "justify-start"}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm shadow-sm ${item.sender_type === "customer" ? "rounded-br-md bg-[#EDE9FE] text-[#30213F]" : "rounded-bl-md bg-white text-[#3F3748]"}`}
            >
              {item.sender_type === "agent" ? (
                <p className="mb-1 text-[11px] font-semibold text-[#7C3AED]">Atendente Flor Leve</p>
              ) : null}
              <p className="whitespace-pre-wrap break-words">{item.message}</p>
              <p className="mt-1 flex items-center justify-end gap-1 text-[10px] text-[#8A8299]">
                {new Date(item.created_at).toLocaleTimeString("pt-BR", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
                {item.sender_type === "customer" ? <CheckCheck className="size-3" /> : null}
              </p>
            </div>
          </div>
        ))}
      </div>
      <form
        onSubmit={submitMessage}
        className="flex shrink-0 items-center gap-2 border-t border-[#E9E1F1] bg-white p-3 sm:p-4"
      >
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          placeholder="Digite sua mensagem..."
          maxLength={4000}
          className="min-w-0 rounded-xl"
        />
        <Button
          type="submit"
          disabled={!draft.trim() || sending}
          aria-label="Enviar mensagem"
          className="size-11 shrink-0 rounded-xl p-0"
        >
          <Send className="size-4" />
        </Button>
      </form>
      {error ? <p className="bg-white px-4 pb-3 text-xs text-red-600">{error}</p> : null}
    </section>
  );
}
