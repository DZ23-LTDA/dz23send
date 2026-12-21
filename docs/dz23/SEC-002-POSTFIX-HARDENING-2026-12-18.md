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
fila vazia e volume de logs persistente. Depois, um bootstrap próprio foi
validado com rootfs somente leitura, fila em volume dedicado e capabilities
explícitas; isso fecha a fatia local do Postfix, mas não o requisito completo de
hardening uniforme/produção.

O `.trivyignore` do repositório registra uma dispensa estreita para
`AVD-DS-0002` somente nos Dockerfiles do edge SMTP e do Postfix, que precisam
inicializar e ligar portas de correio privilegiadas. As imagens web e MCP
declaram `USER node`; a dispensa não deve ser usada para elas. A composição de
correio continua sendo a autoridade de runtime para `no-new-privileges`,
filesystem somente leitura, capabilities reduzidas e isolamento de rede.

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
- Probe do init `rspamd-arc-key` com `read_only`/`cap_drop: ALL` também foi
  revertido: o usuário `node` recebeu `EACCES` ao criar
  `/var/lib/rspamd/arc` no volume novo root-owned. Não foi concedido root nem
  capability adicional; ownership precisa ser resolvido por init separado ou
  volume previamente provisionado.
- `docker compose -p dz23-postfix-final-probe -f docker/mail-own/compose.yml
build inbound postfix` — imagens construídas com sucesso.
- `docker compose ... up -d --wait postfix rspamd` — Postfix saudável.
- `docker inspect` — `ReadonlyRootfs=true`, `CapDrop=[ALL]`, capabilities
  `CHOWN,DAC_OVERRIDE,FOWNER,NET_BIND_SERVICE,SETGID,SETUID,SYS_CHROOT`,
  tmpfs em `/run`, `/tmp` e `/var/lib/postfix`, volume RW em `/var/spool/postfix`.
- `postfix -c /run/postfix status` — processo ativo; `postqueue -p` — fila vazia.
- SMTP real no container: banner `220`, EHLO `250`, MAIL `250`, RCPT `250`,
  QUIT `221`.
- `docker compose ... restart postfix` — container voltou `healthy`; fila vazia
  após o restart.
- Smoke descartável `dz23-rspamd-arc-isolated`: init ARC completou com exit 0,
  `ReadonlyRootfs=true`, `CapDrop=[ALL]` e somente `CHOWN,DAC_OVERRIDE`;
  gerador completou com exit 0 como `1000:1000`, `ReadonlyRootfs=true` e
  `CapDrop=[ALL]`; Rspamd ficou `healthy` com `ReadonlyRootfs=true`.
- A chave foi lida dentro do Rspamd em `/var/lib/rspamd/arc/dz23arc.key`,
  modo `0644`, UID/GID `1000:1000`, 1679 bytes. O Rspamd foi reiniciado e o
  segundo `docker compose up -d --wait rspamd` confirmou novamente
  `health=healthy`, `ReadonlyRootfs=true` e a chave presente; o teardown
  removeu containers, volumes e redes do projeto.

## Limitação e próximo passo

O bootstrap próprio separa configuração mutável em `/run/postfix`, ownership do
tmpfs `/var/lib/postfix` e fila persistente em `/var/spool/postfix`. SEC-002
continua `PARTIAL`; faltam hardening equivalente nos demais serviços, seccomp,
inspeção completa da composição de produção e validação no Oracle.
