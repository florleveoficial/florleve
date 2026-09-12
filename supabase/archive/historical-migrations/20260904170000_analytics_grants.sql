-- Permissões das tabelas do Live View (as policies já existem; faltava o
-- GRANT para as roles — sem ele, anon/authenticated recebem 42501/401).
grant select, insert, update, delete on public.analytics_sessions to authenticated;
grant select, insert, update, delete on public.analytics_events to authenticated;
grant insert, update on public.analytics_sessions to anon;
grant insert on public.analytics_events to anon;
grant usage, select on all sequences in schema public to anon, authenticated;
