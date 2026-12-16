# Baseline executado — DZ23SEND V5/V6

Data: 2026-12-12 · ambiente local Windows · branch `dz23/main` · Plano/GOAL V7 em execução por gates.

Este documento registra somente verificações executadas nesta revisão. Os requisitos V5/V6 e a matriz CSV continuam sendo a fonte de aceite; uma fixture local não equivale a homologação Oracle.

## Reprodução comparável do commit-base F0-S0 — 2026-12-16

Em um worktree descartável no commit `ab76204`, com `pnpm install --frozen-lockfile`, Prisma Client gerado normalmente e fixtures PostgreSQL/Redis isoladas (`15429/16380`), a sequência serializada terminou assim:

| Verificação no base `ab76204` | Resultado |
|---|---|
| `pnpm --filter web db:generate` | ✅ exit 0 |
| `pnpm --filter web typecheck` | ✅ exit 0 |
| `pnpm test:web:api` | ✅ 12 arquivos / 88 testes |
| `pnpm test:web:trpc` | ✅ 7 arquivos / 35 testes |
| `pnpm --filter smtp-server test` | ✅ 3 arquivos / 20 testes |
| `pnpm test:web:unit` | ✅ 48 arquivos / 528 testes |
| `pnpm --filter web test:integration:prepare:local` | ✅ 51 migrações |
| `pnpm --filter web test:integration` | ✅ 7 arquivos / 25 testes |

O compose isolado foi desmontado com `down -v`; não restaram containers ou volumes do ensaio. A primeira tentativa usando o compose histórico foi descartada por conflito externo na porta `6380`; a tentativa seguinte com Prisma `engine=none` também foi descartada por não permitir runtime. Nenhuma dessas tentativas inválidas é contada como evidência de produto.

O estado atual (`fa40343b9712a5d2d10069f083f76a3eab7ff553`) tem evidência posterior de suíte unitária serializada com `97 arquivos / 710 testes`, além dos gates API, tRPC, integração, build e segurança aprovados pelo CI do mesmo SHA. A evolução de contagem de testes é informativa; não transforma, por si só, requisitos externos em PASS.

## Resultado verificável

