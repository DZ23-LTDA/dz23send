# C02/C03 — Postfix → Rspamd → LMTP → Stalwart → JMAP

Data: 2026-12-20

## Ensaio executado

```text
$env:DZ23_STALWART_BOOTSTRAP_PASSWORD='<efêmero>'
$env:DZ23_STALWART_USER_PASSWORD='<efêmero>'
pwsh -NoProfile -File .\docker\mail-own\probe-postfix-lmtp-stalwart-e2e.ps1 \
  -ProjectName dz23-c02-lmtp-evidence-1 -SmtpPort 11045 -NoBuild
```

O probe subiu uma composição descartável com Postfix, Rspamd, inbound e
Stalwart; as credenciais foram fornecidas somente no ambiente do processo e
não foram gravadas.

## Resultado sanitizado

```text
transport_map=probe.example.test smtp:[inbound]:10025 | alice@probe.example.test lmtp:[192.168.48.4]:24
EVIDENCE: SMTP accepted by Postfix; Rspamd milter configured;
exact mailbox route=probe.example.test smtp:[inbound]:10025 |
alice@probe.example.test lmtp:[192.168.48.4]:24;
JMAP found exactly one subject=<probe-subject> messageId=iaaaaac;
smtp_data=250 2.0.0 Ok: queued as 8D90B3AF1A4
cleanup_containers=0
exit code=0
```

## O que foi comprovado

- Postfix aceitou a mensagem SMTP e emitiu um queue-ID real.
- O `transport_map` enviou o destinatário de caixa para LMTP na porta 24,
  enquanto a rota inbound permaneceu separada.
- O Postfix estava configurado com o milter Rspamd.
- Stalwart recebeu a mensagem e o JMAP autenticado encontrou exatamente uma
  mensagem na caixa `alice@probe.example.test`.
- O teardown removeu containers, volumes e redes da fixture.

## Limites

Esta prova fortalece a rota T-A em `linux/amd64` e a cadeia de eventos local.
Ela não comprova ARM64, licença/edição, DNS/MX público, Oracle, TCP25,
entregabilidade externa, carga, tenants Enterprise ou produção. C02 e C03
permanecem `PARTIAL` até esses requisitos específicos serem verificados.
