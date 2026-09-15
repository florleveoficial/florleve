# Qualidade Orders — revisão local de 2026-09-13

Aplicação informada: Flor Leve, 744670833714775. Projeto: pmjhdingimynfrkqytjo. Nota informada pelo usuário: 21/100. Nenhuma nova medição, pagamento, alteração de Dashboard, deploy, migration ou secret nesta fase.

## Fontes oficiais e decisões

- [Create Order — Checkout API](https://www.mercadopago.com.br/developers/en/reference/online-payments/checkout-api/create-order/post): items no nível principal, unit_price string decimal, payer com nome/documento/endereço. O exemplo inclui descriptor dentro de transactions.payments[].payment_method; não é o config.statement_descriptor de Checkout Pro.
- [Device ID para Orders](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-management/improve-payment-approval/recommendations): MP_DEVICE_SESSION_ID e X-meli-session-id. O SDK JS coleta automaticamente; o script oficial de segurança é a alternativa quando o SDK ainda não está carregado.
- [Dados de indústria para Orders](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-management/improve-payment-approval/industry-data): exemplos usam additional_info com a chave literal "payer.registration_date", em ISO 8601.
- [Notificações Orders](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/notifications): configuração da aplicação, assinatura e refetch autoritativo.

O catálogo usa categories.id / products.category_id UUID, sem mapeamento MP. A referência demonstra MLB1055 e a documentação de indústria contém códigos como travel; não são justificativa para atribuir uma dessas categorias aos produtos da loja. Nenhum UUID ou categoria fictícia é enviado.

Descriptor: FLOR LEVE implementado no builder central exclusivamente para cartões de crédito e débito, em transactions.payments[].payment_method.statement_descriptor. PIX e boleto omitem o campo; contratos cobertos por testes locais.

## Implementação

Legenda de arquivos:
- B: supabase/functions/_shared/mercado-pago-orders.ts
- C: supabase/functions/_shared/orders-checkout.ts
- E: supabase/functions/mercado-pago-create-payment/index.ts e mercado-pago-create-boleto/index.ts
- F: apps/store/src/lib/mercado-pago-device.ts e apps/store/src/routes/checkout.tsx
- T: supabase/functions/_shared/mercado-pago-orders.test.ts

### A. Obrigatórios

| Requisito | Campo MP | Fonte no sistema | Arquivo alterado | Implementado | Teste |
| --- | --- | --- | --- | --- | --- |
| Quantidade | items.quantity | Quantidade validada da sacola | B, E, T | SIM | PASS |
| Preço unitário | items.unit_price | Catálogo/variante/oferta validada, sem multiplicar por quantidade | B, E, T | SIM | PASS |
| Descriptor | transactions.payments[].payment_method.statement_descriptor | Marca FLOR LEVE | B, T | SIM, somente cartões | PASS; PIX/boleto omitem |
| Device ID | X-meli-session-id | MP_DEVICE_SESSION_ID no browser | B, C, E, F, T | SIM, sem persistência | PASS local; captura real no browser pendente |
| Webhook | Evento order + refetch | Notificação real MP | Nenhum nesta fase | Código existente; recebimento real NÃO confirmado | HMAC PASS; evento PENDENTE |
| Rua | payer.address.street_name | Endereço informado no checkout | B, E, T | SIM | PASS |
| Número | payer.address.street_number | Endereço informado, preserva string como 12 A | B, E, T | SIM | PASS |
| CEP | payer.address.zip_code | Endereço informado, somente dígitos | B, E, T | SIM | PASS |
| Cidade | payer.address.city | Endereço informado | B, E, T | SIM | PASS |
| Estado | payer.address.state | UF informada, normalizada para maiúsculas | B, E, T | SIM | PASS |
| 11º requisito não identificado | Desconhecido | Relatório completo do Dashboard necessário | Nenhum | NÃO identificado | PENDENTE |

### B. Recomendações com pontos

| Requisito | Campo MP | Fonte no sistema | Arquivo alterado | Implementado | Teste |
| --- | --- | --- | --- | --- | --- |
| Sobrenome | payer.last_name | Restante do nome real após o primeiro nome | B, E, T | SIM, omitido para monônimo | PASS |
| Categoria | items.category_id | Mapeamento catálogo → MP inexistente | Nenhum mapeamento adicionado | NÃO | PENDENTE; omissão testada |
| Título | items.title | Nome real do produto validado no backend | B, E, T | SIM | PASS |
| Cadastro | additional_info["payer.registration_date"] | user.created_at de auth.getUser verificado | B, E, T | SIM quando data válida | PASS |

auth.users.created_at representa a criação da conta; profiles.created_at representa a criação do perfil e customers.created_at a primeira consolidação de compra. Não usamos a data da compra como data de cadastro. O campo não vem do body do navegador.

payer.first_name, identification e email preservados. Espaços Unicode/repetidos são normalizados; sobrenomes compostos permanecem completos, sem tentar adivinhar divisões culturais. O fallback fictício "Flor Leve" antes usado no boleto foi removido.

### C. Boas práticas sem pontos

| Requisito | Campo MP | Fonte | Arquivo | Implementado nesta fase | Teste |
| --- | --- | --- | --- | --- | --- |
| Identificador do item | items.external_code | UUID da variante ou produto | B, E, T | SIM, trivial junto ao item | PASS |
| Demais itens da lista do usuário | Diversos | Sem mudança de escopo | Nenhum | NÃO priorizados | Não aplicável |

## Consistência e Device ID

Um único builder monta PIX, crédito, débito e boleto. A soma quantity × unit_price confere com subtotal; subtotal - desconto (limitado a zero) + frete confere com total. Itens não são artificialmente alterados para absorver desconto/frete. Total e valor da transação continuam strings monetárias iguais.

sdk-react instalado inicializa a configuração com initMercadoPago, mas carrega o SDK JS de forma preguiçosa ao montar Brick. Portanto o checkout de PIX também carrega o security.js oficial se ainda não houver SDK/script na página. O Device ID é lido no envio, encaminhado no body para a Edge Function e então somente no header MP. Não entra em localStorage, draft, payload MP, fingerprint nem payment_attempts. Se indisponível/inválido, é omitido, nunca fabricado; a medição só poderá reconhecê-lo em uma futura requisição com ID real.

Nenhuma alteração em migrations aplicadas, RPCs, ACL/RLS, mapper de status, estoque ou HMAC. Não há nova tentativa de pagamento.

## Webhook e Dashboard

URL esperada: https://pmjhdingimynfrkqytjo.supabase.co/functions/v1/mercado-pago-webhook

Código existente: type=order/ORD reconhecido; data.id da query usado no HMAC (normalizado para minúsculas no manifest Orders); body apenas confere consistência; GET /v1/orders/{id}; mapper central; finalize/apply com associação posterior de PAY e proteção de estoque nas RPCs.

Consulta READ-ONLY nesta fase a webhook_events para a Order local c96eb972-e53a-4135-a159-3cbd1fcf0677 retornou zero linhas. Isso não prova ausência de chamadas rejeitadas: o audit trail é gravado após reconciliação bem-sucedida. Não foi fabricado evento positivo.

O runtime de navegador informou zero browsers conectados. Não foi possível confirmar URL/evento Orders habilitado na aplicação 744670833714775, entregas/rejeições ou detalhes da medição. É necessário um print da configuração de Webhooks e do relatório completo para diagnosticar a entrega e identificar o 11º obrigatório. A causa da pontuação de webhook ainda não está estabelecida.

## Pontuação e verificação

Cobertura local: 9 dos 10 obrigatórios conhecidos e 3 das 4 recomendações listadas. Isso é contagem de requisitos, não pontos. Não é possível estimar numericamente pontos recuperados sem pesos do relatório e nova medição futura. Nenhum aumento de nota é alegado; 21/100 continua sendo a última nota informada.

- 30 testes Orders/HMAC PASS, com fetch simulado e sem rede.
- Deno check dos quatro handlers PASS.
- Store e Admin typecheck PASS.
- Store build PASS.
- Admin build PASS.
- git diff --check PASS (avisos LF/CRLF, sem erro de whitespace).

As mudanças permanecem locais para revisão. Categoria, webhook real e identificação do 11º obrigatório continuam pendentes; não considerar a certificação concluída.
