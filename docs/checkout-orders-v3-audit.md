# Orders v3 — revisão local, sem execução do SQL

## Banco consultado

Consulta somente leitura em `pmjhdingimynfrkqytjo`: `information_schema.columns`.

| Coluna em public.orders | Tipo | Nullable | Default |
| --- | --- | --- | --- |
| mercado_pago_payment_id | text | YES | sem default |
| mercado_pago_order_id | text | YES | sem default |
| mercado_pago_transaction_id | ainda não existe | — | — |

A migration `20260912000002_orders_checkout_consistency.sql` continua pendente. A `20260912000001_add_orders_mercado_pago_order_id.sql`, já aplicada, foi preservada, inclusive seu comentário histórico agora superado.

## Modelagem

Fonte oficial: https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-integration/pix

O parser usava `transactions.payments[0].id`, não `reference_id`. O contrato documenta campos separados e respostas assíncronas. Não foi estabelecida equivalência entre `reference_id` e o ID legado da Payments API.

Agora `ORD...` fica em `mercado_pago_order_id`, `PAY...` em uma coluna aditiva `mercado_pago_transaction_id text null`. `mercado_pago_payment_id` permanece para Payments API. `reference_id` é preservado separadamente no parser, sem gravação como ID legado.

As duas RPCs permitem associação inicial NULL → ID e repetição do mesmo ID, rejeitando substituição de ID existente. A associação ocorre sob bloqueio da linha, inclusive antes do retorno de uma resposta pending atrasada. `processing` pode chegar sem transações. Checkout PIX mantém o pedido e consulta pelo UUID local até obter QR/transaction ID.

## Inventário de mercado_pago_payment_id

Busca no repositório, incluindo arquivos históricos:

| Uso | Arquivos |
| --- | --- |
| Escrita operacional | `supabase/migrations/20260912000002_orders_checkout_consistency.sql`: apply associa apenas o ID legado; finalize força NULL para Orders. Antes da revisão finalize/apply gravavam PAY nesta coluna. |
| Ponte RPC | `supabase/functions/_shared/orders-checkout.ts`: finalize envia p_mp_transaction_id; apply tem parâmetros independentes para legado e transação. Create-payment/create-boleto usam essa ponte. |
| Leitura e filtro | `supabase/functions/mercado-pago-payment-status/index.ts`: SELECT, filtro por paymentId legado e reconciliação. |
| GET legado | `supabase/functions/_shared/mercado-pago-orders.ts`: orderLookupPath seleciona /v1/payments/{id} somente sem ORD, com ID numérico. O handler payment-status usa esse caminho. |
| Webhook legado | `supabase/functions/mercado-pago-webhook/index.ts`: GET /v1/payments usa o data.id da notificação verificada; apply confere a associação no banco. Não lê literalmente a coluna no handler. |
| Admin ativo | `apps/admin/src/lib/admin-orders.ts`; `apps/admin/src/routes/admin/pedidos.$id.tsx`: tipos e exibição separada dos três IDs. |
| Store ativa | `apps/store/src/routes/conta/pedidos.$id.tsx`: tipo, SELECT explícito e exibição dos três IDs. |
| Cópias em src | `src/lib/admin-orders.ts`; `src/routes/admin/pedidos.$id.tsx`; `src/routes/conta/pedidos.$id.tsx`: tipos/exibição legados, preservados. |
| Definições e índices históricos | `supabase/migrations/20260912000000_florleve_complete_baseline.sql`; `supabase/combined_migrations.sql`; `supabase/ALL_MIGRATIONS_COMBINED.sql`; `supabase/archive/historical-migrations/20250101_create_orders.sql`; `supabase/archive/historical-migrations/20260901150000_orders_completion.sql`. |
| Comentário histórico | `supabase/migrations/20260912000001_add_orders_mercado_pago_order_id.sql`. |
| Testes | `supabase/tests/orders-checkout.sql`; `supabase/functions/_shared/mercado-pago-orders.test.ts`. |

## Verificação

- 27 testes Deno offline passaram, incluindo caminho GET legado e resposta assíncrona sem PAY. Requisições são simuladas; nenhum POST ao provedor.
- TypeScript Store/Admin e Deno check dos quatro handlers passaram.
- SQL preparado, NÃO executado: rejected sem order/customer; IDs inválidos; rollback por estoque/variant; processing sem PAY; associação posterior; retry; mismatches ORD/PAY nas duas RPCs; approved uma vez; pending atrasado; refund; conversão única da sessão; legado; privilégios authenticated.
- O GET legado é verificado em teste TypeScript offline; o SQL verifica a associação na coluna legada.
- Auditoria remota anterior da cadeia auth.users INSERT: handle_new_user insere profiles; nenhum HTTP, pg_net ou webhook na cadeia auditada. Nenhum usuário temporário foi inserido nesta revisão.

## Artefatos temporários

`C:/Users/Lipe00/AppData/Local/Temp/florleve-orders-dry-run-v3.sql`: BEGIN, bytes exatos da migration atual, testes atuais, ROLLBACK. 406 linhas; SHA-256 `df9e6d35eb5aa86ba81c9d7669117deb822f94d59a88100ecfce8b95ce7e8a33`.

`C:/Users/Lipe00/AppData/Local/Temp/florleve-orders-migration-v3.diff`: diff da migration antes/depois desta revisão. Arquivo pendente está untracked; comparação feita com snapshot local anterior, sem staging.

Inspeção estática: nenhum COMMIT, DROP, TRUNCATE, DELETE de dados, conexão externa ou referência a outro projeto. DELETE aparece somente como privilégio em GRANT. DDL, grants e fixtures são transacionais; o SQL contém INSERT de usuário de teste em auth.users, não mudança de secrets ou configuração de autenticação. Não há comando que selecione conexão/projeto; a conexão futura precisa ser a de pmj. Logs do servidor não são apagados por ROLLBACK.

Este relatório substitui as conclusões anteriores sobre PAY/legado e obrigatoriedade de transação imediata. Nenhuma migration, dry-run, implantação, mudança de secrets/Vercel ou commit/push foi executada nesta revisão.
