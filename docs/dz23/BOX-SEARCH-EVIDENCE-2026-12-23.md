# BOX-SEARCH — projeção de busca Mailbox/IMAP/JMAP

Data: 2026-12-23 06:14 (America/Sao_Paulo)
Task-ID: `BOX-SEARCH`
Estado: `IMPLEMENTED` + `LOCAL_VERIFIED`

## Lacuna auditada

Mensagens persistidas pela Mailbox já armazenavam `to`, `cc` e `bcc`, mas a
projeção `searchText` indexava somente remetente, assunto e corpo. Assim, uma
busca textual por um destinatário podia não encontrar mensagens importadas por
IMAP, sincronizadas por JMAP/Stalwart ou criadas pelo fluxo de Mailbox.

## Correção

`mailboxSearchText` agora normaliza e agrega `from`, `to`, `cc`, `bcc`,
`subject` e `text`. Os caminhos de criação/atualização foram alinhados em:

- `apps/web/src/server/api/routers/mailbox.ts`;
- `apps/web/src/server/service/mailbox-public-service.ts`;
- `apps/web/src/server/mail/imap-mailbox-import.ts`;
- `apps/web/src/server/mail/stalwart-mailbox-sync.ts`.

## Evidência executada

```text
pnpm --filter web exec vitest run -c vitest.unit.config.ts \
  src/server/mail/mailbox-search.unit.test.ts \
  src/server/mail/imap-mailbox-import.unit.test.ts \
  src/server/mail/stalwart-mailbox-sync.unit.test.ts --reporter=dot
=> 3 arquivos / 11 testes aprovados; exit code 0

pnpm --filter web typecheck
=> exit code 0

pnpm --filter web exec eslint \
  src/server/mail/mailbox-search.ts \
  src/server/mail/mailbox-search.unit.test.ts \
  src/server/mail/imap-mailbox-import.ts \
  src/server/mail/stalwart-mailbox-sync.ts \
  src/server/api/routers/mailbox.ts \
  src/server/api/routers/mailbox.trpc.integration.test.ts \
  src/server/service/mailbox-public-service.ts --max-warnings 0
=> exit code 0

git diff --check
=> exit code 0
```

O teste unitário verifica a projeção com destinatário, cópia e cópia oculta.
O teste de integração foi estendido para buscar `financeiro` no destinatário,
mas não pôde iniciar nesta máquina: a fixture Docker não conseguiu reservar a
porta `54329` (`bind` proibido pelo Windows). O runner removeu os containers e
a rede `unsend-test` no `finally`; portanto, essa parte permanece
`NOT_VERIFIED`, não `PASS`.

## Limitações

Esta fatia prova a projeção local e a regressão de código. Não prova uma sessão
IMAP/JMAP externa, Stalwart em Oracle, carga de produção, restore, MX público ou
homologação de entrega. F0-S10/BOX permanece `PARTIAL`.

## Integração tRPC real — 2026-12-23

- Fixture descartável `dz23-box003-20261223` com Postgres/Valkey reais em
  `55429/56381`; as 97 migrations foram aplicadas com sucesso.
- Com `RUN_INTEGRATION=true`, `NEXTAUTH_URL` de fixture e `SKIP_ENV_VALIDATION`
  controlado, `mailbox.trpc.integration.test.ts` executou **1 arquivo / 15
  testes aprovados**, incluindo operações tenant-scoped, administração de
  caixa, busca por destinatário e medição de 10.000 mensagens.
- O teste de busca registrou `count=10000`, `samples=20` e `p95_ms=458.14`.
- O teardown removeu containers, rede e volumes; o comando terminou com
  `BOX003_EXIT=0`.

Esta execução remove a lacuna anterior de infraestrutura/porta para a suíte
tRPC, mas não promove BOX-003, BOX-010 ou BOX-004: ainda faltam inspeção visual
E2E, cliente IMAP autorizado, restore com Stalwart real e o conjunto completo de
budgets de navegador.