| Gate/checagem | Comando | Resultado |
|---|---|---|
| Instalação | `pnpm install --frozen-lockfile` | ✅ concluída anteriormente nesta revisão |
| Prisma | `pnpm --filter web db:generate` | ✅ exit 0 |
| Web typecheck | `pnpm --filter web typecheck` | ✅ exit 0 |
| Web unit | `pnpm test:web:unit` | ✅ 55 arquivos / 551 testes |
| API | `pnpm test:web:api` | ✅ 12 arquivos / 88 testes |
| tRPC | `pnpm test:web:trpc` | ✅ 7 arquivos / 35 testes |
| SMTP | `pnpm --filter smtp-server test` | ✅ 3 arquivos / 20 testes |
| Integração web | `pnpm test:web:integration:full` | ✅ 8 arquivos / 27 testes; banco descartável e compose desmontados |
| Migrações | `pnpm --filter web test:integration:prepare:local` | ✅ 54 migrações aplicadas em PostgreSQL descartável; inclui `DeliveryRecipient`, `MailOutbox` e `MailLogCursor` |
| Mail stack local | `docker compose -f docker/mail-own/compose.yml config` | ✅ configuração válida |
| Mail stack local | `docker compose -f docker/mail-own/compose.yml build` | ✅ imagem Postfix construída |
| Mail stack local | `docker compose -f docker/mail-own/compose.yml up -d --wait` | ✅ Postfix, Rspamd, Valkey e Stalwart saudáveis em `linux/amd64` |
| Web build | `SKIP_ENV_VALIDATION=true NODE_ENV=production REDIS_URL=redis://127.0.0.1:6379 NEXTAUTH_URL=http://localhost:3000 pnpm turbo build --filter=web` | ✅ 4 tarefas concluídas; avisos upstream registrados |
| SMTP próprio | `pnpm exec node -e "...nodemailer..."` em `127.0.0.1:11025` | ✅ Postfix aceitou e entregou fixture local; queue-ID observado; sem prova externa |
| Rspamd milter | `docker compose ... up -d --build --wait` + `pnpm --dir apps/web probe:own-smtp` | 🌗 Postfix chamou `rspamd:11332`, Rspamd finalizou a sessão e Postfix entregou `A8BF92E4CF0`; amd64 local |
| Parser/reconciliador Postfix | fixture `mail-own` + overlay collector + probe SMTP correlacionado + testes unitário/integrado | 🌗 formato real confirmado; dois `DeliveryRecipient` receberam o mesmo queue-ID `CDEEF2E514A` e permaneceram `ACCEPTED` após restart do web; crash/replay do worker ainda não aceito |
| Cursor de logs | `postfix-log-cursor.unit.test.ts` + `postfix-reconciler.integration.test.ts` | 🌗 offset durável rejeita gap/stale chunk e só avança após reconciliação; coleta operacional do arquivo ainda depende do ambiente |
| Collector de logs | `postfix-log-file-consumer.ts` + `postfix-log-reconciliation-job.ts` + `docker/mail-own/compose.collector.yml` | ✅ overlay real Postfix→web validado; volume montado `RW=false`, migrações aplicadas, `/api/health` 200, probe SMTP aceito e cursor durável avançou `10130→10816` após restart; correlação de intenção não exercitada neste probe |
| Spike Stalwart | `docker compose ... up -d --wait` + `probe-stalwart-provision.ps1 -SearchCount 10000` | 🌗 probe efêmero passou bootstrap/JMAP/IMAP/Sieve/FTS/quota/isolamento/restore e 10k mensagens em amd64; ARM64, licença/edição formal, LMTP e DR/RTO/RPO ainda não aceitos |
| Upstream #549/#550/#551 | `git log` + cherry-pick de `5c04786` | ✅ #549/#550 já ancestrais; #551 integrado em `b96a668`; testes focados 17/17 |
| Build pós-#551 | `SKIP_ENV_VALIDATION=true NODE_ENV=production DZ23_MAIL_TRANSPORT=smtp pnpm turbo build --filter=web` | ✅ 4 tarefas concluídas; avisos upstream de lint/dependências permanecem |
| Correlação por destinatário | `pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/mail/delivery-recipients.unit.test.ts src/server/service/email-queue-service.unit.test.ts` | ✅ 2 arquivos / 15 testes; staging por tentativa e aceite por `transportMessageId` |
| Outbox durável | `pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/mail-outbox.integration.test.ts` com `RUN_INTEGRATION=true` | ✅ 2 testes; intenção persiste após `flushdb` do Redis, lease PROCESSING stale é recuperada e dois recuperadores concorrentes produzem um único claim |

## Estado dos gates V7

| Gate | Estado | Limite comprovado |
|---|---|---|
| F0 | 🌗 parcial / NOT_TESTED nos itens da matriz | Há lab amd64 com milter Rspamd, correlação durável e outbox Postgres recuperável; ensaio completo worker→MTA, `queueId`/MTA reconciler, ARM64, comparação T-A/T-B/T-C, JMAP/IMAP real, Sieve, restore, licenças e egress ainda não foram aceitos |
| F1 | 🌗 parcial | Existem entidades/routers/UI de aliases, caixas, drafts e uso; o webmail agora cobre leitura detalhada, marcar como lida, favorito, arquivar, lixeira, anexos privados, etiquetas e filtros com escopo por tenant; o preview HTML tem CSP restritiva, remoção de conteúdo ativo/URLs perigosas e testes de corpus; ainda não há fluxo completo de MX→caixa→webmail, sanitização E2E, conversa RFC completa e sincronização IMAP/JMAP |
| F2 | ⚠️ BLOCKED_BY_EXTERNAL_DEPENDENCY | Oracle, domínio, IP/PTR, TCP25, DNS, reputação e provedores externos não estão autorizados nem homologados |
| F3 | ⚠️ NOT_TESTED | Catálogo, custo medido, preços, billing manual, fiscal/LGPD e aceite do dono pendentes |
| F4 | ❌ não elegível | Depende de F0–F3 PASS, revisão independente e autorizações de produção |

## Limitações deliberadas

