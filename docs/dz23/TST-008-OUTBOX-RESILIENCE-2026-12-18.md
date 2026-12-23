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

## Ensaio hermético C05/C06 após correção — 2026-12-18

O harness `docker/mail-own/probe-mail-outbox-real-postfix.ps1` foi executado
com Postgres e Valkey descartáveis (`dz23-c06-attempt-test5`), Postfix real
(`dz23-c06-attempt-mail5`) e portas isoladas. O teste que antes procurava o
Message-ID legado foi corrigido para ler o `transportMessageId` persistido na
linha `DeliveryRecipient` da tentativa 1.

Resultado do ensaio:

```text
EVIDENCE_C05 queueId=DD4594B2345 emailId=cmxtkvjdm0004r79okp1a6b17
mailOutbox=COMPLETED deliveryRecipient=ACCEPTED attempts=1
mailOutboxCount=1 deliveryRecipientCount=1 valkeyFlushed=true
valkeyRestarted=true externalWorkerTerminated=true replacementWorkerStarted=true

EVIDENCE_C06 queueId=9F0DE4B275 submittedRecipients=2
suppressedWithoutQueueId=1 deliveryRows=1 replayResolved=0
```

O resultado comprova, no fixture real, perda/limpeza do Valkey, reinício,
terminação do worker original, inicialização do substituto, reconciliação de
queue-ID e ausência de duplicação; também comprova supressão antes da
submissão e reconciliação de múltiplos destinatários. Os `ECONNREFUSED`
observados durante a janela em que o Valkey estava parado são parte do caos e
foram seguidos de recuperação bem-sucedida; não houve falha do teste.

EVIDENCE: comando executado com `-TestProject dz23-c06-attempt-test5`
`-MailProject dz23-c06-attempt-mail5` `-PostgresPort 50123`
`-RedisPort 50124` `-SmtpPort 11123` `-SubmissionPort 11623` terminou exit 0;
os projetos nomeados foram removidos pelo `finally` do harness. A revisão
independente confirmou que o hang anterior era uma expectativa stale do teste,
não falha de reconexão BullMQ/Valkey.

C06 continua `PARTIAL` na matriz global: este ensaio cobre o fixture hermético,
mas não substitui homologação Oracle, revisão independente formal do requisito
completo nem prova de produção.

