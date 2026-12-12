# Baseline executado — DZ23SEND V5/V6

Data: 2026-12-12 · ambiente local Windows · branch `dz23/main` · projeto em execução por gates.

Este documento registra somente verificações executadas nesta revisão. Os requisitos V5/V6 e a matriz CSV continuam sendo a fonte de aceite; uma fixture local não equivale a homologação Oracle.

## Resultado verificável

| Gate/checagem | Comando | Resultado |
|---|---|---|
| Instalação | `pnpm install --frozen-lockfile` | ✅ concluída anteriormente nesta revisão |
| Prisma | `pnpm --filter web db:generate` | ✅ exit 0 |
| Web typecheck | `pnpm --filter web typecheck` | ✅ exit 0 |
| API | `pnpm test:web:api` | ✅ 12 arquivos / 88 testes |
| tRPC | `pnpm test:web:trpc` | ✅ 7 arquivos / 35 testes |
| SMTP | `pnpm --filter smtp-server test` | ✅ 3 arquivos / 20 testes |
| Integração web | `pnpm test:web:integration:full` | ✅ 7 arquivos / 25 testes; banco descartável e compose desmontados |
| Migrações | `pnpm --filter web test:integration:prepare` | ✅ 51 migrações aplicadas em banco vazio |
| Mail stack local | `docker compose -f docker/mail-own/compose.yml config` | ✅ configuração válida |
| Mail stack local | `docker compose -f docker/mail-own/compose.yml build` | ✅ imagem Postfix construída |
| Mail stack local | `docker compose -f docker/mail-own/compose.yml up -d --wait` | ✅ Postfix, Rspamd, Redis e Stalwart saudáveis em `linux/amd64` |
| Web build | `SKIP_ENV_VALIDATION=true NODE_ENV=production REDIS_URL=redis://127.0.0.1:6379 NEXTAUTH_URL=http://localhost:3000 pnpm turbo build --filter=web` | ✅ 4 tarefas concluídas; avisos upstream registrados |
| SMTP próprio | `pnpm exec node -e "...nodemailer..."` em `127.0.0.1:11025` | ✅ Postfix aceitou e entregou fixture local; queue-ID observado; sem prova externa |

## Estado dos gates V5/V6

| Gate | Estado | Limite comprovado |
|---|---|---|
| F0 | 🌗 parcial / NOT_TESTED nos itens da matriz | Há lab amd64 inicial; ARM64, comparação T-A/T-B/T-C, correlação por destinatário, JMAP/IMAP real, Sieve, restore, licenças e egress ainda não foram aceitos |
| F1 | 🌗 parcial | Existem entidades/routers/UI iniciais de aliases, caixas, drafts e uso; não há fluxo completo de MX→caixa→webmail, conversa, anexos, filtros, etiquetas e sincronização IMAP/JMAP |
| F2 | ⚠️ BLOCKED_BY_EXTERNAL_DEPENDENCY | Oracle, domínio, IP/PTR, TCP25, DNS, reputação e provedores externos não estão autorizados nem homologados |
| F3 | ⚠️ NOT_TESTED | Catálogo, custo medido, preços, billing manual, fiscal/LGPD e aceite do dono pendentes |
| F4 | ❌ não elegível | Depende de F0–F3 PASS, revisão independente e autorizações de produção |

## Limitações deliberadas

- O runtime web não usa Resend nem ImprovMX; referências históricas estão fora do caminho de produção.
- `apps/mcp-server` e `apps/inbound` são backlog/infraestrutura experimental e não fazem parte do aceite dos três módulos do lançamento.
- O build web passa com ambiente sintético completo, mas ainda emite avisos upstream (incluindo dependência dinâmica de `jsx-email`, imports não usados e depreciação `url.parse`); isso não é tratado como lint limpo.
- `pnpm lint` do workspace ainda possui falha pré-existente no pacote `usesend-js` por resolução local de `eslint`; não foi mascarada.
- Nenhuma evidência Oracle, TCP25, PTR, reputação, entrega em provedores externos ou licença/Corresponding Source foi declarada como PASS.

## Evidência

`EVIDENCE: pnpm --filter web typecheck; pnpm test:web:api; pnpm test:web:trpc; pnpm --filter smtp-server test -> typecheck 0, 88/88 API, 35/35 tRPC, 20/20 SMTP (comandos executados em 2026-12-12).`

`EVIDENCE: docker compose -f docker/mail-own/compose.yml up -d --wait -> quatro serviços saudáveis em linux/amd64; down -v executado depois (docs/dz23/F0-MAIL-STACK.md).`

`EVIDENCE: SKIP_ENV_VALIDATION=true NODE_ENV=production REDIS_URL=redis://127.0.0.1:6379 NEXTAUTH_URL=http://localhost:3000 pnpm turbo build --filter=web -> 4 tarefas concluídas, exit 0; avisos upstream permanecem.`

`EVIDENCE: SMTP fixture em 127.0.0.1:11025 -> Postfix queue-ID A69692E487A, dsn=2.0.0 e remoção da fila; compose desmontado ao final.`
