# ADR-002 — Store de caixas mediado por JMAP

Status: implementação inicial; aceite de integração ainda pendente.

## Contexto

O webmail tinha uma projeção Prisma funcional, mas sem vínculo com o store de caixas. O plano V7 exige que Stalwart seja a autoridade de caixa, busca, flags e filtros, e que o navegador nunca receba credencial administrativa.

## Decisão

- O backend passa a ter um cliente JMAP próprio (`stalwart-jmap.ts`) usando HTTPS, Basic Auth somente server-side e chamadas de management (`x:Domain/*`, `x:Account/*`) para provisionamento.
- A senha gerada para cada caixa nunca é retornada ao navegador nem gravada em claro; é cifrada com AES-256-GCM derivado do `NEXTAUTH_SECRET` e armazenada no registro `Mailbox`.
- `DZ23_MAILBOX_STORE=postgres` continua sendo o default seguro até o E2E do store passar. `stalwart` é opt-in explícito e falha fechado se URL/credencial administrativa não estiverem configuradas.
- A criação de mailbox provisiona primeiro no store e compensa com `x:Account/set destroy` se a gravação no Postgres falhar.

## Limites desta fatia

O webmail ainda não sincroniza `MailboxMessage` com `Email/query/get`, nem traduz alterações de flags/pastas de volta para JMAP. Portanto C07/F1 permanecem `PARTIAL`; esta ADR registra o contrato e o primeiro vínculo de identidade, não uma aceitação de store canônico.

## Aceite da fatia

`pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/mail/stalwart-jmap.unit.test.ts` → 2/2 testes; o fake JMAP verificou `Domain/get`, `Domain/set`, `Account/set` e destroy, e a cifra round-trip não expõe a credencial.

`pnpm --filter web typecheck` → exit 0; `prisma migrate deploy` em Postgres descartável → 56 migrations aplicadas, incluindo a identidade Stalwart.
