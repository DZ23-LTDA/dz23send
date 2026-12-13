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

O webmail agora projeta `Email/query/get` em `MailboxMessage` antes das consultas de lista, detalhe e conversa, preserva o Message-ID de cabeçalho para threading, envia flags de lida/estrela e movimentos de pasta por `Email/set`, materializa partes de anexo via `/jmap/download` no storage privado antes de gravar metadata local e publica uma cópia SENT via upload/blob + `Email/set` ao enviar draft, reply, reply-all ou forward no modo Stalwart. O E2E real do fluxo tRPC/webmail e o storage privado real ainda não foram executados. Portanto C07/F1 permanecem `PARTIAL`; esta ADR registra a implementação mediada, não uma aceitação completa do store canônico.

## Aceite da fatia

`pnpm --filter web exec vitest run -c vitest.config.ts src/server/mail/stalwart-jmap.unit.test.ts` → 5/5 testes; o fake JMAP verificou provisionamento, projeção, download protegido de blob, metadata de anexo, upload e criação de email; a cifra round-trip não expõe a credencial. O typecheck passou; o E2E real de MIME foi ampliado no teste, mas ainda precisa ser executado contra runtime.

`pnpm --filter web typecheck` → exit 0; `prisma migrate deploy` em Postgres descartável → 56 migrations aplicadas, incluindo a identidade Stalwart.

`pnpm --filter web exec prisma migrate deploy` em Postgres 16 descartável → 58 migrations aplicadas, incluindo `20261213133000_dz23_stalwart_message_headers`; `stalwart-jmap.unit.test.ts` → 5/5.

`DZ23_STALWART_E2E=true STALWART_URL=https://127.0.0.1:<porta-efêmera> pnpm --filter web exec vitest run -c vitest.config.ts src/server/mail/stalwart-jmap.integration.test.ts` → 1/1 contra Stalwart v1.2.4 efêmero: provisionamento, conta, mensagem, busca, keywords e destroy; containers/volumes descartados no `finally`. Isto valida o cliente JMAP, não o E2E autenticado do webmail.
