# Fase 3: auditoria somente leitura

## Canary de uma imagem

O trigger real `product_images_set_updated_at`, BEFORE UPDATE, chamando
`public.set_updated_at()` foi confirmado pelo usuário. A pendência de timestamps
está resolvida: created_at permanece, updated_at pode mudar naturalmente.

O entry point continua sendo `scripts/product-images-dry-run.mjs`.
`--image-id <uuid>` limita tanto o dry-run quanto o executor ao UUID informado.
No executor não é feita listagem global: somente o registro escolhido é lido,
validado e candidato à escrita. O backup completo é validado localmente, mas
filtrado para um único registro. Zero/duplicados ou registro já curto abortam.

Dry-run do canary requer `PRODUCT_IMAGES_MIGRATION_BACKUP_DIR` apontando ao
backup aprovado. Ele valida igualdade com o backup, imagem secundária/base64,
bucket acessível, conteúdo e path futuro sem realizar escrita remota.

Selecionado: `538746fe-20a0-4518-b3d1-72b088b2b141`, Kit de Pincéis, posição 1.
Após autorização futura, além das duas flags de execução será obrigatório manter
`--image-id 538746fe-20a0-4518-b3d1-72b088b2b141` no comando do canary.
Após executar, conferir objeto/hash, referência curta e todos os metadados
preservados; verificar imagem na Store e galeria PDP. Não avançar às outras 11.

Executar na raiz: `node scripts/product-images-dry-run.mjs --dry-run`.
Sem argumentos também é dry-run, limitado a HTTP GET/HEAD. O executor só é
selecionado com AMBAS as flags `--execute` e `--confirm-product-images-migration`.
Uma flag sem a outra aborta com `Real migration not authorized.`. A existência
dessas flags não substitui a autorização explícita do usuário para uma execução real.

## Executor implementado, ainda não executado no ambiente real

Arquivos: `product-images-executor.mjs` (preflight e sequência por imagem) e
`product-images-migration-adapters.mjs` (PostgreSQL e Supabase Storage).
Dependências próprias: `npm.cmd --prefix scripts ci`.
Testes sem rede: `npm.cmd --prefix scripts test`.

Credenciais são lidas exclusivamente no Node, nunca enviadas ao frontend:

- `PRODUCT_IMAGES_MIGRATION_DATABASE_URL`: conexão PostgreSQL administrativa do
  mesmo projeto Supabase; TLS com certificado verificado. Necessita acesso
  SELECT/UPDATE na tabela. A conexão nunca é registrada em logs.
- `SUPABASE_SECRET_KEY`: chave administrativa de Storage já apropriada ao backend.
- `SUPABASE_URL` (ou `VITE_SUPABASE_URL`): projeto alvo.
- `PRODUCT_IMAGES_MIGRATION_BACKUP_DIR`: pasta do backup e report.json aprovados.

O script lê o ambiente existente sem editar .env. Variáveis do processo têm
prioridade. Credencial/diretório ausente ou backup inválido aborta antes de conectar.
Nenhuma dessas instruções autoriza executar agora. O executor SQL usa parâmetros,
não coloca base64 em URL PostgREST e não instala RPC/migration.

O UPDATE contém apenas storage_path e exige igualdade de id, storage_path antigo,
product_id, is_primary, sort_order, created_at e updated_at. Zero linhas afetadas
gera erro. Uma transação valida os metadados antes de COMMIT, seguida de releitura.
ROLLBACK de uma transação individual não confirmada é usado para abortar falhas;
não existe rollback automático de imagens já migradas.

O journal local registra cada etapa sem base64/secrets. Se uma resposta do COMMIT
se perder, o resultado é explicitamente incerto e exige reconciliação; um registro
de ORPHAN STORAGE OBJECT nesse caso não prova que o objeto está sem referência.

O script utiliza a configuração pública Supabase já existente. As linhas visíveis
estão sujeitas às policies RLS; o resultado não prova a existência ou ausência de
linhas ocultas para esse cliente. Antes da execução real, confirmar a contagem
com uma sessão Admin autorizada.

O backup local contém os valores originais, inclusive base64, sem exibi-los no
console. Fica em `.phase3-audit.local/<timestamp>/backup.jsonl`, ignorado pelo Git,
sob as permissões do usuário Windows. Não é criptografado. Não compartilhar ou
publicar esse arquivo. O relatório registra seu SHA256. Somente backups com
`backupComplete=true` e `snapshotStable=true` podem embasar a migração.