- O runtime web não usa Resend nem ImprovMX; referências históricas estão fora do caminho de produção.
- `apps/mcp-server` foi reativado como módulo opcional de integração v1, somente leitura, com `ApiPermission.MCP_READ` e sem dependência do caminho de e-mail; `apps/inbound` continua fora do aceite dos três módulos do lançamento.
- O build web passa com ambiente sintético completo, mas ainda emite avisos upstream (incluindo dependência dinâmica de `jsx-email`, imports não usados e depreciação `url.parse`); isso não é tratado como lint limpo.
- `pnpm lint` do workspace ainda possui falha pré-existente no pacote `usesend-js` por resolução local de `eslint`; não foi mascarada.
- Nenhuma evidência Oracle, TCP25, PTR, reputação, entrega em provedores externos ou licença/Corresponding Source foi declarada como PASS.
- A tabela `DeliveryRecipient` registra `dz23MessageId`, destinatário, tipo, tentativa e status; `queueId` permanece nulo até haver observação/reconciliação do spool do MTA. Isso não prova F0-S3 completo nem F0-S5.
- `MailOutbox` registra a intenção antes de tocar Redis e recupera estados `PENDING`, `ENQUEUED` e leases `PROCESSING` expiradas. O contrato é at-least-once com chave de job estável; não há alegação de exactly-once.

## Evidência

`EVIDENCE: pnpm --filter web typecheck; pnpm test:web:api; pnpm test:web:trpc; pnpm --filter smtp-server test -> typecheck 0, 88/88 API, 35/35 tRPC, 20/20 SMTP (comandos executados em 2026-12-12).`

`EVIDENCE: docker compose -f docker/mail-own/compose.yml up -d --wait -> quatro serviços saudáveis em linux/amd64; down -v executado depois (docs/dz23/F0-MAIL-STACK.md).`

`EVIDENCE: SKIP_ENV_VALIDATION=true NODE_ENV=production REDIS_URL=redis://127.0.0.1:6379 NEXTAUTH_URL=http://localhost:3000 pnpm turbo build --filter=web -> 4 tarefas concluídas, exit 0; avisos upstream permanecem.`

`EVIDENCE: SMTP fixture em 127.0.0.1:11025 -> Postfix queue-ID A69692E487A, dsn=2.0.0 e remoção da fila; compose desmontado ao final.`

`EVIDENCE: fixture reconstruída com `smtpd_milters=inet:rspamd:11332` -> Rspamd `proxy_milter_finish_handler`, Postfix queue-ID `A8BF92E4CF0`, `dsn=2.0.0`; falha externa/ARM64 não inferida.`

`EVIDENCE: docker compose -f docker/mail-own/compose.yml up -d --build --wait; pnpm --dir apps/web probe:own-smtp; docker compose ... logs postfix -> Message-ID <6ceb6efd-343e-539a-d471-f0039a0270f7@example.test>, queue-ID 959022E4CF2, status=sent para root@localhost; compose desmontado depois.`

`EVIDENCE: docker compose -f docker/mail-own/compose.yml up -d --build --wait; pnpm --dir apps/web probe:own-smtp; docker compose ... exec postfix test -s /var/log/dz23-postfix/mail.log -> Message-ID <95630983-1abb-bde6-e2c4-b0944acb6275@example.test>, queue-ID 0FD142E4D02 e status=sent persistidos no volume postfix-logs; compose desmontado.`

`EVIDENCE: pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/mail/postfix-reconciler.unit.test.ts -> 2/2; parser aceita cleanup Message-ID e eventos sent/deferred por destinatário.`

`EVIDENCE: c06-recipient-reconciliation.integration.test.ts + fixture Postgres/Valkey -> `sendEmail`/SuppressionService reais mantiveram destinatário suprimido fora de DeliveryRecipient/queue-id; dois destinatários submetidos compartilharam C06Q1, passaram por ACCEPTED/DEFERRED, rejeição de replay stale após restart e resolução posterior para COMPLETED/SENT. CI PR 49236570241 passou. C06/F0-S3 ainda não é produção: spool externo, Postal nativo e Oracle permanecem pendentes.`

