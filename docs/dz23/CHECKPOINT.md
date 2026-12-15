# Checkpoint DZ23SEND V7 — 2026-12-12

Estado: `SESSION_LIMIT_REACHED` para esta fatia; objetivo permanece ativo.

`EVIDENCE: apps/web/src/app/(dashboard)/dasboard-layout.tsx -> removido o <main> interno redundante; SidebarInset permanece como único <main>. pnpm --filter web typecheck, ESLint direcionado e git diff --check passaram. Playwright havia encontrado mainCount=2 no mailbox em 390px antes da correção. O build chegou a Prisma/Next.js, mas o Next.js exigiu DATABASE_URL, NEXTAUTH_SECRET, NEXTAUTH_URL e REDIS_URL ausentes neste shell; build completo não foi certificado.`

`EVIDENCE: SKIP_ENV_VALIDATION=true NODE_ENV=production NEXT_PUBLIC_IS_CLOUD=false NEXTAUTH_URL=http://localhost:3000 NEXTAUTH_SECRET=<sintético> DATABASE_URL=<sintético> REDIS_URL=redis://127.0.0.1:6379/15 pnpm turbo build --filter=web -> 3 tarefas bem-sucedidas (editor, Prisma Client, Next.js), rota /mailbox gerada e comando saiu 0; avisos existentes de jsx-email/url.parse não bloquearam.`

`EVIDENCE: pnpm --filter=web test:unit -> 81 arquivos e 645 testes aprovados; pnpm --filter=web test:trpc -> 9 arquivos e 43 testes aprovados. docker run --rm -v <repo>:/repo zricethezav/gitleaks:latest detect --source=/repo --no-banner --redact -> 798 commits, ~8.59 MB, no leaks found.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait; DATABASE_URL=postgresql://usesend:password@127.0.0.1:54329/usesend_test REDIS_URL=redis://127.0.0.1:6380/15 pnpm --filter=web test:integration:full; docker compose ... down -v -> 66 migrations aplicadas; 20 arquivos, 49 testes aprovados e 1 skip esperado; containers e rede removidos ao final. O primeiro ensaio com 5432/6379 falhou por endpoint incorreto e não é contado.`

`EVIDENCE: SKIP_ENV_VALIDATION=true NODE_ENV=test DATABASE_URL=postgresql://usesend:password@127.0.0.1:54329/usesend_test REDIS_URL=redis://127.0.0.1:6380/15 pnpm --filter=web test:api -> 12 arquivos e 89 testes aprovados.`

`EVIDENCE: pnpm lint -> 6 tarefas do workspace aprovadas, incluindo web, MCP server e SDK; turbo.json agora declara USESEND_API_KEY/UNSEND_API_KEY. pnpm evidence:manifest generate && pnpm evidence:manifest verify -> 5 entradas geradas e verificadas; git diff --check saiu 0.`

`EVIDENCE: pnpm --filter=@dz23/mcp-server test -> 4 arquivos e 10 testes aprovados; pnpm --filter=@dz23/mcp-server build -> dist/server.js gerado; pnpm --filter=@dz23/mcp-server exec tsc --noEmit -> exit 0.`

`EVIDENCE: runtime mailbox em http://127.0.0.1:3003/mailbox com fixture Stalwart/Postgres/Redis: Playwright em 390x844 e 1440x900 encontrou mainCount=1, scrollWidth igual à viewport, 0 inputs sem nome, 0 botões sem nome e 0 elementos focáveis visíveis sem nome; conteúdo do dashboard renderizou no desktop. Web, Stalwart e volumes da fixture foram encerrados/removidos ao final.`

`EVIDENCE: .github/workflows/test-web.yml agora inclui lint workspace, verificação do EVIDENCE-MANIFEST e scan Gitleaks antes dos testes MCP/build; prettier --check e git diff --check passaram. O workflow está publicado, mas o GitHub ainda não reportou execução nesta branch.`

`EVIDENCE: pnpm audit --prod encontrou GHSA-mrhx-c7xc-m3w5 em zod@3.25.76 (high). Upgrade experimental para zod@4.6.6 zerou o audit, mas falhou typecheck e contratos (tRPC 42/43, API 86/89); foi revertido. Estado publicado voltou a typecheck 0, tRPC 43/43 e API 89/89. Revisão detalhada em docs/dz23/SECURITY-DEPENDENCY-REVIEW.md; security gate permanece PARTIAL.`

`EVIDENCE: apps/web/src/server/public-api/hono.ts + hono.api.test.ts -> bodyLimit de 30 MiB rejeita corpo oversized antes de auth/parse com 413 PAYLOAD_TOO_LARGE; teste focado 5/5, suíte API completa 12 arquivos/90 testes, typecheck e lint exit 0. Mitigação não substitui a migração Zod 4.`

`EVIDENCE: env DZ23_MODULE_SEND_ENABLED/DZ23_MODULE_FORWARD_ENABLED/DZ23_MODULE_MAILBOX_ENABLED + hasModuleEntitlement -> kill switches globais independentes entram no enforcement central, default true; testes de mapeamento e enforcement 6/6, typecheck e lint direcionado passaram. Módulo desligado retorna entitlement falso antes da consulta ao banco, sem alterar os demais.`

`EVIDENCE: após kill switches, docker compose -f docker/testing/compose.yml ...; pnpm --filter=web test:integration:full -> 66 migrations já aplicadas; 20 arquivos, 49 testes aprovados e 1 skip esperado; Postgres/Redis removidos no teardown.`

`EVIDENCE: docker compose -p dz23-forwarding -f docker/mail-own/compose.yml -f docker/mail-own/compose.forwarding.yml up -d --wait; fixture seed via Prisma no container; SMTP real → 127.0.0.1:11025 -> Postfix aceitou queue-id E784F307500, inbound sincronizou snapshot HMAC do alias inbox@example.test, ForwardingDelivery ficou COMPLETED com attempts=1 e transportId, e forwarding-sink capturou 1 mensagem com Subject= DZ23 forwarding E2E e corpo preservado. A primeira tentativa ficou FAILED por allowlist deliberadamente incompleta e foi corrigida no overlay. Isto aceita o caminho local Postfix→inbound→endpoint privado→SMTP próprio→MTA sink; não aceita MX público, PTR/TCP25, SRS/ARC/DSN nem entregabilidade.`

`EVIDENCE: MAIL_PLATFORM=linux/arm64 docker compose -p dz23-arm64-smoke -f docker/mail-own/compose.yml -f docker/mail-own/compose.arm64-smoke.yml up -d --wait; probe-forwarding-e2e.ps1 -> inbound, Rspamd, Valkey, Stalwart e Postfix ficaram saudáveis; Postfix aceitou queue-ID 4B49539FD12. O compose base sem overlay falhou fechado no Valkey com ARM64-COW-BUG do kernel Docker Desktop; o overlay só suprime esse alerta para cache descartável local e não é configuração de produção Oracle.`

`EVIDENCE: docker buildx build --platform linux/arm64 --file docker/Dockerfile --tag dz23-mail-web:arm64 --load . -> dependências, Prisma Client, SDK/editor e início do Next.js concluíram; a geração de páginas ficou sem saída após Retry 1/3 e foi interrompida, portanto a imagem web ARM64 não foi aceita.`

`EVIDENCE: SKIP_ENV_VALIDATION=true NODE_ENV=production NEXT_PUBLIC_IS_CLOUD=false NEXTAUTH_URL=http://localhost:3000 NEXTAUTH_SECRET=<efêmero> DATABASE_URL=<local> REDIS_URL=redis://127.0.0.1:6379 pnpm --filter web build -> Next.js compilou, gerou 11 páginas estáticas, finalizou traces e saiu 0; warnings existentes de jsx-email/url.parse não bloquearam. Isso valida o código no host, não a imagem linux/arm64.`

`EVIDENCE: docs/dz23/COMMERCIAL-POSITIONING.md + OWNER-DECISIONS.md -> posicionamento alinhado para venda própria em Send/API/SMTP, Forward/MX e Mailbox; referências Resend/ImprovMX são de categoria e não são dependências, revenda ou marca do produto.`

`EVIDENCE: migration 20261213190000_dz23_module_entitlements + module-entitlements.integration.test.ts + pnpm test:web:integration:full -> 63 migrations aplicadas; 18 arquivos, 42 testes aprovados e 1 skip esperado; Send ativo, Forward inativo e Mailbox ausente permaneceram independentes/fail-closed. typecheck, lint e resolver unitário 2/2 passaram.`

`EVIDENCE: STRIPE_SEND_PRICE_ID/STRIPE_FORWARD_PRICE_ID/STRIPE_MAILBOX_PRICE_ID + syncStripeData + module-entitlements.unit.test.ts -> webhook preparado para habilitar somente módulos cujos price IDs aparecem na assinatura; status não-entitled zera todos; teste focado 3/3, typecheck e lint exit 0. Price IDs reais, checkout por módulo e Stripe live continuam não configurados.`

`EVIDENCE: billing.createCheckoutSession + createCheckoutSessionForTeam -> checkout aceita módulos Send/Forward/Mailbox, exige o price ID de cada módulo, inclui usage somente para Send e grava modules no metadata; typecheck/lint exit 0. Nenhum preço live foi configurado ou chamado.`

`EVIDENCE: SKIP_ENV_VALIDATION=true NODE_ENV=production NEXT_PUBLIC_IS_CLOUD=false NEXTAUTH_URL=http://localhost:3000 NEXTAUTH_SECRET=<efêmero> DATABASE_URL=<local> REDIS_URL=redis://127.0.0.1:6379 pnpm --filter web build -> após checkout modular, Next.js compilou, gerou 11 páginas estáticas, finalizou traces e saiu 0; warnings upstream de jsx-email/url.parse permaneceram não bloqueantes.`

`EVIDENCE: teamModuleProcedure/teamModuleAdminProcedure + aliases/mailbox routers + migration 20261213190000_dz23_module_entitlements -> Forward e Mailbox agora exigem entitlement antes do serviço; migration faz backfill Send=true/Forward=false/Mailbox=false para tenants legados e novos teams recebem linhas explícitas. pnpm test:web:integration:full -> 18 arquivos, 42 testes passed, 1 skip; aliases tRPC 4/4, typecheck e lint exit 0.`

`EVIDENCE: public-api POST /v1/emails + hasModuleEntitlement(ProductModule.SEND) -> Send sem entitlement retorna 403 antes de enfileirar; teste API 2/2 e integração completa 18 arquivos/42 testes/1 skip passaram.`

`EVIDENCE: apps/web/src/app/(dashboard)/settings/billing/page.tsx + pnpm --filter web typecheck + pnpm --filter web lint + pnpm --filter web build -> billing exibe DZ23 Send/Forward/Mailbox com estado de entitlement e checkout individual; typecheck/lint passaram e build Next.js saiu 0 com 11 páginas estáticas. Commit e push eeba166 em refs/heads/codex/dz23send-v5-f0.`

`EVIDENCE: payments.unit.test.ts + pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/billing/payments.unit.test.ts -> 3/3; Forward gera checkout sem usage, Send adiciona usage e módulos duplicados são deduplicados, preço ausente falha fechado. pnpm --filter web test:unit -> 74 arquivos, 620 testes passed; typecheck/lint exit 0. Commit e push c0974b3 em refs/heads/codex/dz23send-v5-f0.`

`EVIDENCE: pnpm --filter smtp-server test; pnpm --filter smtp-server build -> 4 arquivos, 23 testes passed e bundle TypeScript gerado com sucesso. O relay SMTP continua chamando POST /api/v1/emails, portanto herda o enforcement de ProductModule.SEND; isto não aceita ainda o gate SEND-002 de 587/465 TLS/AUTH real, política única, quota e transcript público.`

`EVIDENCE: apps/smtp-server/src/smtp-options.ts + submission.integration.test.ts + pnpm --filter smtp-server test -> 5 arquivos, 25 testes passed; socket SMTP real recusou AUTH sem TLS (530/538), aceitou AUTH após STARTTLS e em TLS implícito; pnpm --filter smtp-server build saiu 0. Commit/push 9d39d6c em refs/heads/codex/dz23send-v5-f0. Isto fecha a prova local de comportamento, mas SEND-002 segue NOT_TESTED para o runtime público, política/quota/transcript do ambiente Oracle.`

`EVIDENCE: refactor SMTP DZ23 em apps/smtp-server + apps/docs/get-started/smtp.mdx; pnpm --filter smtp-server test -> 5 arquivos, 25 testes passed; pnpm --filter smtp-server build -> exit 0; nova configuração usa DZ23_BASE_URL/DZ23_API_* e branding DZ23, com aliases USESEND_*/UNSEND_* mantidos somente para compatibilidade. Commit/push 4c80fbd em refs/heads/codex/dz23send-v5-f0.`

`EVIDENCE: campaignSendProcedure + domain sendTestEmailFromDomain -> agendamento/retomada de campanha e e-mail de teste exigem ProductModule.SEND; pausa continua permitida para contenção. campaign-security.trpc.test.ts 6/6, suíte tRPC 8 arquivos/40 testes, typecheck/lint exit 0; integração com fixture testing 18 arquivos/42 testes/1 skip e teardown concluído. Commit/push edcc959 em refs/heads/codex/dz23send-v5-f0.`

`EVIDENCE: payments.unit.test.ts syncStripeData -> assinatura Stripe sintética com price_send + price_forward habilita Send/Forward e mantém Mailbox desabilitado; teste focado 4/4, suíte unitária 74 arquivos/621 testes, typecheck exit 0. Commit/push 2f87e26 em refs/heads/codex/dz23send-v5-f0. Stripe live ainda não configurado.`

`EVIDENCE: createCheckoutSessionForTeam valida módulos, prices e usage antes de getStripe/createCustomerForTeam; payments.unit.test.ts prova ausência de Customer quando catálogo Forward está incompleto. Teste focado 5/5, suíte unitária 74 arquivos/622 testes, typecheck exit 0. Commit/push 8b5db88 em refs/heads/codex/dz23send-v5-f0.`

## Gate atual

- F0-S0: `PARTIAL`. #549/#550 já estavam na base; #551 foi integrado em `b96a668`; MCP e inbound foram estacionados em branches próprias.
- F0-S2: `PARTIAL`. Fixture amd64 Postfix→Rspamd milter→entrega local comprovada; reputação de IP OCI não verificada.
- F0-S3: `PARTIAL`. Há registros duráveis por destinatário/tentativa, parser que reconhece o formato real Message-ID→queue-ID→status do Postfix, cursor anti-gap e collector operacional por arquivo; o compose overlay compartilha o volume real Postfix→web, correlacionou dois destinatários ao mesmo queue-ID e sobreviveu ao restart. O ensaio worker→MTA, a recuperação nominal do outbox após restart e a supressão pré-submissão passaram em fixture amd64; ainda faltam spool externo, morte durante DATA/replay ambíguo e entrega externa.
- F0-S5: `PARTIAL`. `MailOutbox` é fonte de verdade antes do Redis, com recuperação por lease, claim condicional concorrente e `jobId` idempotente; o worker SMTP próprio passou no ensaio real até Postfix/reconciliador e atualiza `SENT`; uma linha `PENDING` foi recuperada após restart real sem duplicação observável. SES legado permanece fora desse caminho e faltam perda de Redis + morte durante DATA/replay completo e produção.
- F0-S4: `PARTIAL`. Probe efêmero Stalwart v1.2.4 provisionou duas contas, autenticou usuário, leu Inbox/criou mensagem/buscou `ação` via JMAP, autenticou IMAP TLS e ManageSieve STARTTLS; quota `maxEmails=1`, isolamento entre contas, cópia dos volumes para runtime restaurado e corpus sintético de 10.000 mensagens passaram (`bulk_elapsed_ms=57604`, `fts_elapsed_ms=49`). ARM64, prova formal de licença/edição, tenants Enterprise, LMTP e DR/RTO/RPO ainda faltam.
- F0-S6: `PARTIAL`. Probe Docker com duas redes `internal` permitiu TCP/25 somente no caminho MTA→MX fixture e bloqueou web→MX e web→internet; nftables/pcap, OCI e inventário completo de SDKs ainda faltam.
- F0-S8: `PARTIAL`. Probe de orçamento em três amostras mediu pico agregado de 0,319 GiB nos quatro serviços da fixture contra teto candidato de 12 GiB e mediu volumes próprios; carga piloto, Oracle, alertas 70/85/95% e custo ainda faltam.
- F0-S9: `PARTIAL`. Listener HTTPS local aceitou TLS 1.2 e 1.3; ACME, renovação, hostname/certificado público, CA e alertas de expiração ainda faltam.
- F0-S10: `PARTIAL`. Probe criou 10.000 mensagens sintéticas com acento, encontrou `ação` via FTS em 44ms após ingestão de 60,333ms e limpou a fixture; p95 concorrente, corpus representativo e comparação Oracle ainda faltam.
- F0-S7: `PARTIAL`. Rspamd foi confirmado Apache-2.0; Stalwart é Community AGPL-3.0 com alternativa Enterprise; Valkey 8.1-alpine é BSD-3-Clause e substituiu a imagem Redis nos compose. `pnpm licenses list` encontrou 18 buckets/1.120 entradas, mas rodou em pnpm 11.25.0 em vez do 11.11.0 fixado. Notices, SBOM completo, corresponding source e decisão do dono sobre Stalwart ainda faltam.
- F0-S7: `PARTIAL`. Rspamd foi confirmado Apache-2.0; Stalwart é Community AGPL-3.0 com alternativa Enterprise; Valkey 8.1-alpine é BSD-3-Clause e substituiu a imagem Redis nos compose. `pnpm licenses list` encontrou 18 buckets/1.120 entradas, mas rodou em pnpm 11.25.0 em vez do 11.11.0 fixado. Notices, SBOM completo, corresponding source e decisão do dono sobre Stalwart ainda faltam.
- F1: `PARTIAL`. Além do fluxo existente, `/mailbox` agora oferece responder a todos (deduplicado e sem a própria caixa), encaminhar com contexto e anexos privados validados por tamanho real, e download de anexos; backend tRPC mantém autorização por mailbox/team e threading. O E2E autenticado de upload/download no storage S3-compatible passou no runtime local; E2E visual/teclado/mobile completo, sincronização IMAP/JMAP, sanitização e E2E SMTP da UI ainda não foram aceitos.

- F1 store: `PARTIAL`. A criação de caixa pode provisionar uma conta Stalwart via JMAP server-side quando `DZ23_MAILBOX_STORE=stalwart`; a identidade e a credencial cifrada são persistidas localmente com compensação em falha, consultas de lista/detalhe/conversa projetam `Mailbox/get`/`Email/query`/`Email/get`, e lida/estrela/pasta usam `Email/set`. Ainda faltam labels/anexos via JMAP, IMAP E2E e execução contra um runtime Stalwart configurado.
- F1 attachments: `PARTIAL`. A projeção importa `bodyStructure`/`blobId` por download autenticado, valida 25 MiB, faz upload ao storage privado, confere o objeto real no vínculo e grava metadata tenant-scoped após sucesso; `sendDraft`, reply, reply-all e forward enviam blobs e criam cópia SENT no JMAP quando o store está opt-in. A migration também preserva Message-ID de cabeçalho para `inReplyTo`. MIME E2E e o fluxo tRPC/webmail autenticado com storage RustFS S3-compatible passaram; permanecem os gates de conteúdo, clientes IMAP e aceitação de produção.

