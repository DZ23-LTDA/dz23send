# ADR-002 — Store de caixas mediado por JMAP

Status: implementação inicial; aceite de integração ainda pendente.

## Contexto

O webmail tinha uma projeção Prisma funcional, mas sem vínculo com o store de caixas. O plano V7 exige que Stalwart seja a autoridade de caixa, busca, flags e filtros, e que o navegador nunca receba credencial administrativa.

## Decisão

- O backend passa a ter um cliente JMAP próprio (`stalwart-jmap.ts`) usando HTTPS, Basic Auth somente server-side e chamadas de management (`x:Domain/*`, `x:Account/*`) para provisionamento; a quota de disco usa o campo Stalwart `maxDiskQuota`.
- A senha gerada para cada caixa nunca é retornada ao navegador nem gravada em claro; é cifrada com AES-256-GCM derivado do `NEXTAUTH_SECRET` e armazenada no registro `Mailbox`.
- `DZ23_MAILBOX_STORE=postgres` continua sendo o default seguro até o E2E do store passar. `stalwart` é opt-in explícito e falha fechado se URL/credencial administrativa não estiverem configuradas.
- A criação de mailbox provisiona primeiro no store e compensa com `x:Account/set destroy` se a gravação no Postgres falhar.

## Limites desta fatia

O webmail agora projeta `Email/query/get` em `MailboxMessage` antes das consultas de lista, detalhe e conversa, envia flags de lida/estrela e movimentos de pasta por `Email/set`, e materializa partes de anexo via `/jmap/download` no storage privado antes de gravar metadata local. Ainda não traduz labels ou anexos de saída de volta para JMAP, nem há E2E real de MIME/storage. Portanto C07/F1 permanecem `PARTIAL`; esta ADR registra a projeção inicial, não uma aceitação completa do store canônico.

## Aceite da fatia

`pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/mail/stalwart-jmap.unit.test.ts` → 4/4 testes; o fake JMAP verificou provisionamento, projeção, download protegido de blob e metadata de anexo; a cifra round-trip não expõe a credencial. A mutação usa `Email/set` com keywords e mailbox role, mas ainda precisa de E2E real.

`pnpm --filter web typecheck` → exit 0; `prisma migrate deploy` em Postgres descartável → 56 migrations aplicadas, incluindo a identidade Stalwart.

`DZ23_STALWART_E2E=true STALWART_URL=https://127.0.0.1:<porta-efêmera> pnpm --filter web exec vitest run -c vitest.config.ts src/server/mail/stalwart-jmap.integration.test.ts` → 1/1 contra Stalwart v1.2.4 efêmero: provisionamento, conta, mensagem, busca, keywords e destroy; containers/volumes descartados no `finally`. Isto valida o cliente JMAP, não o E2E autenticado do webmail.
