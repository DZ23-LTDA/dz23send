# C04 — Convergência da política de envio

Estado: `PARTIAL` — os três canais convergem para o mesmo serviço de envio e o worker aplica o limite antes do transporte. A cadeia SMTP→API→outbox→worker→MTA já tem ensaio integrado e reconciliação por queue-ID; a reserva de quota agora é atômica em Postgres, mas ainda faltam a mesma prova iniciada pelo webmail e o listener de produção com TLS real.

## Caminho verificado no código

| Canal | Entrada | Política compartilhada | Transporte |
|---|---|---|---|
| API | `apps/web/src/server/public-api/api/emails/send-email.ts` | `sendEmail` → valida domínio/API key e cria a intenção | `EmailQueueService` → outbox → SMTP DZ23 |
| SMTP autenticado | `apps/smtp-server/src/relay.ts` | `POST /api/v1/emails` com API key; portanto reutiliza a rota API | mesmo outbox/worker |
| Webmail | `apps/web/src/server/api/routers/mailbox.ts` | `sendEmail` para draft/reply/reply-all/forward | mesmo outbox/worker |

O limite é aplicado no worker antes de `sendOwnedSmtpEmail`, em `apps/web/src/server/service/email-queue-service.ts`: `LimitService.checkEmailLimit` usa `email-quota-reservation.ts` para reservar unidades com lock advisory por equipe/dia/tipo e chave idempotente por `emailId`. A reserva vira `COMMITTED` após aceitação do transporte, `SETTLED` quando o evento `SENT` é observado e é liberada somente antes da submissão; uma falha ambígua pós-DATA permanece retida para reconciliação segura.

## Invariantes cobertos

- Remetente precisa pertencer a domínio verificado (`validateDomainFromEmail`/`validateApiKeyDomainAccess`).
- SMTP autenticado exige TLS; a porta MX 25 não anuncia nem aceita AUTH.
- SMTP não envia diretamente: publica na API DZ23 e recebe somente resposta sanitizada.
- API, SMTP e webmail usam o mesmo `EmailQueueService`, `MailOutbox` e `LimitService`.
- O transporte de produção é fixado em SMTP operado pela DZ23; SES não é selecionável no compose produtivo.
- A quota não depende de Redis: perda do cache não remove a reserva; a contagem `SENT` é liquidada uma única vez para evitar dupla contabilização com o webhook.

## Limite de aceite

Esta reconciliação não aceita C04/F0-S3 completo. Ainda falta uma execução iniciada pela UI webmail que registre, no mesmo cenário, transcript/request, domínio/tenant, reserva de quota, linha `Email`, linha `MailOutbox` e resultado do MTA. Também faltam homologação pública de 587/465, rate limit operacional e prova Oracle.

EVIDENCE: `RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/public-api/api/emails/c04-end-to-end.integration.test.ts` → fixture descartável com sessão SMTP sintética, relay/API Hono real, Postgres/Valkey, worker SMTP DZ23, MTA local e reconciliação Postfix: 1/1 aprovado; `Email`/`MailOutbox` ficaram COMPLETED e `DeliveryRecipient` recebeu queue-ID/status ACCEPTED. A sessão sintética não substitui TLS/porta do listener de produção. `RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/public-api/api/emails/send-email.convergence.integration.test.ts` → API e caixa criaram duas linhas `Email` + duas `MailOutbox` pela mesma fronteira; 1/1 aprovado. `RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/service/limit-service.integration.test.ts` → Valkey real admitiu exatamente 3 de 10 claims concorrentes com limite 3, retry do mesmo ID idempotente e overflow recusado; 1/1 aprovado. `rg -n "sendEmail|/api/v1/emails|LimitService.checkEmailLimit|sendOwnedSmtpEmail" apps/smtp-server/src/relay.ts apps/web/src/server/public-api/api/emails/send-email.ts apps/web/src/server/api/routers/mailbox.ts apps/web/src/server/service/email-queue-service.ts` → os três canais apontam para a mesma política/outbox; `pnpm --filter smtp-server test` → 26/26, incluindo AUTH TLS-only e MX sem AUTH.

EVIDENCE: a revalidação histórica de 2026-12-13 falhou por `connect ECONNREFUSED 127.0.0.1:25`; ela não é mais o estado atual do teste. A fixture atual aplica a porta SMTP antes do envio e aguarda os estados `MailOutbox=COMPLETED` e `Email.latestStatus=SENT`, evitando aceitar a conclusão intermediária do outbox como entrega final.

