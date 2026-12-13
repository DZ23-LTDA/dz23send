# Matriz de autoridade por função — DZ23SEND V7

Status do artefato: reconciliação documental com o código local. A coluna `Estado` não é aceite de produção: `PASS` exige o ensaio operacional descrito na Matriz V7, ambiente correspondente e manifest de evidência.

| Função | Autoridade no desenho DZ23 | Implementação observável | Fronteira | Estado | Evidência local |
|---|---|---|---|---|---|
| TLS SMTP e AUTH | servidor SMTP DZ23 | `apps/smtp-server/src/smtp-options.ts`, `apps/smtp-server/src/server.ts` | submissão 587/465 com TLS; 25 sem AUTH | PARTIAL | `submission.integration.test.ts` prova AUTH em submissão e AUTH não anunciado/aceito no listener MX; certificado e porta pública não verificados |
| SPF/DKIM/DMARC/ARC/spam | Rspamd na topologia T-A | `docker/mail-own/compose.yml` | único milter da rota escolhida | NOT_TESTED | compose/proposta; headers e eventos reais não executados |
| SRS | serviço local de forwarding | `apps/web/src/server/service/forwarding-delivery.ts` e inbound | envelope de retorno, sem relay externo | NOT_TESTED | entrega local cobre destino; SRS/ARC público não executado |
| AV e quarentena | scanner local, se habilitado | `apps/inbound/src/index.ts` aceita hooks de política | spool privado | PARTIAL | ordem de hooks unitária; scanner e liberação reais não executados |
| RCPT, rota e quota | política DZ23 + Postgres | `docs/dz23/C04-POLICY-CONVERGENCE.md`, `apps/inbound/src/index.ts`, serviços de domínio/alias e entitlements | decisão deve ser única para API, SMTP e webmail | PARTIAL | os três canais convergem para `sendEmail`/API e o worker aplica `LimitService`; transcript integrado e quota/route em MTA ainda não verificados |
| Outbox de coordenação | Postgres | `apps/web/src/server/mail/mail-outbox.ts`, `email-queue-service.ts` | coordena jobs; não é spool SMTP | PARTIAL | testes unitário/integrado e caos local; reconciliação com MTA compartilhado pendente |
| Spool SMTP | um MTA por rota | Postfix em `docker/mail-own` | fila de transporte única por rota | PARTIAL | boundary SMTP e parser local; entrega MX e restart do MTA ainda pendentes |
| Caixa, flags, busca e filtros | Stalwart mediado pelo backend DZ23 | `apps/web/src/server/mail/stalwart-jmap.ts` | tenant/caixa autenticados; admin não vai ao browser | PARTIAL | probe local de provisionamento/IMAP/FTS/Sieve; ARM64 e carga homologada pendentes |
| Eventos por destinatário | worker DZ23 + Postgres | `apps/web/src/server/mail/postfix-reconciler.ts` e modelos de entrega | queue-ID + ID DZ23 + tentativa + estado | PARTIAL | parser/reconciliador unitário/integrado; log/spool público após restart pendente |
| Supressões | serviço DZ23 + Postgres | `apps/web/src/server/service/suppression-service.ts` | antes da submissão, sem depender de queue-ID | PARTIAL | testes de supressão no envio; fluxo completo SMTP/MX pendente |
| Billing e ledger | Postgres + billing DZ23 | `apps/web/src/server/billing/payments.ts`, entitlements e Stripe webhook | Stripe isolada no billing; e-mail não depende dela | PARTIAL | checkout/preço fail-closed e sync unitários; ciclo Stripe real/test-webhook completo pendente |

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
