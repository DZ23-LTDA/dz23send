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

## Correção de correlação por tentativa

O caminho de envio agora gera um Message-ID determinístico por tentativa,
`<emailId.attempt@dz23.local>`, persiste esse identificador nas linhas de
`DeliveryRecipient` antes do início do DATA SMTP e o fornece explicitamente ao
transport. Assim, uma tentativa 2 não reutiliza o Message-ID da tentativa 1 e
o reconciliador pode localizar a linha correta mesmo quando o consumidor não
recebe `attempt` como parâmetro.

EVIDENCE: `delivery-recipients.unit.test.ts`, `own-smtp.unit.test.ts`,
`postfix-reconciler.unit.test.ts` e `email-queue-service.unit.test.ts` -> 4
arquivos / 35 testes aprovados; typecheck web, lint direcionado e
`git diff --check` passaram. Esta correção melhora a segurança da correlação,
mas não promove C06: ainda faltam o ensaio único com Postfix real, reinício
operacional completo, perda de cache combinada e revisão independente do novo
SHA.

EVIDENCE/CI: commit remoto `32d3e42a9e97eadbffba4cba4ebb3b8e9db15866` ->
GitHub Actions Web Tests run `50397691961` terminou `completed/success` em 7m.
Typecheck, lint, manifesto, governança, segurança/supply-chain, ARM64, MCP,
produção, migrations, unitários, tRPC, API e integração passaram. O CI verde
valida a regressão do código, mas não transforma os testes opt-in Postfix/Oracle
em execução comprovada.
