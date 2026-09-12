grant execute on function public.is_chat_admin() to authenticated;
grant execute on function public.is_approved_chat_agent() to authenticated;

notify pgrst, 'reload schema';
