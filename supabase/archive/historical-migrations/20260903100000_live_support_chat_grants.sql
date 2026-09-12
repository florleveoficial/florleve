grant select on table public.chat_conversations to authenticated;
grant select on table public.chat_messages to authenticated;
grant select, insert, update, delete on table public.chat_agents to authenticated;
grant execute on function public.is_chat_admin() to authenticated;
grant execute on function public.is_approved_chat_agent() to authenticated;

notify pgrst, 'reload schema';