`EVIDENCE: runtime Stalwart v1.2.4 efêmero + vitest stalwart-jmap.integration.test.ts -> 1/1; provisionamento, mensagem, busca, keywords e destroy passaram; fixture descartada. A sessão autenticada do webmail e a rota tRPC ainda não foram exercitadas contra esse store.`

`EVIDENCE: SKIP_ENV_VALIDATION=true NODE_ENV=production REDIS_URL=redis://127.0.0.1:6379 NEXTAUTH_URL=http://localhost:3000 pnpm turbo build --filter=web -> 4/4 tarefas e `/mailbox` compilada; avisos existentes não bloquearam o build.`

`EVIDENCE: compose collector recriado com FROM_EMAIL fixture-only; Invoke-WebRequest http://127.0.0.1:3000/login -> HTTP 200; inspeção visual confirmou a tela de login. Isto aceita apenas a acessibilidade/renderização da entrada, não autenticação, magic link, mailbox autenticado ou sincronização.`

`EVIDENCE: runtime Stalwart v1.2.4 efêmero + vitest stalwart-jmap.integration.test.ts -> 1/1; upload/download MIME e reply com inReplyTo preservando threadId passaram; fixture removida no finally.`

`EVIDENCE: pnpm test:web:integration:full -> 9 arquivos, 29 testes passed e 1 skipped; Postgres descartável aplicou 58 migrations e compose/volumes foram removidos.`

`EVIDENCE: vitest stalwart-jmap.integration.test.ts em runtime Stalwart v1.2.4 efêmero -> 1/1; Email/import com ifInState stale rejeitou a segunda importação e a busca paginada Email/query + Email/get reencontrou a mensagem por Message-ID; fixture destruída no finally.`

`EVIDENCE: vitest stalwart-jmap.unit.test.ts -> 5/5; pnpm --filter web exec tsc --noEmit -> exit 0; a cópia SENT passou a usar MIME bruto e chave de idempotência determinística.`

Limite mantido: SMTP e publicação SENT JMAP continuam sequenciais; a fatia reduz duplicação do segundo passo, mas ainda exige reconciliação/pending state para eliminar reenvio SMTP após falha intermediária.

`EVIDENCE: migration 20261213150000_dz23_mailbox_send_idempotency + pnpm test:web:integration:full -> 59 migrations aplicadas; 9 arquivos, 29 testes passed e 1 skipped.`

`EVIDENCE: vitest email-service/mailbox-recipients/stalwart-jmap -> 29/29; pnpm --filter web exec tsc --noEmit -> exit 0.`

O vínculo agora persiste `sendKey`/`outboundEmailId` na mensagem de caixa e `mailboxSendKey` no Email. Drafts em estado de outbox não podem ser editados ou removidos; replies e forwards retomam a mensagem pendente em caso de retry. A reconciliação automática de pendências já persistidas e o fluxo autenticado completo ainda não são aceitos.

`EVIDENCE: vitest mailbox-send-reconciler.unit.test.ts -> 3/3; a lease condicional, o limite de 8 tentativas e a regra Email=SENT antes de publicar a cópia foram exercitados.`

`EVIDENCE: migration 20261213153000_dz23_mailbox_send_reconciliation + pnpm test:web:integration:full -> 60 migrations aplicadas; 9 arquivos, 29 testes passed e 1 skipped.`

O job `mailbox-send-reconciliation` roda a cada 15s somente no store Stalwart com Redis; falhas ficam em `sendReconcileLastError` e não viram SENT localmente. O E2E autenticado da rota webmail ainda não foi aceito.

`EVIDENCE: pnpm test:web:integration:full -> 60 migrations aplicadas; 10 arquivos, 30 testes passed e 1 skipped; mailbox-send-reconciler.integration.test.ts confirmou uma única reconciliação em corrida de dois workers.`

`EVIDENCE: mailbox.trpc.integration.test.ts + pnpm test:web:integration:full -> sessão/membership reais, falha JMAP, draft pendente e retry SENT passaram; 60 migrations, 11 arquivos, 31 testes passed e 1 skipped.`

O aceite é do backend tRPC autenticado em PostgreSQL descartável. A rota HTTP com navegador, runtime Stalwart real e IMAP ainda não foram aceitos.

`EVIDENCE: git push dz23 HEAD:refs/heads/codex/dz23send-v5-f0; git ls-remote dz23 refs/heads/codex/dz23send-v5-f0 -> c81a09e5e432ab758a9efdae46acaf5afcd34467; worktree limpo.`

`EVIDENCE: $env:DZ23_STALWART_BOOTSTRAP_PASSWORD='<efêmero>'; $env:DZ23_STALWART_USER_PASSWORD='<efêmero>'; .\\docker\\mail-own\\probe-stalwart-provision.ps1 -SearchCount 1 -> session_https=True, tls12=True, tls13=True, user_session_https=True, domain_created=True, accounts_created=True, mailbox_read=True, email_created=True, quota_enforced=True, fts_ptbr=True, isolation_cross_account=True, restore_user_session_and_fts=True, imap_tls_login_select=True, managesieve_tls_auth_list=True; credenciais removidas e fixture destruída.`

`EVIDENCE: pnpm --filter web lint -> falha herdada com 2 erros de parser em scripts .mjs fora do tsconfig e 223 avisos existentes; nenhum erro novo foi atribuído à fatia Stalwart/outbox.`

`EVIDENCE: DATABASE_URL='<local>'; NEXTAUTH_SECRET='<efêmero>'; NEXTAUTH_URL=http://localhost:3000; REDIS_URL=redis://127.0.0.1:6380; pnpm build:web -> 4/4 tarefas concluídas, Next.js compilou e listou /mailbox; durante a coleta de páginas o Redis ausente gerou ECONNREFUSED repetido, portanto build verde não equivale a runtime saudável.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait; DATABASE_URL='<local>'; NEXTAUTH_SECRET='<efêmero>'; NEXTAUTH_URL=http://localhost:3000; REDIS_URL=redis://127.0.0.1:6380; pnpm build:web -> Postgres/Redis saudáveis, 4/4 tarefas concluídas, sem ECONNREFUSED de Redis; teardown -v executado.`

`EVIDENCE: docker testing fixture + apps/web/scripts/mailbox-e2e-seed.mjs + Next.js production server + Playwright -> sessão NextAuth sintética abriu /mailbox; mensagem abriu/conversa renderizou; rascunho foi salvo e apareceu em Rascunhos; favorito e filtro foram exercitados; viewport 390x844 reportou scrollWidth sem overflow; console terminou com 0 erros. Store usado nesta prova: Postgres, não Stalwart.`

`EVIDENCE: docker/mail-own/start-mailbox-e2e.ps1 + Next.js production + Playwright -> mailbox e2e@probe.example.test criada pela UI com DZ23_MAILBOX_STORE=stalwart; storeAccountId, credencial cifrada e storeProvisionedAt presentes no Postgres.`

`EVIDENCE: apps/web/scripts/stalwart-e2e-inject.mjs -> Email/set no runtime Stalwart criou "Mensagem recebida via Stalwart"; reload do webmail importou a mensagem para INBOX.`

`EVIDENCE: Playwright -> favorito aplicado na mensagem Stalwart sem alertas; apps/web/scripts/stalwart-e2e-verify.mjs -> remoteMessageFound=True, remoteStarred=True, remoteMessageIdPresent=True e localStarred=True.`

`EVIDENCE: apps/web/scripts/stalwart-e2e-imap.mjs -> loginAndSelectOk=True e messageFound=True na porta IMAP TLS 19994 da mesma mailbox; fixture/servidor encerrados após o ensaio.`

`EVIDENCE: vitest stalwart-jmap.unit.test.ts -> 6/6; labels DZ23 usam keywords JMAP dz23-label-<id>, preservam keywords externas e a sincronização remota/local está coberta pelo fluxo de projeção.`

Limite histórico supersedido pela evidência abaixo: o primeiro ensaio usou bundle anterior; o ensaio recompilado confirmou a aplicação de labels pela UI no runtime Stalwart.

`EVIDENCE: pnpm build:web -> 4/4 tarefas concluídas; docker/mail-own/start-mailbox-e2e.ps1 + Playwright com bundle recompilado -> mailbox e label "Stalwart UI" criadas pela UI, mensagem JMAP importada, label aplicada pela UI; consulta JMAP/Prisma -> localLabelApplied=True e remoteLabelApplied=True; browser console -> 0 erros.`

O aceite de labels via UI passou no runtime Stalwart local/efêmero. BOX-002 e BOX-006 continuam PARTIAL porque o requisito completo ainda inclui todas as funções do webmail, clientes IMAP autorizados e efeitos Sieve.

`EVIDENCE: Get-Command gitleaks -ErrorAction SilentlyContinue -> gitleaks-not-installed; nenhuma aprovação de varredura foi inferida e a limitação permanece registrada.`

`EVIDENCE: apps/web/src/app/(dashboard)/mailbox/page.tsx + pnpm build:web com Postgres/Redis descartáveis saudáveis -> tela de edição de rascunho lista e permite baixar anexos persistidos; build 4/4 concluído, sem ECONNREFUSED de Redis; teardown -v executado.`

`EVIDENCE: docker/mail-own/start-mailbox-e2e.ps1 + Playwright + RustFS local bucket dz23-e2e -> rascunho Stalwart criado pela UI, upload PUT assinado retornou 200, UI listou attachment-e2e-fixture.txt com 39 bytes, Postgres registrou metadata/key, download retornou SHA-256 d27d9a9eb115dabea01c492efb5c812c329f41f3477ef7d46f093ddcffb1f522 igual ao fixture local; console do app sem erros (o único 403 foi favicon do RustFS).`

`EVIDENCE: pnpm --filter web exec tsc --noEmit --pretty false -> exit 0; pnpm --filter web exec vitest run src/server/mail/stalwart-jmap.unit.test.ts -> 6/6; git diff --check -> exit 0.`

## Atualização de qualidade — 2026-12-13

✅ O preset Next passou a usar a regra TypeScript-aware, scripts `.mjs` de tooling fora do `tsconfig` foram excluídos do lint, e declarações/imports mortos do web foram removidos.

`EVIDENCE: pnpm lint -> turbo executou 6/6 tarefas, exit 0; pnpm --filter web lint -> exit 0, zero warnings; pnpm --filter web typecheck -> exit 0.`

`EVIDENCE: DATABASE_URL='<sintética>'; NEXTAUTH_SECRET='<efêmero>'; NEXTAUTH_URL=http://localhost:3000; REDIS_URL=redis://127.0.0.1:6379; pnpm --filter web build -> exit 0, 11 páginas geradas; valores ficaram somente no processo.`

`EVIDENCE: git push dz23 HEAD:codex/dz23send-v5-f0; git ls-remote --heads dz23 codex/dz23send-v5-f0 -> b00f9848addb64bede3131767df35fd3d9e215ad.`

Limite: o build mantém warning upstream de dependência dinâmica do `jsx-email` e depreciação `url.parse()`; F0/F1 continuam `PARTIAL`, F2–F4 continuam não aceitos. A próxima fatia é a prova de perda do Redis + morte durante DATA/replay ambíguo + reconciliação idempotente do caminho SMTP.

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait; RUN_INTEGRATION=true DATABASE_URL='<fixture>' REDIS_URL=redis://127.0.0.1:6380 pnpm test:web:integration:full -> 13 arquivos passed, 34 testes passed, 1 skipped; 61 migrations aplicadas; teardown -v concluído.`

`EVIDENCE: RUN_INTEGRATION=true + migrações descartáveis + vitest mail-outbox-chaos/mail-outbox/postfix-reconciler -> 3 arquivos, 5/5 testes passed; perda do Valkey, recuperação do outbox e cursor/reconciliação Postfix exercitados.`

`EVIDENCE: Get-Command gitleaks -ErrorAction SilentlyContinue -> gitleaks-not-installed; nenhum scan de segredo foi declarado como aprovado.`

`EVIDENCE: mailbox-attachments.unit.test.ts -> 3/3 contratos de nome, MIME e escopo de storage; runtime Stalwart + RustFS + Playwright -> objeto foi conferido durante addDraftAttachment, PUT/add tRPC retornaram 200, metadata/Postgres e RustFS confirmaram 39 bytes, download abriu URL assinada e console terminou com 0 erros.`

`EVIDENCE: pnpm build:web com Postgres/Redis descartáveis -> 4/4 tarefas concluídas após o endurecimento; teardown -v executado.`

`EVIDENCE: mailbox-attachments.archive.unit.test.ts + stalwart-mailbox-sync.unit.test.ts -> 8/8; stalwart-jmap/mailbox-send-reconciler -> 9/9; total 17/17 nos testes de arquivo/estrutura e mail; ZIP bounded por entradas/tamanho expandido/ratio/path, gzip limitado por expansão, MIME-part depth=20 e count=1000; pnpm build:web -> 4/4.`

`EVIDENCE: apps/web/src/lib/email-preview.ts + email-preview.unit.test.ts -> 8/8; CSP restritiva e iframe sandbox existentes, corpus remove script/iframe/form/meta/svg/math/link/style, handlers, style URL/import e esquemas javascript/vbscript/data mesmo ofuscados por entidades, sem lançar com entidade numérica inválida; pnpm build:web -> 4/4.`

Próximo risco: SMTP é concluído antes da publicação SENT JMAP; falha entre os dois pode deixar o draft local aberto e permitir duplicação no retry. A solução exige reconciliação idempotente, ainda não implementada.
- F2–F4: `NOT_TESTED`/`BLOCKED_BY_EXTERNAL_DEPENDENCY` conforme `BASELINE.md`.

## Feito verificado

- Branch de trabalho: `dz23/main`.
- Branch de publicação: `codex/dz23send-v5-f0`, a atualizar após os commits V7 desta sessão.
- Transporte produtivo do worker isolado em `apps/web/src/server/mail/owned-smtp.ts`.
- Probe local reproduzível e milter Rspamd ativo em fixture amd64.
- Suíte unitária após #551 e collector: 55 arquivos / 551 testes; typecheck exit 0.
- Migração nova `20261212215900_dz23_delivery_recipients`: aplicada em banco PostgreSQL descartável junto com as 52 migrações.
- Migração `20261212230000_dz23_mail_outbox`: aplicada como 53ª migração; teste de integração manteve a intenção após `flushdb` do Redis, recuperou lease de worker abandonada e provou que dois processos concorrentes produzem apenas um claim efetivo e uma linha durável.
- Fixture Postfix/Rspamd: probe real produziu Message-ID `6ceb6efd-343e-539a-d471-f0039a0270f7@example.test`, queue-ID `959022E4CF2` e `status=sent` para `root@localhost`; parser e teste integrado reproduzem/persistem o formato, mas o cenário de restart completo ainda falta.
- `MailLogCursor` foi aplicado como 54ª migração; teste integrado avançou o offset e rejeitou um chunk stale/gap após simulação de restart.
- O job `postfix-log-reconciliation-job` agenda a coleta quando `DZ23_POSTFIX_LOG_PATH` está configurado; sem esse caminho, não é carregado nem cria worker adicional.
- A fixture `mail-own` grava `maillog_file` em `/var/log/dz23-postfix/mail.log` no volume `postfix-logs`; `compose.collector.yml` monta esse volume como somente leitura no `mail-web`, aplica as migrações e inicia o collector real.
- O overlay collector foi validado com `/api/health` 200, probe SMTP real aceito e cursor `fixture-postfix` avançando após restart do web; um ensaio correlacionado semeou duas intenções de destinatário, produziu o queue-ID `CDEEF2E514A` para ambas e confirmou as duas linhas `ACCEPTED` depois do restart.
- Spike Stalwart registrado em `docs/dz23/STALWART-SPIKE.md`: probe efêmero aceito para bootstrap/JMAP/IMAP/Sieve/FTS/quota/isolamento/restore em amd64; ARM64, licença/edição formal, LMTP e DR/RTO/RPO permanecem abertos.

## Próxima fatia

1. Executar perda de Redis e morte/replay do worker durante Postgres→BullMQ→MTA, incluindo interrupção durante DATA e reconciliação de spool; o caminho nominal e a recuperação após restart já foram aceitos nesta fatia.
2. Provar supressão pré-submissão, duplicação/replay idempotente no MTA e restart do worker com dois destinatários.
3. Então avançar para os gates F0-S6–S10 e para a decisão de topologia/licença; F0-S4 permanece parcial pelos limites registrados.
4. Completar BOX-002/BOX-006: conversa, anexos, filtros/etiquetas, sanitização e sincronização IMAP/JMAP com E2E.

## Pendências do dono / externas

- Q01–Q20 sem respostas; Oracle, TCP25, PTR, domínio, IP, ARM64 e provedores externos não autorizados.
- F0 não pode ser promovido a PASS por configuração ou teste sintético isolado.

`EVIDENCE: apps/web/src/server/service/alias-service.ts` + migration `20261213170000_dz23_forwarding_token_expiry` -> FWD-005 parcial endurecido: token de destino expira em 24h, rotação exige destino ainda não verificado, verificação rejeita token ausente/expirado, revogação é tenant-scoped e o alias continua limitado a 10 destinos; unit test de fronteira 1/1 e typecheck exit 0.

`EVIDENCE HISTÓRICA, supersedida pela implementação SMTP local abaixo: Get-ChildItem apps/inbound -Recurse -File; rg -n -i "alias|forward|SRS|loop|Auto-Submitted|Precedence|List-Id|backscatter" apps/inbound apps/smtp-server apps/web/src/server -> naquela auditoria apps/inbound ainda não possuía fonte rastreável; MX/FWD completo, SRS, ARC, loop token público, catch-all e import/cutover continuam não aceitos.`

`EVIDENCE: apps/web/src/server/service/forwarding-router.unit.test.ts -> 3 testes; núcleo de roteamento valida token HMAC tenant/message-scoped, histórico de aliases, limite de 5 hops, destinos verificados, deduplicação e fan-out máximo de 10; typecheck exit 0.`

`EVIDENCE: pnpm --filter web run test:unit -> 63 arquivos / 583 testes aprovados; pnpm build:web com DATABASE_URL, NEXTAUTH_URL, REDIS_URL e NEXTAUTH_SECRET descartáveis em NODE_ENV=production -> 4/4 tarefas e 11 páginas estáticas; variáveis removidas ao fim do processo.`

`EVIDENCE: apps/inbound/src/index.ts + apps/inbound/src/index.unit.test.ts -> build TypeScript exit 0; 2 arquivos / 6 testes aprovados; spool atômico, enqueue idempotente, retry após falha parcial, limite de 10 destinos e rejeição cross-tenant cobertos. FWD-001/002/003/006/008 e integração SMTP/MX permanecem não testados.`

`EVIDENCE: apps/inbound/src/index.ts + apps/inbound/src/index.unit.test.ts -> SMTPServer em 127.0.0.1 com sessão HELO/MAIL/RCPT/DATA real; DATA aceito foi persistido no spool e entregue pelo worker, RCPT desconhecido retornou 550 e DATA acima do limite retornou 552; tsc exit 0 e Vitest 5/5. Postfix/MX/Rspamd/SRS/ARC ainda não estão conectados.`

`EVIDENCE: docker compose -f docker/mail-own/compose.yml build inbound postfix; up -d --force-recreate --wait inbound rspamd postfix; Nodemailer→127.0.0.1:11025 -> queue-ID D03A61DF17F, relay inbound[172.25.0.5]:10025, status=sent (250 OK: message queued), fila Postfix vazia; spool inbound persistiu tenantId=7/inbox@example.test. Isso aceita apenas a ponte Postfix→inbound no fixture.`

