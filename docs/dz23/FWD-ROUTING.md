# Núcleo de roteamento de encaminhamento

Estado: `PARTIAL` — núcleo e ponte de control-plane implementados/verificados localmente; E2E com listener MX/Postfix, restart do daemon e SMTP real ainda não aceito.

## Contrato implementado

- `resolveForwardingRecipients` só retorna destinos com `verifiedAt` preenchido.
- Endereços são normalizados e deduplicados antes do aceite lógico.
- O token interno é HMAC-SHA-256, vinculado a `tenantId` e `messageId`, e contém `hop` e histórico de aliases.
- O token é validado em tempo constante; token adulterado, de outro tenant/mensagem ou acima de 8 KiB é rejeitado.
- O limite é de cinco hops; um alias repetido no histórico é rejeitado antes do encaminhamento.
- Alias desabilitado, alias sem destino verificado e fan-out acima de dez destinos são rejeitados.
- `resolveAliasForwarding` consulta o alias no Postgres sempre com `teamId` e delega a decisão ao núcleo puro.
- O inbound transporta o token opaco em `X-DZ23-Forwarding-Route`, remove somente esse header antes de persistir o MIME e nunca valida HMAC.
- O endpoint interno recebe também o endereço do alias, resolve a rota no Postgres, valida o token anterior, confirma que o destino pertence à rota e gera o token do próximo hop.
- O header é apenas um portador de transporte; a autoridade continua sendo a validação HMAC tenant/message/hop no control-plane. Histórico público não é interpretado.

## Limite de aceite

Este módulo ainda não afirma que o encaminhamento está homologado no MX. A ponte listener → spool → endpoint está implementada e coberta localmente, mas ainda faltam o ensaio Docker com dois aliases, reinício real do inbound, SRS/ARC, DSN sem backscatter e entrega SMTP observada. Esses itens permanecem `NOT_TESTED` ou `PARTIAL` na matriz.

`EVIDENCE: apps/inbound/src/index.unit.test.ts -> 61 testes inbound, incluindo extração do portador sem alterar corpo/DKIM; apps/web/src/app/api/internal/inbound/deliver/route.unit.test.ts -> 3 testes; apps/web/src/server/service/forwarding-router.unit.test.ts -> 8 testes, incluindo loop entre aliases e reabertura do DurableSpool.`
