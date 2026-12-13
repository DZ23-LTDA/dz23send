# C04 — Convergência da política de envio

Estado: `PARTIAL` — os três canais convergem para o mesmo serviço de envio e o worker aplica o limite antes do transporte. A cadeia SMTP→API→outbox→worker→MTA já tem ensaio integrado e reconciliação por queue-ID; ainda faltam a mesma prova usando o listener de produção com TLS real e uma corrida de quota atômica.

## Caminho verificado no código

| Canal | Entrada | Política compartilhada | Transporte |
|---|---|---|---|
| API | `apps/web/src/server/public-api/api/emails/send-email.ts` | `sendEmail` → valida domínio/API key e cria a intenção | `EmailQueueService` → outbox → SMTP DZ23 |
| SMTP autenticado | `apps/smtp-server/src/relay.ts` | `POST /api/v1/emails` com API key; portanto reutiliza a rota API | mesmo outbox/worker |
| Webmail | `apps/web/src/server/api/routers/mailbox.ts` | `sendEmail` para draft/reply/reply-all/forward | mesmo outbox/worker |

O limite é aplicado no worker antes de `sendOwnedSmtpEmail`, em `apps/web/src/server/service/email-queue-service.ts`: `LimitService.checkEmailLimit` decide bloqueio e a intenção é marcada como `FAILED` antes de qualquer submissão quando o limite é atingido.

## Invariantes cobertos

- Remetente precisa pertencer a domínio verificado (`validateDomainFromEmail`/`validateApiKeyDomainAccess`).
- SMTP autenticado exige TLS; a porta MX 25 não anuncia nem aceita AUTH.
- SMTP não envia diretamente: publica na API DZ23 e recebe somente resposta sanitizada.
- API, SMTP e webmail usam o mesmo `EmailQueueService`, `MailOutbox` e `LimitService`.
- O transporte de produção é fixado em SMTP operado pela DZ23; SES não é selecionável no compose produtivo.

## Limite de aceite

Esta reconciliação não aceita C04/F0-S3 completo. Ainda falta uma execução integrada que registre, para o mesmo cenário, transcript SMTP, request API, domínio/tenant, reserva de quota, linha `Email`, linha `MailOutbox` e resultado do MTA. Também faltam homologação pública de 587/465, rate limit operacional e prova Oracle.

EVIDENCE: `RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/public-api/api/emails/c04-end-to-end.integration.test.ts` → fixture descartável com sessão SMTP sintética, relay/API Hono real, Postgres/Valkey, worker SMTP DZ23, MTA local e reconciliação Postfix: 1/1 aprovado; `Email`/`MailOutbox` ficaram COMPLETED e `DeliveryRecipient` recebeu queue-ID/status ACCEPTED. A sessão sintética não substitui TLS/porta do listener de produção. `RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/public-api/api/emails/send-email.convergence.integration.test.ts` → API e caixa criaram duas linhas `Email` + duas `MailOutbox` pela mesma fronteira; 1/1 aprovado. `RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/service/limit-service.integration.test.ts` → Valkey real admitiu exatamente 3 de 10 claims concorrentes com limite 3, retry do mesmo ID idempotente e overflow recusado; 1/1 aprovado. `rg -n "sendEmail|/api/v1/emails|LimitService.checkEmailLimit|sendOwnedSmtpEmail" apps/smtp-server/src/relay.ts apps/web/src/server/public-api/api/emails/send-email.ts apps/web/src/server/api/routers/mailbox.ts apps/web/src/server/service/email-queue-service.ts` → os três canais apontam para a mesma política/outbox; `pnpm --filter smtp-server test` → 26/26, incluindo AUTH TLS-only e MX sem AUTH.

EVIDENCE: revalidação em 2026-12-13 com Postgres/Valkey descartáveis e o mesmo comando do teste C04 → `1 failed`; o `MailOutbox.lastError` foi `connect ECONNREFUSED 127.0.0.1:25`. O worker BullMQ é inicializado pelo setup global antes da fixture aplicar a porta dinâmica, portanto a execução atual não reconfirma o ensaio histórico e C04 permanece `PARTIAL`. A correção necessária é tornar a configuração do worker/fixture explícita antes do bootstrap, sem introduzir override global mutável no transporte de produção.