`EVIDENCE: mail-outbox-mta-recovery.integration.test.ts -> mesma execução combinou MailOutbox em PROCESSING, término do worker antes do SMTP, Valkey parado, lease expirado recuperado pelo Postgres, reinício da fila, aceitação única pelo MTA fixture (`acceptedCount=1`) após duas aplicações (`attempts=2`) e reconciliação do queue-id RECOVERYQ1 para DeliveryRecipient ACCEPTED. Execução local: 1/1 aprovado. C05/F0-S5 continua PARTIAL por faltar homologação equivalente no Oracle/produção.`

`EVIDENCE: 2026-12-15, docker compose -p dz23-outbox-recovery-local -f docker/testing/compose.yml up -d --wait + 79 migrations + RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/mail-outbox-mta-recovery.integration.test.ts -> 1 arquivo/1 teste aprovado em 17,69s. O ensaio parou o Valkey publicado em 6380, recuperou uma lease PROCESSING pelo Postgres, reiniciou a fila, aceitou uma única mensagem no SMTP (`attempts=2`) e reconciliou `RECOVERYQ1` para `DeliveryRecipient ACCEPTED`; o processo Node auxiliar encerrado não era o worker real do EmailQueueService, e o queue-id foi fornecido pelo cenário de reconciliação. Teardown da fixture concluído. C05/F0-S5 permanece PARTIAL.`

`EVIDENCE: RUN_INTEGRATION=true vitest run -c vitest.integration.config.ts src/server/mail/postfix-reconciler.integration.test.ts src/server/mail/mail-outbox.integration.test.ts -> 2 arquivos / 4 testes passed; queue-ID A8BF92E4CF0 foi persistido para dois destinatários com estados ACCEPTED e DEFERRED, e o outbox recuperou lease expirado.`

`EVIDENCE: RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/postfix-reconciler.integration.test.ts -> 2/2; MailLogCursor avançou 0→512 e rejeitou reprocessamento iniciado no offset 0 após restart.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait + 66 migrations + RUN_INTEGRATION=true vitest src/server/mail/mail-outbox-chaos.integration.test.ts -> 1 arquivo / 2 testes aprovados; além da perda do Valkey, um processo filho mantido como worker foi terminado abruptamente, o lease expirado foi recuperado e permaneceu uma única linha MailOutbox. Fixture descartável desmontada com down -v.`

`EVIDENCE: pnpm --filter web exec vitest run -c vitest.unit.config.ts src/instrumentation.unit.test.ts src/server/mail/postfix-log-file-consumer.unit.test.ts src/server/mail/postfix-log-cursor.unit.test.ts src/server/mail/postfix-reconciler.unit.test.ts -> 9/9; collector preserva partial record e o job só é importado quando DZ23_POSTFIX_LOG_PATH existe.`

`EVIDENCE: pnpm --filter web test:integration:prepare:local -> 52 migrações aplicadas, incluindo 20261212215900_dz23_delivery_recipients, em PostgreSQL descartável 127.0.0.1:54329.`

`EVIDENCE: pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/mail/delivery-recipients.unit.test.ts src/server/service/email-queue-service.unit.test.ts; pnpm --filter web typecheck -> 15/15 testes, typecheck exit 0; queueId não é preenchido pelo código desta fatia.`

`EVIDENCE: DATABASE_URL=postgresql://...:54329/usesend_test REDIS_URL=redis://...:6380/15 RUN_INTEGRATION=true pnpm exec prisma migrate deploy; vitest ... mail-outbox.integration.test.ts -> 54 migrações aplicadas, 2/2 testes; após flushdb do Redis, MailOutbox continuou em Postgres, lease PROCESSING antiga foi recuperada e dois recuperadores concorrentes produziram 1 claim efetivo com 1 linha durável.`

`EVIDENCE: pnpm --filter web typecheck; pnpm --dir apps/web exec vitest run -c vitest.unit.config.ts src/server/aws/own-smtp.unit.test.ts src/server/utils/email-headers.unit.test.ts; SKIP_ENV_VALIDATION=true NODE_ENV=production REDIS_URL=redis://127.0.0.1:6379 NEXTAUTH_URL=http://localhost:3000 pnpm turbo build --filter=web -> typecheck sem erros, 7/7 testes de transporte/headers, build 4/4 tarefas concluídas e rota /mailbox compilada. A alteração transporta o messageId original pelo outbox, entrega os headers RFC ao Nodemailer, rejeita CR/LF, adiciona upload presigned de anexo de rascunho (25 MiB, metadata tenant-scoped), `sendDraft` lê os objetos privados e valida tamanho real antes do MIME, e a busca suporta não lidas, favoritas, etiquetas, remetente, destinatário e datas; storage real, falha ambígua/limpeza e E2E SMTP ainda não foram aceitos.`

