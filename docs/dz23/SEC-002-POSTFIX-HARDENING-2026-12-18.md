---
tipo: evidence
agente: codex
projeto: dz23send
data: 2026-12-18
tags: [security, postfix, docker, sec-002]
---

# SEC-002 — Postfix capability probe

## Resultado

`PARTIAL`. A composição original foi executada em um projeto Docker descartável
e o Postfix ficou saudável, com `no-new-privileges:true`, `ReadonlyRootfs=false`,
fila vazia e volume de logs persistente. Isso confirma o comportamento atual,
mas não fecha hardening de capabilities.

## Probe negativo preservado

Foi testada, sem commit, a política `cap_drop: [ALL]` no serviço Postfix. O
container falhou no startup com:

`chown: changing ownership of '/var/spool/postfix/hold': Operation not permitted`

Uma segunda tentativa com `CHOWN`, `DAC_OVERRIDE`, `NET_BIND_SERVICE`,
`SETGID` e `SETUID` também reproduziu a falha de `chown`. As alterações foram
removidas antes de qualquer commit ou push; o compose versionado permanece no
estado funcional anterior.

## Evidência

- `docker compose -p dz23-postfix-audit -f docker/mail-own/compose.yml config --quiet` — exit 0.
- `docker compose ... up -d --build --wait postfix rspamd` — Postfix e Rspamd saudáveis.
- `docker inspect` — Postfix `user=""`, `ReadonlyRootfs=false`, sem `CapDrop`,
  `no-new-privileges:true`, volume `/var/log/dz23-postfix` RW.
- `docker exec <postfix> postfix status` — Postfix running.
- `docker exec <postfix> postqueue -p` — `Mail queue is empty`.
- Dois probes descartáveis com capabilities reduzidas falharam fechado no
  startup; os projetos, volumes e redes foram removidos.

## Limitação e próximo passo

Não aplicar `read_only` nem capabilities adicionais ao Postfix sem redesenhar
o bootstrap para separar configuração inicial, ownership e fila persistente.
SEC-002 continua `PARTIAL`; o próximo ensaio deve validar essa separação em
uma imagem própria e medir SMTP/queue/restart antes de qualquer publicação.
