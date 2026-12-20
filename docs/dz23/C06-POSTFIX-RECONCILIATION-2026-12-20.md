# C06 — Reconciliação real por destinatário no Postfix

Data: 2026-12-20 (America/Sao_Paulo)

Este relatório contém somente dados sintéticos e resultados sanitizados. As
saídas brutas dos containers não entram no repositório.

## Escopo executado

O harness `docker/mail-own/probe-mail-outbox-real-postfix.ps1` executou três
cenários em projetos Docker descartáveis, com Postgres, Valkey e Postfix reais:

1. dois destinatários submetidos, um destinatário suprimido antes do MTA e
   replay do log;
2. destinatários com estados `accepted`, `deferred` e `bounced`, usando
   `compose.controlled-mx.yml` para respostas SMTP determinísticas;
3. interrupção durante DATA, perda do Valkey, término do worker e recuperação
   por um worker substituto.

Cada projeto foi removido com `docker compose down -v --remove-orphans` pelo
`finally` do harness. A execução que tentou o cenário mixed sem o overlay
controlado foi rejeitada por timeout; o harness foi corrigido para selecionar o
overlay somente quando esse cenário é solicitado.

## Evidência observada

| Cenário                             | Resultado sanitizado                                                                                                                                                                                                                                       |
| ----------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| múltiplos destinatários + supressão | `queueId=3AE273AFC7D`, `submittedRecipients=2`, `suppressedWithoutQueueId=1`, `replayResolved=0`                                                                                                                                                           |
| estados distintos                   | `mixedOutcomes=accepted,deferred,bounced`, `deliveryRows=3`                                                                                                                                                                                                |
| perda/restart                       | `queueId=16FBB3AFCBA`, `mailOutbox=COMPLETED`, `deliveryRecipient=ACCEPTED`, `attempts=1`, `mailOutboxCount=1`, `deliveryRecipientCount=1`, `valkeyFlushed=true`, `valkeyRestarted=true`, `externalWorkerTerminated=true`, `replacementWorkerStarted=true` |

A saída sanitizada mais recente também preservou a relação por destinatário,
tentativa, queue-ID e estado:

```text
mixed: dz23Id=cmxw9dveg0004r7iozf0m67nh
rows=[{"address":"accepted@example.test","queueId":"8EE9F3AFCF0","status":"ACCEPTED","attempt":1},{"address":"bounced@example.test","queueId":"8EE9F3AFCF0","status":"BOUNCED","attempt":1},{"address":"deferred@example.test","queueId":"8EE9F3AFCF0","status":"DEFERRED","attempt":1}]

suppression: dz23Id=cmxw9hyzc0006r7t8mhgxbyu4, attempt=1
rows=[{"address":"inbox@example.test","attempt":1,"queueId":"3A5BD3AFCD9","status":"ACCEPTED"},{"address":"second@example.test","attempt":1,"queueId":"3A5BD3AFCD9","status":"ACCEPTED"}]
suppression={"email":"suppressed@example.test","reason":"MANUAL"}
```

Essas linhas foram emitidas pelos testes de integração contra os containers
locais descartáveis; os IDs foram mantidos apenas como identificadores de
correlação não sensíveis.

Transcript SMTP sanitizado observado nas reexecuções mais recentes:

```text
suppression:
Dec 20 20:03:35 dz23-mta postfix/cleanup[pid]: 52E8A3AFCF6: message-id=<cmxw9xanu0006r7c0uk7u2iyz.1@dz23.local>
Dec 20 20:03:35 dz23-mta postfix/smtp[pid]: 52E8A3AFCF6: to=<inbox@example.test>, relay=inbound[192.168.144.2]:10025, dsn=2.0.0, status=sent (250 OK: message queued)

mixed:
Dec 20 20:00:35 dz23-mta postfix/cleanup[pid]: DA7843AFD11: message-id=<cmxw9tfdo0004r7zw80t663rm.1@dz23.local>
Dec 20 20:00:36 dz23-mta postfix/smtp[pid]: DA7843AFD11: to=<bounced@example.test>, dsn=5.1.1, status=bounced
Dec 20 20:00:36 dz23-mta postfix/smtp[pid]: DA7843AFD11: to=<deferred@example.test>, dsn=4.2.0, status=deferred
Dec 20 20:00:36 dz23-mta postfix/smtp[pid]: DA7843AFD11: to=<accepted@example.test>, dsn=2.0.0, status=sent (250 2.0.0 queued)
```

O teste extraiu essas linhas do `mail.log` real do container e validou a
presença de `cleanup`, `smtp`, queue-ID e status por destinatário; os PIDs,
tempos variáveis e detalhes de rede foram sanitizados no stdout de evidência.

## Comandos

```text
pwsh -NoProfile -File .\docker\mail-own\probe-mail-outbox-real-postfix.ps1 -OnlyTest "reconciles multiple real recipients while suppressing before submission" -TestProject dz23-c06-test10 -MailProject dz23-c06-mail10 -PostgresPort 55447 -RedisPort 56398 -SmtpPort 11044 -SubmissionPort 11606
pwsh -NoProfile -File .\docker\mail-own\probe-mail-outbox-real-postfix.ps1 -OnlyTest "reconciles accepted, deferred, and bounced real recipients" -TestProject dz23-c06-test9 -MailProject dz23-c06-mail9 -PostgresPort 55446 -RedisPort 56397 -SmtpPort 11043 -SubmissionPort 11605
pwsh -NoProfile -File .\docker\mail-own\probe-mail-outbox-real-postfix.ps1 -OnlyTest "recovers one real Postfix DATA interruption across Valkey loss and worker restart" -TestProject dz23-c06-test6 -MailProject dz23-c06-mail6 -PostgresPort 55443 -RedisPort 56394 -SmtpPort 11040 -SubmissionPort 11602
```

Exit code: 0 foi observado nos três cenários finais. A validação de sintaxe
PowerShell e `git diff --check` também passaram após a correção do harness.

## Limites

Esta é uma prova local da rota Postfix selecionada. Não comprova Oracle, DNS/MX
público, PTR, TCP25, entregabilidade externa, ARM64 de release ou produção.
C06 permanece `PARTIAL` até a revisão independente deste artefato e do
manifesto; isso não promove F0-S3 inteiro nem libera F2/F4.
