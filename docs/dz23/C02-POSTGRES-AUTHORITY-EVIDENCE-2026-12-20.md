# C02 — Autoridade Postgres em perda de Valkey

Data: 2026-12-20

## Verificação executada

Fixture descartável com Postgres 16 e Valkey 8.1, usando portas locais
`55448` e `56399` para evitar serviços existentes. O teste focal foi:

```text
RUN_INTEGRATION=true RUN_ARC_003=true
pnpm --filter web exec vitest run -c vitest.integration.config.ts \
  src/server/data/arc-003-postgres-authority.integration.test.ts --reporter=dot
```

Resultado observado:

```text
Test Files  1 passed (1)
Tests       1 passed (1)
Duration    8.59s
exit code   0
```

## Evidência

O teste criou uma equipe, domínio, email, `MailOutbox`, `OutboxEvent` e
`BillingLedgerEntry`; executou `FLUSHDB` e parou o container Valkey. Durante a
falha do acelerador, as seis entidades canônicas continuaram legíveis no
Postgres, preservando os vínculos de tenant e as chaves de idempotência:

- equipe e domínio permaneceram associados ao mesmo `teamId`;
- email permaneceu com o assunto da fixture;
- outbox permaneceu `PENDING`;
- evento permaneceu localizável por `teamId + idempotencyKey`;
- ledger permaneceu localizável por `teamId + idempotencyKey`, com valor e
  moeda preservados.

O teardown removeu os containers, volumes e a rede do projeto descartável.

## Limites

Esta prova estabelece Postgres como autoridade durável para as entidades
ensaiadas e demonstra que Valkey não é requisito para leitura/recuperação
dessas intenções. Ela não prova sozinha SPF, DKIM, DMARC, ARC, spam, AV,
SMTP/MTA externo, Oracle ou produção; por isso C02 permanece `PARTIAL`.
