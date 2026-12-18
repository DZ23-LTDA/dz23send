# TST-008 — reconciliação de tentativas e `queue-ID`

## Estado

`PARTIAL`: o teste de integração local prova a separação de `queue-ID` entre
duas tentativas do mesmo `EmailId` e o replay idempotente da segunda tentativa.
Ele não substitui o ensaio em Oracle, a observação de reinício do MTA em
produção, nem a revisão independente exigida pela Matriz V7.

## Critério

Para um destinatário lógico, a tentativa inicial pode terminar `DEFERRED` e a
reentrega pode terminar `ACCEPTED`. Cada tentativa deve conservar seu próprio
`queue-ID`, e o replay do log não pode criar uma terceira linha para o mesmo
`(emailId, address, attempt)`.

## Evidência executada

```text
pnpm --filter web exec vitest run src/server/mail/postfix-reconciler.integration.test.ts
```

Os testes `keeps retry queue-IDs separated without duplicating a logical
recipient` e `does not downgrade an accepted recipient when a stale deferred
log is replayed` foram executados em fixture descartável
`dz23-recon-monotonic`, com 87 migrations, e a suíte aprovou **1 arquivo / 8
testes**, exit 0. Usa apenas dados
sintéticos e verificou as duas linhas esperadas:

```json
[
  { "attempt": 1, "queueId": "FIRSTQ1", "status": "DEFERRED" },
  { "attempt": 2, "queueId": "RETRYQ2", "status": "ACCEPTED" }
]
```

O replay posterior preservou a contagem em `2` e não alterou o estado
`ACCEPTED` final. A transição final também limpa `errorCode` residual de um
deferred anterior; o teardown removeu containers, rede e volumes da fixture.
