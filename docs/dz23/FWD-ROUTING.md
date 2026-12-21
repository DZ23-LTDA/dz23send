# Núcleo de roteamento de encaminhamento

Estado: `PARTIAL` — núcleo, ponte de control-plane e E2E local com listener
Postfix, restart do inbound e SMTP real verificados; homologação externa e
revisão independente formal ainda pendentes.

## Contrato implementado

- `resolveForwardingRecipients` só retorna destinos com `verifiedAt` preenchido.
- Endereços são normalizados e deduplicados antes do aceite lógico.
- O token interno é HMAC-SHA-256, vinculado a `tenantId`, `messageId`, audience
  dos próximos aliases, `issuedAt` e `expiresAt`, e contém `hop` e histórico de
  aliases.
- O token é validado em tempo constante; token adulterado, expirado, futuro,
  de outro tenant/mensagem, fora da audience autorizada ou acima de 8 KiB é
  rejeitado.
- O limite é de cinco hops; um alias repetido no histórico é rejeitado antes do encaminhamento.
- Alias desabilitado, alias sem destino verificado e fan-out acima de dez destinos são rejeitados.
- `resolveAliasForwarding` consulta o alias no Postgres sempre com `teamId` e delega a decisão ao núcleo puro.
- O inbound transporta o token opaco em `X-DZ23-Forwarding-Route`, remove somente esse header antes de persistir o MIME e nunca valida HMAC.
- O endpoint interno recebe também o endereço do alias, resolve a rota no Postgres, valida o token anterior, confirma que o destino pertence à rota e gera o token do próximo hop.
- O header é apenas um portador de transporte; a autoridade continua sendo a validação HMAC tenant/message/hop no control-plane. Histórico público não é interpretado.

## Limite de aceite

Este módulo ainda não afirma que o encaminhamento está homologado no MX. A
ponte listener → spool → endpoint foi exercitada no Docker com dois aliases,
reinício real do inbound, SRS encadeado e entrega SMTP observada. Ainda faltam
revisão independente formal, interoperabilidade SRS/ARC externa, DSN sem
backscatter, MX/DNS público e homologação Oracle; esses itens permanecem
`NOT_TESTED` ou `PARTIAL` na matriz.

`EVIDENCE: apps/inbound/src/index.unit.test.ts -> 61 testes inbound, incluindo extração do portador sem alterar corpo/DKIM; apps/web/src/app/api/internal/inbound/deliver/route.unit.test.ts -> 3 testes; apps/web/src/server/service/forwarding-router.unit.test.ts -> 8 testes, incluindo loop entre aliases e reabertura do DurableSpool.`
