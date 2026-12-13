# C04 — Convergência da política de envio

Estado: `PARTIAL` — os três canais convergem para o mesmo serviço de envio e o worker aplica o limite antes do transporte; o transcript SMTP + linhas Postgres de uma execução única ainda precisa ser fechado em fixture integrada.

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

EVIDENCE: `rg -n "sendEmail|/api/v1/emails|LimitService.checkEmailLimit|sendOwnedSmtpEmail" apps/smtp-server/src/relay.ts apps/web/src/server/public-api/api/emails/send-email.ts apps/web/src/server/api/routers/mailbox.ts apps/web/src/server/service/email-queue-service.ts` → os três canais apontam para a mesma política/outbox; `pnpm --filter smtp-server test` → 26/26, incluindo AUTH TLS-only e MX sem AUTH.
