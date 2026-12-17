# SEND-004 — ensaio de MX controlado

Estado do requisito de produção: `NOT_TESTED`.

O ensaio local separado valida a fatia hermética:

`Postgres outbox → worker → Postfix DZ23 → receptor SMTP controlado em TCP/25`.

## Evidência local

`EVIDENCE: 2026-12-16, pwsh -File docker/mail-own/probe-send-mx-e2e.ps1 -TestProject dz23-send-mx-test-5 -MailProject dz23-send-mx-mail-5 -PostgresPort 15452 -RedisPort 6404 -SmtpPort 11234 -> exit 0; Vitest passou 1 teste e deixou 4 testes opt-in pulados; o Postfix real correlacionou accepted/deferred/bounced em 3 DeliveryRecipient por um queue-ID, e o receptor controlado aceitou somente accepted@example.test em TCP25. EVIDENCE status=PASS flow=outbox -> worker -> DZ23 Postfix MTA -> controlled MX TCP25, envelope mailFrom=sender@mixed-outcome.example.test, rcptTo=[accepted@example.test], capturedTransactions=1, messageId=<cmxq0zxj50004r7gkndt2vcj7@dz23.local>, sha256=d8b7abd72d3b401947e9abf52920fb00e11a0bb84c98f613cdd3a858e35e5055; teardown sem containers dos dois projetos.`

O teste dedicado também confirma os três estados de reconciliação no MTA real: `accepted@example.test → ACCEPTED`, `deferred@example.test → DEFERRED` e `bounced@example.test → BOUNCED`, todos com queue-ID. O receptor controlado confirma que somente o destinatário aceito atravessou o DATA final.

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
- comportamento de MX externo; os estados `deferred` e `bounced` deste fixture são respostas SMTP controladas no RCPT, não eventos reais de rede;
- interoperabilidade com Gmail, Outlook ou Yahoo.

Por isso, a evidência é `PASS` para a integração local controlada e não altera `SEND-004 = NOT_TESTED` na matriz oficial. A homologação externa depende de domínio/MX controlado, autorização de rede e evidência de transcript/log do MTA.

## SEND-005 — política local de retry

O Postfix da fixture agora aplica e expõe explicitamente a política candidata:

| Parâmetro | Valor | Semântica |
| --- | --- | --- |
| `queue_run_delay` | `300s` | varredura da fila deferida |
| `minimal_backoff_time` | `30m` | intervalo mínimo entre tentativas |
| `maximal_backoff_time` | `4h` | intervalo máximo entre tentativas |
| `maximal_queue_lifetime` | `5d` | permanência máxima da mensagem |
| `bounce_queue_lifetime` | `5d` | permanência máxima do bounce |

`probe-send-mx-e2e.ps1` consulta os cinco valores com `postconf -h` depois que o MTA real está saudável e falha se a configuração efetiva divergir. O probe descartável `probe-send-retry-expiry.ps1` sobrepõe tempos acelerados somente no ambiente de ensaio (`1s/1s/2s/8s/8s`), entrega uma mensagem a um MX controlado que responde `450 4.2.0`, observa a permanência na fila, oito eventos `status=deferred` e `status=expired`, e remove containers, volumes e redes ao final. Evidência: `EVIDENCE_SEND005_RETRY_EXPIRY`, exit 0, sem relay externo. Isso prova o mecanismo Postfix local e a expiração, mas não comprova que um MX remoto respeitará os intervalos nem substitui homologação de RFC/SLAs externos. SEND-005 foi promovido para `PARTIAL`; a escolha dos parâmetros de produção segue a semântica documentada pelo Postfix em [postconf(5)](https://www.postfix.org/postconf.5.html).