`EVIDENCE: DATABASE_URL=postgresql://...:54329/usesend_test docker compose -f docker/testing/compose.yml up -d --wait; pnpm --dir apps/web exec prisma migrate deploy -> 55 migrações aplicadas, incluindo 20261213000000_dz23_mailbox_labels, sem erro; compose desmontado com volumes descartáveis.`

`EVIDENCE: docker compose -f docker/mail-own/compose.yml -f docker/mail-own/compose.collector.yml --profile collector config --quiet -> configuração válida com variáveis efêmeras não versionadas.`

`EVIDENCE: docker compose -f docker/mail-own/compose.yml -f docker/mail-own/compose.collector.yml --profile collector up -d --build; docker exec mail-own-mail-web-1 .../api/health; pnpm --dir apps/web probe:own-smtp; psql SELECT source,offset FROM "MailLogCursor"; restart mail-web -> build concluído, migrações aplicadas, health 200, Postfix aceitou probe, volume `/var/log/dz23-postfix` RW=false e cursor fixture-postfix avançou 10130→10816 após restart.`

`EVIDENCE: docker exec mail-own-mail-web-1 seed Prisma Email+DeliveryRecipient (2 destinatários, Message-ID <correlated@example.test>); SMTP para root@localhost e postmaster@localhost; logs do collector -> messageRows=2, deliveryRows=1 e queue-ID CDEEF2E514A; consulta Prisma após restart -> as duas linhas ACCEPTED, queueId=CDEEF2E514A, transportMessageId=<correlated@example.test>.`

`EVIDENCE: $env:DZ23_STALWART_BOOTSTRAP_PASSWORD='<efêmero>'; $env:DZ23_STALWART_USER_PASSWORD='<efêmero>'; .\docker\mail-own\probe-stalwart-provision.ps1 -SearchCount 10000 -> session_https=True tls12=True tls13=True domain_created=True accounts_created=True mailbox_read=True email_created=True quota_enforced=True fts_ptbr=True isolation_cross_account=True restore_user_session_and_fts=True imap_tls_login_select=True managesieve_tls_auth_list=True; bulk_created=10000 bulk_elapsed_ms=57604 fts_elapsed_ms=49; fixture descartada.`

`EVIDENCE: pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/service/email-queue-service.unit.test.ts; pnpm --filter web typecheck -> 14/14 testes e typecheck exit 0; em DZ23_MAIL_TRANSPORT=smtp, o worker não exige SesSettingsService/SES para chamar o transporte próprio.`

`EVIDENCE: pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/service/email-queue-service.unit.test.ts; pnpm --filter web typecheck -> 15/15 testes e typecheck exit 0; sem SesSetting, o init SMTP cria as filas próprias e o worker segue independente de SES.`

`EVIDENCE: docker compose -f docker/mail-own/compose.yml -f docker/mail-own/compose.collector.yml --profile collector build mail-web; ... up -d --force-recreate --wait mail-web -> 55 migrações sem pendências, container saudável, `new PrismaClient()` e `require("@prisma/engines")` passaram em container limpo; boot usa CLI Prisma local e não usa `pnpx`.`

`EVIDENCE: POST /api/v1/emails no compose collector reconstruído + Prisma após 18s -> HTTP 200, Email.latestStatus=SENT, MailOutbox=COMPLETED, DeliveryRecipient=ACCEPTED, queueId D17C79D92E e transportMessageId igual ao Message-ID estável; fixture descartada. O teste cobre worker→SMTP→Postfix→reconciliador em amd64 local, não entrega externa.`

