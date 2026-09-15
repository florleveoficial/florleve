# Continuação Orders PIX — 2026-09-13

CHECKOUT ORDERS PIX READY: **NO**.

## Resultado solicitado

| Item | Resultado |
| --- | --- |
| 1. tmpordersprobe removido/seguro | PASS: exclusão remota confirmada pelo CLI no pmj; código local removido |
| 2. Payload PIX corrigido | PASS local: payload Orders compartilhado com a criação autenticada |
| 3. total_amount presente | PASS local, validado antes do POST |
| 4. bank_transfer preservado | PASS |
| 5. Bug do webhook corrigido | PASS local; HMAC preservado e refetch autoritativo mantido |
| 6. Mapper central | PASS local: _shared/mercado-pago-orders.ts |
| 7. Consistência pedido/estoque | Implementada; validação SQL remota PENDENTE, portanto não certificada |
| 8. Store typecheck | PASS |
| 9. Admin typecheck | PASS |
| 10. Store build | PASS, exit 0 |
| 11. Admin build | PASS, exit 0 |
| 12. POST /v1/orders PIX | NÃO EXECUTADO nesta continuação |
| 13. HTTP | Não há nova resposta |
| 14. Order ID | Nenhum novo ID |
| 15. status/status_detail | Não aplicável |
| 16. mercado_pago_order_id salvo | NÃO VALIDADO com nova Order |
| 17. Git | Alterações locais sem commit/push; lista abaixo |
| 18. CHECKOUT ORDERS PIX READY | NO |

## Bloqueio e próximo passo

A solicitação de execução ampliada que incluía dependências Deno e o teste SQL
com BEGIN/ROLLBACK no projeto pmjhdingimynfrkqytjo foi recusada pelo usuário.
O teste SQL não executou. Os testes Deno foram executados depois usando somente
dependências já disponíveis localmente, sem acesso à rede.

Antes do único probe autorizado, falta validar e aplicar a nova migration no
pmj, deployar as quatro functions reais, preparar os dados de teste e chamar
create-payment com autenticação normal. Não disparar o probe enquanto isso
estiver pendente. A nova criação depende da migration 000002.

As quatro functions remotas permanecem nas versões anteriores desta continuação.
Nenhum secret foi alterado. Não houve deploy de site, alteração de configuração
Vercel/Cloudflare, operação no Dashboard MP, commit ou push.

## Implementação local

- A migration já aplicada 20260912000001 foi preservada.
- A nova migration 20260912000002 é aditiva e ainda não foi aplicada.
- payment_attempts guarda dados do checkout e fingerprint, sem payload de cartão.
  A tabela e os RPCs são restritos ao service_role; a autenticação do comprador
  continua sendo verificada pelas Edge Functions.
- Uma falha HTTP do MP não cria customer, order ou order_items e não converte a
  sessão. Timeout preserva a tentativa para reconciliação, sem repetir o POST.
- Após uma resposta válida, um RPC consolida customer, pedido, itens, associação
  ORD/PAY e sessão em uma transação. Aprovação baixa estoque sob bloqueio da linha;
  polling e webhook usam o mesmo RPC de atualização e não duplicam a baixa.
- Estoque insuficiente na consolidação causa rollback e exige reconciliação;
  não é convertido em sucesso silencioso. Esse caminho precisa do teste SQL.
- O webhook pode recuperar a tentativa pelo external_reference se a notificação
  chegar antes da resposta da criação. O body não determina sozinho o pagamento.
- processed/accredited e processed/partially_refunded são approved; failed é
  rejected; canceled/expired são cancelled; estados intermediários são pending.
  A consulta Payments legada continua disponível para pedidos sem ORD.
- A Store mantém a chave após timeout/reload. Só uma rejeição definitiva permite
  uma nova tentativa. PAN, CVV e token não são armazenados.
- O lookup legado /v1/payment_methods do boleto foi retirado após conferir que
  Orders exige o identificador literal boleto/ticket. Isso elimina a operação
  .find sobre resposta externa, mantendo a proteção contra a falha anterior.
- issuer_id não é enviado dentro de payment_method Orders. O Brick permanece;
  token, parcelas, tipo e payer são encaminhados pelos campos correspondentes.

## Payload PIX preparado (exemplo; não enviado)

```json
{
  "type": "online",
  "total_amount": "10.00",
  "external_reference": "<UUID da tentativa autenticada>",
  "processing_mode": "automatic",
  "transactions": {
    "payments": [{
      "amount": "10.00",
      "payment_method": { "id": "pix", "type": "bank_transfer" },
      "expiration_time": "P1D"
    }]
  },
  "payer": {
    "email": "test_user_br@testuser.com",
    "first_name": "APRO",
    "identification": { "type": "CPF", "number": "<documento de teste>" }
  }
}
```

X-Idempotency-Key usa o UUID da tentativa, derivado da chave recebida e do usuário
autenticado. O total vem do catálogo, frete e cupom recalculados no servidor.
As strings monetárias e a soma das transações são verificadas antes da chamada.

## Verificações

- TypeScript Store e Admin: tsc --noEmit, ambos exit 0.
- Deno check das quatro functions: PASS.
- 24 testes locais: 18 HMAC existentes e 6 novos cobrindo status, valores,
  associação, descarte de token, HTTP 400, timeout/retry e sucesso simulado.
- Sucesso simulado não é um pagamento Mercado Pago nem prova de execução SQL.
- Builds Store e Admin: exit 0 após execução local ampliada. O sandbox havia
  bloqueado readlink em C:\Users\Lipe00. Os builds geraram os artefatos locais
  previstos pela configuração existente; não houve publicação.
- Teste SQL preparado em supabase/tests/orders-checkout.sql, ainda não executado.

## Arquivos no working tree

Modificados: apps/store/src/routes/checkout.tsx;
supabase/functions/_shared/utils.ts; index.ts de mercado-pago-create-payment,
mercado-pago-create-boleto, mercado-pago-payment-status e mercado-pago-webhook.

Novos: _shared/mercado-pago-orders.ts, _shared/orders-checkout.ts,
_shared/mercado-pago-orders.test.ts, migration 000002,
supabase/tests/orders-checkout.sql e este relatório.

A migration 000001 permanece não rastreada, como estava antes da continuação.
tmpordersprobe/index.ts, também não rastreado, foi removido.

## Referências oficiais consultadas

- [PIX Orders](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-integration/pix)
- [Teste PIX](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/integration-test/pix)
- [Cartões Orders](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-integration/cards)
- [Boleto Orders](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-integration/boleto)
- [Status de Order](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/payment-management/status/order-status)
- [Notificações Orders](https://www.mercadopago.com.br/developers/pt/docs/checkout-api-orders/notifications)
- [Orientações oficiais do SDK/integrador sobre issuer_id](https://github.com/mercadopago/mercadopago-claude-marketplace/blob/main/plugins/mercadopago/skills/mp-integrate/SKILL.md)
