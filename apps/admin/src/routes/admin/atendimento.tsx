import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Check, MessageCircle, UserPlus, X } from "lucide-react";
import { AdminLayout, PageHeader } from "@/components/admin/AdminLayout";
import { Button } from "@florleve/shared/components/ui/button";
import { Input } from "@florleve/shared/components/ui/input";
import { Label } from "@florleve/shared/components/ui/label";
import { useAuth } from "@florleve/shared/lib/auth";
import {
  claimChatConversation,
  closeChatConversation,
  deleteChatAgent,
  getChatAgents,
  getChatConversations,
  getChatMessages,
  saveChatAgent,
  sendChatMessage,
  setChatAgentOnline,
  updateChatAgent,
  type ChatAgent,
  type ChatConversation,
  type ChatMessage,
} from "@/lib/chat-db";
import { supabase } from "@florleve/shared/integrations/supabase/client";

export const Route = createFileRoute("/admin/atendimento")({
  component: SupportAdminPage,
});

type Tab = "conversations" | "agents";

function SupportAdminPage() {
  const { isAdmin, user } = useAuth();
  const [tab, setTab] = useState<Tab>("conversations");
  const [agents, setAgents] = useState<ChatAgent[]>([]);
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [selected, setSelected] = useState<ChatConversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [agent, setAgent] = useState<ChatAgent | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [nextAgents, nextConversations] = await Promise.all([
        getChatAgents(),
        getChatConversations(),
      ]);
      setAgents(nextAgents);
      setConversations(nextConversations);
      const currentAgent = nextAgents.find(
        (item) =>
          item.user_id === user?.id || item.email.toLowerCase() === user?.email?.toLowerCase(),
      );
      setAgent(currentAgent ?? null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível carregar o atendimento.");
    } finally {
      setLoading(false);
    }
  }, [user?.email, user?.id]);

  useEffect(() => {
    void refresh();
    const channel = supabase
      .channel("admin-support-inbox")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "chat_conversations" },
        () => void refresh(),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "chat_messages" },
        () => void refresh(),
      )
      .subscribe();
    return () => void supabase.removeChannel(channel);
  }, [isAdmin, refresh, user?.id]);

  useEffect(() => {
    if (isAdmin || agent?.approval_status !== "approved") return;
    void setChatAgentOnline(true).catch(() => undefined);
    return () => void setChatAgentOnline(false).catch(() => undefined);
  }, [agent?.approval_status, isAdmin]);

  async function selectConversation(item: ChatConversation) {
    setSelected(item);
    setError("");
    try {
      setMessages(await getChatMessages(item.id));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Não foi possível carregar as mensagens.");
    }
  }

  if (!isAdmin && agent?.approval_status !== "approved") {
    return (
      <AdminLayout>
        <div className="rounded-2xl border border-[#E9E1F1] bg-white p-6 text-sm text-[#6D7280]">
          Acesso disponível somente para administradores e atendentes aprovados.
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout>
      <PageHeader title="Atendimento" description="Gerencie conversas e atendentes aprovados." />
      <div className="mb-5 flex gap-2 border-b border-[#E9E1F1]">
        <button
          type="button"
          onClick={() => setTab("conversations")}
          className={`border-b-2 px-3 py-3 text-sm font-semibold ${tab === "conversations" ? "border-[#7C3AED] text-[#6D28D9]" : "border-transparent text-[#6D7280]"}`}
        >
          Conversas
        </button>
        {isAdmin ? (
          <button
            type="button"
            onClick={() => setTab("agents")}
            className={`border-b-2 px-3 py-3 text-sm font-semibold ${tab === "agents" ? "border-[#7C3AED] text-[#6D28D9]" : "border-transparent text-[#6D7280]"}`}
          >
            Atendentes
          </button>
        ) : null}
      </div>
      {error ? <p className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p> : null}
      {tab === "agents" && isAdmin ? (
        <AgentsPanel agents={agents} onRefresh={refresh} />
      ) : (
        <ConversationsPanel
          conversations={conversations}
          selected={selected}
          messages={messages}
          agent={agent}
          isAdmin={isAdmin}
          loading={loading}
          onSelect={selectConversation}
          onRefresh={refresh}
          onMessages={setMessages}
          onSelected={setSelected}
        />
      )}
    </AdminLayout>
  );
}