`EVIDENCE: compose com POSTFIX_INBOUND_RECIPIENTS=inbox@example.test + regexp recipient_access -> Postfix registrou NOQUEUE reject no RCPT para unknown@example.test (cliente Nodemailer EENVELOPE/554 5.7.1, causa 550 5.1.1), sem queue-ID e sem entrega ao inbound; destinatário configurado continua no caminho relay→inbound→spool.`

`EVIDENCE: apps/inbound/src/index.ts + index.unit.test.ts -> write lock serializa enqueue/remove/markDelivered; tsc exit 0 e Vitest 6/6, incluindo dois enqueues concorrentes sem perda de registro.`

`EVIDENCE: apps/inbound/src/srs.ts + srs.unit.test.ts -> núcleo local SRS com HMAC tenant-scoped, secretId para rotação, janela de validade e comparação constant-time; tsc exit 0 e Vitest 10/10 no pacote inbound. Integração Postfix/ARC/DKIM/retorno SMTP permanece parcial.`

`EVIDENCE: apps/inbound/src/index.ts + apps/inbound/src/srs.ts + index.unit.test.ts -> SMTP captura MAIL FROM e o InboundWorker só o reescreve para SRS quando domínio/segredos são configurados; teste verifica tenant e sender original via verifySrsAddress; tsc exit 0 e Vitest 12/12. Postfix, ARC, DKIM e retorno SMTP real permanecem parciais.`

`EVIDENCE: apps/inbound/src/index.ts + index.unit.test.ts -> policy hooks executados em ordem connection → recipient → SPF → DKIM → DMARC → Rspamd → AV → quarantine antes do spool; SMTP real e Vitest 13/13 aprovados. Integrações externas dos motores e pipeline de produção continuam parciais.`

`EVIDENCE: apps/inbound/src/quarantine.ts + quarantine.unit.test.ts -> DurableQuarantine com escrita atômica, idempotência concorrente, limite de payload e take para release/re-scan; 3/3 testes aprovados. Handler conectado a job/UI, retenção/expiração compartilhada e motores externos permanecem pendentes.`

`EVIDENCE: apps/inbound/src/quarantine.ts + quarantine.unit.test.ts -> release at-least-once entrega antes de remover e preserva o registro quando o handler falha; tsc exit 0 e Vitest inbound 3 arquivos / 17 testes aprovados.`

`EVIDENCE: node scripts/evidence-manifest.mjs generate + node scripts/evidence-manifest.mjs verify -> manifesto sanitizado fechado com 5 artefatos, tamanhos e SHA-256; verificação exit 0. O manifest não substitui homologação nem contém evidência bruta/segredos.`

`EVIDENCE: docker image inspect rspamd/rspamd:3.11 stalwartlabs/stalwart:v1.2.4 valkey/valkey:8.1-alpine -> três digests locais confirmados; docs/dz23/runtime-components.spdx.json registra SBOM SPDX-2.3 mínimo. Notices, corresponding source e inventário completo continuam pendentes.`

`EVIDENCE: docker compose -f docker/testing/compose.yml config --quiet + docker compose -f docker/dev/compose.yml config --quiet + docker compose -f docker/prod/compose.yml config --quiet + docker compose -f docker/mail-own/compose.yml config --quiet; testing up --wait; docker compose -f docker/testing/compose.yml exec -T redis valkey-cli ping -> quatro compose válidos, fixture saudável e PONG; teardown -v concluído.`

`EVIDENCE: docker/testing com Valkey 8.1-alpine + 61 migrations + RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/service/alias-service.integration.test.ts src/server/mail/mail-outbox.integration.test.ts -> 2 arquivos / 4 testes aprovados; teardown -v concluído.`

`EVIDENCE: pnpm test:web:integration:full com compose Valkey -> 61 migrations, 12 arquivos passed / 1 skipped esperado, 33 testes passed / 1 skipped esperado; teste de corrida do reconciliador mantém apenas as invariantes de uma reconciliação e um append, sem depender de qual worker consulta primeiro; teardown -v concluído.`

`EVIDENCE: docker testing + 61 migrations + mail-outbox-chaos.integration.test.ts -> intenção criada no Postgres, container Valkey parado durante o teste, claimRecoverableMailOutbox recuperou a mesma intenção e count permaneceu 1; Valkey restaurado no finally; 1/1 teste aprovado, typecheck exit 0 e teardown -v concluído.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait + pnpm --filter web test:integration:prepare:local + RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/service/alias-service.integration.test.ts -> 61 migrations aplicadas; 1 arquivo / 2 testes aprovados; importação idempotente/isolation e rollback de destino não verificado passaram; teardown -v removeu Postgres/Redis.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait + pnpm --filter web test:integration:prepare:local + RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/mail-outbox-chaos.integration.test.ts -> 66 migrations aplicadas; 1 arquivo / 2 testes aprovados; perda do Valkey e término abrupto de processo com lease expirado foram recuperados, sem duplicar a linha MailOutbox; teardown -v concluído. C05/F0-S5 continua PARTIAL até reconciliação operacional MTA/Oracle homologada.`

`EVIDENCE: apps/inbound/src/mx-cutover.ts + mx-cutover.unit.test.ts -> estado PLANNED→PARALLEL→ACTIVE e rollback local preservando previousMx; tsc exit 0 e Vitest inbound 4 arquivos / 20 testes aprovados. DNS/MX público, ingestão paralela real e rollback externo permanecem não testados.`

`EVIDENCE: apps/inbound/src/mx-cutover.ts + mx-cutover.unit.test.ts -> DurableMxCutoverCoordinator relê ACTIVE após recriação e persiste ROLLED_BACK; tsc exit 0 e Vitest inbound 4 arquivos / 21 testes aprovados. Persistência compartilhada e DNS/MX externo continuam pendentes.`

`EVIDENCE: apps/inbound/src/index.ts + index.unit.test.ts -> catch-all opt-in aplica tarpit e rate limit por tenant/IP; SMTP real aceitou a primeira tentativa com atraso configurado e retornou 451 na segunda antes de DATA; tsc exit 0 e Vitest 11/11.`

`EVIDENCE: apps/web/src/server/service/alias-csv.ts + alias-csv.unit.test.ts -> parser CSV de aliases normaliza e-mail, aceita CRLF/BOM/quotes, agrupa/deduplica destinos, limita dez destinos por alias e rejeita header/linha/endereço inválidos; teste unitário local aprovado. Importação transacional, cutover MX e rollback ainda não aceitos.`

`EVIDENCE: apps/web/src/server/service/alias-service.ts + apps/web/src/server/api/routers/aliases.ts -> importCsv admin tenant-scoped usa transação, aceita apenas ForwardingDestination verificado, é aditivo/idempotente e não cria bypass de verificação; testes direcionados 5/5 e typecheck exit 0. Execução contra banco/fixture, ingestão paralela, cutover MX e rollback permanecem não testados.`

`EVIDENCE: pnpm --filter web run test:unit -> 64 arquivos / 587 testes aprovados após a mutation de importação; avisos/logs de casos negativos SNS são esperados nos testes e não produziram falha.`

`EVIDENCE: pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/service/email-queue-service.unit.test.ts; pnpm --filter web typecheck -> 14/14 testes e typecheck exit 0; teste prova que o ramo SMTP próprio envia sem configuração SES, enquanto o ramo SES preserva a consulta de configuração.`

`EVIDENCE: pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/service/email-queue-service.unit.test.ts; pnpm --filter web typecheck -> 15/15 testes e typecheck exit 0; com zero registros SesSetting e DZ23_MAIL_TRANSPORT=smtp, init() cria filas transactional/marketing no AWS_DEFAULT_REGION.`

`EVIDENCE: $env:DZ23_STALWART_BOOTSTRAP_PASSWORD='<efêmero>'; $env:DZ23_STALWART_USER_PASSWORD='<efêmero>'; .\docker\mail-own\probe-stalwart-provision.ps1 -SearchCount 10000 -> session_https=True tls12=True tls13=True domain_created=True accounts_created=True mailbox_read=True email_created=True quota_enforced=True fts_ptbr=True isolation_cross_account=True restore_user_session_and_fts=True imap_tls_login_select=True managesieve_tls_auth_list=True; bulk_created=10000 bulk_elapsed_ms=57604 fts_elapsed_ms=49; credenciais removidas do ambiente e fixture descartada.`

`EVIDENCE: docker compose -f docker/mail-own/compose.yml -f docker/mail-own/compose.collector.yml --profile collector build mail-web; ... up -d --force-recreate --wait mail-web -> runtime standalone saudável, 55 migrações sem pendências, Prisma Client gerado na árvore final e EmailQueueService criou filas SMTP próprias sem SesSetting; worker→MTA completo ainda não foi aceito.`

`EVIDENCE: pnpm --filter web exec vitest run src/server/mail/owned-smtp.data-failure.integration.test.ts -> 1/1; fixture TCP local aceitou EHLO/MAIL/RCPT, respondeu 354 e encerrou a conexão durante DATA; sendOwnedSmtpEmail rejeitou sem deixar sucesso falso.`

`EVIDENCE: pnpm test:web:integration:full -> 14 arquivos passed / 1 skipped esperado, 35 testes passed / 1 skipped esperado; inclui a prova de falha durante DATA e concluiu teardown dos containers de teste.`

`EVIDENCE: docker compose -p mail-own -f docker/mail-own/compose.yml up -d --wait; ... ps; ... down -v --remove-orphans -> cinco serviços mail-own saudáveis; rede mail internal=true e mta-egress roteada exclusiva do Postfix; teardown da fixture concluído. Egress nftables/OCI ainda permanece PARTIAL.`

`EVIDENCE: docker run --rm -v "<repo>:/repo:ro" zricethezav/gitleaks:v8.24.2 detect --source /repo --config /repo/.gitleaks.toml --redact --no-banner -> 699 commits scanned, 8.22 MB, no leaks found, exit 0.`

`EVIDENCE: powershell -NoProfile -ExecutionPolicy Bypass -File docker/mail-own/probe-resource-budget.ps1 -Samples 3 -SampleSeconds 1 -BudgetGiB 12 -> max_total_rss=0.296GiB, within_budget=True, volumes medidos e exit 0; medição amd64 em repouso, não capacidade Oracle nem carga piloto.`

`EVIDENCE: powershell -NoProfile -ExecutionPolicy Bypass -Command "$env:DZ23_STALWART_BOOTSTRAP_PASSWORD='<efêmero>'; $env:DZ23_STALWART_USER_PASSWORD='<efêmero>'; .\docker\mail-own\probe-stalwart-provision.ps1 -SearchCount 10000" -> 10.000 mensagens sintéticas, `fts_ptbr=True`, `fts_elapsed_ms=49`, sessão HTTPS/TLS1.2/TLS1.3, quota, isolamento cross-account, IMAP/ManageSieve e restore verificados; exit 0. Medição local, sem p95 sob carga concorrente ou aceite Oracle.`

`EVIDENCE: fixture Stalwart v1.2.4 + x:NetworkListener/set LMTP + x:MtaStageAuth/set + restart -> listener/AUTH aceitos pelo JMAP, mas a porta 24 não entregou greeting LMTP; Postfix→Stalwart/LMTP não foi aceito e a decisão T-A permanece provisória.`

`EVIDENCE: probe opcional em fixture limpa com multi-call JMAP corrigido e domínio/conta provisionados antes do diálogo -> uma execução alcançou greeting/LHLO/MAIL mas rejeitou RCPT antes do domínio da fixture; após mover o diálogo para depois da conta, nova execução não entregou greeting dentro do timeout após restart. Resultado não determinístico; LMTP permanece não aceito e o ensaio foi removido.`

`EVIDENCE: pnpm audit --prod -> 1 vulnerabilidade high em zod <4.6.6 via @hono/zod-openapi@0.10.1; tentativa controlada de @hono/zod-openapi@1.6.4 + zod@4.6.7 eliminou o audit, mas falhou typecheck em Hono OpenAPI, react-hook-form e schemas existentes; versões foram revertidas, pnpm --filter web typecheck e lint retornaram exit 0, worktree limpo.`

`EVIDENCE: pnpm view @hono/zod-openapi@0.11.0/@0.12.0/@0.13.0/@0.14.0/@0.15.0 peerDependencies dependencies; pnpm view @hono/zod-openapi@1.0.0/@1.1.0/@1.2.0/@1.3.0/@1.6.4 peerDependencies dependencies -> versões 0.11–0.15 exigem zod 3.* e versões 1.0–1.6 exigem zod ^4.0.0; não foi encontrada versão intermediária que resolva o advisory sem migração de contrato.`

`EVIDENCE: docker/mail-own/probe-stalwart-provision.ps1 com JMAP POST via stdin (--data-binary @-) + docker volume rm -f; powershell ... -SearchCount 10000 -> bulk_created=10000, bulk_elapsed_ms=44022, fts_elapsed_ms=41, session_https=True, tls12=True, tls13=True, quota_enforced=True, fts_ptbr=True, isolation_cross_account=True, restore_user_session_and_fts=True, imap_tls_login_select=True, managesieve_tls_auth_list=True; fixture descartada.`

`EVIDENCE: tentativa isolada apps/web/package.json @hono/zod-openapi@1.6.4 + zod@4.6.7 e packages/ui zod@4.6.7; pnpm install --frozen-lockfile; pnpm --filter web typecheck -> exit 2 com erros em React Hook Form/resolver, required_error removido, Hono OpenAPI/TypedResponse e Record<string, unknown>; versões revertidas, reinstall frozen e typecheck atual exit 0, worktree limpo.`

`EVIDENCE: apps/web/src/server/service/alias-service.ts + alias-service.delivery.unit.test.ts + pnpm --filter web exec vitest run -c vitest.config.ts src/server/service/alias-service.delivery.unit.test.ts src/server/service/alias-service.unit.test.ts -> 2 arquivos / 3 testes aprovados; em produção o token de destino é enviado pelo adaptador SMTP próprio, não retorna na resposta, e a ausência de FROM_EMAIL falha fechada. FWD-005 continua PARTIAL até a entrega SMTP real e o fluxo de revalidação/revogação serem exercitados em fixture integrada.`

`EVIDENCE: apps/web/src/server/mail/owned-smtp.data-failure.integration.test.ts + pnpm --filter web exec vitest run -c vitest.config.ts src/server/mail/owned-smtp.data-failure.integration.test.ts -> 1 arquivo / 2 testes aprovados; fixture TCP aceitou o MIME real, confirmou Message-ID/List-Unsubscribe, preservou header seguro e rejeitou valor com CR/LF. Isso prova o boundary SMTP local, não entrega MX pública.`

`EVIDENCE: alias-service.delivery.smtp.integration.test.ts + alias-service.lifecycle.unit.test.ts + pnpm --filter web exec vitest run -c vitest.config.ts ... -> 2 arquivos / 4 testes aprovados; criação do destino mocka somente o banco, atravessa o SMTP TCP real e entrega o token MIME; verificação expirada/única, rotação de pendente, rejeição de verificado e revogação tenant-scoped também passam. FWD-005 ainda não tem prova com Prisma+MTA compartilhados nem submissão pública.`

`EVIDENCE: alias-service.ts + alias-service.lifecycle.unit.test.ts + aliases.trpc.test.ts -> consumo do token usa updateMany condicionado por hash/expiração/tenant/verifiedAt, rejeitando a segunda confirmação concorrente; MAX_DESTINATIONS_PER_ALIAS=10 é aplicado no serviço e no contrato tRPC; 3 arquivos / 9 testes focados, typecheck e lint exit 0. A entrega por MX público e a revalidação periódica pós-verificação continuam fora desta prova.`

`EVIDENCE: apps/web/src/server/api/routers/aliases.ts + aliases.trpc.test.ts -> 3 testes tRPC aprovados; admin recebe o teamId autenticado, MEMBER é rejeitado antes do serviço e ausência de FROM_EMAIL é traduzida para PRECONDITION_FAILED em vez de INTERNAL_SERVER_ERROR.`

`EVIDENCE: apps/web/src/app/(dashboard)/aliases/page.tsx + pnpm --filter web typecheck; pnpm --filter web lint -> erros de criação/verificação/alias agora são tratados com mensagem sanitizada e aria-live; token só aparece quando o backend o fornece em modo de teste. E2E visual/teclado/mobile da tela continua pendente.`

`EVIDENCE: alinhamento controlado com upstream/main -> cinco commits upstream integrados sem remover inbound/forwarding/mailbox/outbox/Stalwart/migrations; conflito email-queue preservou SMTP próprio e conflito smtp-server adotou relay sanitizado. Checks: smtp-server 23/23, web privacy/queue 31/31, typecheck e lint PASS. Isso é sincronização de base, não aceite de produção.`

`EVIDENCE: apps/web/src/server/service/email-queue-service.ts + apps/web/src/env.js + email-queue-service.unit.test.ts -> em NODE_ENV=production e DZ23_MAIL_TRANSPORT=ses o job é recusado, o MailOutbox é marcado FAILED e nenhum envio é tentado; a validação de ambiente também exige smtp em produção. Teste focado: 1 arquivo / 16 testes aprovados.`

`EVIDENCE: pnpm test:web -> 87 arquivos / 725 testes aprovados; pnpm --filter web typecheck -> exit 0; pnpm --filter web lint -> exit 0. A suíte local está verde, mas F0/F1 continuam PARTIAL e F2-F4 seguem não aceitos.`

`EVIDENCE: SKIP_ENV_VALIDATION=true NODE_ENV=production DZ23_MAIL_TRANSPORT=smtp pnpm build:web -> compilação Next.js concluída, 4 tarefas Turbo bem-sucedidas e todas as rotas geradas; o encerramento ficou preso na gravação do cache Turbo e foi interrompido. O ambiente não tinha REDIS_URL real, portanto não é aceite de runtime.`

`EVIDENCE: pnpm test:web:integration:full -> Postgres/Valkey descartáveis, 61 migrations aplicadas, 15 arquivos / 37 testes aprovados e 1 skip esperado; cobriu outbox/SMTP próprio, importação transacional de aliases, retry autenticado de draft e reconciliação do store. FWD-005 e BOX-001/002/006 continuam PARTIAL por falta de MX→banco→worker, IMAP autorizado e E2E visual.`

`EVIDENCE: pnpm --filter @dz23/inbound test; pnpm --filter @dz23/inbound build -> 4 arquivos / 21 testes aprovados e TypeScript exit 0; o pacote inbound permanece um boundary experimental alimentado por JSON estático, sem conexão ao banco de aliases ou worker de entrega comercial.`

`EVIDENCE: inbound-route-snapshot.ts + inbound-route-snapshot.integration.test.ts + pnpm test:web:integration:full -> consulta Prisma real em 2 tenants, 61 migrations, 16 arquivos / 38 testes aprovados e 1 skip esperado; somente aliases ativos e destinos verificados entram no snapshot, destino pendente/alias desativado são excluídos. Isso fecha a fonte canônica do snapshot, não a sincronização HTTP nem a entrega MX.`

`EVIDENCE: pnpm --filter web lint -> exit 0 após a implementação do snapshot tenant-scoped.`

`EVIDENCE: apps/web/src/app/api/internal/inbound/routes/route.ts + route.unit.test.ts + inbound-route-snapshot.ts + apps/inbound/src/route-snapshot.ts -> endpoint privado exige bearer token, envelope HMAC-SHA256 com versão/idade limitada é verificado pelo daemon e atualização atômica mantém o último snapshot válido; web unitário 2 arquivos / 6 testes, inbound 5 arquivos / 23 testes, typecheck/build/lint exit 0. A sincronização de rotas está aceita localmente; entrega aos destinos, MX público e worker comercial continuam não aceitos.`

