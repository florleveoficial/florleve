-- Auditoria somente leitura. Executar no SQL Editor do projeto Supabase correto.
-- Não é migration: não cria/altera funções, triggers, tabelas ou registros.
SELECT
  t.tgname AS trigger_name,
  t.tgenabled AS enabled,
  pg_get_triggerdef(t.oid, true) AS trigger_definition,
  n.nspname AS function_schema,
  p.proname AS function_name,
  pg_get_functiondef(p.oid) AS function_definition
FROM pg_trigger AS t
JOIN pg_class AS c ON c.oid = t.tgrelid
JOIN pg_namespace AS table_ns ON table_ns.oid = c.relnamespace
JOIN pg_proc AS p ON p.oid = t.tgfoid
JOIN pg_namespace AS n ON n.oid = p.pronamespace
WHERE table_ns.nspname = 'public'
  AND c.relname = 'product_images'
  AND NOT t.tgisinternal
ORDER BY t.tgname;

SELECT column_name, data_type, udt_name, is_nullable, column_default,
       is_identity, is_generated
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'product_images'
  AND column_name IN (
    'id', 'product_id', 'storage_path', 'is_primary', 'sort_order',
    'created_at', 'updated_at'
  )
ORDER BY ordinal_position;