function AgentsPanel({
  agents,
  onRefresh,
}: {
  agents: ChatAgent[];
  onRefresh: () => Promise<void>;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [saving, setSaving] = useState(false);
  async function addAgent(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    try {
      await saveChatAgent({
        display_name: name.trim(),
        email: email.trim().toLowerCase(),
        approval_status: "pending",
      });
      setName("");
      setEmail("");
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }
  return (
    <div className="space-y-5">
      <form
        onSubmit={addAgent}
        className="grid gap-3 rounded-2xl border border-[#E9E1F1] bg-white p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
      >
        <div className="space-y-2">
          <Label htmlFor="agent-name">Nome</Label>
          <Input
            id="agent-name"
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Nome do atendente"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="agent-email">E-mail/login interno</Label>
          <Input
            id="agent-email"
            required
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="atendente@florleve.com"
          />
        </div>
        <Button disabled={saving} type="submit">
          <UserPlus className="mr-2 size-4" />
          Adicionar
        </Button>
      </form>
      <div className="overflow-hidden rounded-2xl border border-[#E9E1F1] bg-white">
        {agents.map((item) => (
          <div
            key={item.id}
            className="flex flex-col gap-3 border-b border-[#F1ECF8] p-4 last:border-0 sm:flex-row sm:items-center sm:justify-between"
          >
            <div>
              <p className="font-semibold text-[#28232E]">{item.display_name}</p>
              <p className="text-sm text-[#6D7280]">
                {item.email} · {new Date(item.created_at).toLocaleDateString("pt-BR")}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Status status={item.approval_status} />
              {item.approval_status !== "approved" ? (
                <Button
                  size="sm"
                  onClick={() =>
                    void updateChatAgent(item.id, { approval_status: "approved" }).then(onRefresh)
                  }
                >
                  Aprovar
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void updateChatAgent(item.id, {
                      approval_status: "blocked",
                      is_online: false,
                    }).then(onRefresh)
                  }
                >
                  Bloquear
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => void deleteChatAgent(item.id).then(onRefresh)}
              >
                <X className="size-4" />
              </Button>
            </div>
          </div>
        ))}
        {!agents.length ? (
          <p className="p-6 text-sm text-[#6D7280]">Nenhum atendente cadastrado.</p>
        ) : null}
      </div>
    </div>
  );
}

function ConversationsPanel({
  conversations,
  selected,
  messages,
  agent,
  isAdmin,
  loading,
  onSelect,
  onRefresh,
  onMessages,
  onSelected,
}: {
  conversations: ChatConversation[];
  selected: ChatConversation | null;
  messages: ChatMessage[];
  agent: ChatAgent | null;
  isAdmin: boolean;
  loading: boolean;
  onSelect: (item: ChatConversation) => Promise<void>;
  onRefresh: () => Promise<void>;
  onMessages: (messages: ChatMessage[]) => void;
  onSelected: (conversation: ChatConversation | null) => void;
}) {
  return (
    <div className="grid min-h-[620px] overflow-hidden rounded-2xl border border-[#E9E1F1] bg-white lg:grid-cols-[280px_minmax(0,1fr)]">
      <div className="border-b border-[#E9E1F1] lg:border-b-0 lg:border-r">
        <div className="border-b border-[#F1ECF8] p-4 font-semibold">Conversas</div>
        {loading ? (
          <p className="p-4 text-sm text-[#6D7280]">Carregando...</p>
        ) : (
          conversations.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => void onSelect(item)}
              className={`block w-full border-b border-[#F1ECF8] p-4 text-left ${selected?.id === item.id ? "bg-[#F8F3FF]" : "hover:bg-[#FBFAFD]"}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-[#28232E]">{item.customer_name}</span>
                <Status status={item.status} />
              </div>
              <p className="mt-1 truncate text-xs text-[#6D7280]">{item.customer_phone}</p>
            </button>
          ))
        )}
      </div>
      <ConversationDetail
        conversation={selected}
        messages={messages}
        agent={agent}
        isAdmin={isAdmin}
        onRefresh={onRefresh}
        onMessages={onMessages}
        onSelected={onSelected}
      />
    </div>
  );
}

function ConversationDetail({
  conversation,
  messages,
  agent,
  isAdmin,
  onRefresh,
  onMessages,
  onSelected,
}: {
  conversation: ChatConversation | null;
  messages: ChatMessage[];
  agent: ChatAgent | null;
  isAdmin: boolean;
  onRefresh: () => Promise<void>;
  onMessages: (messages: ChatMessage[]) => void;
  onSelected: (conversation: ChatConversation | null) => void;
}) {
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  if (!conversation)
    return (
      <div className="grid place-items-center p-8 text-center text-sm text-[#6D7280]">
        <MessageCircle className="mb-3 size-8 text-[#A78BFA]" />
        Selecione uma conversa.
      </div>
    );
  const activeConversation = conversation;
  const canReply =
    isAdmin ||
    (agent?.approval_status === "approved" && activeConversation.assigned_agent_id === agent.id);
  async function claim() {
    setBusy(true);
    try {
      const claimed = await claimChatConversation(activeConversation.id);
      onSelected(claimed);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }
  async function close() {
    setBusy(true);
    try {
      const closed = await closeChatConversation(activeConversation.id);
      onSelected(closed);
      await onRefresh();
    } finally {
      setBusy(false);
    }
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!draft.trim() || !canReply) return;
    setBusy(true);
    try {
      const sent = await sendChatMessage(activeConversation.id, draft.trim());
      onMessages([...messages, sent]);
      setDraft("");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="flex min-w-0 flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E9E1F1] p-4">
        <div>
          <h2 className="font-semibold">{conversation.customer_name}</h2>
          <p className="text-xs text-[#6D7280]">WhatsApp: {conversation.customer_phone}</p>
        </div>
        <div className="flex gap-2">
          {conversation.status === "waiting" ? (
            <Button
              size="sm"
              onClick={() => void claim()}
              disabled={busy || (!isAdmin && agent?.approval_status !== "approved")}
            >
              Assumir conversa
            </Button>
          ) : null}
          {conversation.status !== "closed" ? (
            <Button size="sm" variant="outline" onClick={() => void close()} disabled={busy}>
              Finalizar
            </Button>
          ) : null}
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto bg-[#F8F6FB] p-4">
        {messages.map((item) => (
          <div
            key={item.id}
            className={`flex ${item.sender_type === "agent" ? "justify-start" : "justify-end"}`}
          >
            <div
              className={`max-w-[80%] rounded-2xl px-3 py-2 text-sm ${item.sender_type === "agent" ? "bg-white" : "bg-[#EDE9FE]"}`}
            >
              <p>{item.message}</p>
              <time className="mt-1 block text-right text-[10px] text-[#8A8299]">
                {new Date(item.created_at).toLocaleTimeString("pt-BR", {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </time>
            </div>
          </div>
        ))}
      </div>
      <form onSubmit={submit} className="flex gap-2 border-t border-[#E9E1F1] p-3">
        <Input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          disabled={!canReply || conversation.status === "closed"}
          placeholder={canReply ? "Digite sua resposta..." : "Assuma a conversa para responder"}
          className="min-w-0"
        />
        <Button disabled={busy || !draft.trim() || !canReply}>Enviar</Button>
      </form>
    </div>
  );
}

function Status({ status }: { status: string }) {
  const labels: Record<string, string> = {
    waiting: "Aguardando",
    active: "Em atendimento",
    closed: "Finalizada",
    pending: "Pendente",
    approved: "Aprovada",
    blocked: "Bloqueada",
  };
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-[#F3EEFA] px-2 py-1 text-[11px] font-semibold text-[#6D28D9]">
      {status === "approved" ? <Check className="size-3" /> : null}
      {labels[status] ?? status}
    </span>
  );
}
