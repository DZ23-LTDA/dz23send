# SEND-004 — ensaio de MX controlado

Estado do requisito de produção: `NOT_TESTED`.

O ensaio local separado valida a fatia hermética:

`Postgres outbox → worker → Postfix DZ23 → receptor SMTP controlado em TCP/25`.

## Evidência local

`EVIDENCE: 2026-12-16, pwsh -File docker/mail-own/probe-send-mx-e2e.ps1 -TestProject dz23-send-mx-test-2 -MailProject dz23-send-mx-mail-2 -PostgresPort 15449 -RedisPort 6401 -SmtpPort 11231 -> exit 0; Vitest real Postfix executou 1 teste e deixou 3 testes opt-in pulados; EVIDENCE status=PASS flow=outbox -> worker -> DZ23 Postfix MTA -> controlled MX TCP25, envelope mailFrom=sender@recipient-reconciliation.example.test, rcptTo=[inbox@example.test,second@example.test], capturedTransactions=1, messageId=<cmxpz3xbv0006r73c0ppviywr@dz23.local>, sha256=ea2a9a13313b7db285d6586e37759d879266135a9d291c630ec7fc4a1fa0b8b8; teardown sem containers ou volumes dos dois projetos.`

O cenário também confirmou que `suppressed@example.test` não foi submetido ao MTA: a saída do teste registrou `submittedRecipients=2 suppressedWithoutQueueId=1 deliveryRows=2 replayResolved=0`.

## Escopo do fixture

- `docker/mail-own/controlled-mx.mjs` é um receptor SMTP descartável, sem relay externo, que grava envelope, hash SHA-256, Message-ID e conteúdo em volume efêmero.
- `docker/mail-own/compose.controlled-mx.yml` conecta o receptor somente à rede Docker `mta-egress` e fixa a imagem Node por digest.
- `docker/mail-own/probe-send-mx-e2e.ps1` prepara Postgres/Valkey, sobe Postfix/Rspamd/inbound, executa o teste real e remove os recursos no `finally`.

## Limitações e não promoção

Este ensaio **não** prova:

- consulta DNS MX real;
- saída para host remoto independente via TCP/25;
- PTR/rDNS, firewall, reputação ou bloqueios do provedor;
- aceite por MX externo ou estado comercial `remote-accepted` separado de `ACCEPTED`;
- cenários reais `deferred`, `bounced`, greylisting ou falha de rede;
- interoperabilidade com Gmail, Outlook ou Yahoo.

Por isso, a evidência é `PASS` para a integração local controlada e não altera `SEND-004 = NOT_TESTED` na matriz oficial. A homologação externa depende de domínio/MX controlado, autorização de rede e evidência de transcript/log do MTA.