EVIDENCE: `docker compose -f docker/testing/compose.yml up -d --wait` + `pnpm --filter web test:integration:prepare:local` + `RUN_INTEGRATION=true DATABASE_URL=postgresql://usesend:password@127.0.0.1:54329/usesend_test REDIS_URL=redis://127.0.0.1:6380/15 pnpm exec vitest run -c vitest.integration.config.ts src/server/service/email-quota-reservation.integration.test.ts src/server/public-api/api/emails/c04-end-to-end.integration.test.ts` → migration `20261213220000_dz23_email_quota_reservations` aplicada; 2 arquivos / 6 testes aprovados. Concorrência com limite 1 deixou uma reserva, retry reutilizou o mesmo `emailId`, commit não duplicou `sent`, settlement produziu uma única contagem e API/SMTP tiveram o mesmo resultado `EMAIL_DAILY_LIMIT_REACHED`. C04 segue `PARTIAL` porque a iniciação pela UI webmail e o listener TLS real ainda não foram homologados.

EVIDENCE: `docker compose -f docker/testing/compose.yml up -d --wait` + `pnpm --filter web test:integration:prepare:local` + `RUN_INTEGRATION=true DATABASE_URL=postgresql://usesend:password@127.0.0.1:54329/usesend_test REDIS_URL=redis://127.0.0.1:6380/15 pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/api/routers/mailbox-send.convergence.integration.test.ts --reporter=dot` → 1/1 aprovado; tRPC `mailbox.sendDraft` autenticado executou a rota real, `sendEmail` real, reserva/outbox Postgres real e projeção `MailboxMessage` SENT. Apenas a chamada externa `appendStalwartSentMessage` foi mockada. Lint do teste e `pnpm --filter web exec tsc --noEmit --pretty false` também terminaram com exit code 0. C04 continua `PARTIAL`: a prova de backend webmail existe, mas ainda falta iniciar pelo browser/UI, listener TLS público e efeito real no MTA.

EVIDENCE: commit `fefb2ed` + GitHub Actions push `49233427108` e pull request `49233433522` → ambos `completed/success` (exit code 0); o novo cenário `c04-end-to-end.integration.test.ts` chamou `mailbox.sendDraft` autenticado, verificou `domainId`, reserva `COMMITTED`, `Email.latestStatus=SENT`, `MailOutbox=COMPLETED`, transcript SMTP/MTA, `DeliveryRecipient=ACCEPTED`, queue-ID `C04Q1` e, após `reconcilePostfixChunk`, quota `SETTLED`. A reconciliação agora liquida também entregas já COMPLETED/SENT com todos os destinatários ACCEPTED, de forma idempotente. A chamada externa Stalwart foi mockada somente no limite do store; C04 permanece `PARTIAL` por browser/UI, TLS público 587/465, rate limit operacional e prova Oracle ainda ausentes.

EVIDENCE: 2026-12-15, `docker compose -p dz23-c04-local -f docker/testing/compose.yml up -d --wait` + 79 migrations + `vitest c04-end-to-end.integration.test.ts` → 1 arquivo/4 testes aprovados; API, SMTP autenticado e webmail atravessaram a mesma política, outbox, worker SMTP, MTA fixture e reconciliação, com quota e estado `SENT` observados. Teardown da fixture concluído. C04 permanece `PARTIAL`: ainda não é homologação do listener TLS público 587/465, rate limit operacional ou Oracle.

EVIDENCE: alteração local em `c04-end-to-end.integration.test.ts` adicionou o caso de quota esgotada iniciado por `mailbox.sendDraft` autenticado. Com Postgres/Valkey descartáveis e 94 migrations aplicadas, o worker observou `dailyUsage=100`, `dailyLimit=100` e `reason=EMAIL_DAILY_LIMIT_REACHED`; inspeção direta posterior confirmou `Email.latestStatus=FAILED`, `MailOutbox.status=FAILED` e evento sanitizado com o mesmo motivo, sem DATA no MTA. O runner local ficou pendente no teardown após as asserções; por isso esta evidência é `LOCAL_VERIFIED` por inspeção de estado, não um PASS de CI. C04 continua `PARTIAL` até o reteste remoto e os gates de TLS público, rate limit operacional e Oracle.
