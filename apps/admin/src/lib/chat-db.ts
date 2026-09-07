import { supabase } from "@florleve/shared/integrations/supabase/client";

export type ChatConversation = {
  id: string;
  customer_user_id: string;
  customer_name: string;
  customer_phone: string;
  status: "waiting" | "active" | "closed";
  assigned_agent_id: string | null;
  created_at: string;
  updated_at: string;
  last_message_at: string;
};

export type ChatMessage = {
  id: string;
  conversation_id: string;
  sender_type: "customer" | "agent";
  sender_id: string | null;
  message: string;
  created_at: string;
  read_at: string | null;
};

export type ChatAgent = {
  id: string;
  user_id: string | null;
  email: string;
  display_name: string;
  approval_status: "pending" | "approved" | "blocked";
  is_online: boolean;
  created_at: string;
  updated_at: string;
};

// Chat tables are added by the migration and are not present in the generated schema yet.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const db = supabase as any;

export async function ensureChatSession() {
  const current = await supabase.auth.getSession();
  if (current.data.session) return current.data.session;

  const anonymous = await supabase.auth.signInAnonymously();
  if (anonymous.error || !anonymous.data.session) {
    if (anonymous.error?.message.toLowerCase().includes("anonymous sign-ins are disabled")) {
      throw new Error(
        "O atendimento precisa que o login anônimo esteja ativado no Supabase: Authentication > Sign In / Providers > Anonymous.",
      );
    }
    throw anonymous.error ?? new Error("Não foi possível iniciar a sessão de atendimento.");
  }
  return anonymous.data.session;
}

export async function createChatConversation(name: string, phone: string, message?: string) {
  const { data, error } = await db.rpc("create_chat_conversation", {
    p_name: name,
    p_phone: phone,
    p_message: message || null,
  });
  if (error) throw error;
  return data as ChatConversation;
}

export async function getChatMessages(conversationId: string, limit = 200) {
  const { data, error } = await db
    .from("chat_messages")
    .select("id, conversation_id, sender_type, sender_id, message, created_at, read_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as ChatMessage[];
}

export async function sendChatMessage(conversationId: string, message: string) {
  const { data, error } = await db.rpc("send_chat_message", {
    p_conversation_id: conversationId,
    p_message: message,
  });
  if (error) throw error;
  return data as ChatMessage;
}

export async function getChatAvailability() {
  const { data, error } = await db.rpc("get_chat_availability");
  if (error) return false;
  return Boolean(data);
}

export async function getChatConversations(limit = 200) {
  const { data, error } = await db
    .from("chat_conversations")
    .select(
      "id, customer_user_id, customer_name, customer_phone, status, assigned_agent_id, created_at, updated_at, last_message_at",
    )
    .order("last_message_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as ChatConversation[];
}

export async function getChatAgents(limit = 100) {
  const { data, error } = await db
    .from("chat_agents")
    .select("id, user_id, email, display_name, approval_status, is_online, created_at, updated_at")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as ChatAgent[];
}

export async function saveChatAgent(
  agent: Partial<ChatAgent> & Pick<ChatAgent, "email" | "display_name">,
) {
  const { data, error } = await db
    .from("chat_agents")
    .upsert(agent, { onConflict: "id" })
    .select()
    .single();
  if (error) throw error;
  return data as ChatAgent;
}

export async function updateChatAgent(id: string, changes: Partial<ChatAgent>) {
  const { data, error } = await db
    .from("chat_agents")
    .update(changes)
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;
  return data as ChatAgent;
}

export async function deleteChatAgent(id: string) {
  const { error } = await db.from("chat_agents").delete().eq("id", id);
  if (error) throw error;
}

export async function claimChatConversation(id: string) {
  const { data, error } = await db.rpc("claim_chat_conversation", { p_conversation_id: id });
  if (error) throw error;
  return data as ChatConversation;
}

export async function closeChatConversation(id: string) {
  const { data, error } = await db.rpc("close_chat_conversation", { p_conversation_id: id });
  if (error) throw error;
  return data as ChatConversation;
}

export async function setChatAgentOnline(online: boolean) {
  const { data, error } = await db.rpc("set_chat_agent_online", { p_online: online });
  if (error) throw error;
  return data as ChatAgent;
}