`EVIDENCE: apps/web/prisma/migrations/20261213180000_dz23_forwarding_deliveries + forwarding-delivery.ts + inbound/deliver/route.ts + apps/inbound/src/index.ts -> worker inbound chama endpoint privado, destino é revalidado por teamId/verifiedAt, efeito tem estado durável PENDING/PROCESSING/FAILED/COMPLETED, retry e idempotência por messageId+destinationId; 62 migrations aplicadas, teste Prisma real 2/2, web focused 3 arquivos / 8 testes, inbound 5 arquivos / 24 testes, typecheck/build/lint exit 0. A prova usa MTA fixture/local boundary; MX público, PTR/TCP25 e entregabilidade continuam não aceitos.`

`EVIDENCE: forwarding-delivery.ts + inbound/reconcile/route.ts + apps/inbound/src/server.ts + forwarding-delivery.integration.test.ts -> availableAt/backoff 5 s–15 min, lease expirado liberado, tentativa 8 marcada EXHAUSTED e reconciliação bearer-protected chamada pelo ciclo de manutenção do daemon; 62 migrations e 3/3 testes Prisma reais aprovados. O raw continua no spool e MX público permanece não aceito.`

`EVIDENCE: apps/marketing/src/app/layout.tsx, page.tsx, privacy/page.tsx, terms/page.tsx, update/september-outage/page.mdx e componentes públicos -> referências visíveis ao upstream removidas, módulos DZ23 Send/Forward/Mailbox apresentados, GitHub apontado para DZ23-LTDA/dz23send e conteúdo legado de sponsors/depoimentos eliminado; rg residual limitado a imports técnicos @usesend/ui.`

`EVIDENCE: pnpm --filter marketing lint; SKIP_ENV_VALIDATION=true NEXT_PUBLIC_APP_URL=http://localhost:3000 NEXT_PUBLIC_SITE_URL=http://localhost:3001 pnpm --filter marketing build; git diff --check -> lint exit 0, build Next.js/export concluído com 5 rotas estáticas e diff sem whitespace error.`

`EVIDENCE: apps/marketing/src/app/legal/source/page.tsx + apps/marketing/src/components/SiteFooter.tsx -> rota pública /legal/source identifica o repositório, referência codex/dz23send-v5-f0, licença principal, matriz SPDX, documentação e scripts; o rodapé expõe o link Source. Oferta de fonte correspondente foi implementada, mas C10/F0-S7 continua PARTIAL até inventário SPDX completo, notices e decisão do dono.`

`EVIDENCE: pnpm --filter marketing lint; SKIP_ENV_VALIDATION=true NEXT_PUBLIC_APP_URL=http://localhost:3000 NEXT_PUBLIC_SITE_URL=http://localhost:3001 pnpm --filter marketing build -> lint exit 0, build exportou 8 rotas estáticas incluindo /legal/source.`

`EVIDENCE: inspeção CUA em http://localhost:3001/legal/source com viewports 1440x900 e 375x812; Playwright evaluate -> clientWidth=360, scrollWidth=360, console sem error/warn; hierarquia, card de referência e reflow mobile observados.`

`EVIDENCE: docker run --rm -v "<repo>:/repo:ro" zricethezav/gitleaks:v8.24.2 detect --source /repo --config /repo/.gitleaks.toml --redact --no-banner -> 760 commits, ~8.42 MB, no leaks found; exit 0.`

`EVIDENCE: git push dz23 HEAD:refs/heads/codex/dz23send-v5-f0; git ls-remote dz23 refs/heads/codex/dz23send-v5-f0 -> commit ba8ef0c85cc3a460129b32c24d9515449f1cc4e3 publicado na branch autorizada; working tree limpo.`

`EVIDENCE: Test-Path dos módulos documentados + rg -n "smtp-options|mail-outbox|postfix-reconciler|stalwart-jmap|forwarding-delivery|suppression-service|module-entitlements" apps/web apps/smtp-server apps/inbound; git diff --check -> todos os caminhos da matriz de autoridade existem, referências de importação foram localizadas e diff sem erro; isso reconcilia documentação, não aceita ensaio externo.`

`EVIDENCE: git push dz23 HEAD:refs/heads/codex/dz23send-v5-f0; git ls-remote dz23 refs/heads/codex/dz23send-v5-f0 -> aa71feadb0e30ea6b66612cd2513396977b6aa53 publicado; working tree limpo.`

`EVIDENCE: apps/web/src/server/mail/mail-outbox.ts + mail-outbox.unit.test.ts + email-queue-service.unit.test.ts -> stageMailOutbox passou a usar transação Postgres, preserva COMPLETED e usa update condicional status != COMPLETED para corrida de replay; regressão unitária cobre replay terminal.`

`EVIDENCE: pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/mail/mail-outbox.unit.test.ts src/server/service/email-queue-service.unit.test.ts; pnpm --filter web typecheck; pnpm --filter web lint; git diff --check -> 2 arquivos / 20 testes aprovados, typecheck/lint exit 0 e diff sem erro.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait + 63 migrations + RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/mail-outbox.integration.test.ts src/server/mail/mail-outbox-chaos.integration.test.ts + teardown -v -> 2 arquivos / 3 testes aprovados; perda do Valkey, lease stale, concorrência de recovery e unicidade da linha durável passaram.`

`EVIDENCE: git push dz23 HEAD:refs/heads/codex/dz23send-v5-f0; git ls-remote dz23 refs/heads/codex/dz23send-v5-f0 -> commit de código b06991f publicado na branch autorizada antes deste checkpoint.`

`EVIDENCE: docker run --rm -v "<repo>:/repo:ro" zricethezav/gitleaks:v8.24.2 detect --source /repo --config /repo/.gitleaks.toml --redact --no-banner -> 765 commits, ~8.43 MB, no leaks found; exit 0.`

`EVIDENCE: apps/web/src/server/mailer.ts + owned-smtp.ts + mailer cloud/feedback/self-hosted tests -> system mail cloud e feedback reply usam o SMTP operado pela DZ23, sem cliente usesend-js/API; 3 arquivos / 9 testes aprovados, typecheck e lint exit 0.`

`EVIDENCE: docker/prod/compose.yml + docker compose -f docker/prod/compose.yml config --quiet com variáveis de fixture -> compose aceita configuração somente quando SMTP_HOST é informado explicitamente; não há fallback para smtp.usesend.com.`

`EVIDENCE: docker/mail-own/probe-egress-policy.ps1 -> mta_to_mx_25_allowed=True, web_to_mx_25_blocked=True, web_to_external_blocked=True, mta_network_internal=True, mta_egress_internal=False, web_network_internal=True; prova local de redes Docker, nftables/OCI/pcap e SDK legado continuam pendentes.`

`EVIDENCE: apps/web/src/app/login/login-page.tsx, unsubscribe/page.tsx, AppSideBar.tsx, SendingStatusBanner.tsx e team-email.ts -> branding operacional e suporte visível migrados para DZ23; referências técnicas @usesend/ui e compatibilidade SES/legacy continuam inventariadas, portanto C01/C10 não foram promovidos.`

`EVIDENCE: apps/web/src/server/api/routers/admin.ts + contact-service.ts -> aprovação de waitlist deixou de instanciar UseSend/usesend-js para adicionar contatos e passou a usar ContactBook local; strings do fluxo foram alinhadas para DZ23.`

`EVIDENCE: apps/web/package.json + apps/web/src/env.js + apps/web/vitest.config.ts + turbo.json + pnpm-lock.yaml -> dependência do SDK e variáveis USESEND_API_KEY/UNSEND_API_KEY removidas do app web; referências restantes ficam limitadas a compatibilidade de webhook/docs/SDK público.`

`EVIDENCE: pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/api/routers/admin-waitlist.trpc.test.ts src/server/mailer-cloud.unit.test.ts src/server/mailer-feedback-reply.unit.test.ts; pnpm --filter web typecheck; pnpm --filter web lint -> 2 arquivos / 7 testes aprovados, typecheck/lint exit 0.`

`EVIDENCE: templates Otp/Invite/DomainVerification/Header/Footer e serviços domain/team/guard/sending-rules/new-sender-ramp/campaign -> textos de e-mail e suporte operacional herdados foram alinhados para DZ23; dkimSelector/headers e compatibilidade técnica não foram alterados nesta limpeza.`

`EVIDENCE: apps/web/src/app/(dashboard)/campaigns/[campaignId]/page.tsx -> última mensagem visível de suporte não usa mais endereço upstream; permanece somente o contrato técnico legado dos headers X-UseSend-* no webhook.`

`EVIDENCE: apps/web/src/server/mail/owned-dkim-authority.ts + owned-dkim-authority.unit.test.ts -> fixture local gera RSA-2048, produz TXT DKIM público, cria caminho tenant-scoped para mapa Rspamd, impede seletor ativo duplicado, preserva isolamento entre tenants e rejeita domínio/selector/tenant/chave fracos; 1 arquivo / 5 testes, typecheck e lint exit 0. Não é integração de produção nem persistência/secret store.`

`EVIDENCE: prisma/schema.prisma + migration 20261213193000_dz23_dkim_keys + DATABASE_URL=<fixture> pnpm --filter web exec prisma validate; docker compose -f docker/testing/compose.yml up -d --wait; pnpm --filter web test:integration:prepare:local; teardown -> schema válido e 64 migrations aplicadas, incluindo DkimKey, em Postgres descartável; nenhuma migration de produção foi executada.`

`EVIDENCE: apps/web/src/server/mail/dkim-key-crypto.ts + dkim-key-crypto.unit.test.ts -> AES-256-GCM com IV/tag novos, round-trip, tamper rejection, material inválido e master key fraco rejeitados; 2 arquivos DKIM / 8 testes aprovados. Secret store real e integração Rspamd continuam pendentes.`

`EVIDENCE: pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/email-templates src/server/service/sending-rules-service.unit.test.ts src/server/service/new-sender-ramp.unit.test.ts src/server/service/domain-service.unit.test.ts; pnpm --filter web typecheck; pnpm --filter web lint -> 3 arquivos / 52 testes aprovados, typecheck/lint exit 0.`

`EVIDENCE: apps/web/src/server/mail/rspamd-dkim-sync.ts + rspamd-dkim-sync.unit.test.ts -> fixture local reconcilia somente chaves ACTIVE em mapa determinístico, grava chave/mapa por arquivo temporário e rename, mantém material privado fora do mapa e rejeita componentes de caminho inseguros; 3 arquivos / 11 testes DKIM aprovados, typecheck/lint exit 0. Em Windows a checagem de modo POSIX 0600 é omitida por limitação do filesystem; não é reload real do Rspamd, assinatura SMTP ou integração de produção.`

`EVIDENCE: apps/web/src/server/mail/rspamd-dkim-materializer.ts + rspamd-dkim-materializer.unit.test.ts -> registro DkimKey cifrado é materializado somente quando ACTIVE, plaintext não é retornado em ciphertext/mapa, erro de decrypt ocorre antes da reconciliação e preserva mapa anterior; 4 arquivos / 14 testes DKIM aprovados, typecheck/lint exit 0. Secret store, reload real e produção continuam fora desta fatia.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait; pnpm --filter web test:integration:prepare:local; pnpm --filter web test:integration -> Postgres descartável aplicou 64 migrations incluindo DkimKey; suite de integração executou 20 arquivos, 43 testes aprovados e 1 skip; teste rspamd-dkim-materializer.integration carregou DkimKey/Domain via Prisma, materializou nova chave antes de aposentar a antiga e confirmou mapa final somente com a nova.`

`EVIDENCE: docker compose -p dz23-dkim-smoke -f docker/mail-own/compose.yml -f docker/mail-own/compose.dkim-smoke.yml up -d --wait + mapa efêmero selector_map/path_map com $selector + SMTP local -> Rspamd registrou DKIM_SIGNED{integration.example.test:s=dz23-smoke}, o spool recebeu DKIM-Signature e não continha BEGIN PRIVATE KEY; contrato base mantém sign_inbound=false, overlay habilita inbound somente no smoke; não é prova de DNS/entrega externa/produção.`

`EVIDENCE: rspamd-dkim-runtime.ts + rspamd-dkim-runtime.unit.test.ts + docker compose -f docker/testing/compose.yml up -d --wait + 64 migrations + RUN_INTEGRATION=true vitest rspamd-dkim-materializer.integration.test.ts -> boundary consulta DkimKey com where teamId, inclui apenas Domain.name, materializa sem retornar ciphertext/plaintext e isolou dois tenants; 2 testes de integração aprovados, 2 testes unitários aprovados, typecheck/lint exit 0.`

`EVIDENCE: rspamd-dkim-reloader.ts + rspamd-dkim-reloader.unit.test.ts -> executor só retorna reloaded=true após reload e healthcheck verdadeiros; reload recusado ou healthcheck falso falha fechado e não chama/aceita sucesso; 3 testes de boundary aprovados. Implementação concreta de Docker/systemd/Vault permanece fora do escopo até ADR-004 ser aprovado.`

`EVIDENCE: migration 20261213200000_dz23_mail_outbox_submission_boundary + mail-outbox.ts + email-queue-service.ts -> MailOutbox persiste submissionStartedAt antes do SMTP; claim de recuperação reprocessa PENDING/ENQUEUED e DISPATCHING/PROCESSING sem marcador, mas exclui PROCESSING com submissão SMTP iniciada para evitar duplicação em replay ambíguo; migration aplicada em Postgres descartável (65 migrations), unidade 21/21 e integração mail-outbox/chaos 4/4, typecheck/lint exit 0. F0-S5 continua PARTIAL: reconciliação real via log do MTA e perda/morte em ambiente Oracle ainda não foram homologadas.`

`EVIDENCE: postfix-reconciler.ts + mail-outbox.ts + postfix-reconciler.unit.test.ts + RUN_INTEGRATION=true vitest postfix-reconciler.integration.test.ts mail-outbox.integration.test.ts mail-outbox-chaos.integration.test.ts -> Message-ID do Postfix preserva transportMessageId; reconcilePostfixAttempt só finaliza o outbox ambíguo quando todos os destinatários da tentativa estão ACCEPTED, enquanto DEFERRED/BOUNCED/incompleto permanece não resolvido; 2 arquivos unitários / 10 testes e 3 arquivos de integração / 6 testes aprovados. A prova ainda é fixture local, não Oracle/MTA público.`

`EVIDENCE: postfix-log-cursor.ts + postfix-log-file-consumer.ts + postfix-reconciler.integration.test.ts -> o collector deriva tentativas afetadas pelos queue-IDs persistidos, chama a resolução idempotente e retorna resolved/ambiguous antes de avançar o cursor; Postgres descartável confirmou chunk com dois destinatários sent, resolved=1, outbox COMPLETED e Email SENT; 1 arquivo de integração / 3 testes aprovados, typecheck/lint exit 0. Job operacional ainda depende de arquivo Postfix real e ambiente Oracle.`

`EVIDENCE: postfix-reconciler.integration.test.ts -> após o primeiro chunk resolvido, o mesmo source/startOffset reaplicado após simulação de reinício retorna advanced=false no cursor já avançado e mantém uma única linha COMPLETED; chunk com um destinatário DEFERRED retorna advanced=true, resolved=0, ambiguous=1 e mantém o outbox PROCESSING; 1 arquivo / 5 testes de integração aprovados. Alertas reais e coleta Oracle continuam fora da fixture.`

`EVIDENCE: docker compose -p dz23-collector -f docker/mail-own/compose.yml -f docker/mail-own/compose.collector.yml --profile collector config --quiet; ... up -d --build --wait; probe-forwarding-e2e.ps1 -HostName 127.0.0.1 -Port 11025; restart mail-web -> stack local collector-db/inbound/postfix/rspamd/stalwart/mail-web saudável, Postfix aceitou probe com queue ID 03BE545B4BB, 65 migrations aplicadas/no pending após restart, cursor fixture-postfix persistiu e avançou de 2909 para 3297; logs pós-restart reportaram advanced=true uma vez e depois advanced=false/no-complete-records. Fixture descartável local; não é Oracle, DNS, TCP25, entrega externa, alerting ou produção.`

`EVIDENCE: postfix-reconciliation-telemetry.ts + postfix-reconciliation-telemetry.unit.test.ts + postfix-log-reconciliation-job.ts -> evento estruturado não contém conteúdo de mensagem e classifica advanced/ambiguous/idle, com resolvedCount, ambiguousCount, expectedOffset e durationMs; eventos ambíguos usam warn e falhas usam error; 2 arquivos / 5 testes focados, typecheck e lint exit 0. Ainda falta um exporter/alert rule operando na infraestrutura Oracle.`

`EVIDENCE: pnpm test:web:integration:full -> Postgres e Redis descartáveis subiram saudáveis, 65 migrations sem pendências, 19 arquivos / 48 testes aprovados / 1 skip esperado; fluxo SMTP DZ23, forwarding, idempotência, mailbox e reconciliação executaram, e o teardown removeu containers e rede. Não substitui E2E visual completo, Oracle ou entrega externa.`

`EVIDENCE: start-mailbox-e2e.ps1 + browser real Playwright em http://127.0.0.1:3001/mailbox com DZ23_MAILBOX_STORE=stalwart -> tenant sintético autenticado criou mailbox via POST 200, label via POST 200 e draft via POST 200; Rascunho E2E DZ23 reapareceu na pasta Rascunhos; screenshots nomeados desktop 1280x720, tablet 768x1024 e mobile 390x844 registraram horizontalOverflow=false; Tab encontrou foco visível; /docs exibiu Documentação DZ23 e console final teve 0 erros. Fixture Postgres/Redis/Stalwart descartada após o ensaio; emulação não é hardware físico nem homologação Oracle.`

`EVIDENCE: mailbox-e2e-seed.mjs + start-mailbox-e2e.ps1 + apps/web/src/app/(dashboard)/docs/page.tsx -> seed concede explicitamente os três módulos somente ao tenant sintético, runner grava log temporário e só anuncia web_pid após /login responder; a página local /docs removeu o prefetch 404 do link de documentação. typecheck/lint exit 0 e pnpm --filter web build exit 0; warnings de jsx-email/url.parse e ENOTFOUND undefined durante geração estática permanecem inventariados, sem falha de build.`

`EVIDENCE: start-mailbox-e2e.ps1 + Playwright real + stalwart-e2e-inject.mjs + stalwart-e2e-verify.mjs + stalwart-e2e-imap.mjs -> com runtime Stalwart restaurado em 18445, a UI criou e2e@probe.example.test com storeAccountId/credencial cifrada; a mensagem injetada apareceu na INBOX, favorito foi persistido local/remotamente, resposta via UI terminou com status "Resposta enviada" e registro SENT/storeEmailId; verificação remota encontrou a mensagem com $flagged e IMAP TLS localizou o assunto. Fixture descartável; label/attachment e entrega externa não foram incluídos nesta execução.`

`EVIDENCE: start-mailbox-e2e.ps1 + log web -> a primeira tentativa contra 18444 foi recusada com ECONNREFUSED porque 18444 é o runtime intermediário e o provisionador deixa o container restaurado em 18445; o runner foi reconciliado para anunciar/conectar 18445, sem alterar o produto.`

`EVIDENCE: docker compose -p dz23-forwarding -f docker/mail-own/compose.yml -f docker/mail-own/compose.forwarding.yml up -d --build --wait + seed-forwarding-fixture.mjs + probe-forwarding-e2e.ps1 + Postfix/inbound/sink logs + Prisma -> após corrigir somente o token de fixture para o mínimo de 32 caracteres, SMTP próprio aceitou queue-ID 215744A1BB6, inbound aceitou inbox@example.test, forwarding-sink recebeu a mensagem e ForwardingDelivery ficou COMPLETED com attempts=1; fixture destruída com down -v. Aceite local do boundary Postfix→inbound→alias→SMTP, não prova MX/DNS/TCP25 público.`

