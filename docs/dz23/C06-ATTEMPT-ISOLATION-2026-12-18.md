# C06 — isolamento de tentativa no reconciliador Postfix

## Objetivo

Impedir que um coletor de logs sem `attempt` atualize duas tentativas do mesmo
destinatário quando a correlação por `queue-ID`/Message-ID não é inequívoca.

## Correção

`reconcilePostfixLogs` agora resolve primeiro o escopo único
`emailId + attempt`. Quando há mais de um escopo candidato, o evento é
contabilizado como ambíguo e nenhum `updateMany` é executado. O comportamento
vale tanto para eventos de entrega quanto para eventos de `MESSAGE_ID`.

## Evidência executada

- Unitário: `pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/mail/postfix-reconciler.unit.test.ts src/server/mail/postfix-log-file-consumer.unit.test.ts src/server/mail/postfix-reconciliation-telemetry.unit.test.ts --reporter=verbose`
  — 3 arquivos, 10 testes, exit 0.
- Integração: `pnpm test:infra:up` com `POSTGRES_HOST_PORT=55435` e
  `REDIS_HOST_PORT=6381`, `pnpm --filter web test:integration:prepare`, seguido
  de `pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/c06-recipient-reconciliation.integration.test.ts --reporter=verbose`
  — migrations aplicadas, 1 arquivo, 2 testes, exit 0.
- O compose descartável foi desmontado com `pnpm test:infra:down`.

## Resultado observado

O cenário com duas tentativas do mesmo `emailId` e endereço, processado sem
`attempt`, terminou com `messageRows=0`, `deliveryRows=0`,
`ambiguousEvents=1` e nenhuma alteração nas duas linhas persistidas.

## Limitações

Esta evidência não prova reinício do MTA em Oracle, entrega em MX externo,
isolamento de tenant em produção ou o ensaio combinado com perda de cache e
restart. C06 permanece `PARTIAL` na matriz até esses cenários/revisão serem
fechados.
