# Checkpoint DZ23SEND V7 — 2026-12-12

Estado: `SESSION_LIMIT_REACHED` para esta fatia; objetivo permanece ativo.

## Gate atual

- F0-S0: `PARTIAL`. #549/#550 já estavam na base; #551 foi integrado em `b96a668`; MCP e inbound foram estacionados em branches próprias.
- F0-S2: `PARTIAL`. Fixture amd64 Postfix→Rspamd milter→entrega local comprovada; reputação de IP OCI não verificada.
- F0-S3/F0-S4/F0-S5/F0-S6/F0-S7/F0-S8/F0-S9/F0-S10: `NOT_TESTED` ou dependentes de infraestrutura/decisão.
- F1–F4: `NOT_TESTED`/`BLOCKED_BY_EXTERNAL_DEPENDENCY` conforme `BASELINE.md`.

## Feito verificado

- Branch de trabalho: `dz23/main`.
- Branch de publicação: `codex/dz23send-v5-f0`, a atualizar após os commits V7 desta sessão.
- Transporte produtivo do worker isolado em `apps/web/src/server/mail/owned-smtp.ts`.
- Probe local reproduzível e milter Rspamd ativo em fixture amd64.
- Typecheck e testes focados após #551: 17/17.

## Próxima fatia

1. Rodar baseline completo pós-#551 (`api`, `trpc`, `unit`, `smtp`, integração e build).
2. Criar o serviço de política DZ23 e o primeiro caminho de outbox Postgres→MTA, com IDs por destinatário.
3. Só depois provar Redis-loss/restart, correlação queue-ID e provisionamento Stalwart.

## Pendências do dono / externas

- Q01–Q20 sem respostas; Oracle, TCP25, PTR, domínio, IP, ARM64 e provedores externos não autorizados.
- F0 não pode ser promovido a PASS por configuração ou teste sintético isolado.
