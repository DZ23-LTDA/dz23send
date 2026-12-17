# Matriz de autoridade por função — DZ23SEND V7

Status do artefato: reconciliação documental com o código local. A coluna `Estado` não é aceite de produção: `PASS` exige o ensaio operacional descrito na Matriz V7, ambiente correspondente e manifest de evidência.

| Função | Autoridade no desenho DZ23 | Dono responsável | Implementação observável | Fronteira | Estado | Evidência local |
|---|---|---|---|---|---|---|
| Terminação TLS SMTP | servidor SMTP DZ23 | Correio/DevOps | `apps/smtp-server/src/smtp-options.ts`, `apps/smtp-server/src/server.ts` | 587/465 com TLS; 25 sem AUTH | PARTIAL | `submission.integration.test.ts` prova AUTH em submissão e ausência no listener MX; certificado e portas públicas não verificados |
| SPF check | Rspamd na topologia T-A | Correio/SRE | `docker/mail-own/compose.yml`, configuração Rspamd | uma avaliação inbound antes do spool | NOT_TESTED | compose/proposta; headers e eventos reais não executados |
| DKIM sign/verify | Rspamd na topologia T-A | Correio/SRE | `docker/mail-own/rspamd/local.d/dkim_signing.conf`, `apps/web/src/server/mail/rspamd-dkim-controller.ts`, `apps/web/src/server/mail/rspamd-dkim-reconciliation.ts`, `apps/web/src/server/jobs/rspamd-dkim-reconciliation-job.ts`, `apps/web/src/server/aws/ses.ts` | assinatura e verificação não podem ser duplicadas por mensagem | PARTIAL | fixture Docker local observou `DKIM-Signature` e `DKIM_SIGNED{example.test:s=dz23}` após SMTP→Postfix→Rspamd→inbound; job de reconciliação é carregado somente com root/controller/master key configurados; DNS público, verificação externa, produção e reload de processo continuam não verificados |
| DMARC eval | Rspamd na topologia T-A | Correio/SRE | `docker/mail-own/compose.yml` | resultado inbound antes do roteamento | NOT_TESTED | compose/proposta; headers e eventos reais não executados |
| ARC seal | autoridade de correio da borda T-A | Correio/SRE | configuração ARC ainda não integrada | somente mensagens que passam pela política autorizada | NOT_TESTED | ausência de implementação operacional verificada por inspeção |
| SRS rewrite | serviço local de forwarding | Forwarding/Backend | `apps/inbound/src/srs.ts`, `apps/inbound/src/index.ts`, `apps/web/src/server/service/forwarding-delivery.ts` | envelope de retorno; sem relay externo | PARTIAL | núcleo HMAC tenant-scoped e testes locais; Postfix, ARC e interoperabilidade pública não executados |
| Spam score | Rspamd na topologia T-A | Correio/SRE | `docker/mail-own/compose.yml` | score antes do spool/quarentena | NOT_TESTED | compose/proposta; score real não executado |
| AV scan | scanner local, se habilitado | Segurança/Inbound | `apps/inbound/src/index.ts` hooks de política | scanner antes do spool/quarentena | PARTIAL | ordem de hooks unitária; scanner e release reais não executados |
| Quota reserve | política DZ23 + Postgres/worker | Backend/Billing | `apps/web/src/server/service/limit-service.ts`, `email-queue-service.ts`, `email-quota-reservation.ts` | lock diário por equipe/tipo; reserva idempotente por email; commit/settlement auditáveis | PARTIAL | 3/3 testes de reserva e 3/3 C04 integrados; webmail, TLS público e semântica de aceitação ainda não homologados |
| RCPT validation | política DZ23 + Postgres | Correio/Inbound | `apps/inbound/src/index.ts`, serviços de domínio/alias | rejeitar antes de DATA quando não há destino autorizado | PARTIAL | testes inbound provam tenant, RCPT desconhecido e mailbox-only fail-closed; MX público pendente |
| Routing decision | política DZ23 + Postgres | Backend/Forwarding | `apps/inbound/src/index.ts`, `apps/web/src/server/service/forwarding-delivery.ts` | fan-out autorizado e idempotente por destino | PARTIAL | snapshot e E2E local dual-route; DNS/MX público pendente |
| Spool durability | Postgres outbox + MTA por rota | Backend/Correio/SRE | `apps/web/src/server/mail/mail-outbox.ts`, `email-queue-service.ts`, `docker/mail-own` | outbox coordena; spool transporta; não há autoridade concorrente | PARTIAL | testes de outbox/caos e MTA local; restart compartilhado com reconciliação ainda pendente |
| Event emission | worker DZ23 + Postgres | Backend/Correio | `apps/web/src/server/mail/postfix-reconciler.ts`, modelos `DeliveryRecipient`/`EmailEvent` | queue-ID + ID DZ23 + tentativa + estado por destinatário | PARTIAL | parser/reconciliador unitário/integrado; restart público pendente |
| Suppression | serviço DZ23 + Postgres | Backend/Abuse | `apps/web/src/server/service/suppression-service.ts` | antes da submissão, sem depender de queue-ID | PARTIAL | testes de supressão no envio; fluxo SMTP/MX completo pendente |
| Billing | Postgres + billing DZ23 | Billing/Backend | `apps/web/src/server/billing/payments.ts`, entitlements e Stripe webhook | Stripe isolada no billing; envio não depende dela | PARTIAL | checkout/preço fail-closed e sync unitários; ciclo Stripe/test-webhook completo pendente |

## Regras invariantes

1. API, SMTP e webmail devem consultar a mesma decisão de autorização, remetente, rota e quota; nenhum canal pode criar um bypass.
2. Postgres é a fonte de verdade do estado e da outbox; Redis/Valkey é acelerador e não pode ser necessário para recuperar uma intenção.
3. O spool do MTA é transporte, não substitui o estado de negócio. Cada entrega precisa manter o vínculo ID DZ23 → queue-ID → tentativa → estado por destinatário.
4. Uma mensagem não pode receber duas filas SMTP concorrentes nem duas autoridades de assinatura.
5. A matriz só pode ser promovida depois de ADR da topologia, ensaio com dois destinatários de estados diferentes, supressão pré-submissão e reinício.

## Limite da reconciliação

Esta atualização corrige a divergência entre a tabela genérica V5/V6 e os nomes atuais de módulos/código. Ela não transforma testes locais em prova de MX público, Oracle, ARM64, entregabilidade, carga ou produção.

`EVIDENCE: rg -n "smtp-options|mail-outbox|postfix-reconciler|stalwart-jmap|forwarding-delivery|suppression-service|module-entitlements" apps/web apps/smtp-server apps/inbound -> cada autoridade documentada aponta para um módulo/caminho existente; ensaios externos continuam ausentes.`

`EVIDENCE: pnpm --filter smtp-server test; pnpm --filter smtp-server build -> 5 arquivos / 26 testes aprovados; listener MX usa disabledCommands=[AUTH], enquanto 587/2587/465 usam opções de submissão com AUTH somente após TLS; build TypeScript/tsup exit 0.`
