# Núcleo de roteamento de encaminhamento

Estado: `PARTIAL` — núcleo local implementado; integração com listener MX/Postfix, SRS/ARC e spool ainda não aceita.

## Contrato implementado

- `resolveForwardingRecipients` só retorna destinos com `verifiedAt` preenchido.
- Endereços são normalizados e deduplicados antes do aceite lógico.
- O token interno é HMAC-SHA-256, vinculado a `tenantId` e `messageId`, e contém `hop` e histórico de aliases.
- O token é validado em tempo constante; token adulterado, de outro tenant/mensagem ou acima de 8 KiB é rejeitado.
- O limite é de cinco hops; um alias repetido no histórico é rejeitado antes do encaminhamento.
- Alias desabilitado, alias sem destino verificado e fan-out acima de dez destinos são rejeitados.
- `resolveAliasForwarding` consulta o alias no Postgres sempre com `teamId` e delega a decisão ao núcleo puro.

## Limite de aceite

Este módulo não afirma que o encaminhamento já opera no MX. Ainda faltam o listener inbound, validação RCPT/DATA, SRS, ARC, integração de spool, DSN sem backscatter e E2E entre aliases. Esses itens permanecem `NOT_TESTED` ou `PARTIAL` na matriz.

`EVIDENCE: apps/web/src/server/service/forwarding-router.unit.test.ts -> 3 testes; deduplicação/verificação, vínculo tenant/mensagem, adulteração, loop, hop limit, alias desabilitado e ausência de destino verificado.`