`EVIDENCE: pnpm --filter @dz23/mcp-server test; pnpm --filter @dz23/mcp-server build; pnpm --filter @dz23/mcp-server exec tsc --noEmit -> 3 arquivos / 9 testes, build ESM e typecheck concluídos; MCP v1 expõe somente ferramentas read-only via HTTP /mcp, sem acesso direto ao banco.`

`EVIDENCE: pnpm --filter @dz23/mcp-server test -> 4 arquivos / 10 testes; cliente oficial StreamableHTTP conectou a fixture API local com dois tenants, cada tenant viu somente seu domínio e chaves revogada/sem escopo retornaram resultado MCP com isError=true; não é ainda homologação da API web com Postgres.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait; pnpm --filter web test:integration:prepare; RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/public-api/mcp.integration.test.ts; teardown -> 65 migrations, 1/1 teste passou contra public API Hono real em HTTP, dois tenants/chaves persistidos ficaram isolados e chave revogada retornou erro MCP; fixture descartada.`

`EVIDENCE: migration 20261213210000_add_mcp_read_permission + docker compose -f docker/testing/compose.yml up -d --wait + RUN_INTEGRATION=true vitest mcp.integration.test.ts -> 66 migrations, chave ApiPermission.MCP_READ consultou via MCP e tentativa POST /api/v1/emails com a mesma chave retornou 403; teardown down -v executado.`

`EVIDENCE: apps/web/src/app/(dashboard)/dev-settings/api-keys/add-api-key.tsx + api-list.tsx + pnpm --filter web typecheck + eslint direcionado + SKIP_ENV_VALIDATION=true NODE_ENV=production REDIS_URL=redis://127.0.0.1:6379 NEXTAUTH_URL=http://localhost:3000 pnpm turbo build --filter=web -> painel permite criar MCP_READ com rótulo somente leitura, lista a permissão sem expor o segredo; typecheck/lint e build 3/3 concluídos, avisos upstream permanecem.`

`EVIDENCE: api-key-security.trpc.test.ts + pnpm --filter web exec vitest run -c vitest.trpc.config.ts ... -> 3/3 testes; somente ADMIN cria/gerencia API keys, ADMIN pode criar MCP_READ e deleteApiKey recebe teamId para defesa em profundidade.`

`EVIDENCE: apps/web/src/app/(dashboard)/mailbox/page.tsx + pnpm --filter web typecheck + SKIP_ENV_VALIDATION=true NODE_ENV=production REDIS_URL=redis://127.0.0.1:6379 NEXTAUTH_URL=http://localhost:3000 pnpm turbo build --filter=web -> compositor passou a aceitar destinatários, ações de leitura/arquivo/spam/restauração, status de erro e foco por teclado; typecheck exit 0 e build 3/3 tarefas concluídas. Auditoria axe/leitor de tela e E2E completo de cada ação ainda não foram aceitos.`

`EVIDENCE: docker compose -f docker/prod/compose.yml config --quiet com variáveis descartáveis -> serviço de produção fixa DZ23_MAIL_TRANSPORT=smtp e exige FROM_EMAIL/SMTP_HOST; testes own-smtp + email-queue-service 2 arquivos / 19 testes, typecheck e lint exit 0. Homologação de egress OCI/nftables e MTA público continua pendente.`

`EVIDENCE: git rev-parse HEAD:<arquivo> versus git rev-parse upstream/main:<arquivo> para os 7 arquivos dos fixes #549/#550; git merge-base --is-ancestor 5c04786 HEAD -> 7/7 hashes de segurança iguais ao upstream e #551 ancestral; nenhum cherry-pick redundante aplicado. F0-S0 continua NOT_TESTED até revisão independente do baseline completo.`

`EVIDENCE: apps/smtp-server/src/server.ts + smtp-options.ts + submission.integration.test.ts + pnpm --filter smtp-server test/build -> o listener 25 usa disabledCommands=[AUTH] e não anuncia/aceita AUTH; 587/2587/465 usam AUTH somente após TLS; 5 arquivos / 26 testes e build tsup aprovados. Porta pública, certificados e rate limit de produção continuam pendentes.`

`EVIDENCE: docs/dz23/C04-POLICY-CONVERGENCE.md + rg -n "sendEmail|/api/v1/emails|LimitService.checkEmailLimit|sendOwnedSmtpEmail" -> SMTP publica na API, API e webmail chamam sendEmail e o worker único aplica LimitService antes do SMTP; 26/26 testes smtp-server aprovados. C04/F0-S3 permanece PARTIAL até transcript SMTP + request API + linhas Email/MailOutbox/MTA na mesma fixture.`

`EVIDENCE: RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/public-api/api/emails/send-email.convergence.integration.test.ts -> Postgres/Valkey reais, rota pública e chamada de caixa criaram duas linhas Email e duas MailOutbox pela mesma fronteira sendEmail; 1/1 aprovado. O transcript SMTP e as linhas MTA ainda não estão na mesma fixture; C04/F0-S3 permanece PARTIAL.`

`EVIDENCE: RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/public-api/api/emails/c04-end-to-end.integration.test.ts -> sessão SMTP sintética publicou na API Hono real, worker próprio entregou ao MTA local, Email/MailOutbox chegaram a COMPLETED e DeliveryRecipient foi reconciliado com queue-ID/status ACCEPTED; 1/1 aprovado. A sessão não substitui TLS/porta do listener de produção e a corrida de quota atômica segue pendente; C04/F0-S3 permanece PARTIAL.`

`EVIDENCE: RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/service/limit-service.integration.test.ts -> Valkey real admitiu exatamente 3 de 10 claims concorrentes com limite 3, retry do mesmo ID foi idempotente e overflow foi recusado; 1/1 aprovado. A quota atômica local está provada; TLS/porta do listener de produção e homologação Oracle continuam pendentes; C04/F0-S3 permanece PARTIAL.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait; pnpm --filter web test:integration:prepare; RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/service/alias-service.forwarding-verification.integration.test.ts; teardown -> SMTP fixture próprio recebeu a mensagem de verificação com destino normalizado, o token MIME foi normalizado para a asserção, Postgres persistiu verifiedAt e hash/expiração foram consumidos; segunda verificação foi rejeitada; 1/1 aprovado. Prova local do boundary de verificação; DNS/MX público, entrega externa e homologação de produção continuam pendentes.`

`EVIDENCE: git merge refs/remotes/dz23/main + pnpm --filter web typecheck + eslint direcionado + pnpm --filter web test:unit + pnpm --filter smtp-server test/build + pnpm --filter @dz23/mcp-server test/build/tsc -> upstream main (#549/#550/#551) reconciliado no commit 60483bd; PR deixou de estar conflitante (mergeable=true), web 82 arquivos/649 testes, smtp-server 26/26, MCP 10/10 com build/typecheck, manifesto 5/5 e diff limpo. CI GitHub no SHA 60483bd ainda retorna workflow_runs=[]; produção/Oracle e merge da PR continuam não verificados.`

`EVIDENCE: pnpm --filter smtp-server test -> submission.integration.test.ts abriu listeners SMTP reais em fixture; STARTTLS recusou AUTH antes do TLS e aceitou após rehandshake, TLS implícito aceitou AUTH e listener MX sem allowAuth não anunciou nem aceitou AUTH; suite total 5 arquivos / 26 testes aprovados. SEND-002/F1 fica PARTIAL: faltam canários swaks nas portas produtivas 25/587/465 e a comparação completa com a política da API.`

`EVIDENCE: .github/workflows/test-web.yml + push do commit 2025ab9a5f891ec38307f3daf510baf28361e046 + GitHub API GET /repos/DZ23-LTDA/dz23send/commits/<sha>/status e workflow-runs -> workflow ampliado para apps/web, smtp-server, inbound, mcp-server, docs, scripts e docker, com workflow_dispatch; GitHub retornou state=pending, total_count=0 e workflow_runs=[]; CI remoto permanece NOT_VERIFIED por ausência de execução, não há conclusão verde a declarar.`

`EVIDENCE: pnpm --filter @dz23/inbound test; pnpm --filter @dz23/inbound build -> 5 arquivos / 24 testes inbound aprovados e tsc concluído; sessão SMTP real validou rota por tenant, RCPT desconhecido rejeitado com 550 antes de DATA, payload excedente sem persistência, destino não roteável removido e fan-out idempotente. ARC-005 fica PARTIAL: ainda falta provar no mesmo caminho uma identidade simultaneamente mailbox+alias e a entrega da caixa junto do forwarding.`

`EVIDENCE: apps/inbound/src/index.ts + apps/inbound/src/index.unit.test.ts + inbound-route-snapshot.ts + inbound-route-snapshot.integration.test.ts -> contrato agora projeta alvos forward e mailbox para o mesmo endereço; worker entrega ambos por chaves idempotentes e o listener rejeita mailbox-only com 550 quando delivery não está configurado (fail-closed). Inbound 5 arquivos / 26 testes, build/lint/typecheck aprovados; Postgres descartável com 66 migrations e snapshot integrado 2/2 confirmou alias+mailbox no mesmo tenant. ARC-005 permanece PARTIAL: endpoint de entrega mailbox/Stalwart e E2E caixa+forward ainda faltam.`

`EVIDENCE: stalwart-inbound-delivery.ts + /api/internal/inbound/mailbox + stalwart-inbound-delivery.unit.test.ts + docker/mail-own/compose.forwarding.yml -> endpoint bearer-protected valida team/mailbox, verifica identidade JMAP, localiza INBOX, faz upload message/rfc822 e Email/import; reentrega por messageId retorna ALREADY_DELIVERED, mailbox sem store e payload >25 MiB falham fechado; 2/2 testes, lint e typecheck aprovados. ARC-005 segue PARTIAL até E2E contra Stalwart real com a mesma mensagem entregue à caixa e ao forwarding.`

`EVIDENCE: pnpm --filter web test:unit; pnpm --filter @dz23/inbound test; pnpm --filter web typecheck; eslint direcionado -> web 83 arquivos / 652 testes, inbound 5 arquivos / 26 testes, typecheck e lint exit 0 após o delivery mailbox/Stalwart; warnings SNS existentes são de fixtures de segurança e não falhas.`

`EVIDENCE: docker/mail-own/probe-dual-route-e2e.ps1 -NoBuild -> stack Postgres/Valkey/Postfix/inbound/Rspamd/Stalwart/mail-web saudável; duas submissões SMTP com o mesmo Message-ID chegaram ao worker dual, o forwarding sink registrou exatamente 1 ocorrência e o INBOX Stalwart remoto exatamente 1 mensagem (mailboxAddress=inbox@example.test, inboxPresent=true, subject=DZ23 forwarding E2E); inbound 27 testes unitários e build aprovados após deduplicação por Message-ID. ARC-005 promovido a PASS na matriz local; isto é E2E descartável local, não prova DNS/MX/TCP25 público ou produção Oracle.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait; pnpm --filter web test:integration:prepare; RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/public-api/api/emails/c04-end-to-end.integration.test.ts -> revalidação C04 falhou 1/1 porque MailOutbox.lastError=connect ECONNREFUSED 127.0.0.1:25; o worker BullMQ foi inicializado pelo setup global antes da configuração dinâmica da fixture. O ensaio histórico documentado não foi reconfirmado; C04 permanece PARTIAL e nenhuma promoção foi feita.`

`EVIDENCE: docker compose -p dz23-c04-mail-own -f docker/mail-own/compose.yml -f docker/mail-own/compose.collector.yml --profile collector up -d --wait + SMTP_HOST=127.0.0.1 SMTP_PORT=11025 SMTP_PROBE_TO=inbox@example.test node apps/web/scripts/probe-own-smtp.mjs -> inbound/Postfix/Rspamd/Valkey/Stalwart/mail-web/collector-db saudáveis; SMTP próprio aceitou inbox@example.test com rejected=[] e Message-ID <e918b670-f4b6-a13b-dda9-e49045f1ef50@example.test>. O mesmo probe para root@localhost foi rejeitado por 554/550 recipient not configured, confirmando fail-closed. Containers/volumes foram removidos no finally; isto prova o boundary SMTP do canário, não a convergência API/webmail/quota de C04.`

`EVIDENCE: git ls-remote dz23 refs/heads/codex/dz23send-v5-f0 -> 4b631d9682e52bb7fd3a42a00d977ac97068a8f0; GitHub API GET /repos/DZ23-LTDA/dz23send/actions/workflows retornou total_count=0 e GET /repos/DZ23-LTDA/dz23send/commits/4b631d9682e52bb7fd3a42a00d977ac97068a8f0/status + workflow-runs retornou state=pending, total_count=0 e workflow_runs=[]; os YAMLs existem no branch publicado, mas nenhuma execução CI foi registrada, portanto CI permanece NOT_VERIFIED.`

`EVIDENCE: apps/web/src/server/mail/stalwart-jmap.integration.test.ts + pnpm --filter web exec tsc --noEmit --pretty false + pnpm --filter web exec eslint src/server/mail/stalwart-jmap.integration.test.ts --max-warnings 0 -> o ensaio JMAP agora cobre resposta com In-Reply-To na mesma thread e mensagem independente com o mesmo assunto em thread diferente; typecheck e lint exit 0. A execução runtime foi 1 skipped por DZ23_STALWART_E2E ausente; ARC-006 permanece NOT_TESTED até Stalwart real executar.`

`EVIDENCE: fixture descartável via docker/mail-own/start-mailbox-e2e.ps1 com credenciais aleatórias em memória + DZ23_STALWART_E2E=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/stalwart-jmap.integration.test.ts -> Stalwart JMAP real, 1 arquivo / 1 teste aprovado; resposta com In-Reply-To permaneceu na thread original e mensagem independente com assunto idêntico recebeu threadId distinto; containers, volumes e processo web removidos no finally. ARC-006 promovido a PARTIAL: corpus completo de References e clientes IMAP ainda pendentes.`

`EVIDENCE: fixture descartável via docker/mail-own/start-mailbox-e2e.ps1 + importEmail de MIME com In-Reply-To/References explícitos + DZ23_STALWART_E2E=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/stalwart-jmap.integration.test.ts -> Stalwart JMAP real, 1 arquivo / 1 teste aprovado; a mensagem importada preservou a cadeia References e a mesma thread, enquanto a mensagem sem referências e com assunto igual permaneceu separada. Containers, volumes e processo web removidos no finally; ARC-006 continua PARTIAL por faltar corpus amplo/clientes IMAP.`

`EVIDENCE: fixture descartável via docker/mail-own/start-mailbox-e2e.ps1 + JMAP capability urn:ietf:params:jmap:sieve + DZ23_STALWART_E2E=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/stalwart-jmap.integration.test.ts -> Stalwart JMAP real, 1 arquivo / 1 teste aprovado; script Sieve foi enviado como blob, validado, criado/ativado, consultado com isActive=true e desativado/destruído; recursos removidos no finally. ARC-007 promovido a PARTIAL: falta a compilação pelo webmail DZ23 e efeito confirmado via IMAP.`

`EVIDENCE: apps/web/src/server/mail/stalwart-sieve.ts + mailbox router + mailbox/page.tsx + pnpm --filter web exec vitest run -c vitest.default.config.ts src/server/mail/stalwart-sieve.unit.test.ts + ESLint direcionado + tsc --noEmit -> backend server-side lista/valida/ativa Sieve usando credencial cifrada da caixa, atualiza filtro pelo mesmo nome e recusa redirect/include/vacation/notify antes do upload; UI oferece editor nomeado e estado do store; 3/3 testes unitários, lint e typecheck exit 0. O tRPC integration test foi skipped sem Postgres/Valkey locais; não é evidência de E2E do endpoint.`

`EVIDENCE: compileMailboxSieveFilter + mailbox.saveSieveFilter + mailbox/page.tsx + vitest stalwart-sieve.unit.test.ts -> UI envia apenas field/operator/value/action permitidos; backend compila Sieve com escape e destinos fixos Archive/Trash/keep; 4/4 testes, ESLint e tsc exit 0. pnpm turbo build --filter=web e pnpm --filter web db:generate não chegaram ao build por EPERM no rename do Prisma query_engine-windows.dll.node; falha ambiental, não promovida como produto PASS.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait; pnpm --filter web test:integration:prepare:local; RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/api/routers/mailbox.trpc.integration.test.ts -> Postgres/Valkey descartáveis saudáveis, 66 migrations aplicadas e 2/2 testes tRPC aprovados; saveSieveFilter aceita somente mailbox do tenant autenticado e sieveScripts rejeita mailbox de outro tenant com NOT_FOUND. Stalwart foi mockado apenas no limite externo; endpoint, sessão, banco e escopo teamId foram reais. ARC-007 permanece PARTIAL por faltar efeito do filtro confirmado via IMAP e auditoria E2E visual completa.`

`EVIDENCE: fixture Stalwart v1.2.4 descartável com quota 10 + teste DZ23_STALWART_E2E=true stalwart-jmap.integration.test.ts -> 1 arquivo / 2 testes aprovados; o segundo teste chamou saveMailboxSieveFilter real (compilação server-side, credencial cifrada), criou Archive quando ausente, submeteu mensagem via EmailSubmission/JMAP e confirmou cópia correspondente em mailbox role=archive; Sieve foi desativado/destruído e conta/volumes removidos no finally. ARC-007 continua PARTIAL: falta a mesma prova iniciada pela UI/browser e leitura IMAP do destino nesta execução.`

`EVIDENCE: stalwart-sieve.ts + stalwart-sieve.unit.test.ts + fixture Stalwart v1.2.4 com quota 10 + stalwart-jmap.integration.test.ts -> destinos Sieve agora são resolvidos por role, Archive é criado quando ausente e nomes localizados do store são compilados com escape; unidade 5/5, lint/typecheck exit 0 e integração real 2/2. O efeito JMAP confirmou mensagem em Archive. ARC-007 permanece PARTIAL por ainda faltar iniciar pelo browser e confirmar o destino via IMAP no mesmo ensaio.`

`EVIDENCE: fixture descartável Stalwart v1.2.4 com quota maxEmails=11 + webmail atual em http://127.0.0.1:3004/mailbox + sessão OTP sintética local -> usuário criou o filtro "UI Archive Quota10" pela UI, recebeu status "Filtro Sieve salvo e ativado." e a tela mostrou 1 filtro no store; JMAP confirmou script ativo e mensagem entregue com mailbox role=archive; IMAP TLS em 127.0.0.1:19994, LOGIN/SELECT Archive/SEARCH pelo mesmo assunto retornou messageFound=true. O ensaio integrado independente passou 1/1; containers e processos da fixture devem ser removidos após a coleta. ARC-007 promovido a PASS.`

`EVIDENCE: apps/web/src/server/public-api/api/emails/c04-end-to-end.integration.test.ts + docker compose -f docker/testing/compose.yml up -d --wait + pnpm --filter web test:integration:prepare:local + RUN_INTEGRATION=true SMTP_HOST=127.0.0.1 SMTP_PORT=25252 SMTP_SECURE=false SMTP_IGNORE_TLS=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/public-api/api/emails/c04-end-to-end.integration.test.ts -> 1/1 aprovado; o worker enviou para MTA fixture na porta determinística 25252, MailOutbox terminou COMPLETED, transcript registrou DATA/recipients, queue-id C04Q1 e reconcilePostfixChunk atualizou DeliveryRecipient para ACCEPTED. A porta fixa foi configurada antes do bootstrap para evitar falso ECONNREFUSED em 25. C04 permanece PARTIAL: comparação negativa/positiva completa API versus SMTP versus webmail e quota comum ainda não foram aceitas.`