`EVIDENCE: fixture Postgres criou Email+MailOutbox PENDING; `docker compose ... restart mail-web`; logs do container mostraram recuperação, SMTP aceito e reconciliador `messageRows=1, deliveryRows=1`; Prisma após restart -> Email=SENT, MailOutbox=COMPLETED, DeliveryRecipient=ACCEPTED, attempts=1, queueId D6B3A939A0; fixture removida. Isso prova recuperação nominal após restart, não morte durante DATA nem entrega externa.`

`EVIDENCE: POST /api/v1/emails com `root@localhost` + destinatário em SuppressionList -> HTTP 200; Email.to contém somente `root@localhost`; outbox COMPLETED; uma única DeliveryRecipient ACCEPTED com queue-ID 581079D988; endereço suprimido ausente da entrega; fixture removida. Prova supressão pré-submissão no caminho real, sem promover crash/replay.`

`EVIDENCE: pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/api/routers/mailbox-recipients.unit.test.ts; pnpm --filter web typecheck; pnpm turbo build --filter=web -> 2/2 testes de destinatários, typecheck exit 0, build 4/4 tarefas e rota /mailbox compilada; replyAll deduplica/exclui a própria caixa e forward preserva contexto. E2E visual, IMAP/JMAP e storage real continuam não verificados.`

`EVIDENCE: pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/api/routers/mailbox-recipients.unit.test.ts; pnpm --filter web typecheck -> 2/2 testes e typecheck exit 0 após encaminhamento carregar bytes privados, validar tamanho real e preservar referências de anexos na cópia SENT; E2E storage/SMTP continua não verificado.`

`EVIDENCE: SKIP_ENV_VALIDATION=true NODE_ENV=production REDIS_URL=redis://127.0.0.1:6379 NEXTAUTH_URL=http://localhost:3000 pnpm turbo build --filter=web -> 4/4 tarefas, rota /mailbox compilada e /login presente; avisos jsx-email/lint/turbo são upstream ou declarativos, sem erro de build.`

`EVIDENCE: docker compose -f docker/mail-own/compose.yml -f docker/mail-own/compose.collector.yml --profile collector up -d --force-recreate --no-build mail-web; Invoke-WebRequest http://127.0.0.1:3000/login -> fixture-only FROM_EMAIL no-reply@fixture.invalid habilitou o provider Email e a rota de login respondeu HTTP 200; inspeção visual confirmou marca, campo de e-mail, CTA e link de cadastro. Sessão autenticada, mailbox E2E e entrega do magic link continuam não verificados.`

`CORRECTION/EVIDENCE: 2026-12-15, mail-outbox-mta-recovery.integration.test.ts -> o ensaio agora inicia e encerra o Worker BullMQ real da região, em vez de terminar um processo Node ocioso; também verifica uma única linha MailOutbox, uma única DeliveryRecipient e replay do mesmo chunk sem duplicação. Fixture Postgres/Valkey descartável com 79 migrations e RUN_INTEGRATION=true: 1 arquivo/1 teste aprovado em 23,25s; o Redis foi parado/reiniciado e a entrega SMTP foi aceita uma vez. C05/F0-S5 continuam PARTIAL porque RECOVERYQ1 ainda é sintético e o cenário não prova morte de processo externo do worker nem ambiguidade pós-DATA em Postfix real.`

`EVIDENCE: 2026-12-15, SMTP_HOST=127.0.0.1 SMTP_PORT=11025 pnpm --filter web exec node scripts/probe-own-smtp.mjs + docker exec dz23-dual-route-e2e-postfix-1 grep do log -> Postfix real aceitou o probe com Message-ID <04d1db49-06f9-36b4-04cc-ee169310fe45@example.test>, gerou queue-ID CE9953ED63D e registrou status=sent (250 OK: message queued) para inbox@example.test no inbound. A composição dual-route era preexistente e foi somente observada; não houve teardown. Isto fortalece o boundary SMTP→Postfix→inbound e C06/F0-S3, mas não é prova de recuperação do MailOutbox nem altera C05.`