## Plano futuro, sujeito a autorização explícita

1. Confirmar permissões Admin, contagem integral e triggers de timestamps no
   banco real. Manter credenciais somente no ambiente servidor/CLI.
2. Refazer o dry-run imediatamente antes da execução e conferir o SHA256 do backup.
3. Para cada linha, comparar com o backup, inclusive referência e timestamps.
   Se houver edição concorrente, parar sem sobrescrever a alteração.
4. Usar `products/<product_id>/<image_id>.<ext>`, MIME validado e `upsert=false`.
   Se o objeto já existe, baixar e comparar tamanho e SHA256. Conteúdo diferente
   é conflito: não sobrescrever. Duplicatas mantêm IDs e paths independentes.
5. Fazer upload apenas do objeto ausente; em seguida baixá-lo e validar tamanho
   e SHA256. Se falhar, não alterar o registro.
6. Só então atualizar `storage_path` da linha esperada, com condição de comparação
   com o valor antigo. Não alterar id, product_id, is_primary, sort_order ou
   created_at. O usuário autorizou updated_at a mudar naturalmente pelo trigger
   normal da aplicação. O payload de UPDATE contém SOMENTE storage_path.
   Não enviar timestamps, desabilitar/modificar triggers ou usar
   session_replication_role para preservar o timestamp antigo.
7. Reconsultar a linha: id, product_id, is_primary, sort_order e created_at devem
   coincidir exatamente com a leitura anterior; storage_path deve ser o path
   verificado. Registrar updated_at resultante sem exigir igualdade com o antigo.
   Registrar sucesso em journal local separado. Só então avançar à próxima imagem.
   Verificar a URL pública e a galeria/listagens antes de avançar ao próximo produto.

## Primeira execução: STOP-ON-ERROR

Qualquer erro de leitura, decode, upload, verificação, escrita, concorrência ou
validação final interrompe imediatamente o processo. Antes da confirmação do
objeto, nenhuma escrita na linha é permitida. Não apagar o base64 nem objetos
automaticamente. Registrar etapa, id, hash/path e status, nunca base64 ou secrets.
Se a resposta do UPDATE for perdida ou a releitura falhar, registrar resultado
indeterminado e parar; não presumir que o UPDATE não ocorreu. Reconciliar a linha
e o journal antes de retomar, sem rollback automático.

## Retomada idempotente planejada

Reconsultar cada registro. Referência já curta é ignorada pela migração e conferida
contra o journal quando existir. Base64 remanescente usa o mesmo path determinístico.
Objeto já existente só é reutilizado após comparação de tamanho e SHA256; conflito
interrompe a execução. Upload usa upsert=false; se houver criação concorrente,
reconsultar/verificar ou parar, nunca sobrescrever. Assim, upload concluído seguido
de falha no UPDATE não gera outro nome de arquivo na próxima tentativa.

Essas exigências estão implementadas no executor e cobertas por testes com fakes.
O modo padrão permanece dry-run. O rollback da migração continua conceitual.

## Rollback preparado conceitualmente

Antes de qualquer execução, revalidar o backup e gerar journal com id, path novo,
hash e resultado por linha. Para reverter, exigir nova autorização e restaurar
somente linhas confirmadas no journal que ainda apontem ao path migrado. Usar os
valores originais de storage_path do backup. O payload de rollback contém SOMENTE
storage_path: preservar id, product_id, is_primary, sort_order e created_at e
respeitar edições concorrentes. updated_at pode mudar novamente pelo trigger
normal; isso foi aceito pelo usuário. Reconsultar e validar após cada restauração,
com STOP-ON-ERROR. Não apagar objetos Storage automaticamente: só considerar limpeza
se nenhum registro os referenciar, em ação separada autorizada. Não executar
rollback durante a auditoria.

## Compatibilidade

`resolveProductImageUrl` mantém data URLs antigas e resolve paths curtos pelo
bucket `product-images`. A migração pode ser parcial. Este plano não abrange
description_images, categorias, reviews ou qualquer outra tabela.

Base64 estrito e assinatura MIME são validados, mas isso não substitui renderizar
a imagem para verificar integridade visual completa. Falhas de acesso ao Storage
não são classificadas como objeto ausente.