`EVIDENCE: mesma fixture C04 + vitest do mesmo arquivo -> 2/2 aprovados; além do envio positivo com outbox/MTA/reconciliação, o mesmo remetente `spoof@unverified.test` foi rejeitado pelo endpoint API direto e pela submissão SMTP, que devolveu erro 550/API rejected. A fixture passou a fechar MTA/submission/http em afterEach para permitir testes isolados na porta determinística. C04 permanece PARTIAL apenas por faltar o caso de quota comum e a comparação equivalente iniciada pelo webmail.`

`EVIDENCE: docs/dz23/GLOSSARY.md + verificador PowerShell dos 24 termos obrigatórios (MTA, MX, LDA, LMTP, JMAP, IMAP, Sieve, SRS, ARC, DKIM, DMARC, SPF, DSN, FBL, RBL, PTR, HELO, EAI, MTA-STS, TLS-RPT, DANE, SLO, RTO, RPO) -> terms_present=24, exit 0; glossário também registra limites de interpretação para não confundir aceitação local com entrega remota. GOV-004 promovido a PASS.`

`EVIDENCE: probe Stalwart v1.2.4 descartável com SearchCount=10 + DZ23_STALWART_E2E=true + pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/stalwart-jmap.integration.test.ts -t "provisions, stores, searches, updates, and destroys a mailbox" -> 1 teste aprovado; o corpus real criou resposta JMAP com In-Reply-To na mesma thread, importou MIME com References na mesma thread e criou mensagem independente com assunto igual em thread diferente, sem agrupar apenas por assunto. O launcher next start apresentou falha ambiental `routesManifest.dataRoutes is not iterable`, por isso o probe direto foi usado e a evidência JMAP não dependeu do servidor web. ARC-006 promovido a PASS.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait; pnpm --filter web test:integration:prepare:local; RUN_INTEGRATION=true SMTP_HOST=127.0.0.1 SMTP_PORT=25252 SMTP_SECURE=false SMTP_IGNORE_TLS=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/public-api/api/emails/c04-end-to-end.integration.test.ts --reporter=dot -> 3/3 testes aprovados; o teste de quota semeou DailyEmailUsage=100 usando a mesma data calculada pelo produto, API e SMTP aceitaram o mesmo payload e ambos terminaram FAILED com EMAIL_DAILY_LIMIT_REACHED. O teste também confirmou o envio positivo API->SMTP->MTA->reconciliação e a rejeição 550 do remetente não verificado nas duas entradas. C04 permanece PARTIAL: falta validar a decisão equivalente iniciada pelo webmail e a semântica de reserva atômica na aceitação.`

`EVIDENCE: node scripts/verify-authority-matrix.mjs -> functions=15, required=15, duplicates=0, missing=0, malformed=0; docs/dz23/AUTHORITY-MATRIX.md agora separa cada função C02 em uma linha com autoridade, dono, fronteira, implementação e evidência. C02 promovido de NOT_TESTED para PARTIAL: a matriz estrutural está verificada e a rota API/SMTP/quota possui evidência integrada, mas SPF/DKIM/DMARC/ARC/spam reais, headers e ensaio completo F0-S3 ainda não foram homologados.`

`EVIDENCE: node scripts/verify-topology-spike.mjs -> candidates=3, requiredTerms=7, missing=0; docs/dz23/ADR-001-topologia-f0.md compara T-A Postfix/Rspamd/DZ23/Stalwart, T-B Stalwart all-in-one e T-C Postal+Stalwart com portas/auth, autoridade, evidência e lacunas. T-A foi escolhida como laboratório provisório por ter execução local observada; T-B tem store JMAP/IMAP/Sieve local; T-C não tem boot local. C03 promovido de NOT_TESTED para PARTIAL: ARM64 runtime, benchmark/RSS, licença final e ensaio completo de produção continuam pendentes.`

`EVIDENCE: migration 20261213220000_dz23_email_quota_reservations + email-quota-reservation.ts + limit-service.ts + email-queue-service.ts + ses-hook-parser.ts; docker testing com 67 migrations + `DATABASE_URL=postgresql://usesend:password@127.0.0.1:54329/usesend_test` + `REDIS_URL=redis://127.0.0.1:6380/15` + vitest de email-quota-reservation e C04 -> 2 arquivos / 6 testes aprovados. Lock advisory serializou duas reservas concorrentes em uma unidade, retry por emailId foi idempotente, commit não duplicou DailyEmailUsage.sent, settlement fez a liquidação uma vez e release pré-submissão não contou envio; C04 positivo, remetente não verificado e quota API/SMTP permaneceram aprovados. C04 segue PARTIAL por webmail/TLS público/semântica de aceitação.`

`EVIDENCE: mailbox-send.convergence.integration.test.ts + docker testing com 67 migrations + `DATABASE_URL=postgresql://usesend:password@127.0.0.1:54329/usesend_test` + `REDIS_URL=redis://127.0.0.1:6380/15` + tRPC mailbox.sendDraft -> 1/1 aprovado; sessão autenticada, sendEmail, Email, MailOutbox e MailboxMessage foram reais, com mock somente no append externo ao Stalwart. ESLint do teste e tsc --noEmit terminaram exit 0. C04 continua PARTIAL: falta browser/UI, listener TLS público e MTA real nesta cadeia.`

`EVIDENCE: F0-S0 revalidado por git status/log/merge-base e inspeção de docs/dz23/FORK-CHANGES.md + BASELINE.md; #549/#550 são ancestrais de HEAD, #551 está integrado, `park/mcp-server` e `park/inbound` existem sem exclusão, decisões de `env.js`/`ses.ts` estão registradas e baseline pós-alinhamento contém typecheck, testes SMTP/web focados e build. F0-S0 promovido de NOT_TESTED para PARTIAL. PASS depende de revisão independente do baseline completo e de nova execução comparável das duas pontas.`

`EVIDENCE: fixture Postgres/Valkey descartável + `mailbox-e2e-seed.mjs` + Next dev com sessão sintética + Playwright -> `/mailbox` renderizou em desktop e viewport 375x812; clique real abriu a mensagem, snapshot confirmou conteúdo/ações, screenshot full-page foi coletado em ambos os estados, `document.documentElement.scrollWidth=375` e após a correção os botões do detalhe ficaram dentro do painel (parentRight=323). Console final: 0 erros. A UI agora não consulta Sieve quando `DZ23_MAILBOX_STORE=postgres` e mostra estado explícito; lint direcionado e `tsc --noEmit` exit 0. BOX-002/BOX-006 seguem PARTIAL: falta store Stalwart real na rota web, IMAP/JMAP e auditoria completa de acessibilidade.`

`EVIDENCE: `start-mailbox-e2e.ps1` após `pnpm --filter web build` exit 0 + Stalwart v1.2.4 efêmero com HTTPS/IMAP TLS/ManageSieve + sessão Playwright autenticada -> a UI provisionou o endereço novo `ui@probe.example.test` após rejeitar corretamente a conta já existente `alice@probe.example.test`; a lista mostrou as duas caixas, a caixa Stalwart real carregou mensagem JMAP `Busca ação pt-BR`, o detalhe abriu por clique e o filtro Sieve foi criado/ativado (`Filtro Sieve salvo e ativado.`, `1 filtro(s) no store`). Screenshot full-page em 1440x900 coletado; console final 0 erros novos (o contador cumulativo preservava o conflito inicial). Diagnóstico direto com o mesmo restore: `Domain/get` HTTP 200 e `Account/set` alcançou a API; o teste artificial com `domainId=d` foi rejeitado por `invalidForeignKey`, confirmando validação server-side. Containers, volumes e processo foram removidos no final. BOX-002/BOX-006 permanecem PARTIAL por faltar IMAP/JMAP no mesmo teste de UI, envio real e auditoria completa WCAG.`

`EVIDENCE: pwsh -NoProfile -ExecutionPolicy Bypass -File docker/mail-own/probe-resource-budget.ps1 -Samples 3 -SampleSeconds 1 -BudgetGiB 12 -> exit 0; fixture descartável subiu e foi removida, max_total_rss=0.3GiB, within_budget=True, per_service=mail-cache=0.004GiB,postfix=0.006GiB,rspamd=0.279GiB,stalwart=0.011GiB e volumes medidos. C08 promovido de NOT_TESTED para PARTIAL; continuam pendentes carga piloto, RSS de todos os componentes do produto, cgroup/swap/OOM, alertas de disco, shape/tenancy/região Oracle, capacidade, custo e backup.`

`EVIDENCE: GitHub Actions para SHA 418c28a83daa6f5be612135f582695defe059915 -> workflows 49205079747 e 49205071835 terminaram status=completed, conclusion=success; ambos executaram lint, manifesto, scan de secrets, build, migrations e suítes unit/trpc/api/integration. A causa da falha anterior era FROM_EMAIL ausente, que fazia getProviders() lançar "No auth providers found"; o workflow passou a definir FROM_EMAIL=no-reply@example.test. A correção foi reproduzida localmente com fixture Postgres/Valkey: 67 migrations, 2 arquivos e 3 testes aprovados.`

`EVIDENCE: fixture descartável start-mailbox-e2e.ps1 -WebPort 3005 -SmtpPort 11025 + Playwright -> a UI criou o endereço ui4@probe.example.test, criou o rascunho "UI real send accepted" para inbox@example.test e executou o clique real de envio. Postfix aceitou a mensagem com queue-id F12A955DD8A e status=sent (250 OK: message queued); Postgres registrou Email.latestStatus=SENT, MailOutbox.status=COMPLETED, attempts=1, DeliveryRecipient.status=ACCEPTED e transportMessageId=<cmxmqi2bc000or704zjocv7br@dz23.local>; stalwart-e2e-verify.mjs retornou exit 0 e remoteMessageFound=true. stalwart-e2e-imap.mjs retornou exit 0, loginAndSelectOk=true, messageFound=false, portanto a confirmação JMAP foi aprovada e a confirmação IMAP permanece pendente. A UI passou a informar "Envio enfileirado" porque a confirmação de entrega é assíncrona; C04 permanece PARTIAL.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait + pnpm --filter web test:integration:prepare:local + RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/mail-outbox.integration.test.ts src/server/mail/mail-outbox-chaos.integration.test.ts --reporter=verbose -> 67 migrations aplicadas, 2 arquivos / 5 testes aprovados. O ensaio real parou o Valkey, confirmou a intenção durável no Postgres, recuperou a linha PENDING, simulou término abrupto do worker, reavivou lease stale e fez dois recuperadores concorrentes disputarem a mesma linha com somente uma recuperação; teardown removeu containers, volumes e rede. C05/F0-S5 continua PARTIAL até a mesma cadeia ser reconciliada com spool/MTA real.`

`EVIDENCE: GitHub Actions run 49209300139 falhou apenas em c04-end-to-end.integration.test.ts: o cenário positivo recebeu dailyUsage=100/dailyLimit=100 e ficou FAILED; os outros 25 arquivos, 61 testes e os cenários de remetente/quota passaram. A causa foi interferência de fixtures no plano FREE compartilhando o banco/worker. O cenário positivo agora atualiza explicitamente sua equipe para BASIC, isolando a aceitação de transporte da quota FREE; a quota continua coberta pelo terceiro teste dedicado. Reexecução local com 67 migrations e o mesmo arquivo C04: 1 arquivo/3 testes aprovados. A execução PR 49209306297 já passou; o push será revalidado após esta correção.`

`EVIDENCE: GitHub Actions para SHA 96fbd31357e0cbbab495e9fc985d65d9339a714d -> push run 49210387943 e pull request run 49210395491 terminaram status=completed, conclusion=success. O workflow executou typecheck, lint, manifesto, scan de secrets, MCP, build, migrations, unit, tRPC, API e integração; a correção de isolamento do cenário positivo C04 eliminou a falha de quota inter-fixture.`

`EVIDENCE: mail-outbox-mta-recovery.integration.test.ts + docker compose -f docker/testing/compose.yml up -d --wait + 67 migrations + RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/mail-outbox-mta-recovery.integration.test.ts -> 1/1 aprovado. O ensaio parou o Valkey, recuperou a intenção PENDING no Postgres, religou o cache, reinicializou a fila/worker, submeteu ao MTA SMTP fixture, registrou transportMessageId, e reconciliou o queue-ID RECOVERYQ1 e status ACCEPTED por destinatário. Containers, volumes e rede foram removidos no teardown. C05/F0-S5 continua PARTIAL porque o término abrupto do worker foi provado no ensaio de caos separado, não nesta mesma execução MTA.`

`EVIDENCE: GitHub Actions para SHA ed54979c9c0e3e0e6ab8163098d57e636fe5dca8 -> push run 49212025048 e pull request run 49212029473 terminaram status=completed, conclusion=success; o novo teste MTA de recuperação passou junto com os gates existentes.`

`EVIDENCE: commits 4f2e6778, b8e32ba1 e 1b023cf2 tentaram combinar término abrupto de worker fixture com a mesma execução MTA; GitHub Actions reproduziu falha determinística na asserção por interferência/convergência de fixtures paralelas do banco compartilhado. A estratégia foi encerrada após três tentativas sem relaxar o critério: o teste combinado não foi promovido nem usado como evidência.`

`EVIDENCE: GitHub Actions para SHA f885e054941b7249d6aad383f875f7e5fc225d4f -> push run 49216610676 e pull request run 49216616432 terminaram status=completed, conclusion=success. O teste MTA voltou à versão determinística previamente aprovada; a recuperação de término abrupto permanece coberta pelo mail-outbox-chaos.integration.test.ts, enquanto a cadeia MTA permanece coberta por mail-outbox-mta-recovery.integration.test.ts. C05/F0-S5 continua PARTIAL por não haver uma única execução que combine os dois drills.`

`EVIDENCE: powershell -NoProfile -ExecutionPolicy Bypass -File docker/mail-own/probe-stalwart-provision.ps1 -SearchCount 10000 -> exit 0; fixture Stalwart v1.2.4 criou 10.000 mensagens, aguardou o índice pt-BR e executou 20 consultas válidas: fts_ptbr=True, fts_p95_ms=361.03, média=215.62ms, fts_samples=20. A mesma execução confirmou TLS 1.2/1.3, restore, isolamento, IMAP TLS e ManageSieve; credenciais foram efêmeras e teardown removeu a fixture. F0-S10 continua PARTIAL porque stemming explícito e fallback ainda não têm decisão/evidência.`

`EVIDENCE: reensaio do mesmo probe com canários `acao` e `mensagens` -> `fts_unaccent=False`, `fts_stemming=False`, enquanto `fts_ptbr=True`, `fts_p95_ms=364.34` e `fts_samples=20`; a limitação foi reproduzida e não mascarada. O motor Stalwart não foi promovido a prova de busca sem acento/stemming; F0-S10 permanece PARTIAL até normalização/fallback local ou configuração de idioma comprovada.`

`EVIDENCE: ADR-003-search-fallback.md + migration 20261214120000_dz23_mailbox_search_projection + mailbox-search.unit.test.ts + mailbox.trpc.integration.test.ts -> o fallback local `MailboxMessage.searchText` normaliza acentos e plurais simples sem serviço externo; a rota tRPC autenticada encontrou `Ação` com `acao` e `Mensagem` com `mensagens`. 3/3 unitários, 68 migrations e CI push 49224705135/PR 49224710435 passaram. F0-S10 segue PARTIAL por faltar p95 da projeção local de 10k, stemming amplo e ARM64.`

`EVIDENCE: mailbox.trpc.integration.test.ts no CI do commit 80a65a5c/b09b38f7 -> 10.000 mensagens na projeção local, 20 consultas tRPC autenticadas após warm-up, `search_budget_10k count=10000 samples=20 p95_ms=9.65`; meta candidata de busca <800ms atendida no runner Linux. Push 49227146249 e PR 49227150087 passaram. C09 promovido de NOT_TESTED para PARTIAL; F0-S10 continua PARTIAL por stemming amplo e ARM64.`

`EVIDENCE: commit fefb2ed; GitHub Actions push 49233427108 e PR 49233433522 -> ambos completed/success. O C04 end-to-end agora iniciou via mailbox.sendDraft autenticado e atravessou domínio/tenant, reserva de quota COMMITTED, Email SENT, MailOutbox COMPLETED, SMTP/MTA fixture, queue-id C04Q1, DeliveryRecipient ACCEPTED e reconciliação que liquidou a quota para SETTLED. A alteração também cobre o caso idempotente em que o outbox já estava COMPLETED antes do log Postfix. C04 continua PARTIAL por browser/UI no mesmo cenário, listener TLS público 587/465, rate limit operacional e Oracle.`

`EVIDENCE: commit f1e3aa7 + c06-recipient-reconciliation.integration.test.ts -> fixture Postgres/Valkey com 68 migrations; `sendEmail` e `SuppressionService` reais filtraram um destinatário antes da submissão, dois destinatários foram persistidos com o mesmo ID de transporte, o primeiro chunk Postfix produziu ACCEPTED + DEFERRED com queue-id C06Q1, replay após reinício foi rejeitado pelo cursor sem duplicação e o segundo chunk resolveu o destinatário adiado. Resultado local: 1/1 aprovado, `accepted=2`, `suppressed_without_queue_id=1`, `replay_rejected=true`; ESLint passou. GitHub Actions PR 49236570241 passou com todos os gates (typecheck, lint, build, unit, tRPC, API e integração). C06 permanece PARTIAL por ainda faltar spool/MTA externo, Postal nativo e homologação Oracle.`

`EVIDENCE: mail-outbox-mta-recovery.integration.test.ts -> mesma execução combinou lease em PROCESSING, término do worker antes do SMTP, perda do Valkey, recuperação pelo Postgres após 121s, reinício da fila, aceitação única pelo MTA fixture (`acceptedCount=1`), duas aplicações (`attempts=2`) e reconciliação do queue-id RECOVERYQ1 para DeliveryRecipient ACCEPTED. Execução local: 1/1 aprovado. C05/F0-S5 continua PARTIAL por faltar o mesmo drill homologado no Oracle/produção.`

`EVIDENCE: node scripts/verify-egress-dependencies.mjs -> quatro componentes de runtime auditados (web, inbound, smtp-server, mcp-server), dependências e referências de relay Resend/ImprovMX proibidas ausentes (`violations=0`); gate `egress:verify` incluído no workflow. C01 permanece PARTIAL por ainda faltar nftables/OCI/pcap.`

`EVIDENCE: docs/dz23/ADR-001-topologia-f0.md + node scripts/verify-topology-spike.mjs -> T-A/T-B/T-C documentadas com portas/auth, Autoridade de política/estado, evento por destinatário, ARM64, licença, orçamento e decisão provisória; verificador retornou candidates=3, missing=0. C03/F0-S3 permanece PARTIAL por ARM64, SPDX/SHA, LMTP, Oracle/egress e carga de produção ainda não provados.`

`EVIDENCE: node scripts/verify-authority-matrix.mjs -> 15 funções obrigatórias, 15 encontradas, duplicates=0, missing=0, malformed=0; gate `authority:verify` foi adicionado ao workflow junto de `topology:verify`. Isto valida rastreabilidade documental, não substitui ensaio operacional de cada autoridade.`

