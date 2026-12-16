# Boundary do inbound e spool durável

Estado: `PARTIAL` — o boundary local de SMTP, Postfix, roteamento e persistência está implementado e coberto por teste de rede; MX público, filtros antispam completos, SRS/ARC e cutover ainda não são aceitos.

`EVIDENCE: compose.forwarding.yml + forwarding-sink.mjs + seed-forwarding-fixture.mjs + SMTP real em 127.0.0.1:11025 -> fixture saudável com Postgres/web/inbound/Postfix/sink; alias snapshot HMAC foi consumido, uma mensagem chegou ao sink final, e o registro correspondente terminou COMPLETED com attempts=1. O fixture é descartável e mantém a aceitação limitada ao boundary local.`

## Contrato implementado

- `routeRecipient` normaliza o destinatário e resolve somente a tabela do `tenantId` informado.
- Catch-all é opt-in por tenant e não é ativado por ausência de uma rota explícita.
- Quando habilitado, o catch-all passa por rate limit em janela deslizante por tenant e IP de origem e por atraso de tarpit antes da aceitação; exceder a cota retorna `451` antes de DATA. O limitador é local ao processo e precisa de autoridade compartilhada antes de múltiplas réplicas.
- `DurableSpool` grava JSON por arquivo com escrita temporária seguida de rename, serializa mutações concorrentes, rejeita payload acima de 25 MiB e trata o mesmo `id` como enqueue idempotente.
- `InboundWorker` limita o fan-out a dez destinos, exige `destination.tenantId === message.tenantId`, marca cada destino entregue e remove o item somente quando todos os destinos terminam. Em modo control-plane, `DZ23_INBOUND_CONTROL_URL` atualiza a tabela autenticada e `DZ23_INBOUND_DELIVERY_URL` entrega cada efeito ao endpoint privado do web control plane; `DZ23_INBOUND_RECONCILE_URL` libera leases expirados antes do worker processar o spool.
- Falha em um destino preserva o registro e os destinos já concluídos; um retry não reentrega os destinos marcados.
- O contrato é **at-least-once**: uma falha entre a entrega externa e `markDelivered` ainda pode produzir duplicação; deduplicação final exige idempotency key no consumidor/MTA.
- O endpoint privado revalida `teamId`, destino e `verifiedAt` no Postgres; `ForwardingDelivery` registra `PENDING/PROCESSING/FAILED/COMPLETED` por `messageId + destinationId`, e a auditoria sobrevive à revogação do destino por `SET NULL`. O raw permanece no spool, não no banco.
- `availableAt` persiste backoff exponencial de 5 s até 15 min; oito tentativas encerram o efeito como `EXHAUSTED`. O reconciliador só modifica leases `PROCESSING` expirados e nunca inventa uma entrega sem o raw no spool.
- O boundary aceita hooks de política em ordem fixa: conexão, recipient, SPF, DKIM, DMARC, Rspamd, AV e então quarantine/reject antes do spool. Um hook de quarentena precisa persistir a decisão; sem ele, a mensagem é rejeitada com `451` para não ser descartada silenciosamente.
- `DurableQuarantine` fornece armazenamento JSON atômico, idempotência por tenant/destinatário/razão/conteúdo, `take()` explícito e `release()` at-least-once: entrega primeiro e remove somente após sucesso; o conteúdo não é escrito em logs.
- `MxCutoverCoordinator` modela o cutover local como `PLANNED → PARALLEL → ACTIVE`, exige ingestão paralela antes da ativação e mantém `previousMx` para rollback explícito; `DurableMxCutoverCoordinator` persiste as transições com rename atômico e sobrevive a restart; nenhum deles executa DNS.

## Boundary SMTP local

- `createInboundSmtpServer` aceita HELO/MAIL/RCPT/DATA, valida o RCPT antes do DATA usando o tenant resolvido pelo plano de controle e desabilita AUTH/STARTTLS neste listener de MX interno.
- Cada destinatário aceito recebe um registro próprio no spool, com id SHA-256 derivado de tenant, destinatário e conteúdo bruto; a mesma mensagem reenviada é idempotente no spool.
- O limite de 25 MiB é anunciado e aplicado; RCPT desconhecido retorna 550 antes do DATA e DATA excedente retorna 552 sem persistência.
- O compose de mail-own configura um `transport_map` opt-in para `example.test`; o cliente SMTP de saída do Postfix fica fora do chroot somente nesse transporte interno para resolver o DNS do Docker.
- No fixture, `POSTFIX_INBOUND_RECIPIENTS` também gera uma access map: destinatários não configurados são rejeitados no RCPT pelo Postfix, antes do DATA; o inbound repete a validação como segunda barreira.

## Limite de aceite

Este boundary não implementa nem prova DNSBL, Rspamd/AV, quarentena completa, SRS/ARC no caminho dinâmico, DSN sem backscatter, MX cutover, MX público, PTR/TCP25 ou entregabilidade. `routeToken` e `routingHistory` são transportados no envelope, mas a autenticação do token continua sendo responsabilidade do núcleo de forwarding e não é revalidada por este slice.