`CORRECTION/EVIDENCE: 2026-12-15, mail-outbox-real-postfix.integration.test.ts + RUN_REAL_MTA=true + DZ23_POSTFIX_CONTAINER=dz23-dual-route-e2e-postfix-1 -> 1 arquivo/1 teste aprovado em 30,75s. O `EmailQueueService` criou o `MailOutbox`, submeteu ao Postfix real em 127.0.0.1:11025, o teste leu `/var/log/dz23-postfix/mail.log`, associou o `transportMessageId` persistido ao queue-ID real e `reconcilePostfixChunk` atualizou o mesmo `DeliveryRecipient` para ACCEPTED. Postgres/Valkey usados pelo ensaio foram descartáveis e removidos; a composição Postfix preexistente foi somente observada. C06/F0-S3 melhoram, mas C05/F0-S5 continuam PARTIAL por ainda faltar perda de cache/recuperação no mesmo cenário real.`

`EVIDENCE: 2026-12-15, mail-outbox-real-postfix.integration.test.ts em modo RUN_REAL_MTA -> segunda execução completa aprovou 1 arquivo/1 teste em 92,31s após acrescentar asserções de unicidade. O teste parou o Valkey, reclamou a lease PROCESSING pelo Postgres após 121s, criou nova fila no mesmo processo, observou attempts=2, uma única MailOutbox, uma única DeliveryRecipient, uma ocorrência cleanup e uma ocorrência smtp para o mesmo queue-ID real, e reconciliou ACCEPTED pelo transportMessageId. A fixture Postgres/Valkey foi removida; Postfix dual-route preexistente não foi alterado. A revisão independente rejeitou a promoção: não houve job real em voo, morte externa do worker, recuperação via EmailQueueService.init(), replay real do mesmo chunk nem falha ambígua pós-DATA; C05/F0-S5 permanece PARTIAL.`
`CORRECTION/EVIDENCE: 2026-12-15, nova execução de mail-outbox-real-postfix.integration.test.ts após corrigir a transição concorrente de markMailOutboxEnqueued -> 1 arquivo/1 teste aprovado em 9,19s. O cenário enfileirou job BullMQ real com atraso, encerrou o worker, removeu o job perdido, envelheceu availableAt/lease no Postgres, reinicializou por EmailQueueService.init(), enviou ao Postfix real, reconciliou o chunk real duas vezes e manteve uma única MailOutbox e uma única DeliveryRecipient; o replay retornou resolved=0. A correção restringe markMailOutboxEnqueued a PENDING/DISPATCHING e impede sobrescrever PROCESSING. C05/F0-S5 melhora, mas permanece PARTIAL por ainda faltar morte externa do worker e falha ambígua pós-DATA.`
`EVIDENCE: 2026-12-15, ensaio opt-in com mail-outbox-real-postfix.integration.test.ts + processo Vitest externo + RUN_REAL_MTA_EXTERNAL_WORKER=true -> 2/2 testes aprovados em 46,71s. O processo externo inicializou EmailQueueService, executou o job real até PROCESSING/SUBMITTING, o Postfix foi pausado, a árvore externa foi terminada via taskkill /T /F, e após unpause o Postgres permaneceu MailOutbox=PROCESSING, attempts=1, submissionStartedAt preenchido e DeliveryRecipient=SUBMITTING; claimRecoverableMailOutbox não reprocessou a tentativa ambígua e a cardinalidade permaneceu única. Esta evidência fecha a morte externa e a não-reexecução conservadora, mas C05/F0-S5 continua PARTIAL até a resolução por evidência MTA real após DATA.`
`CORRECTION/EVIDENCE: 2026-12-15, postfix-reconciler.ts passou a correlacionar Message-ID próprio `<emailId@dz23.local>` também pelo campo durável DeliveryRecipient.dz23MessageId quando transportMessageId ainda não foi persistido; postfix-reconciler.unit.test.ts -> 4/4 aprovados. Ensaio opt-in real pós-DATA -> 1/1 aprovado em 25,83s: proxy TCP reteve o 250 após DATA, Postfix real registrou queue-ID 679453EA84B, worker externo foi terminado antes da resposta SMTP, reconciliação atualizou a linha SUBMITTING para ACCEPTED e resolveu o MailOutbox para COMPLETED; attempts=1 e cardinalidade única. C05/F0-S5 continua PARTIAL porque a perda de Valkey ainda não foi combinada neste mesmo ensaio e o Postfix usado é preexistente.`
`EVIDENCE: 2026-12-15, ensaio combinado RUN_REAL_MTA_EXTERNAL_WORKER=true com proxy SMTP de DATA, Valkey/Postgres descartáveis e Postfix real -> 1/1 aprovado em 58,06s. Após o worker externo atingir PROCESSING/SUBMITTING, o Valkey foi parado, o proxy reteve o 250 pós-DATA, o Postfix real registrou queue-ID D019250224D, a árvore do worker foi terminada, o Valkey foi reiniciado saudável e reconcilePostfixChunk resolveu a tentativa via dz23MessageId. Resultado: MailOutbox=COMPLETED, DeliveryRecipient=ACCEPTED, attempts=1 e cardinalidade única. Os ECONNREFUSED dos workers auxiliares durante a janela de Valkey parado foram observados como ruído esperado do caos; o teste alvo passou. C05/F0-S5 ainda permanece PARTIAL somente porque o Postfix do ensaio é uma composição preexistente, não uma fixture criada/destruída pelo teste.`