EVIDENCE/CI: o commit publicado `2b565f9596c0da14fa1e8d8d9da4d2aae3c03751`
foi validado pelo GitHub Actions Web Tests run `50405469184`, concluído com
`success` em 6m18s. Todos os gates do workflow passaram, incluindo manifesto,
MCP, build de produção, migrations, unitários, API e integração. A anotação
restante é apenas o aviso de depreciação do Node 20 nas actions; não há falha
de projeto.
`CURRENT STATE UPDATE: EmailQueueService.queueBulk agora falha fechado quando addBulk falha ou quando um grupo não possui fila regional; Promise.allSettled não mascara mais a falha. Os rows não aceitos permanecem PENDING e os grupos aceitos seguem ENQUEUED. Regressões locais: email-queue-service.unit.test.ts 21/21, typecheck Web, lint Web e diff-check PASS. O CI remoto do SHA foi concluído com sucesso.`
`EVIDENCE/CI: o SHA 35af7ca38b75bdeeac264ca1f83f9053f0622145 foi validado pelo GitHub Actions Web Tests run 50409086551, completed/success em 8m06s. Typecheck, lint, manifesto, segurança/supply-chain, ARM64, MCP, build, migrations, unitários, tRPC, API e integração passaram. A anotação restante é somente a depreciação do Node 20 nas actions.`
`CURRENT STATE UPDATE: EmailQueueService agora registra eventos ready, error, failed, stalled e closed dos workers BullMQ com queue/job context sanitizado. A política de retry e o caminho de envio não foram alterados. Evidência local: suíte direcionada 5 arquivos/61 testes PASS, typecheck Web, lint Web e diff-check PASS; CI remoto do bloco foi concluído com sucesso.`
`EVIDENCE/CI: o SHA ebcd1a1dfa7c9a915842ac2e892ded714d757d53 foi validado pelo GitHub Actions Web Tests run 50412409968, completed/success em 5m52s. Typecheck, lint, manifesto, segurança/supply-chain, ARM64, MCP, build, migrations, unitários, tRPC, API e integração passaram. A anotação restante é somente a depreciação do Node 20 nas actions.`
`CURRENT STATE UPDATE: foi adicionado o scheduler MAIL_OUTBOX_RECONCILIATION_QUEUE, executado a cada 15s quando Redis está configurado. Ele chama a reconciliação durável do outbox, mantém leases/ambiguous SMTP intactos e registra claimed/enqueued/pending/skipped. Evidência local: 5 arquivos/43 testes PASS, typecheck Web, lint Web e diff-check PASS; CI deste SHA pendente.`
`EVIDENCE/CI: o SHA 4b7a8f3705b9d2fb8a6a6f6342d2097a9342fb09 foi validado pelo GitHub Actions Web Tests run 50415251278, completed/success em 8m02s. Typecheck, lint, manifesto, segurança/supply-chain, ARM64, MCP, build, migrations, unitários, tRPC, API e integração passaram. A anotação restante é somente a depreciação do Node 20 nas actions.`
`EVIDENCE/RUNTIME: o harness hermético foi repetido com o worker externo carregando o módulo de produção mail-outbox-reconciliation-job antes do marker de pronto. Com TestProject=dz23-c06-scheduler-test6, MailProject=dz23-c06-scheduler-mail6, Postgres=50125, Valkey=50126, SMTP=11125 e Submission=11625, os quatro cenários Postfix/Valkey terminaram PASS e exit 0. O log registrou MailOutboxReconciliationJob periodic recovery enabled everyMs=15000 e processed recoverable outbox rows; EVIDENCE_C05 confirmou mailOutbox COMPLETED, deliveryRecipient ACCEPTED, attempts=1, valkeyFlushed=true, valkeyRestarted=true, externalWorkerTerminated=true e replacementWorkerStarted=true; EVIDENCE_C06 queueId=7B994489B56 submittedRecipients=2 suppressedWithoutQueueId=1 deliveryRows=1 replayResolved=0. O cleanup removeu os projetos nomeados.`

## Reteste hermético no checkout atual — 2026-12-23

No SHA local `7a97e04d33e5b859b47c038914249e337a3484c1`, foram executados os
testes direcionados com Postgres e Valkey reais em containers descartáveis. A
fixture aplicou as `97` migrações, executou
`mail-outbox-chaos.integration.test.ts` com **2/2 testes PASS** e
`mail-outbox-mta-recovery.integration.test.ts` com **1/1 teste PASS**, todos
com exit code `0`.

O primeiro arquivo verificou intent durável após parada do Valkey e recuperação
de lease após término abrupto de worker. O segundo verificou recuperação pelo
outbox após perda do Valkey, submissão ao MTA SMTP controlado, Message-ID por
tentativa, reconciliação de `queue-ID` e replay sem duplicação. O log registrou
`<emailId.1@dz23.local>` e aceitação pelo MTA; o teardown removeu os dois
containers, a rede e os volumes.

**Limite:** esta evidência é hermética/local e não substitui Oracle, produção,
MX externo, revisão independente ou homologação. C06 permanece `PARTIAL` na
matriz oficial.

O SHA `c1c3babdbaf4c5a6a364587f2b07f00c0d73d758` também foi validado pelo
GitHub Actions Web Tests `51287816462`, concluído com `success`. O workflow
passou os gates de typecheck, lint, manifesto, segurança/supply-chain, ARM64,
MCP, build de produção, migrations, unitários, tRPC, API, integração e
cleanup. Esse CI valida o checkout publicado, mas não altera os limites de
homologação externa acima.