`EVIDENCE: apps/web/prisma/migrations/20261213180000_dz23_forwarding_deliveries + apps/web/src/server/service/forwarding-delivery.integration.test.ts + apps/inbound/src/index.unit.test.ts -> 62 migrations aplicadas; 2/2 testes Prisma reais de entrega, retry, isolamento e retenção, e 24/24 testes inbound aprovados. A ponte privada usa o MTA local; não é aceite de MX público.`

`EVIDENCE: forwarding-delivery.ts + inbound/reconcile/route.ts + forwarding-delivery.integration.test.ts -> 62 migrations aplicadas; 3/3 testes Prisma reais aprovados, incluindo lease expirado → FAILED, oito tentativas → EXHAUSTED e backoff sem tocar o raw; endpoint de reconciliação é bearer-protected.`

`EVIDENCE: apps/inbound/src/index.ts + apps/inbound/src/index.unit.test.ts -> tsc exit 0; Vitest 1 arquivo / 6 testes aprovados, incluindo conexão SMTP real em 127.0.0.1:porta efêmera, DATA persistido, worker entregue, RCPT desconhecido 550, DATA excedente 552 e dois enqueues concorrentes preservados.`

`EVIDENCE: apps/inbound/src/index.ts + apps/inbound/src/index.unit.test.ts -> rate limit de catch-all e tarpit foram exercitados em sessão SMTP real; primeira tentativa recebeu 250 após atraso configurado e a segunda recebeu 451 antes de DATA; Vitest 11/11.`

`EVIDENCE: apps/inbound/src/index.ts + apps/inbound/src/index.unit.test.ts -> hooks de policy em sessão SMTP real observaram connection → recipient → SPF → DKIM → DMARC → Rspamd → AV → quarantine; mensagem não entrou no spool; Vitest 13/13. Os hooks ainda são adaptadores locais e não provam Rspamd/AV/DNSBL/DMARC de produção.`

`EVIDENCE: apps/inbound/src/quarantine.ts + quarantine.unit.test.ts -> 3 testes aprovados; escrita atômica/idempotente concorrente, limite de 25 MiB, rejeição de registro inválido e take para release/re-scan foram verificados. UI/job de moderação e persistência compartilhada ainda faltam.`

`EVIDENCE: apps/inbound/src/quarantine.ts + quarantine.unit.test.ts -> release mantém o registro após falha do handler e remove somente após entrega bem-sucedida; Vitest 4 testes no arquivo de quarentena.`

`EVIDENCE: apps/inbound/src/mx-cutover.ts + mx-cutover.unit.test.ts -> 3 testes aprovados; ativação sem PARALLEL é rejeitada, tenant ownership é verificado e rollback preserva previousMx. O coordenador é local e não altera DNS/MX público.`

`EVIDENCE: apps/inbound/src/mx-cutover.ts + mx-cutover.unit.test.ts -> estado ACTIVE foi relido por novo coordenador após recriação do processo e rollback persistiu como ROLLED_BACK; tsc exit 0 e Vitest inbound 4 arquivos / 21 testes.`

`EVIDENCE: docker compose -f docker/mail-own/compose.yml build inbound postfix; up -d --force-recreate --wait inbound rspamd postfix; Nodemailer→127.0.0.1:11025 -> Postfix queue-ID D03A61DF17F, relay inbound[172.25.0.5]:10025, status=sent/250, fila vazia; docker exec inbound -> spool contém tenantId=7 e inbox@example.test. Ensaio negativo posterior -> NOQUEUE reject no RCPT para unknown@example.test, cliente EENVELOPE/554 5.7.1 com causa 550 5.1.1.`

`EVIDENCE: apps/inbound/src/index.unit.test.ts + pnpm --filter @dz23/inbound test/build -> 5 arquivos / 29 testes aprovados; no fluxo dual mailbox+forwarding, a entrega forward foi marcada uma vez antes da indisponibilidade temporária da caixa, o registro permaneceu no spool e o retry entregou somente a caixa pendente, sem duplicar o forward. FWD-007 continua PARTIAL porque ainda falta o drill com store/MTA externo derrubado.`

`EVIDENCE: 2026-12-16, docker/mail-own/probe-dual-route-e2e.ps1 -ProjectName dz23-fwd-chaos-networked -NoBuild -ChaosMailboxFailure -> status=PASS, exit 0 após cleanup; durante a falha controlada do store o spool preservou a mensagem com o destino de forwarding marcado, e após a recuperação foram observados forwarding matchingRows=1/exactlyOneMatchingRow=true, mailbox matchingMessages=1/exactlyOneMatchingMessage=true e finalSpool.remaining=0. O resultado promove FWD-007 para PASS no escopo local descartável; não prova operação externa/produção.`