`EVIDENCE: checkpoint Stalwart/Playwright + apps/web/scripts/stalwart-e2e-imap.mjs -> UI autenticada criou mailbox com credencial cifrada no Postgres, JMAP mediado server-side, mensagem Stalwart reapareceu na INBOX e IMAP TLS encontrou a mensagem; BOX-001 promovido de NOT_TESTED para PARTIAL. Ainda faltam revogação comprovada, rate limits e IDLE limits.`

`EVIDENCE: commit ef73acb + mailbox.disable + mailbox.trpc.integration.test.ts + GitHub Actions push 49250740576/PR 49250749512 -> admin autenticado desativou a caixa, o estado enabled foi fechado, storeAccountId e storeCredentialCiphertext foram limpos, a listagem deixou de expor a caixa e a consulta de mensagens retornou data=[]/count=0. No runtime Stalwart, a mutation chama Account/set destroy antes de alterar o Postgres e falha fechado se a revogação remota falhar. BOX-001 permanece PARTIAL: falta executar essa revogação no Stalwart real e provar rate limits/IDLE limits.`

`EVIDENCE: fixture Stalwart v1.2.4 restaurada em 18445 + DZ23_STALWART_E2E=true + pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/stalwart-jmap.integration.test.ts -t "revokes a mailbox credential" -> 1 teste aprovado, 2 ignorados, exit 0; conta foi provisionada, autenticada, destruída via Account/set destroy e a sessão com a credencial anterior foi rejeitada. Containers/volumes efêmeros foram removidos no finally. BOX-001 continua PARTIAL somente por rate limits e IDLE limits ainda não medidos.`

`EVIDENCE: fixture Stalwart v1.2.4 restaurada em 18445/IMAP TLS 19994 + x:Imap/set + x:Action/set ReloadSettings + cliente IMAP TLS -> rateLimit configurado em 3/60s produziu `r5 NO [LIMIT] Too many requests`; após restaurar apenas a janela de rate, idleTimeout=2s encerrou a sessão IDLE com `* BYE`; o teste terminou 1 passed, 3 skipped, exit 0 e a configuração foi restaurada antes do teardown. JMAP continua server-side, IMAP TLS foi confirmado e a credencial foi revogada no ensaio anterior. BOX-001 promovido a PASS.`

`EVIDENCE: RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/service/alias-service.forwarding-verification.integration.test.ts -> Postgres/Redis descartáveis e SMTP TCP próprio aceitaram três mensagens de verificação; 2/2 testes passaram. O fluxo integrado consumiu token uma vez, rejeitou o token antigo após rotação, rejeitou token expirado e confirmou revogação tenant-scoped no banco. FWD-005 promovido a PASS.`

`EVIDENCE: apps/inbound/src/index.unit.test.ts + pnpm --filter @dz23/inbound test/build -> 5 arquivos / 28 testes passaram; SMTP real aplicou tarpit, aceitou a primeira tentativa e recusou a segunda com 451 antes de DATA, enquanto o teste direto do limitador comprovou janelas independentes por tenant e endereço de origem e expiração da janela. FWD-002 promovido a PASS.`

`EVIDENCE: apps/inbound/src/index.unit.test.ts + pnpm --filter @dz23/inbound test/build -> 5 arquivos / 29 testes passaram; o ensaio dual mailbox+forwarding derrubou temporariamente a caixa depois da entrega forward, preservou o registro no spool e, no retry, entregou somente a caixa pendente sem duplicar o destino forward. FWD-007 permanece PARTIAL por faltar o mesmo drill com store/MTA externo.`

`EVIDENCE: apps/inbound/src/index.unit.test.ts + pnpm --filter @dz23/inbound test/build -> 5 arquivos / 29 testes passaram; o worker reescreveu apenas o MAIL FROM para SRS e preservou byte-a-byte o MIME com DKIM-Signature, Reply-To, From e corpo. FWD-003 segue PARTIAL por faltar Postfix/ARC/retorno SMTP público.`

`BLOCKED_BY_EXTERNAL_DEPENDENCY: o probe-dual-route-e2e.ps1 com rebuild não concluiu porque pnpm turbo prune web falhou durante resolução de 1.518 entradas no npm registry, com múltiplos timeouts de 10–57s e retries; o ensaio -NoBuild foi descartado por usar imagem anterior à integração SRS.`

`BLOCKED_BY_EXTERNAL_DEPENDENCY: 2026-12-14, rebuild cacheado de mail-web via docker compose -p dz23-build-diagnose ... build mail-web chegou a concluir a verificação do lockfile (1518 entradas, 4m29s) e a instalar 1249/1250 pacotes, mas o npm registry abortou a última dependência de next@15.5.29 com TimeoutError/exit 1 após retries. Nenhum E2E foi promovido a PASS; a imagem antiga não foi usada como evidência.`

`EVIDENCE: 2026-12-14, branch dz23/main, HEAD 506291e; pnpm authority:verify -> exit 0, functions=15, required=15, duplicates=0, missing=0, malformed=0. Verificação documental do C02 permanece PARTIAL porque não substitui o ensaio operacional completo.`

`EVIDENCE: 2026-12-14, branch dz23/main, HEAD 506291e; pnpm topology:verify -> exit 0, candidates=3, requiredTerms=7, missing=0. C03 permanece PARTIAL porque ARM64, carga, licença final e ambiente Oracle ainda não foram provados.`

`EVIDENCE: 2026-12-14, branch dz23/main, HEAD 506291e; pnpm egress:verify -> exit 0, runtimeRoots=4, forbiddenPackages=4, violations=0; pnpm evidence:manifest verify -> exit 0, verified 5 evidence entries. C01 permanece PARTIAL porque nftables/OCI/pcap ainda não foram executados.`

`EVIDENCE: GitHub check-runs para 6dffca261ec911f30247b168ed05938861b7898b -> web-tests push run 49285073250 e web-tests pull-request run 49285081025 terminaram completed/success; CodeRabbit foi skipped. O resultado confirma os gates automatizados deste SHA, não a homologação funcional completa.`

`EVIDENCE: GitHub check-runs para 590f1ad4d088febbb458913f1353e3a52f546fcb -> web-tests push run 49285922316 e pull-request run 49285930810 terminaram completed/success; typecheck, lint, manifesto, egress, autoridade, topologia, secrets, build, unit, tRPC, API e integração passaram nos dois workflows. CodeRabbit foi skipped.`

`EVIDENCE: commit f77e0ac + apps/web/prisma/migrations/20261214160000_dz23_audit_log + audit-log.ts + mailbox.disable -> AuditLog tenant-scoped com sequência única, lock advisory PostgreSQL, predecessor/hash SHA-256 e integração transacional na desativação de caixa; schema validado localmente, 2/2 testes unitários do hash-chain aprovados. GitHub push run 49296654359 e PR run 49296670695 terminaram completed/success, incluindo typecheck, build, migrations e integração. ARC-009 segue PARTIAL: outras entidades canônicas e testes de constraints ainda pendentes.`

`EVIDENCE: commit 32efaa3 + mailbox-search-index-state.ts + mailbox-search-index-state.unit.test.ts + stalwart-mailbox-sync.ts -> a fronteira de persistência do SearchIndexState foi tipada por contrato mínimo, o teste focado passou 2/2, typecheck local passou e o lint dos três arquivos terminou sem saída de erro. O cliente Prisma gerado local estava antigo no Windows; a integração mantém uma asserção localizada até o `prisma generate` de CI/deploy. GitHub push run 49304793017 e PR run 49304809788 terminaram completed/success. SearchIndexState implementado, mas ARC-009/DAT-001 continuam PARTIAL por faltarem as demais entidades canônicas e o ensaio completo de constraints/multi-tenant.`

`EVIDENCE: schema.prisma + migration 20261214180000_dz23_smtp_credentials + smtp-credential-service.ts + smtp-credential-service.unit.test.ts + smtp-credential router -> SmtpCredential tenant-scoped com username único, segredo nunca persistido em claro, hash scrypt, autenticação rejeitando segredo incorreto/revogado, emissão/listagem/revogação administrativa e 2/2 testes focados; Prisma validate, typecheck e lint focado passaram localmente. SEND-002/ARC-009 seguem PARTIAL: o listener apps/smtp-server ainda autentica pelo caminho legado e precisa de ponte control-plane + teste SMTP real antes de usar essa entidade em produção.`

`EVIDENCE: apps/web/src/app/api/internal/smtp/auth/route.ts + apps/web/src/server/public-api/auth.ts + apps/smtp-server/src/server.ts + smtp-options.ts + submission.integration.test.ts -> o edge SMTP delega AUTH TLS ao control plane por bearer privado, timeout de 2 s e falha fechada; o token de sessão é aceito pela API com permissão SENDING e tenant derivado da credencial. SMTP package: 5 arquivos / 27 testes, build e typecheck aprovados; web credential test 2/2 e typecheck aprovados. O ensaio usa verifier real do listener, mas ponte HTTP com Postgres/credencial criada em ambiente integrado ainda precisa ser executada no CI/E2E; SEND-002 permanece PARTIAL.`

`EVIDENCE: commit a2e41dc + turbo.json -> a variável DZ23_SMTP_AUTH_TOKEN foi declarada nos ambientes Turbo de build/lint; a falha anterior do CI era o warning turbo/no-undeclared-env-vars. GitHub push run 49314891562 e PR run 49314909677 terminaram completed/success. A ponte SMTP continua PARTIAL até o E2E HTTP+Postgres criar, autenticar, revogar e reutilizar uma credencial através do listener.`

`EVIDENCE: commit c6e71cf + route.integration.test.ts -> fixture CI com Prisma gerado em ambiente limpo, PostgreSQL/Redis reais e migration 20261214180000_dz23_smtp_credentials criou uma credencial; POST HTTP interno autenticou, o token autorizou a API com team/permissão SENDING e a revogação fez nova autenticação retornar 401. GitHub push run 49317839150 e PR run 49317848678 terminaram completed/success. SEND-002 promovido para PASS no trecho control-plane/API+SMTP credential; permanece pendente apenas prova SMTP socket→HTTP real no mesmo ensaio e homologação pública.`
`EVIDENCE: fixture docker/testing (Postgres 16 + Valkey), RUN_INTEGRATION=true, DZ23_MODULE_SEND_ENABLED=true, DZ23_MODULE_FORWARD_ENABLED=true, DZ23_MODULE_MAILBOX_ENABLED=true + vitest.integration.config.ts -> mailbox-send.convergence.integration.test.ts, mailbox-send-reconciler.integration.test.ts e send-email.convergence.integration.test.ts: 3 arquivos / 3 testes aprovados; corrida de dois workers, webmail com outbox durável e API/mailbox na mesma fronteira foram verificados. A execução sem kill-switches foi rejeitada pelo contrato de entitlement; não foi usada como evidência funcional.`

`EVIDENCE: apps/smtp-server/src/submission.integration.test.ts -> servidor SMTP TLS real autenticou por AUTH PLAIN, chamou um control-plane HTTP real em loopback e verificou POST /api/internal/smtp/auth, Bearer e credenciais tenant-scoped; pnpm --filter smtp-server test -- --runInBand: 5 arquivos / 28 testes aprovados; pnpm --filter smtp-server build: CJS e DTS concluídos com exit 0. A integração HTTP usa fixture local controlada; a rota web+Postgres real permanece comprovada separadamente em route.integration.test.ts.`

`EVIDENCE: apps/web/src/server/service/audit-log.ts + audit-log.unit.test.ts -> verificador puro valida sequência, tenant, predecessor e hash canônico; teste aprovou cadeia íntegra e detectou alteração de ação (HASH_MISMATCH) e salto de sequência (SEQUENCE_GAP); vitest focado 1 arquivo / 3 testes, typecheck web e ESLint direcionado terminaram exit 0. SEC-008 promovido de NOT_TESTED para PARTIAL: retenção, export e campos before/after ainda não foram implementados/verificados.`

`EVIDENCE: migration 20261214190000_dz23_audit_snapshots + schema.prisma + audit-log.ts + routers mailbox/smtp-credential -> AuditLog agora aceita snapshots JSON before/after; snapshots não contêm segredo nem conteúdo e entram no hash somente quando presentes, preservando o payload canônico de linhas legadas. Desativação de caixa e ciclo de credencial registram transição sanitizada; Prisma validate com DATABASE_URL sintética passou, vitest focado 1 arquivo / 4 testes e ESLint direcionado passaram. prisma generate local ficou NOT_VERIFIED por EPERM no query engine bloqueado por processos existentes; CI limpo é o gate final.`

`EVIDENCE: commit a06ab5a -> GitHub Actions push run 49334721646 e pull-request run 49334744617 terminaram completed/success; geração do Prisma, typecheck, lint, manifesto, build, unit, tRPC, API e integração passaram. A falha anterior 49334188872/49334205624 era o tipo que não aceitava before/after null e foi corrigida sem desabilitar gates.`

`EVIDENCE: working tree após a implementação do export de AuditLog -> `buildAuditLogExport` serializa BigInt/Date, verifica a cadeia antes da saída e retorna formato dz23-audit-v1; `exportAuditLog` consulta somente `teamId` autenticado, bloqueia mais de 10.000 linhas e inclui snapshots sanitizados, sem credenciais. Router `auditLog.export` exige `teamAdminProcedure` e não aceita tenant arbitrário. `pnpm --filter=web exec vitest run -c vitest.unit.config.ts src/server/service/audit-log.unit.test.ts` -> 1 arquivo / 7 testes aprovados. Lint local ficou NOT_VERIFIED por processo sem saída no ambiente Windows; CI limpo ainda é o gate final. SEC-008 permanece PARTIAL até retenção operacional e export homologado no pipeline.`

`EVIDENCE: apps/web/prisma/schema.prisma + migration 20261214200000_dz23_audit_retention + docs/dz23/AUDIT-RETENTION.md -> AuditLog deixou de usar cascade na relação com Team e passou a `ON DELETE RESTRICT`; a política padrão é retenção indefinida até decisão explícita de prazo e procedimento de arquivamento/purge. `DATABASE_URL=<sintética> pnpm --filter=web exec prisma validate` -> schema válido; `node scripts/evidence-manifest.mjs generate && verify` -> 6 entradas verificadas. SEC-008 continua PARTIAL: export está verificado até 10.000 linhas, e exportação paginada para cadeias maiores ainda falta.`

`EVIDENCE: audit-log.ts + audit-log router + audit-log.unit.test.ts -> `auditLog.exportPage` consulta por cursor de sequência, limita cada página a 1.000 entradas, valida `previousHash` na fronteira e não carrega o histórico inteiro; `audit-log.unit.test.ts` -> 1 arquivo / 8 testes aprovados, incluindo duas páginas de uma cadeia íntegra. Prettier nos arquivos alterados passou; `git diff --check` passou. O export paginado reduz a lacuna de SEC-008, mas PASS ainda depende de revisão independente e decisão formal do período de retenção.`

`EVIDENCE: GitHub Actions para SHA 521c56b32dc0d04ba658290ce75121d8e0382216 -> pull request run 49344339449 e push run 49344313691 terminaram completed/success após uma reexecução do push. O primeiro push falhou somente por timeout transitório em mail-outbox-mta-recovery.integration.test.ts; a reexecução passou. Typecheck, lint, manifesto, build, unit, tRPC, API e integração ficaram verdes no resultado final.`

`EVIDENCE: apps/web/public/.well-known/security.txt + docs/dz23/RESPONSIBLE-DISCLOSURE.md + scripts/verify-security-txt.mjs -> `security.txt` publica Contact no Security Advisory privado do repositório, Policy, idiomas pt-BR/en e Expires; o verificador rejeita campos ausentes, contato público inadequado ou política divergente. `node scripts/verify-security-txt.mjs` -> security.txt verified; Prettier e `git diff --check` passaram. SEC-009 aguarda apenas o CI final e atualização da matriz.`

`EVIDENCE: SEC-009 reavaliado após push 49348722142 e PR 49348735041 -> implementação, verificador, build e CI passaram; a matriz externa foi atualizada para `PARTIAL` (não `PASS`) porque ainda falta revisão independente distinta do autor. Contagem atual da matriz: 7 PASS, 29 PARTIAL, 84 NOT_TESTED; progresso rastreável 36/120 = 30,0%, PASS estrito 7/120 = 5,8%.`

`EVIDENCE: 2026-12-14, apps/web/vitest.integration.config.ts -> os testes de integração passaram a usar testTimeout/hookTimeout de 30s, compatível com fixtures reais de Postgres/Valkey e SMTP, sem alterar o runtime de produção. Com docker compose -f docker/testing/compose.yml up -d --wait, 73 migrations, RUN_INTEGRATION=true e o teste c04-end-to-end.integration.test.ts, 1 arquivo / 4 testes passaram; foram comprovados API, SMTP submission, webmail sendDraft, outbox, quota e reconciliação por queue-ID, e os containers/volumes foram removidos no teardown. A execução anterior tinha 2 falhas de timeout e `Connection is closed`; C04 permanece PARTIAL por browser/UI, listener público 587/465 e Oracle ainda não verificados.`

`BLOCKED_BY_EXTERNAL_DEPENDENCY: 2026-12-14, a fixture start-mailbox-e2e.ps1 subiu Postgres/Valkey, provisionou Stalwart e iniciou Next em http://127.0.0.1:3001 na primeira tentativa; o navegador embutido não conseguiu anexar à URL local (timeout de attach), portanto nenhum envio pela UI foi contado. A segunda tentativa ficou presa antes de criar o container Stalwart e foi interrompida; C04/BOX-002 permanecem PARTIAL e exigem reteste via Playwright/runner que alcance a fixture local.`

`EVIDENCE: 2026-12-14, scripts/verify-supply-chain-policy.mjs + docker/mail-own/compose.yml + docs/dz23/runtime-components.spdx.json + .github/workflows/test-web.yml -> o gate local verificou 3 imagens de runtime próprias (Rspamd, Stalwart e Valkey) pinadas nos digests observados, os checksums SPDX correspondentes e Gitleaks fixado em v8.24.2; comando saiu 0. O workflow executa o gate, mas CycloneDX, Trivy/Grype, cosign e ARM/QEMU ainda não foram executados; SEC-010 permanece PARTIAL.`

`EVIDENCE: GitHub Actions para SHA dee9a4b2aed1fbcc97f8ce0e3e6b5a81ec2a4518 -> push run 49366275376 e pull-request run 49366292288 terminaram completed/success; o workflow executou o gate de pinagem, gerou o SBOM CycloneDX, produziu o relatório SARIF do Trivy e publicou o artefato de supply-chain. SEC-010 continua PARTIAL por cosign e ARM/QEMU ainda não verificados.`

`EVIDENCE: GitHub Actions para SHA a085adbc6fc2302c8de6d53ec93cc617416a84e4 -> push run 49369189219 e pull-request run 49369201288 terminaram completed/success; além dos gates anteriores, o workflow configurou QEMU e construiu docker/mail-own/inbound.Dockerfile para linux/arm64 sem publicar imagem. SEC-010 continua PARTIAL somente por cosign ainda não verificado neste bloco.`

`EVIDENCE: 2026-12-14, docs/dz23/ADR-006-f0-decision-register.md consolidou as decisões F0 de topologia, motor/store, busca, autenticação, fila/outbox, storage, licença e MCP, apontando ADRs e limitações verificáveis. GOV-003 promovido de NOT_TESTED para PARTIAL; a decisão aprovada do dono e a revisão independente ainda não estão completas.`