`EVIDENCE: 2026-12-15, probe-mail-outbox-real-postfix.ps1 com TestProject=dz23-c05-final-test e MailProject=dz23-c05-final-mail -> o próprio harness criou Postgres, Valkey, inbound, Rspamd e Postfix em projetos descartáveis separados, aplicou 79 migrations e executou isoladamente os três cenários opt-in: recuperação pelo Postgres após perda do cache, interrupção externa sem replay e interrupção após DATA. O cenário pós-DATA observou queue-ID 096024A453, MailOutbox=COMPLETED, DeliveryRecipient=ACCEPTED, attempts=1, uma MailOutbox, uma DeliveryRecipient, Valkey reiniciado e worker externo terminado; a reaplicação do chunk resolveu 0 linhas. O processo encerrou com exit 0 e o teardown removeu os projetos/containers descartáveis. Push e Pull Request do commit a710b4b concluíram success nos runs 49659510763 e 49659525913. C05/F0-S5 permanece PARTIAL até revisão independente desta execução; não se infere produção/Oracle.`

`CORRECTION/EVIDENCE: 2026-12-15, o teste combinado `recovers one real Postfix DATA interruption across Valkey loss and worker restart` e o harness `probe-mail-outbox-real-postfix.ps1` passaram com exit 0 nos projetos descartáveis dz23-c05-combined-test/dz23-c05-combined-mail, 79 migrations e Postgres/Valkey/Postfix/Rspamd/inbound criados pelo próprio harness. Na mesma execução: `FLUSHDB` foi verificado com `DBSIZE=0`, Valkey foi parado, o worker externo foi terminado após DATA, um worker externo substituto iniciou e sinalizou readiness, o estado ambíguo permaneceu sem replay, o Postfix real forneceu queue-ID `9F05250A5AD` e a reconciliação resolveu a tentativa. Resultado: `MailOutbox=COMPLETED`, `DeliveryRecipient=ACCEPTED`, `attempts=1`, cardinalidade 1/1 e replay do chunk com `resolved=0`; teardown removeu os projetos/containers. Os `ECONNREFUSED` registrados ocorreram durante a indisponibilidade intencional do Valkey. C05/F0-S5 agora possui a cadeia combinada exigida localmente, mas aguarda CI do novo commit e reteste da revisão independente.`
`CORRECTION/EVIDENCE: 2026-12-15, após corrigir as asserções de evidência, o mesmo harness foi repetido nos projetos descartáveis dz23-c05-final3-test/dz23-c05-final3-mail e encerrou com exit 0. A cadeia única observou `FLUSHDB` + `DBSIZE=0`, `docker start` seguido de `redis-cli PING=PONG`, morte externa após DATA, worker substituto com readiness, queue-ID real `1B0D638A06C`, exatamente uma linha cleanup e uma linha SMTP para o Message-ID, snapshots iniciais/finais preservados, `MailOutbox=COMPLETED`, `DeliveryRecipient=ACCEPTED`, `attempts=1`, cardinalidade 1/1 e replay `resolved=0`; teardown removeu os projetos/containers. Os erros de conexão ocorreram apenas na janela intencional de Valkey parado. C05/F0-S5 ainda aguarda CI deste novo commit e revisão independente final.`
