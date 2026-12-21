---
tipo: evidencia
agente: Codex
projeto: DZ23SEND
data: 2026-12-20
tags: [C12, DSN, Postfix, integracao, mailbox]
---

# C12 — integração DSN/Postfix executada em fixture descartável

## Escopo

Este artefato registra a execução real dos testes de integração existentes para
DSN autenticável e reconciliação de destinatários do Postfix no commit
`17415d1339be1027929ad1cf7a967b9c4d9ff674` (`17415d13`). A fixture usou
Postgres 16 e Valkey 8.1 em um projeto Compose descartável, com portas locais
alternativas para não interferir em outros serviços do host.

## Comando e ambiente

```powershell
$env:POSTGRES_HOST_PORT='55431'
$env:REDIS_HOST_PORT='16391'
$env:DATABASE_URL='postgresql://usesend:password@127.0.0.1:55431/usesend_test'
$env:REDIS_URL='redis://127.0.0.1:16391/15'
$env:RUN_INTEGRATION='true'
docker compose -f docker/testing/compose.yml -p dz23-c12 up -d --wait
pnpm --filter=web test:integration:prepare:local
pnpm --filter=web exec vitest run src/server/mail/dsn-service.integration.test.ts src/server/mail/postfix-reconciler.integration.test.ts --reporter=verbose
docker compose -f docker/testing/compose.yml -p dz23-c12 down -v
```

## Resultado observado

- migrations Prisma: **95 aplicadas** em Postgres descartável;
- `dsn-service.integration.test.ts`: **1 aprovado**;
- `postfix-reconciler.integration.test.ts`: **8 aprovados**;
- total: **2 arquivos, 9 testes aprovados, 0 skipped**;
- Vitest: exit code **0**;
- teardown Compose: concluído, containers e rede removidos;
- não houve acesso a SMTP/MX público nem a dados de produção.

## Estado da matriz

Esta evidência fecha uma subfatia do `TEST-C12`, mas não promove o requisito
composto. `C12` permanece `PARTIAL` porque ainda faltam, em conjunto, prova de
roles `postmaster@`/`abuse@`, ingestão ponta a ponta de DMARC/TLS-RPT, retorno
de bounce com SRS, anti-backscatter integrado, loop real no MTA e transcript
SMTP sanitizado. Também não há homologação independente nem prova em Oracle.

O percentual oficial permanece **14,17%** (`17 PASS / 81 PARTIAL /
22 NOT_TESTED`).

## Limitação

O resultado comprova persistência e reconciliação em uma fixture local. Não é
prova de entrega pública, reputação, configuração DNS, capacidade operacional
ou disponibilidade de produção.