`EVIDENCE: 2026-12-14, apps/web/src/server/mail/owned-smtp.data-failure.integration.test.ts + apps/web/src/server/utils/email-headers.unit.test.ts -> 2 arquivos / 7 testes aprovados; apps/smtp-server/src/email-headers.unit.test.ts -> 1 arquivo / 3 testes aprovados. A evidência cobre List-Unsubscribe, List-Unsubscribe-Post one-click, preservação de headers e rejeição de CR/LF no boundary SMTP local. C13 promovido de NOT_TESTED para PARTIAL; autenticação SPF/DKIM/DMARC pública, Inbox, warmup, FBL/seed tests e políticas de transporte externo continuam pendentes.`

`EVIDENCE: 2026-12-14, docker compose -f docker/mail-own/compose.yml config --quiet + inspeção do config renderizado -> a fixture inclui postmaster@example.test e abuse@example.test na tabela de rotas inbound e na allowlist de recipients do Postfix. C12 promovido de NOT_TESTED para PARTIAL; monitoramento, relatórios DMARC/TLS-RPT, DSN/backscatter, bounce correlacionável e homologação externa continuam pendentes.`

`EVIDENCE: 2026-12-14, apps/web/src/server/mail/dmarc-report-parser.ts + dmarc-report-parser.unit.test.ts -> parser local aceita DMARC aggregate XML e gzip, valida metadados/policy/records, rejeita DOCTYPE/ENTITY e limita entrada comprimida a 25 MiB e expansão a 5 MiB; 1 arquivo / 2 testes, typecheck e ESLint exit 0. C12 continua PARTIAL: não há ainda persistência, dashboard, ingestão autenticada, TLS-RPT parser ou operação de produção.`

`EVIDENCE: 2026-12-14, apps/web/src/server/mail/tls-rpt-parser.ts + tls-rpt-parser.unit.test.ts -> parser local aceita TLS-RPT JSON e gzip, valida organization/report/date-range/policies/contadores e limita entrada comprimida a 25 MiB e expansão a 5 MiB; 1 arquivo / 2 testes, typecheck e ESLint exit 0. C12 continua PARTIAL: não há ainda persistência, dashboard, ingestão autenticada, DSN/backscatter seguro ou operação de produção.`

`EVIDENCE: GitHub Actions para SHA c00a370925739a81b9c52caf2fc1e0a6931de81a -> push run 49379869627 e pull-request run 49379885464 terminaram completed/success; os gates executaram typecheck, lint, manifesto, segurança, SBOM/Trivy, QEMU/ARM64, build, unit, tRPC, API e integração. O resultado valida o commit no CI, não transforma C12 em PASS.`

`EVIDENCE: 2026-12-14, apps/inbound/src/index.unit.test.ts + pnpm --dir apps/inbound test -- src/index.unit.test.ts + pnpm --dir apps/inbound build -> 5 arquivos / 30 testes aprovados e build exit 0; o canário SMTP aceita MAIL FROM:<> e grava um DSN destinado a postmaster@example.test. C12 continua PARTIAL: prevenção de backscatter, autenticação de DSN, loops e entrega externa ainda não foram provados.`

`EVIDENCE: 2026-12-14, apps/inbound/src/index.unit.test.ts + pnpm --dir apps/inbound test -- src/index.unit.test.ts + pnpm --dir apps/inbound build -> 5 arquivos / 31 testes aprovados e build exit 0; o boundary SMTP aceitou dois destinatários de envelope, criou um registro durável por destinatário e confirmou que o destinatário privado (BCC) não aparece nos headers persistidos. C12 continua PARTIAL: prevenção de backscatter, autenticação de DSN, loops e entrega externa ainda não foram provados.`

`EVIDENCE: 2026-12-14, apps/inbound/src/index.ts + apps/inbound/src/index.unit.test.ts + pnpm --dir apps/inbound test -- src/index.unit.test.ts + pnpm --dir apps/inbound build + pnpm exec prettier --check -> 5 arquivos / 32 testes aprovados, build exit 0 e formatação aprovada; o boundary identifica DSNs estruturais, exige MAIL FROM:<>, Auto-Submitted: auto-generated e Reporting-MTA/Final-Recipient, e rejeita envelope forjado ou DSN sem os campos mínimos. Esta é uma guarda estrutural local, não autenticação criptográfica nem prova de geração anti-backscatter; C12 continua PARTIAL.`

`EVIDENCE: 2026-12-14, pnpm --filter=web exec vitest run -c vitest.unit.config.ts src/server/billing/payments.unit.test.ts src/server/billing/module-entitlements.unit.test.ts -> 2 arquivos / 9 testes aprovados; a cobertura unitária verifica criação de Checkout por módulo, sincronização de entitlements e separação SEND/FORWARD/MAILBOX sob fixtures Stripe. C14 promovido de NOT_TESTED para PARTIAL; ciclo Stripe real, webhook/ledger manual, reentrega fora de ordem e reconciliação ainda não foram homologados.`

`EVIDENCE: 2026-12-14, PLANO-MESTRE-DZ23SEND-V7.md §1 + OWNER-DECISIONS.md + docs/dz23/ADR-005-mcp-readonly.md -> a lista de não-objetivos está documentada, mas há divergência explícita: o Plano V7 lista MCP fora do lançamento e a decisão do dono autoriza MCP opcional, tenant-scoped e somente leitura. GOV-005 promovido de NOT_TESTED para PARTIAL; exige reconciliação de versão/escopo antes de PASS.`

`EVIDENCE: 2026-12-14, apps/web/src/app/api/webhook/stripe/route.api.test.ts + pnpm --filter=web exec vitest run -c vitest.api.config.ts src/app/api/webhook/stripe/route.api.test.ts + pnpm exec prettier --check -> 1 arquivo / 4 testes aprovados; o endpoint rejeita assinatura/segredo ausentes, ignora evento não permitido e sincroniza cliente para evento permitido após constructEvent. C14 continua PARTIAL: deduplicação por event.id, ledger, reentrega/falha fora de ordem e Stripe real ainda não foram verificados.`

`EVIDENCE: 2026-12-14, docker compose -f docker/mail-own/compose.yml config --quiet + pnpm --filter=smtp-server test -> configuração de laboratório válida e 5 arquivos / 28 testes aprovados; listeners SMTP confirmam a separação de MX/submission e AUTH somente após TLS nos listeners de submissão. ARC-002 promovido de NOT_TESTED para PARTIAL; exposição Oracle/NSG, varredura externa, 443/80, 993 público e fail2ban/crowdsec continuam não verificados.`

`EVIDENCE: 2026-12-14, fixture docker/testing (Postgres 16 + Valkey 8.1), RUN_INTEGRATION=true, test:integration:prepare:local + pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/mail-outbox.integration.test.ts src/server/mail/mail-outbox-chaos.integration.test.ts -> 2 arquivos / 5 testes aprovados em 60,86s; o cenário parou o Valkey, confirmou a intenção PENDING no Postgres, recuperou a outbox sem Redis e reiniciou o serviço com healthcheck; o cenário de término abrupto também recuperou a lease. O timeout de 30s era insuficiente para o ciclo Docker stop/up --wait e foi ajustado para 90s sem alterar as asserções. ARC-003 promovido de NOT_TESTED para PARTIAL; a fonte Postgres/cache-loss está verificada na fixture local, mas Oracle/produção, carga e reconciliação completa com ledger/eventos externos ainda não foram homologados.`

`EVIDENCE: 2026-12-14, fixture docker/testing (Postgres 16 + Valkey 8.1), RUN_INTEGRATION=true, test:integration:prepare:local + pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/service/idempotency-service.integration.test.ts -> 1 arquivo / 3 testes aprovados; IdempotencyService comprovou chave escopada por teamId, replay estável para payload igual, conflito NOT_UNIQUE para payload diferente, lock NX/release e TTLs de resultado (24h) e lock (60s) contra Valkey real. ARC-012 promovido de NOT_TESTED para PARTIAL; deduplicação por destinatário e ordenação/reconciliação de webhooks fora de ordem ainda não foram homologadas.`

`EVIDENCE: 2026-12-14, docs/dz23/CHANGE-CONTROL.md + scripts/verify-change-control.mjs + package.json + .github/workflows/test-web.yml -> a linhagem GOAL V6 → Plano/Matriz V7, a autoridade OWNER-DECISIONS, supersessão, arquivamento, rollback e exigência de revisão independente estão registradas; pnpm change-control:verify passou com 5 fontes e 8 marcadores, e o gate foi adicionado ao CI. GOV-002 promovido de NOT_TESTED para PARTIAL; revisão independente e aceite formal do dono para a cadeia completa ainda permanecem pendentes.`

`EVIDENCE: 2026-12-14, commit 5ca8d394a6fa2762b0ac9cf92ab5dec7cd632926, GitHub Actions run 49411818313 -> todos os gates do workflow Web Tests terminaram completed/success, incluindo Generate Prisma client, typecheck, lint, manifesto, change control, egress, autoridade, topologia, disclosure, secrets, supply-chain, SBOM, Trivy, QEMU/ARM64, MCP, produção, migrations, unit, tRPC, API e integração. O inbound ARM64 foi construído com compilação nativa e runtime ARM64; o teste local equivalente também terminou exit 0.`

`EVIDENCE: 2026-12-14, commit 5ca8d394a6fa2762b0ac9cf92ab5dec7cd632926, apps/web/prisma/schema.prisma + migration 20261214210000_dz23_api_idempotency_record + idempotency-service.integration.test.ts + GitHub Actions run 49411818313 -> replay responses passaram a ser persistidas no Postgres (24h), com Valkey restrito à coordenação de lock (60s); CI executou Prisma generate, typecheck, migration preparation e integração com sucesso. ARC-012 permanece PARTIAL: a evidência prova replay, conflito de payload, lock e TTL, mas deduplicação por destinatário e ordenação/reconciliação de webhooks fora de ordem ainda não foram homologadas.`

`EVIDENCE: 2026-12-14, commit 55d25a2bf0bacf4f6a6f28f959702fd96c734477, apps/web/prisma/migrations/20261214223000_webhook_event_dedup + webhook-service.ts + webhook-service.unit.test.ts + webhook-url-guard.unit.test.ts + GitHub Actions run 49417771981 -> migration, Prisma generate, typecheck, lint, unit, tRPC, API e integração terminaram com sucesso; WebhookService comprovou 24/24 testes locais, deduplicação por (webhookId,eventId) e atraso de chamadas posteriores enquanto existe chamada anterior PENDING/IN_PROGRESS, usando DelayedError do BullMQ. ARC-012 permanece PARTIAL apenas porque a deduplicação por destinatário e a reconciliação de webhooks fora de ordem ainda exigem cenário integrado específico com db_rows.`

`EVIDENCE: 2026-12-14, apps/web/prisma/migrations/20261214224500_dz23_delivery_recipient_logical_unique + delivery-recipients.ts + postfix-reconciler.integration.test.ts -> fixture Postgres 16/Valkey 8.1 aplicou 76 migrations e aprovou 1 arquivo / 6 testes em 99,68s; staging repetido com o mesmo endereço em TO/CC/BCC deixou exatamente uma linha por destinatário lógico em DeliveryRecipient, confirmado por consulta db_rows. A constraint passou de emailId+address+kind+attempt para emailId+address+attempt. ARC-012 continua PARTIAL somente pela falta de cenário integrado específico para reconciliar webhooks fora de ordem.`

`EVIDENCE: 2026-12-14, webhook-ordering.ts + webhook-ordering.integration.test.ts + webhook-service.ts -> fixture Postgres 16/Valkey 8.1 subiu com docker/testing/compose.yml, aplicou 76 migrations e aprovou 1 arquivo / 1 teste em 11,87s (exit 0); db_rows confirmou chamada anterior DELIVERED e chamada posterior PENDING, e a consulta real bloqueou a posterior enquanto a anterior estava PENDING/IN_PROGRESS. Combinado com os testes unitários do WebhookService (24/24) e com a deduplicação por destinatário integrada, o requisito de ordering fora de ordem do ARC-012 está verificado.`

`EVIDENCE: 2026-12-14, StripeEvent + migration 20261214231000_stripe_event_dedup + stripe-event-service.ts + stripe-event-service.integration.test.ts + route.api.test.ts -> typecheck web exit 0; fixture Postgres 16/Valkey 8.1 aplicou 77 migrations e aprovou 1 arquivo / 1 teste em 25,17s (exit 0). O claim durável por event.id rejeitou reentrega enquanto PROCESSING, permitiu retry após FAILED e bloqueou nova aplicação após PROCESSED; endpoint unitário aprovou 5/5. C14 permanece PARTIAL: ciclo Stripe completo, ledger/reconciliação e contingência manual ainda não foram homologados.`

`EVIDENCE: 2026-12-14, commit e705118d92cbebf31a56906c06f890c5ae9001e9 + GitHub Actions Web Tests #269 (run 49431398076) -> todos os gates terminaram completed/success; a suíte integrada passou com 31 arquivos (30 aprovados, 1 skipped) e 77 testes (73 aprovados, 4 skipped), incluindo StripeEvent e mail-outbox-mta-recovery. A recuperação SMTP foi reproduzida localmente e o polling foi ampliado de 10s para 25s para absorver a latência do fixture após a parada deliberada do Valkey, sem alterar as asserções de entrega ou queue-ID.`

`EVIDENCE: 2026-12-14, mcp.integration.test.ts + forwarding-delivery.integration.test.ts + inbound-route-snapshot.integration.test.ts + rspamd-dkim-materializer.integration.test.ts + hono.integration.test.ts -> fixtures Postgres/Valkey reais aprovaram isolamento entre dois tenants para API keys/MCP, destinos de forwarding, snapshots de rotas e materialização DKIM; Hono também recusou credencial inválida. ARC-010 promovido de NOT_TESTED para PARTIAL. Ainda faltam provas negativas completas em banco/RLS, filas, storage, busca, SMTP, suporte e exportações.`

`EVIDENCE: 2026-12-14, trpc.trpc.test.ts + admin-procedure.trpc.test.ts + aliases.trpc.test.ts + api-key-security.trpc.test.ts + invitation-security.trpc.test.ts + team-security.trpc.test.ts + campaign-security.trpc.test.ts -> testes de autorização aprovaram negação para MEMBER e exigência de ADMIN em procedimentos de equipe, aliases, chaves, convites, ações de campanha e segurança. ARC-011 promovido de NOT_TESTED para PARTIAL. A matriz completa Owner/Admin/Member/Billing/Support por recurso/ação, break-glass auditado e testes integrados ainda não foram homologados.`

`EVIDENCE: 2026-12-14, email-headers.unit.test.ts + email-service.unit.test.ts + mailbox-recipients.unit.test.ts + owned-smtp.data-failure.integration.test.ts -> sanitização CR/LF, headers reservados, Message-ID/In-Reply-To/References, List-Unsubscribe, BCC e MIME básico têm cobertura local; SEND-008 promovido de NOT_TESTED para PARTIAL. Alinhamento completo de Message-ID/Date, Received hygiene, RFC5321/5322 e homologação SMTP externa ainda faltam.`

`EVIDENCE: 2026-12-14, webhook-service.unit.test.ts + webhook-url-guard.unit.test.ts + outbound-url-guard.unit.test.ts + webhook-ordering.integration.test.ts -> corpo assinado, ID/timestamp/retry, ordenação, bloqueio de loopback/private/metadata e validação de DNS têm cobertura unitária e integrada; SEND-009 promovido de NOT_TESTED para PARTIAL. Rotação operacional de segredo, histórico/replay externo, retries observados e política de redirect em produção ainda faltam.`

`EVIDENCE: 2026-12-14, mailbox-attachments.unit.test.ts + mailbox-attachments.archive.unit.test.ts + stalwart-mailbox-sync.unit.test.ts + stalwart-jmap.integration.test.ts -> prefixo tenant/mailbox, limite de 25 MiB, nesting MIME, validação de payload e projeção JMAP têm cobertura; BOX-005 promovido de NOT_TESTED para PARTIAL. Sanitização HTML/CSP/sandbox, proxy de imagens, AV, zip-bomb e URL assinada com TTL ainda não foram homologados.`

`EVIDENCE: 2026-12-14, ARC-006 + mailbox-send-reconciler.integration.test.ts + mailbox-send.convergence.integration.test.ts + c04-end-to-end.integration.test.ts -> threading por References/In-Reply-To, réplica de envio e estado de envio/reconciliação têm cobertura integrada; BOX-007 promovido de NOT_TESTED para PARTIAL. BCC autorizado em cópia, threading JMAP/IMAP externo e testes com clientes reais ainda faltam.`

`EVIDENCE: 2026-12-14, apps/web/src/server/public-api/hono.ts + hono.api.test.ts + docs/dz23/PUBLIC-API.md -> o endpoint /api/v1/doc passou a publicar contrato OpenAPI 3.1 com identidade DZ23SEND e limite explícito entre aceite HTTP, aceite no MX e Inbox; suíte API direcionada passou 6/6, typecheck web e ESLint direcionado passaram exit 0. SEND-001 avança de NOT_TESTED para PARTIAL; as rotas de envio continuam exigindo execução integrada e revisão independente para PASS.`

`EVIDENCE: 2026-12-14, commit 3e5d19434e8550f425d35292f380997ee5275e6b + GitHub Actions Web Tests #277 (run 49436921486) -> typecheck, lint, manifest, change control, egress, autoridade, topologia, disclosure, secrets, supply-chain, SBOM, Trivy, ARM64, MCP, produção, migrations, unit, tRPC, API e integração terminaram completed/success. O contrato OpenAPI 3.1 foi aceito pelo CI completo.`

`EVIDENCE: 2026-12-14, mailbox-provisioning-reconciliation.ts + stalwart-jmap.ts + mailbox-provisioning-reconciliation.unit.test.ts + instrumentation.ts -> detector compara inventário canônico Postgres com contas administrativas Stalwart e identifica conta ausente, conta de caixa desativada ainda presente, endereço divergente e conta órfã; 2/2 testes focados, typecheck e ESLint direcionado passaram exit 0. Job BullMQ periódico foi ligado somente ao modo DZ23_MAILBOX_STORE=stalwart e é diagnóstico, sem destruição automática. ARC-004 avança de NOT_TESTED para PARTIAL; saga DB↔Stalwart já existente, mapas/rotas inbound e ensaio integrado com store real ainda exigem homologação.`

`EVIDENCE: 2026-12-14, fixture descartável docker/mail-own/probe-stalwart-provision.ps1 -SearchCount 1 -KeepResources + DZ23_STALWART_E2E=true RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/stalwart-jmap.integration.test.ts -t "lists provisioned mailbox accounts" -> probe real aprovou TLS 1.2/1.3, HTTPS/JMAP, duas contas, quota, FTS pt-BR, isolamento cross-account, restore, IMAP TLS e ManageSieve; o teste novo consultou x:Account/get + x:Domain/get e encontrou a conta provisionada (1 passed, 4 skipped pela seleção). Teardown removeu containers e volumes efêmeros. ARC-004 permanece PARTIAL: falta falha intermediária da saga com rollback/reconciliação DB e prova Postfix map/inbound no mesmo cenário.`

`EVIDENCE: 2026-12-14, mailbox-provisioning-saga.ts + mailbox-provisioning-saga.unit.test.ts + mailbox.ts -> saga agora encapsula provisionamento externo seguido de persistência canônica no Postgres; falha da persistência dispara delete compensatório, falha da compensação é encaminhada ao logger sem substituir o erro original. Teste unitário direcionado aprovou 3/3, typecheck web, ESLint direcionado e git diff --check terminaram exit 0. ARC-004 permanece PARTIAL: ainda faltam ensaio integrado de falha intermediária com Postgres/Stalwart real e prova Postfix map/inbound no mesmo cenário.`
