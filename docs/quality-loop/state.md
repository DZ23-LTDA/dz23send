# Quality loop state — DZ23SEND

## 2026-12-26 — CI verde do boundary de autenticação

- **EVIDENCE:** GitHub Actions Web Tests run `51907585008`, SHA
  `43cc2c09e68c3b9639dff97576777cca21ac1358`, terminou `completed/success`.
- **Gates:** typecheck, lint, manifesto, change-control, segurança/supply-chain,
  ARM64, MCP, build de produção, unit, tRPC, API e integração passaram.
- **Correção validada:** callback de login por e-mail sem verificação real é
  rejeitado; solicitação inicial de magic link continua distinta do login.
- **Limite:** o CI verde valida o bloco publicado, mas não promove SEC-004/SEC-006
  a `PASS` sem revisão independente e não altera o percentual geral de
  **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**.

## 2026-12-26 — boundary de verificação do login por e-mail

- **Implementado:** o callback de autenticação distingue a solicitação inicial
  de magic link da conclusão do login. A conclusão via provider `email` agora
  exige `email` presente e `emailVerified` com `Date` válido; callback sem essa
  prova retorna `false` antes de criar sessão. OAuth não é afetado por essa
  regra.
- **Teste de falha:** `apps/web/src/server/auth.unit.test.ts` cobre solicitação
  inicial permitida, callback não verificado rejeitado, timestamp inválido
  rejeitado e timestamp válido aceito.
- **Evidência local:** `pnpm --filter web exec vitest run -c
  vitest.unit.config.ts src/server/auth.unit.test.ts` — 1 arquivo / 22 testes
  PASS; Prettier e `git diff --check` PASS.
- **Limite:** ainda falta CI deste SHA e revisão independente; SEC-004/SEC-006
  permanecem `PARTIAL` e o percentual oficial não é promovido por este bloco.

- Evidência 2026-12-18 — SEC-002/Postfix: composição descartável saudável com
  Postfix em `ReadonlyRootfs=false`, `no-new-privileges:true`, volume de logs
  RW e fila vazia. Probes de `cap_drop: ALL` e de capabilities mínimas falharam
  no `chown` de `/var/spool/postfix/hold`; alterações removidas sem commit.
  Artefato: `docs/dz23/SEC-002-POSTFIX-HARDENING-2026-12-18.md`. SEC-002 segue
  `PARTIAL` e o percentual oficial permanece 10,83%.

- Evidência 2026-12-18 — SEC-002/Postfix read-only bootstrap: configuração
  runtime em `/run/postfix`, fila persistente em `postfix-spool`, rootfs
  somente leitura, `cap_drop: ALL` e capabilities explícitas. Fixture real
  confirmou Postfix saudável, SMTP `220/250/250/221`, fila vazia e restart
  saudável. Artefato: `docs/dz23/SEC-002-POSTFIX-HARDENING-2026-12-18.md`.
  SEC-002 continua `PARTIAL` por hardening uniforme, seccomp, produção e
  Oracle pendentes; percentual oficial permanece 10,83%.

- Probe negativo 2026-12-18 — SEC-002/Rspamd ARC init: `read_only` +
  `cap_drop: ALL` no `rspamd-arc-key` falhou com `EACCES` ao criar
  `/var/lib/rspamd/arc`; alteração revertida sem commit. O usuário `node` e o
  volume root-owned exigem ownership provisionado antes de qualquer hardening.

- Evidência parcial 2026-12-17 — COM-001: benchmark datado criado com fontes oficiais de Resend, ImprovMX, Google Workspace, Zoho Mail, Migadu, Postmark e Amazon SES; preços, limites e escopo foram registrados sem claim de deliverability ou paridade. COM-001 promovido de NOT_TESTED para PARTIAL; revisão Product/Finance, modelo de custo Oracle e aprovação de preço continuam pendentes. Contagem atual: 13 PASS / 83 PARTIAL / 24 NOT_TESTED; progresso estrito 10,83%.

- Reconciliação de matriz 2026-12-17 — TST-004: `docs/dz23/TST-004-AUTONOMY-2026-12-17.md` já registrava probe local de egress e `pnpm egress:verify` com exit 0; a matriz foi corrigida de NOT_TESTED para PARTIAL. A evidência não prova pcap/nftables/OCI, máquina limpa ou produção. Contagem: 13 PASS / 81 PARTIAL / 26 NOT_TESTED; progresso estrito permanece 10,83%.

- Evidência parcial 2026-12-17 — BIL-007: fixture descartável Postgres/Valkey em portas 55430/56381 aplicou 84 migrations; integração real de cobrança manual passou 2 arquivos/3 testes e unitários direcionados 3 arquivos/14 testes, cobrindo idempotência, ledger/outbox/auditoria, entitlements independentes, tolerância, suspensão, reativação e estorno. Artefato: `docs/dz23/BIL-007-STRIPE-CONTINGENCY-2026-12-17.md`. BIL-007 promovido de NOT_TESTED para PARTIAL; ainda falta egress bloqueado durante os fluxos completos de e-mail, pcap e homologação Oracle. Contagem: 13 PASS / 80 PARTIAL / 27 NOT_TESTED; progresso estrito 10,83%.

- Bloqueio externo 2026-12-17 — Gate 3 Forward: `probe-dual-route-e2e.ps1 -ProjectName dz23-demo-forward -NoBuild` acionou build de imagens ausentes e ficou sem progresso observável; tentativa interrompida e cleanup confirmou zero recursos do projeto/Stalwart temporário. Não contar como PASS/FAIL funcional; repetir com imagens pré-construídas ou BuildKit/registry responsivo.

- Evidência parcial 2026-12-17 — Gate 3 Forward: o probe foi corrigido para usar `docker compose up --no-build` quando recebe `-NoBuild`. Com tags locais de inbound/postfix/mail-web, o fluxo retornou `status=PASS`, com SRS/ARC, preservação de conteúdo assinado, revogação sem entrega, mailbox Stalwart exatamente uma mensagem e cleanup zero. Artefato sanitizado: `docs/dz23/FWD-E2E-2026-12-17.md`; o bloqueio de imagem ausente foi resolvido localmente, mas FWD-006, homologação externa e revisor independente continuam pendentes.

- Evidência parcial 2026-12-17 — Gate 2 Send: `probe-send-mx-e2e.ps1` executou outbox → worker → Postfix → MX controlado, com 1 transação capturada e outcomes accepted/deferred/bounced. Política SEND-005 observada: queue_run_delay=300s, minimal_backoff=30m, maximal_backoff=4h, maximal_queue_lifetime=5d e bounce_queue_lifetime=5d. Cleanup validado; Send permanece PARTIAL até homologação externa/Oracle e execução completa de TST-007.

- Evidência 2026-12-17 — bootstrap TST-007/TST-001 em portas descartáveis: duas execuções idempotentes criaram 2 tenants e 20.000 mensagens, com 84 migrations; inbound 46/46, smtp-server 31/31 e web kill-switch/forwarding/outbox 32/32 passaram. Teardown confirmou zero containers/volumes e portas fechadas. O harness foi corrigido para remover usuários órfãos da própria tag; o demo completo continua pendente.

- Atualização 2026-12-17 — TST-007: criado `docs/dz23/TST-007-DEMO.md` com roteiro de demonstração único para Send/Forward/Mailbox, dois tenants sintéticos, recusas, replay, kill switches e teardown. O artefato está versionado e no manifesto; execução pelo proprietário ainda pendente, portanto TST-007 permanece NOT_TESTED.

- Evidência 2026-12-17: suítes `inbound` 5 arquivos/46 testes, `smtp-server` 7 arquivos/31 testes e testes focais de `forwarding-router` + `mailbox-search` 2 arquivos/6 testes passaram. Escopo local aprovado; requisitos externos continuam PARTIAL/NOT_TESTED conforme matriz.

- Atualização 2026-12-17 — commit `93c4a63`: `createDraft` passou a persistir a projeção normalizada `MailboxMessage.searchText`; regressão integrada cria rascunho com `Ação` e consulta `acao`. Typecheck, lint, unitário 3/3 e CI push/PR passaram. F0-S10 segue `PARTIAL` por stemming amplo, corpus/revisão independente e ARM64 pendentes.

- Data: 2026-12-13
- Fase: F0/F1 — transporte próprio e webmail em execução
- Branch: `dz23/main` / publicação `codex/dz23send-v5-f0`
- HEAD: `e129805cdfac0ba7028d9f5368ceed4d4926eca8` (`feat: make Stalwart SENT imports retry-safe`)
- Status: `🌗 IN_PROGRESS`
- Próxima fatia: integrar labels e envio/rascunho com JMAP (incluindo upload de anexos), depois executar o E2E da rota autenticada contra um runtime Stalwart configurado e fechar IMAP/JMAP. F0 externo/ARM64 segue separado.

## Atualização 2026-12-13 — layout semântico do dashboard

- ✅ Removido o `<main>` interno redundante de `apps/web/src/app/(dashboard)/dasboard-layout.tsx`; `SidebarInset` permanece como único `<main>`.
- ✅ Typecheck, ESLint direcionado e `git diff --check` passaram.
- ⚠️ Build completo não foi certificado neste shell: após Prisma gerar o client, o Next.js exigiu variáveis de ambiente obrigatórias ausentes.
- ✅ Build web repetido com variáveis sintéticas de validação: `pnpm turbo build --filter=web` terminou com `3 successful, 3 total`, incluindo a rota `/mailbox`.
- ✅ Suítes locais: unidade `81 arquivos/645 testes` e tRPC `9 arquivos/43 testes` aprovados.
- ✅ Gitleaks em container descartável: `798 commits` verificados, `no leaks found`.
- ✅ Integração completa local: `66 migrations`, `20 arquivos`, `49 testes passed`, `1 skip esperado`; Postgres/Redis descartáveis foram encerrados após o teste.
- ✅ Suíte API: `12 arquivos/89 testes` aprovados.
- ✅ Lint global: `6 tarefas` aprovadas; manifesto de evidências gerado/verificado com `5 entradas`.
- ✅ MCP: `4 arquivos/10 testes`, build e typecheck aprovados.
- ✅ Mailbox runtime: viewport mobile `390x844` e desktop `1440x900`, sem overflow horizontal, único `<main>` e controles nomeados.
- ✅ Workflow ampliado com lint global, manifesto de evidências e Gitleaks antes do build/testes.
- ✅ Kill switches globais independentes para Send, Forward e Mailbox no enforcement de entitlements.
- ✅ Kill switch verificado no enforcement real: módulo desligado é recusado antes da consulta ao store; módulos habilitados continuam consultando entitlement.
- ✅ Integração completa repetida após kill switches: `20 arquivos/49 testes`, `1 skip esperado`, sem migration pendente.

## Verificado

- ✅ F0-01: clone local da tag `v1.11.0`, branch `dz23/main`, remote `upstream`.
- 🟣 F0-02: ZIP não é requisito do objetivo vigente; trabalho segue sem ele.
- ✅ F0-03: inventário formal registrado em `docs/dz23/ORIGEM.md`.
- ✅ M0 parcial: instalação, migration vazia, infraestrutura, unit, API, integração, typecheck e build com ambiente sintético verificados; avisos/lint upstream permanecem.
- 🌗 M1 parcial: tenants, API/SMTP, outbox, aliases, destinos, entidades de caixas, drafts, UI webmail, resposta/encaminhamento e adaptador SMTP próprio têm base local; store canônico Stalwart mediado, MX integrado e sincronização JMAP/IMAP ainda não implementados.
- 🌗 Store parcial: provisionamento JMAP server-side, identidade de conta, credencial cifrada, projeção `Mailbox/get`/`Email/query`/`Email/get`, labels e mutação de flags/pastas via `Email/set` foram implementados atrás de `DZ23_MAILBOX_STORE=stalwart`; anexos, envio e E2E completo ainda faltam.
- 🌗 Store parcial: anexos recebidos passam por download JMAP, validação e storage privado; draft, respostas e encaminhamento publicam MIME bruto e cópia SENT no JMAP via `Email/import`, com Message-ID/chave determinística e reconciliação paginada; vínculo de anexo agora confere o objeto real, e E2E de labels/upload/download no RustFS S3-compatible passou, mas o E2E completo ainda falta.
- 🌗 SRS parcial: núcleo local de envelope sender com HMAC tenant-scoped, rotação e expiração possui teste unitário; o dual-route agora prova mutação do MAIL FROM no caminho Postfix/Rspamd, ARC local e preservação MIME; retorno SMTP e interoperabilidade externa ainda faltam.
- 🌗 SRS parcial: boundary SMTP captura MAIL FROM, o worker gera SRS tenant-bound e a fixture sela ARC com chave efêmera; retorno SRS, DSN/backscatter e MX público ainda faltam.
- 🌗 Catch-all parcial: opt-in por tenant, tarpit e rate limit local por tenant/IP com rejeição SMTP 451 antes de DATA estão testados; autoridade compartilhada, tarpit distribuído e hardening de produção ainda faltam.
- 🌗 Pipeline inbound parcial: hooks locais em ordem fixa connection/recipient/SPF/DKIM/DMARC/Rspamd/AV/quarantine estão testados antes do spool; motores externos, DNSBL, limites distribuídos e quarentena durável ainda faltam.
- 🌗 Quarentena parcial: armazenamento local atômico/idempotente e take para release/re-scan estão testados; job/UI de moderação, retenção, autoridade compartilhada e integração com motores externos ainda faltam.
- 🌗 Quarentena parcial: release at-least-once mantém registro em falha e remove após entrega; job/UI de moderação, retenção/expiração, autoridade compartilhada e integração com motores externos ainda faltam.
- 🌗 Evidência parcial: `scripts/evidence-manifest.mjs` gera/verifica SHA-256 de cinco artefatos documentais sanitizados; manifest de todas as execuções, armazenamento externo e revisor independente ainda faltam.
- 🌗 Licenças/SBOM parcial: `runtime-components.spdx.json` registra Rspamd, Stalwart e Valkey em SPDX-2.3; notices, corresponding source, dependências completas e revisão jurídica ainda faltam.
- 🌗 Compatibilidade de cache/fila parcial: compose testing/dev/prod/mail-own usa Valkey 8.1-alpine fixado por digest, mantendo `REDIS_URL`/protocolo; PONG e testes de aliases/outbox passaram, mas ARM64, carga e produção ainda faltam.
- 🌗 Integração web: suíte completa contra Postgres + Valkey passou com 12 arquivos/33 testes, 1 skip esperado; a corrida do reconciliador foi tornada determinística nas invariantes, mantendo carga/failover/produção pendentes.
- 🌗 Outbox/caos: teste real parou Valkey após staging, recuperou a intenção diretamente do Postgres e restaurou o container; perda de Redis durante DATA, worker/MTA e replay ambíguo completo ainda faltam.
- 🌗 Importação de aliases parcial: parser CSV estrito com normalização, deduplicação e limites possui teste unitário; persistência transacional sem bypass de verificação, cutover MX paralelo e rollback ainda faltam.
- 🌗 Importação de aliases parcial: endpoint admin tenant-scoped agora usa transação aditiva/idempotente e só liga destinos verificados; execução real no banco/fixture, ingestão paralela, cutover MX e rollback ainda não foram verificados.
- 🌗 Importação de aliases parcial: fixture Postgres/Redis aplicou 61 migrations e aprovou idempotência, isolamento tenant-scoped e rollback por destino não verificado; ingestão paralela, cutover MX e rollback DNS ainda faltam.
- 🌗 Cutover MX parcial: coordenador local exige etapa PARALLEL, ativa somente após ela e preserva previousMx para rollback; DNS/MX público, ingestão paralela real e rollback externo ainda faltam.
- 🌗 Cutover MX parcial: estado agora persiste em JSON atômico e sobrevive a restart local; store compartilhado, DNS/MX público, ingestão paralela real e rollback externo ainda faltam.
- 🌗 Outbox webmail: `MailboxMessage.sendKey`/`outboundEmailId` e `Email.mailboxSendKey` tornam retries de draft/reply/reply-all/forward reutilizáveis e mantêm a mensagem pendente até a cópia SENT; reconciliação automática de pendências antigas e E2E autenticado ainda faltam.
- 🌗 Outbox webmail: o reconciliador com lease/contador agora varre pendências cujo Email está `SENT` e publica a cópia JMAP; só roda com `DZ23_MAILBOX_STORE=stalwart` + Redis. E2E autenticado permanece não aceito.
- ✅ Cliente JMAP: runtime Stalwart v1.2.4 efêmero passou provisionamento, criação, busca, keywords e destroy; o aceite é do cliente/fixture, não do webmail autenticado.
- ✅ Build web: `pnpm turbo build --filter=web` passou 4/4 após a integração; `/mailbox` e `/login` foram compiladas.

## Não verificado

- ⚠️ Node 24.22.3 não está ativo; pnpm 11.11.0 foi executado via npx.
- ⚠️ lint root falha no pacote upstream `usesend-js` por `eslint` ausente no contexto do pacote.
- 🌗 F0: lab amd64 saudável; escolha e operação integrada dos motores próprios ainda não aceita.
- ⬜ F1: armazenamento canônico de caixas, webmail, JMAP/IMAP, antispam e MTA próprio.
- BLOCKED_BY_EXTERNAL_DEPENDENCY: Oracle, domínio, firewall/NSG, IP/PTR e testes SMTP externos.

## Evidência

EVIDENCE: `git -C app status --short --branch` → branch `dz23/main`, publicação `codex/dz23send-v5-f0`; antes da fatia atual, worktree limpo em `cae137e`.

EVIDENCE: `git -C app log -1; git ls-remote dz23 refs/heads/codex/dz23send-v5-f0` → HEAD local e publicação confirmados em `cae137ebb5f42939e590d2bcdca5db29adef26b8` antes da fatia atual.

EVIDENCE: `vitest stalwart-jmap.unit.test.ts; pnpm --filter web typecheck; prisma migrate deploy em Postgres descartável` → 3/3 testes, typecheck exit 0 e 56 migrations aplicadas; projeção fake passou, integração JMAP real e mutações continuam não verificadas.

EVIDENCE: `docker compose ... up -d --force-recreate --no-build mail-web; Invoke-WebRequest http://127.0.0.1:3000/login` → `FROM_EMAIL` fixture-only habilitou o provider e `/login` respondeu HTTP 200; tela visual renderizada, sem autenticação ou mailbox E2E aceitos.

EVIDENCE: `pnpm test:web:integration:full` → 7 arquivos e 25 testes aprovados; compose de teste removido.

EVIDENCE: `pnpm test:web:integration:full` → 9 arquivos, 29 testes aprovados e 1 skip; 58 migrations aplicadas e teardown limpo.

EVIDENCE: runtime Stalwart v1.2.4 efêmero + vitest `stalwart-jmap.integration.test.ts` → 1/1; `Email/import` com estado stale falhou de forma controlada e reconciliação por Message-ID encontrou o objeto existente.

EVIDENCE: vitest `stalwart-jmap.unit.test.ts` + `pnpm --filter web exec tsc --noEmit` → 5/5 e exit 0.

EVIDENCE: `pnpm test:web:integration:full` → 59 migrations aplicadas, 9 arquivos, 29 testes aprovados e 1 skip; teardown limpo.

EVIDENCE: vitest `email-service.unit.test.ts`, `mailbox-recipients.unit.test.ts`, `stalwart-jmap.unit.test.ts` → 29/29; o teste novo confirma que uma chave de caixa existente não cria nem enfileira outro Email.

EVIDENCE: vitest `mailbox-send-reconciler.unit.test.ts` → 3/3; `pnpm --filter web exec tsc --noEmit` → exit 0; o reconciliador não antecipa SENT, usa lease e registra falhas.

EVIDENCE: `pnpm test:web:integration:full` → 60 migrations aplicadas, 9 arquivos, 29 testes aprovados e 1 skip; teardown limpo.

EVIDENCE: `pnpm test:web:integration:full` → 60 migrations aplicadas, 10 arquivos, 30 testes aprovados e 1 skip; integração do reconciliador confirmou claim único em corrida.

EVIDENCE: `pnpm test:web:integration:full` → 60 migrations aplicadas, 11 arquivos, 31 testes aprovados e 1 skip; `mailbox.trpc.integration.test.ts` confirmou sessão/membership, falha JMAP e retry de draft até SENT.

EVIDENCE: `pnpm --filter @dz23/inbound test` e `pnpm --filter @dz23/mcp-server test` → 4 e 5 testes aprovados.

EVIDENCE: `Get-Content GOAL-DZ23SEND-V5.txt`, `PLANO-MESTRE-DZ23SEND-V6.md` e `MATRIZ-DZ23SEND-V6.csv` → runtime próprio obrigatório; gates F0–F4 e status operacionais permanecem abertos.

EVIDENCE: `SKIP_ENV_VALIDATION=true NODE_ENV=production REDIS_URL=redis://127.0.0.1:6379 NEXTAUTH_URL=http://localhost:3000 pnpm turbo build --filter=web` → 4 tarefas concluídas, exit 0, com avisos upstream.

EVIDENCE: `pnpm exec node -e "...nodemailer..."` em `127.0.0.1:11025` → Postfix aceitou fixture e registrou queue-ID `A69692E487A`; teste externo e integração DZ23-ID ainda pendentes.

EVIDENCE: `pnpm --filter @dz23/inbound run build` + `pnpm --filter @dz23/inbound exec vitest run` → build exit 0 e 2 arquivos/6 testes aprovados; boundary local de inbound/spool durável recuperado para fonte rastreável. Integração SMTP/MX não foi inferida.

EVIDENCE: `apps/inbound/src/index.unit.test.ts` executado com `tsc` e Vitest direto após `pnpm install --frozen-lockfile --offline --ignore-scripts` → sessão SMTP local real aceitou DATA, persistiu por destinatário e o worker entregou; RCPT desconhecido foi 550 e DATA excedente 552; 5/5 testes, sem erro não tratado.

EVIDENCE: `docker compose -f docker/mail-own/compose.yml build inbound postfix` + `up -d --force-recreate --wait inbound rspamd postfix` + Nodemailer em `127.0.0.1:11025` → Postfix correlacionou queue-ID `D03A61DF17F` ao relay `inbound[172.25.0.5]:10025`, status `sent`, fila vazia e spool persistido por tenant/destinatário; MX público e filtros completos permanecem fora do aceite.

EVIDENCE: `POSTFIX_INBOUND_RECIPIENTS=inbox@example.test` com regexp access map + Nodemailer para `unknown@example.test` → Postfix `NOQUEUE: reject` no RCPT, cliente `EENVELOPE`/`554 5.7.1` com causa `550 5.1.1`, sem queue-ID e sem entrega ao inbound.

EVIDENCE: `tsc -p apps/inbound/tsconfig.json` + `vitest run apps/inbound/src` → 6/6; write lock do spool preservou dois enqueues concorrentes e manteve o contrato at-least-once.

## Atualização 2026-12-13

- ✅ Probe Stalwart v1.2.4 repetido com fixture descartável: JMAP HTTPS, TLS 1.2/1.3, provisionamento, quota, FTS pt-BR, isolamento, restore, IMAP TLS e ManageSieve passaram.
- ✅ Build web com ambiente local descartável concluiu 4/4 tarefas e compilou `/mailbox`.
- ⚠️ O build coletou páginas sem Redis disponível e emitiu `ECONNREFUSED` repetido dos workers; a saída final foi 0, mas o ensaio não é runtime saudável.
- ⚠️ Lint global segue bloqueado por dívida herdada: 2 erros de parser em scripts `.mjs` não incluídos no tsconfig e 223 avisos espalhados pelo upstream.

EVIDENCE: `.\\docker\\mail-own\\probe-stalwart-provision.ps1 -SearchCount 1` → todos os booleanos de aceite `True`; fixture destruída no `finally`.

EVIDENCE: `pnpm build:web` com `DATABASE_URL`, `NEXTAUTH_*` e `REDIS_URL` locais → 4/4 tarefas, compilação e rotas concluídas; `ECONNREFUSED` em Redis durante page data.

EVIDENCE: `docker compose -f docker/testing/compose.yml up -d --wait` + `pnpm build:web` com Redis/Postgres descartáveis → 4/4 tarefas concluídas sem `ECONNREFUSED` de Redis; `down -v` executado.

EVIDENCE: `apps/web/scripts/mailbox-e2e-seed.mjs` + servidor Next.js de produção + Playwright → sessão sintética autenticada abriu `/mailbox`, mensagem/conversa renderizou, rascunho apareceu em Rascunhos, favorito/filtro funcionaram, viewport 390x844 não teve overflow e console terminou sem erros; store Postgres, não Stalwart.

EVIDENCE: `docker/mail-own/start-mailbox-e2e.ps1` + Playwright → `e2e@probe.example.test` foi criada pela UI com `DZ23_MAILBOX_STORE=stalwart`; Postgres registrou `storeAccountId`, credencial cifrada e `storeProvisionedAt`.

EVIDENCE: `stalwart-e2e-inject.mjs` + reload do webmail → mensagem criada via `Email/set` no Stalwart apareceu na INBOX local; `stalwart-e2e-verify.mjs` confirmou mensagem remota e keyword `$flagged` após favorito na UI.

EVIDENCE: `stalwart-e2e-imap.mjs` → login/select e busca por assunto passaram na porta IMAP TLS 19994 para a mesma credencial de mailbox; fixture e processo web foram encerrados.

EVIDENCE: `vitest stalwart-jmap.unit.test.ts` → 6/6; keywords `dz23-label-<id>` têm round-trip determinístico, keywords JMAP externas são preservadas na mutação e labels conhecidas são reprojetadas para `MailboxMessageLabel` durante sync.

EVIDENCE: `pnpm build:web` → 4/4 tarefas concluídas; `start-mailbox-e2e.ps1` + Playwright com bundle recompilado → mailbox/label criadas pela UI e label aplicada ao email importado do Stalwart; consulta JMAP/Prisma → `localLabelApplied=True`, `remoteLabelApplied=True`; console → 0 erros.

EVIDENCE: `apps/web/src/app/(dashboard)/mailbox/page.tsx` + `pnpm build:web` com Postgres/Redis descartáveis → anexos de rascunho passam a ser listados/baixáveis na edição; build 4/4 e teardown limpo.

EVIDENCE: `docker/mail-own/start-mailbox-e2e.ps1` + Playwright + RustFS local bucket `dz23-e2e` → PUT assinado 200, anexo de 39 bytes listado na UI, metadata/key persistidos no Postgres e download com SHA-256 idêntico ao fixture; console do app sem erros (403 isolado no favicon do RustFS).

EVIDENCE: `pnpm --filter web exec tsc --noEmit --pretty false` → exit 0; `pnpm --filter web exec vitest run src/server/mail/stalwart-jmap.unit.test.ts` → 6/6; `git diff --check` → exit 0.

EVIDENCE: `mailbox-attachments.unit.test.ts` → 3/3; MIME com quebra de linha/formato inválido, traversal e chave fora do tenant são rejeitados; `addDraftAttachment` confere o tamanho do objeto S3 antes de persistir metadata.

EVIDENCE: `docker/mail-own/start-mailbox-e2e.ps1` + Playwright + RustFS → PUT e `addDraftAttachment` retornaram 200, objeto de 39 bytes foi conferido, metadata foi persistida, URL de download assinada abriu e browser console terminou sem erros; `pnpm build:web` → 4/4.

EVIDENCE: `apps/web/src/lib/email-preview.ts` + `email-preview.unit.test.ts` → 8/8; preview mantém CSP/sandbox e remove tags ativas, SVG/MathML/link/style, handlers, CSS URL/import e esquemas perigosos ofuscados por entidades, sem lançar com entidade numérica inválida; `pnpm build:web` → 4/4.

EVIDENCE: `mailbox-attachments.archive.unit.test.ts` + `stalwart-mailbox-sync.unit.test.ts` → 14/14 nos testes de arquivo/estrutura e mail; ZIP limitado por entradas, tamanho expandido, ratio e path, gzip limitado por expansão, MIME-part depth/count limitados; validação aplicada ao upload, sync Stalwart, envio e reconciliador; `pnpm build:web` → 4/4.

EVIDENCE: alias-service + migration `20261213170000_dz23_forwarding_token_expiry` -> FWD-005 parcial: verificação de destino com TTL de 24h, rotação de token não verificado, revogação administrativa tenant-scoped e limite de 10 destinos; unit 1/1, typecheck exit 0, diff-check limpo.

EVIDENCE HISTÓRICA, supersedida pelo listener local: a auditoria anterior não encontrou pipeline inbound rastreável para SRS/ARC/loop token/catch-all/MX cutover; a implementação atual cobre somente SMTP local → spool → routing. FWD-002/003/006/008 e C12 continuam NOT_TESTED, e FWD-001/004/005/007 continuam PARTIAL.

EVIDENCE: `apps/web/src/server/service/forwarding-router.unit.test.ts` -> 3 testes; núcleo puro de roteamento implementa token HMAC vinculado a tenant/mensagem, histórico, limite de hops, deduplicação e apenas destinos verificados; a integração MX/Postfix continua ausente.

EVIDENCE: `pnpm --filter web run test:unit` -> 63 arquivos / 583 testes aprovados; `pnpm build:web` com env descartável e `NODE_ENV=production` -> 4/4 tarefas e 11 páginas estáticas; `git diff --check` -> exit 0.

## E2E autenticado DZ23 Mailbox — 2026-12-13

- ✅ Fixture Stalwart/Redis/Postgres: tenant sintético autenticado criou mailbox, label e draft pela UI real; o draft foi reencontrado em Rascunhos.
- ✅ Cross-viewport: desktop 1280×720, tablet 768×1024 e mobile 390×844 sem overflow horizontal; Tab encontrou foco visível.
- ✅ Branding/Docs: shell exibiu DZ23 e `/docs` local respondeu com Documentação DZ23; console final sem erros.
- ⚠️ Limites: Playwright MCP usou Chromium/emulação de viewport; não é Safari/iOS físico, não prova entrega externa, Oracle, carga ou F4.

EVIDENCE: `start-mailbox-e2e.ps1` + Playwright real + screenshots nomeados -> `mailbox.create` 200, `mailbox.createLabel` 200, `mailbox.createDraft` 200, Rascunho visível, `horizontalOverflow=false` nos três viewports e console final 0 erros.

## E2E Stalwart autenticado — 2026-12-13

- ✅ A UI criou `e2e@probe.example.test` contra o store Stalwart restaurado; a identidade foi persistida com credencial cifrada.
- ✅ Mensagem criada por `Email/set` apareceu na INBOX; favorito foi refletido localmente e no keyword remoto `$flagged`.
- ✅ Resposta pelo webmail terminou com `Resposta enviada`; a linha SENT ficou persistida com `storeEmailId` e `outboundEmailId`.
- ✅ IMAP TLS autenticou na porta local 19994 e encontrou o assunto injetado.
- ⚠️ Limites: fixture efêmera, sem entrega MX/TCP25 externa, Oracle, carga ou label/anexo nesta execução; o primeiro ensaio 18444 foi uma falha de endpoint do runner, corrigida para o container restaurado em 18445.

EVIDENCE: `start-mailbox-e2e.ps1` + Playwright + `stalwart-e2e-inject.mjs` + `stalwart-e2e-verify.mjs` + `stalwart-e2e-imap.mjs` -> `accountIdPresent=true`, `emailIdPresent=true`, `remoteMessageFound=true`, `remoteStarred=true`, `loginAndSelectOk=true`, `messageFound=true`; UI reportou `Resposta enviada`.

## Forward local autenticado — 2026-12-13

- ✅ Fixture própria subiu com Postgres, Redis, Postfix, inbound, Rspamd, Stalwart e sink.
- ✅ SMTP aceitou `inbox@example.test`; o snapshot assinado do alias foi sincronizado pelo inbound.
- ✅ A mensagem atravessou o boundary local e chegou ao sink; `ForwardingDelivery` ficou `COMPLETED` com `attempts=1`.
- ⚠️ Limite: boundary local apenas; MX público, DNS, SRS/ARC/DSN e TCP25 externo permanecem fora deste ensaio.

EVIDENCE: `docker compose -p dz23-forwarding ... up -d --build --wait` + `seed-forwarding-fixture.mjs` + `probe-forwarding-e2e.ps1` + logs Postfix/sink + Prisma -> queue-ID `215744A1BB6`, sink com `Subject: DZ23 forwarding E2E`, delivery `COMPLETED/1`; `down -v` executado.

## MCP opcional somente leitura — 2026-12-13

- ✅ Servidor HTTP `/mcp` com autenticação Bearer delegada à API DZ23 e cinco ferramentas read-only.
- ✅ Testes de autenticação, sanitização de erro, boundary HTTP e build/typecheck passaram.
- ⚠️ Cliente externo, revogação/escopo em runtime e isolamento entre dois tenants ainda exigem homologação de integração; mutações não foram implementadas.

EVIDENCE: `pnpm --filter @dz23/mcp-server test` + `build` + `tsc --noEmit` -> 3 arquivos / 9 testes, ESM build e typecheck sem erros.

EVIDENCE: `pnpm --filter @dz23/mcp-server test` -> 4 arquivos / 10 testes; cliente oficial MCP contra API fixture local confirmou isolamento entre tenantA/tenantB e rejeição funcional de chave revogada/sem escopo. API web/Postgres real ainda não homologada.

EVIDENCE: `docker compose -f docker/testing/compose.yml up -d --wait` + `pnpm --filter web test:integration:prepare` + `RUN_INTEGRATION=true vitest ... mcp.integration.test.ts` -> 65 migrations e 1/1 teste contra public API Hono/Postgres/Redis real; dois tenants persistidos isolados e chave revogada recusada; teardown `down -v` executado.

EVIDENCE: `migration 20261213210000_add_mcp_read_permission` + integração MCP real -> 66 migrations; `MCP_READ` conseguiu leitura pelo MCP e foi bloqueada em POST/mutação com HTTP 403.

EVIDENCE: API keys UI + `pnpm --filter web typecheck` + ESLint direcionado + `pnpm turbo build --filter=web` -> criação/listagem de `MCP_READ` compilada; segredo continua exibido somente na criação e o rótulo informa read-only.

EVIDENCE: `api-key-security.trpc.test.ts` -> 3/3; membro é bloqueado antes de criar chave, admin cria `MCP_READ` e exclusão passa `teamId` ao service.

## UX e segurança da API pública — 2026-12-16

- ✅ Auditoria real do `/mailbox` em quatro viewports confirmou ausência de overflow, landmark principal único e nomes acessíveis para botões/campos.
- ✅ Axe-core 4.12.1 com WCAG 2.0 A/AA e WCAG 2.2 AA passou após correção das cores `muted-foreground` e `destructive`.
- ⚠️ LCP/FCP em Next dev não é evidência de orçamento de produção; teclado completo ficou não verificado por interferência do Next DevTools.
- ✅ API pública agora aceita somente o esquema canônico `Bearer <token>` e tem regressão para esquemas/campos extras.

EVIDENCE: browser real `http://127.0.0.1:3007/mailbox` -> 390x844, 768x1024, 1280x720 e 1440x900 sem overflow; axe 4.12.1 `wcag2a/wcag2aa/wcag22aa` -> 23 passes, 1 incomplete, 0 violations após correção; console -> 0 errors.
EVIDENCE: `pnpm --filter=web exec vitest run -c vitest.api.config.ts src/server/public-api/auth.api.test.ts` -> 1 arquivo/6 testes; `pnpm --filter=web exec tsc --noEmit`, `pnpm --filter=web lint` e `git diff --check` -> exit 0.

## Mailbox Gmail-like — 2026-12-13

- ✅ Compositor de novo rascunho agora coleta destinatários e preserva validação server-side.
- ✅ Detalhe permite marcar lida/não lida, arquivar, enviar para spam, lixeira e restaurar na entrada; lista aceita Enter/espaço e expõe estados de carregamento/erro.
- ⚠️ A fatia não substitui auditoria WCAG/axe, leitor de tela, E2E de cada ação ou teste de performance C09.

EVIDENCE: `pnpm --filter web typecheck` + `SKIP_ENV_VALIDATION=true NODE_ENV=production REDIS_URL=redis://127.0.0.1:6379 NEXTAUTH_URL=http://localhost:3000 pnpm turbo build --filter=web` -> typecheck exit 0, build web 3/3 tarefas, rota `/mailbox` compilada; avisos upstream jsx-email/url.parse permanecem.

## Performance de produção do webmail — 2026-12-16

- ✅ O layout do `/mailbox` reserva espaço responsivo para filtros e etiquetas carregados após `mailbox.list`, removendo o deslocamento cumulativo medido no primeiro ensaio.
- ✅ Build de produção executado com `pnpm turbo build --filter=web` (exit 0). Warnings de `jsx-email`/`url.parse` permanecem upstream e não bloquearam o build.
- ✅ Playwright autenticado em produção local, com fixture Postgres/Valkey e três viewports: LCP 424/172/144 ms e CLS 0,006/0,050/0,076 para mobile/tablet/desktop; todos dentro de LCP ≤ 2,5 s e CLS ≤ 0,1.
- ✅ Scroll width 375/753/1265 contra viewport 390/768/1280, `mainCount=1` e console com 0 erros. Trace local: `.playwright-mcp/traces/trace-1797392882320-cls-fixed.trace`.
- ⏳ UX-001 aguarda revisão independente antes de promoção na matriz; teclado completo e leitor de tela continuam fora desta evidência.

EVIDENCE: produção local `http://127.0.0.1:3008/mailbox`, sessão sintética autenticada, `pnpm turbo build --filter=web` exit 0, Playwright real nos três viewports, métricas LCP/CLS e trace acima. A fixture local não comprova Oracle, tráfego público ou produção.

CORRECTION/EVIDENCE: após manter a reserva de layout também em `1280px`, o novo build de produção terminou exit 0. Playwright autenticado mediu LCP `512/176/136 ms` e CLS `0,006/0,050/0,011` em mobile/tablet/desktop, com scrollWidth `375/753/1265`, main único e console sem erros. Auditoria manual limitada de teclado em mobile percorreu 45 Tab, com 0 controles visíveis sem nome e 44 focos visíveis. Trace MCP não foi preservado no filesystem local; leitor de tela, zoom/reflow e cobertura completa de diálogos permanecem pendentes. UX-001 permanece PARTIAL.

REVIEW: dois revisores independentes (`UX-REVIEW-001-READONLY-2026-12-16` e `REVIEW-UX-001-ADVERSARIAL-20261216-A`) confirmaram PARTIAL. Gaps aceitos: trace não auditável no workspace, axe com `incomplete=1`, ausência de leitor de tela/zoom/reflow e falta de budgets de renderização/busca; não promover WCAG 2.2 AA por axe isolado.

### 2026-12-16 — contingência de cobrança manual

- Implementado `ManualPayment` com referência global idempotente, valor em centavos, moeda BRL, plano, módulos, vigência e status.
- `confirmManualPayment` cria a assinatura com snapshot do catálogo, ativa somente os módulos selecionados e registra `MANUAL_PAYMENT_CONFIRMED` no audit log na mesma transação.
- Teste real em Postgres/Valkey descartáveis: 80 migrations, 1/1 teste aprovado; replay não duplica pagamento, assinatura ou auditoria; referência com payload divergente é rejeitada.
- Ainda não existe endpoint administrativo/UI nem fluxo de renovação, estorno ou reconciliação manual completo; os requisitos de billing permanecem PARTIAL/NOT_TESTED conforme checkpoint.
- Revisão adversarial corrigiu e testou corrida concorrente da mesma referência: o vencedor é reutilizado fora da transação abortada por unicidade, e replay compara também módulos e vigência.
- Criado `admin.confirmManualPayment` no `adminRouter`, protegido por `adminProcedure`, com validação Zod e actor da sessão; teste tRPC passou 10/10. A UI administrativa ainda não existe.
- Criado `manual-billing-lifecycle.ts` para grace de sete dias, suspensão, renovação por nova referência, reativação e estorno compensatório; fixture aplicou 81 migrations e passou 2/2. Endpoints `reconcileManualBilling` e `refundManualPayment` foram adicionados e o teste tRPC passou 11/11. Renovação automática/recibo fiscal seguem pendentes.

### 2026-12-16 — prova dual-route interrompida

- `docker/mail-own/probe-dual-route-e2e.ps1 -ProjectName dz23-dual-route-20261216 -NoBuild` foi executado com credenciais efêmeras para tentar provar forwarding + mailbox + SRS.
- O bootstrap/runtime Stalwart não apresentou conectividade observável nas portas locais 18082/18444/18445 durante a janela operacional; o processo terminou por interrupção controlada com exit 1.
- Verificação posterior não encontrou containers, volumes ou alteração no worktree. FWD-003, ARC-005 e SEND-004 permanecem sem promoção; a pendência é externa à lógica já testada.

### 2026-12-16 — suíte unitária serializada

- A execução completa paralela apresentou duas falhas de timeout no arquivo `own-smtp.unit.test.ts`, enquanto a execução focada do mesmo arquivo passou 3/3.
- Reensaio controlado com `vitest --pool=forks --maxWorkers=1 --no-file-parallelism` passou 97 arquivos/710 testes em 241,70s, exit 0, sem aumento de timeout e sem alteração de código.
- O registro de F0-S0 foi corrigido para declarar 5/7 hashes upstream iguais e 2 arquivos adaptados por mudanças DZ23 posteriores; naquele checkpoint o gate aguardava a reprodução comparável do baseline histórico.

### 2026-12-16 — F0-S0: baseline reproduzido

- Worktree isolado em `ab76204`, `pnpm install --frozen-lockfile` e Prisma Client normal concluíram sem erro.
- Sequência serializada: typecheck exit 0; API 12 arquivos/88 testes; tRPC 7/35; SMTP 3/20; unitários 48/528; integração com Postgres/Redis isolados 51 migrações, 7 arquivos/25 testes.
- Teardown da fixture terminou sem containers ou volumes remanescentes. O estado atual `fa40343` tem 97/710 unitários serializados e CI push/PR verdes.
- A evidência de baseline comparável está concluída; a promoção administrativa de F0-S0 na matriz externa ainda deve ser refletida sem promover requisitos independentes de infraestrutura/produção.

### Bloco 2026-12-16 — harness Stalwart e E2E dual-route

- Progresso oficial da matriz: `10,00%` (`12 PASS`, `66 PARTIAL`, `42 NOT_TESTED` em 120 requisitos).
- `probe-stalwart-provision.ps1 -SearchCount 1`: PASS, exit 0; TLS 1.2/1.3 e demais invariantes do probe confirmados.
- Melhoria local em `docker/mail-own/probe-stalwart-provision.ps1`: curl com `--connect-timeout`/`--max-time`, TCP bounded via `TcpClient` e retry de handshake TLS.
- `probe-dual-route-e2e.ps1`: FAIL/NOT_VERIFIED, exit 1 após interrupção controlada na construção implícita de imagens ausentes; nenhum requisito dual-route promovido.
- Recursos efêmeros do probe removidos; não há autorização para tratar o E2E como aprovado.

### Bloco 2026-12-16 — E2E dual-route em fixture limpa

- Execução com projeto `dz23-dual-route-e2e`, imagens já construídas e volumes novos: exit 0, `status=PASS`.
- Postfix aceitou duas tentativas com queue-IDs distintos; o sink encontrou exatamente uma mensagem correspondente e exatamente um envelope SRS tenant-bound.
- A verificação JMAP encontrou exatamente uma mensagem correspondente no INBOX Stalwart.
- Teardown `docker compose ... down -v --remove-orphans` removeu containers, redes e volumes do projeto; nenhuma promoção de FWD-003/SEND-004 foi feita.

### Bloco 2026-12-16 — ARC-005 local ampliado

### Bloco 2026-12-16 — FWD-003 preservação MIME no dual-route

### Bloco 2026-12-16 — ARC local integrado ao forwarding

- A fixture adicionou o módulo ARC do Rspamd e um init container Node que gera uma chave RSA PKCS#1 somente no volume efêmero `rspamd-data`; nenhuma chave privada ARC é versionada.
- Execução limpa do dual-route terminou exit 0/status PASS: `ARC-Seal`, `ARC-Message-Signature` e `ARC-Authentication-Results` presentes no sink, SRS tenant-bound, `allSignedContentPreserved=true`, recipient inválido rejeitado, revogação sem entrega e mailbox única.
- O scanner direcionado de secrets sobre `docker/mail-own/rspamd` terminou sem leaks; `docker compose config --quiet` passou.
- FWD-003 continua PARTIAL: ARC local e preservação MIME estão demonstrados, mas retorno SMTP real via SRS, DSN/backscatter e MX público ainda não estão implementados/verificados.

- `probe-forwarding-e2e.ps1` ganhou o modo `-IncludeSignedHeaders`, enviando `Reply-To` e `DKIM-Signature` determinísticos para a fixture.
- `probe-dual-route-e2e.ps1` agora verifica no sink `From`, `Reply-To`, `DKIM-Signature` e corpo sem alteração, além do envelope SRS; o retry usa Message-ID separado para manter o critério de unicidade da mailbox determinístico.
- Execução limpa do dual-route: exit 0/status PASS; `allSignedContentPreserved=true`, `exactlyOneSrsEnvelope=true`, recipient inválido rejeitado, revogação sem entrega e mailbox com `exactlyOneMatchingMessage=true`.
- FWD-003 permanece PARTIAL: a prova é local e determinística; ARC sealing/verification, retorno SMTP real via SRS, DSN/backscatter e MX público ainda não foram implementados ou verificados.

- O probe agora exige RCPT inválido rejeitado com `550 5.1.1` antes de DATA.
- A fixture remove o `ForwardingDestination` pelo serviço equivalente de revogação e coleta `routeDb.before/after`.
- Execução limpa: exit 0; alias e mailbox compartilharam `inbox@example.test`, o destino verificado foi removido, não houve entrega pós-revogação ao sink (`matchingRows=0`) e o INBOX manteve exatamente uma mensagem válida.
- ARC-005 permanece aceito apenas para o cenário local versionado; FWD-003 ainda não cobre ARC/DKIM/retorno SRS e SEND-004 ainda não cobre MX remoto TCP/25.

### Bloco 2026-12-16 — C06/MX controlado com estados mistos

- Commit publicado: `245b494`; push e Pull Request no mesmo SHA terminaram verdes (`49782704372` e `49782715446`).
- O receptor SMTP controlado responde `450`/`550` por destinatário; o Postfix real correlacionou `accepted`, `deferred` e `bounced` em três `DeliveryRecipient` com o mesmo queue-ID.
- Probe final `probe-send-mx-e2e.ps1` terminou exit 0; somente `accepted@example.test` atravessou o DATA final para o receptor TCP/25 controlado; teardown não deixou containers dos projetos descartáveis.
- C06/SEND-004 continuam sem promoção para produção: não há prova de DNS MX, TCP/25 externo, remote-accepted, PTR/rDNS, DSN/backscatter real ou homologação de provedores externos.

### Bloco 2026-12-16 — SEND-005 política Postfix explicitada

- A fixture mail-own passou a configurar explicitamente `queue_run_delay=300s`, `minimal_backoff_time=30m`, `maximal_backoff_time=4h`, `maximal_queue_lifetime=5d` e `bounce_queue_lifetime=5d` por variáveis de ambiente com defaults versionados.
- O probe hermético `dz23-send-mx-test-6/dz23-send-mx-mail-6` consultou os valores efetivos com `postconf -h`, executou o teste real de estados mistos 1/1 e terminou com teardown limpo.
- SEND-005 permanece NOT_TESTED: configuração local não prova múltiplos intervalos observados nem expiração de 4–5 dias em MX de teste.

### Bloco 2026-12-16 — migração de Zod sem dependência vulnerável direta

- `apps/web` passou a usar `zod@4.6.6`; `@hono/zod-openapi@1.6.4` e `@hookform/resolvers@7.0.21` foram atualizados para os contratos Zod 4.
- Schemas/formulários e routers que dependem da API legada usam `zod/v3`, subpath fornecido pelo próprio pacote Zod 4; schemas OpenAPI usam o adaptador Zod 4 e mantêm erros de validação com `name`/`issues` no hook padrão.
- Typecheck web e lint passaram; testes direcionados da API pública passaram 51/51. `pnpm audit --prod` agora reporta 0 high e 2 moderate transitivos de `semver`; SEC-001 permanece PARTIAL.

### Bloco 2026-12-16 — correção dos advisories transitivos semver

- `pnpm-workspace.yaml` adicionou overrides para `semver` 6.x → `6.3.2` e 7.x → `7.8.6`; `pnpm-lock.yaml` foi regenerado pelo pnpm.
- `pnpm audit --prod --json` reportou 0 moderate, 0 high e 0 critical.
- Typecheck web, lint web, API pública (5 arquivos/51 testes), manifesto, supply-chain e `git diff --check` passaram.
- A correção resolve os advisories conhecidos, mas não promove SEC-001: audit de dependências não substitui checklist ASVS L2, revisão independente e testes de runtime.

### Bloco 2026-12-16 — fencing de lease no forwarding

- `ForwardingDelivery` passou a persistir `leaseToken`; claim gera UUID novo e conclusões de sucesso/erro exigem `id + status + leaseToken`.
- Worker antigo que termina depois de um novo claim recebe `FORWARDING_LEASE_LOST` e não pode sobrescrever `transportId`, estado ou erro da tentativa atual.
- Migration `20261216170000_forwarding_delivery_lease_token` aplicada em fixture Postgres descartável; integração `forwarding-delivery.integration.test.ts` passou 3/3.
- Regressão unitária de fencing passou; typecheck, lint, Prisma validate/format passaram.
- FWD-007/C06 permanecem PARTIAL: falta o ensaio combinado real de falha mailbox + forwarding e prova de operação externa.

### Bloco NOT_VERIFIED — caos combinado mailbox + forwarding (2026-12-16)

- O probe experimental `-ChaosMailboxFailure` iniciou a fixture descartável `dz23-dual-route-chaos-20261216` e o inbound registrou falha de entrega mantendo spool.
- A inspeção controlada, porém, encontrou `inbound-spool.json=[]`; portanto não foi provado o estado exigido de forwarding já marcado e mailbox pendente.
- A alteração experimental foi removida sem commit e os recursos/volumes do projeto foram destruídos; nenhum resultado foi promovido para PASS.
- FWD-007/C06 continuam PARTIAL. O próximo ensaio deve sincronizar a falha depois de garantir a entrada durável no spool.

### Bloco NOT_VERIFIED — investigação adicional do harness (2026-12-16)

- A imagem web construída a partir do estado atual terminou, mas o ensaio revelou falhas de fixture independentes: imagem stale com `P2002` em `Mailbox.storeAccountId`, Valkey read-only sem `/data` gravável (`MISCONF`) e, após volumes explícitos novos, ausência de mensagem no sink com falha do worker inbound.
- O seed e os volumes foram isolados/limpos; alterações experimentais de `tmpfs`, skip de validação e atraso do sink foram removidas sem commit.
- FWD-007/C06 continuam PARTIAL; não há evidência ponta a ponta válida para promover o requisito.

### Bloco 2026-12-16 — E2E dual-route repetido após correção de transporte e cleanup

- A normalização de `SMTP_SECURE`/`SMTP_IGNORE_TLS` para booleanos corrigiu o runtime com `SKIP_ENV_VALIDATION=true`; a fixture foi executada com imagens reconstruídas no projeto descartável `dz23-e2e-clean-exit`.
- `docker/mail-own/probe-dual-route-e2e.ps1 -ProjectName dz23-e2e-clean-exit -NoBuild` terminou `status=PASS` e `E2E_EXIT_CODE=0`; containers e volumes restantes foram `0/0`.
- Evidência funcional: SMTP inicial e retry aceitos; destinatário inválido rejeitado com `550 5.1.1`; revogação sem entrega (`matchingRows=0`); exatamente uma entrega no sink com SRS, ARC, From, Reply-To, DKIM e corpo preservados; exatamente uma mensagem correspondente no INBOX.
- A correção do cleanup em `probe-dual-route-e2e.ps1` removeu o falso exit 1 causado por stderr nativo do Docker. FWD-003 permanece PARTIAL por retorno SMTP real via SRS, DSN/backscatter e MX público; FWD-007 permanece PARTIAL sem o ensaio de falha parcial combinado; C06 permanece PARTIAL fora da homologação externa.

### Bloco 2026-12-16 — FWD-007 aprovado em caos combinado mailbox + forwarding

- Correções verificadas: o ciclo do inbound mantém a reconciliação antes da entrega, mas isola a falha de reconciliação para não bloquear o worker; respostas de forwarding só são confirmadas quando `DELIVERED` ou `ALREADY_DELIVERED`, nunca `202 BUSY`.
- `docker/mail-own/probe-dual-route-e2e.ps1 -ProjectName dz23-fwd-chaos-networked -NoBuild -ChaosMailboxFailure` terminou com `status=PASS` e exit code `0` após cleanup.
- Evidência: durante a falha controlada do store, `spoolAfterForward` preservou o registro com o destino de forwarding marcado; após a recuperação, o forwarding teve `matchingRows=1`/`exactlyOneMatchingRow=true`, a mailbox teve `matchingMessages=1`/`exactlyOneMatchingMessage=true` e `finalSpool.remaining=0`.
- A matriz foi promovida de `12 PASS / 66 PARTIAL / 42 NOT_TESTED` para `13 PASS / 65 PARTIAL / 42 NOT_TESTED` em 120 requisitos: progresso oficial `10,83%`.
- Limite: a prova é local/descartável; não promove FWD-003, C06 ou homologação de produção/MX externo.

### Bloco 2026-12-16 — BIL-003: auditoria do ciclo manual com relógio controlado

- `appendAuditLog` passou a aceitar `createdAt` opcional; o ciclo manual usa o mesmo `now` injetado na reconciliação/estorno.
- Transições manuais agora persistem snapshots `before/after` sanitizados para estado, plano, entitlement e refund; o teste integrado valida a sequência das seis ações e o timestamp do estorno.
- Fixture Postgres/Valkey descartável aplicou 83 migrations e `manual-payment.integration.test.ts` passou `2/2` em duas execuções independentes; a segunda execução confirmou snapshots e timestamps controlados. Containers e rede foram removidos no `finally`.
- Testes unitários de lifecycle/audit passaram `12/12`; typecheck web, ESLint direcionado e `git diff --check` passaram.
- Revisões independentes mantêm BIL-003 como `PARTIAL`: o fluxo manual está localmente verificado, mas renovação/grace/suspensão/reativação/estorno via Stripe, auditoria dessas transições no fluxo Stripe, assinatura/replay real do webhook, concorrência do claim Stripe, ledger compensatório e reconciliação automática ainda não foram homologados.
- Nenhuma alteração foi commitada ou enviada ao GitHub neste bloco; percentual oficial permanece `10,83%` (`13 PASS / 65 PARTIAL / 42 NOT_TESTED`).

### Bloco 2026-12-16 — BIL-003: sincronização Stripe transacional local

- `syncStripeData` passou a atualizar `Subscription`, `Team` e `TeamModuleEntitlement` dentro de uma única transação; a auditoria `STRIPE_BILLING_<phase>` usa snapshots sanitizados e só é gravada quando há mudança de estado, plano ou entitlement.
- A atualização de cache da equipe ocorre após o commit; o teste unitário foi ajustado para executar o callback transacional real no mock.
- Gates locais: billing/lifecycle/audit unitários `17/17`; webhook Stripe API `5/5`; typecheck web, ESLint direcionado e `git diff --check` passaram.
- Este bloco não prova Stripe real, assinatura criptográfica, replay/concorrência de webhook, refund Stripe, job automático nem ledger financeiro; BIL-003 permanece `PARTIAL` e não houve commit/push.

### Bloco 2026-12-16 — estabilidade da suíte unitária sob carga

- A suíte completa inicialmente terminou `710/712`, com dois timeouts de 5s em renderizações assíncronas (`email-renderer.unit.test.ts` e `campaign.unit.test.ts`) enquanto 97 arquivos executavam em paralelo.
- A reprodução isolada passou; os quatro testes de renderização receberam timeout explícito de 15s, mantendo as mesmas asserções e comportamento.
- Reexecução final: `pnpm --filter=web test:unit` → `97/97` arquivos e `712/712` testes aprovados, exit 0.

### Bloco 2026-12-16 — integração completa com harness Compose correto

- A primeira execução local da integração teve `33/37` arquivos por conflito de porta: o projeto externo usava `dz23-ci-integration-current`, enquanto o teste de caos inicia/paralisa o projeto Compose nomeado `unsend-test`.
- A reprodução isolada do caos no projeto esperado passou `2/2`, incluindo parada/reinício de Valkey e recuperação de lease.
- Reexecução integral com o projeto `unsend-test`, Postgres em `15433` e Valkey em `16385`: `34/37` arquivos, `84/96` testes, `12` testes skipped declarados pelo conjunto, zero falhas, exit 0.
- Cleanup final removeu containers, volumes e rede da fixture.

### Bloco 2026-12-16 — build de produção local

- `pnpm build:editor` passou e `pnpm build:web` com as variáveis de teste versionadas terminou `exit 0`; o build produziu as rotas Next e executou type/lint checks internos.
- A primeira tentativa sem variáveis obrigatórias falhou fechado em `src/env.js` (`DATABASE_URL`, `NEXTAUTH_SECRET`, `NEXTAUTH_URL`, `REDIS_URL` ausentes); nenhuma alteração de código foi feita para contornar a validação.
- A execução com Redis desmontado emitiu `ECONNREFUSED` durante a geração de páginas e warnings conhecidos do `jsx-email`; isso é limitação do ambiente local e permanece registrado, não é tratado como ausência de warnings de runtime.

### Bloco 2026-12-16 — BIL-002: ledger financeiro e outbox idempotentes

- `BillingLedgerEntry` e a migration `20261216193000_billing_ledger_outbox` foram adicionados para persistir confirmação monetária por tenant, origem, valor, moeda e chave idempotente; a unicidade também impede duplicação do mesmo pagamento por `source/sourceId/kind`.
- `recordBillingConfirmation` grava ledger e `OutboxEvent` `billing.payment_confirmed` na mesma transação. `confirmManualPayment` passou a usar essa autoridade; replay e corrida da mesma referência não criam novo lançamento nem outbox.
- Webhook Stripe extrai valor conhecido de `invoice.paid`, `invoice.payment_succeeded`, `checkout.session.completed` e `payment_intent.succeeded`; `syncStripeData` grava a confirmação Stripe na transação de entitlement quando o evento fornece valor. Eventos sem valor continuam atualizando a assinatura sem inventar lançamento financeiro.
- Checkout passou a aceitar `idempotencyKey`, encaminhá-la ao Stripe e a interface gera uma chave por tentativa do usuário.
- Fixture Postgres/Valkey descartável em portas `15435/16385`: 84 migrations aplicadas; `manual-payment.integration.test.ts` passou `2/2`, com replay/concorrência e contagens de ledger/outbox; teardown removeu containers, volumes e rede.
- Regressão: billing unitário `10/10`, webhook API `5/5`, typecheck web, ESLint direcionado e Prisma Client gerado passaram. BIL-002/BIL-006 permanecem `PARTIAL`: falta Stripe CLI real, reconciliação financeira completa, reembolso e prova de eventos fora de ordem/egress.

### Bloco 2026-12-16 — F0-S10: busca pt-BR em projeção de 10k

- A normalização local passou a cobrir plurais normalizados `oes/eis/ois/ais` e exceção `uteis`, preservando a busca sem acento e evitando depender do FTS externo para o fallback pt-BR.
- Unitário `mailbox-search.unit.test.ts`: `3/3` passou, incluindo `ações → ação`, `informações → informação` e `úteis → útil`.
- Fixture Postgres/Valkey descartável em `15438/16388`: 84 migrations aplicadas; `mailbox.trpc.integration.test.ts` passou `1 arquivo/6 testes`, incluindo isolamento autenticado, acentos, plural, projeção de 10.000 mensagens, 20 amostras e p95 abaixo de 800 ms; teardown removeu containers, volumes e rede.
- F0-S10 permanece `PARTIAL`: o ensaio local agora está reexecutado no HEAD de trabalho, mas corpus linguístico amplo, revisão independente e homologação operacional ainda não foram comprovados.

### Bloco 2026-12-16 — BOX-008: retenção legal administrativa auditada

- `apps/web/src/server/api/routers/mailbox.ts` expõe `setLegalHold` somente via `teamModuleAdminProcedure`; a operação valida o tenant/mailbox/mensagem no servidor, atualiza `legalHold` e grava a auditoria com snapshots `before/after` na mesma transação.
- A consulta de mensagem retorna `legalHold`; a interface exibe o controle apenas para administradores e invalida as consultas após a alteração. A retenção continua respeitada pelo purge existente.
- `mailbox-retention.unit.test.ts`: `7/7` testes aprovados. `mailbox.trpc.integration.test.ts`: `1 arquivo/7 testes` aprovados em Postgres/Valkey descartáveis nas portas `15441/16391`, com 84 migrations; teardown removeu a fixture.
- A integração comprovou admin habilitando e consultando o hold, auditoria persistida, isolamento cross-tenant e membro sem permissão rejeitado com `UNAUTHORIZED`; typecheck web, ESLint direcionado e `git diff --check` passaram.
- BOX-008 permanece `PARTIAL` até revisão independente, inspeção visual autenticada e CI verde no SHA publicado; percentual oficial permanece `10,83%` (`13 PASS / 65 PARTIAL / 42 NOT_TESTED`).
- CI do commit corretivo `6a4d975`: workflow push `49947316275` e Pull Request `49947327765` concluíram `success`; todos os gates remotos passaram. A revisão independente e a inspeção visual autenticada continuam pendentes, portanto BOX-008 segue `PARTIAL`.

### Bloco 2026-12-17 — SEND-004: MX controlado e estados por destinatário

- O probe descartável `docker/mail-own/probe-send-mx-e2e.ps1` criou Postgres/Valkey, inbound, Rspamd, Postfix e MX controlado; aplicou 84 migrations e capturou a política de retry efetiva do Postfix.
- O teste real `reconciles accepted, deferred, and bounced real recipients` passou `1/1`; três linhas de entrega foram observadas nos estados `accepted`, `deferred` e `bounced`, e o MX controlado recebeu somente o destinatário aceito.
- Message-ID observado: `<cmxqvld150004r7tki8or931d@dz23.local>`; SHA-256 da mensagem capturada: `228a49b7acdb1bc258edf599f710095398ccd285dd064f738781d7bb5c7b01cf`.
- Teardown confirmou zero containers/volumes dos projetos `dz23-send-mx-test-7` e `dz23-send-mx-mail-7`. SEND-004 foi atualizado de `NOT_TESTED` para `PARTIAL`; MX/DNS/porta 25 externos, Oracle e revisão independente permanecem pendentes.
- Contagem da matriz local agora: `13 PASS / 66 PARTIAL / 41 NOT_TESTED`; percentual oficial estrito permanece `10,83%`, pois o requisito foi fortalecido, mas ainda não pode ser promovido a PASS.

### Bloco 2026-12-17 — SEND-005: retry transitório e expiração da fila

- `docker/mail-own/compose.yml` passou a aceitar variáveis de ambiente para os cinco parâmetros Postfix, mantendo os defaults de produção `300s/30m/4h/5d/5d` e permitindo ensaio acelerado sem alterar a política normal.
- `docker/mail-own/probe-send-retry-expiry.ps1` subiu Postfix e MX controlado descartáveis com `1s/1s/2s/8s/8s`, submeteu uma mensagem para destinatário que responde `450 4.2.0`, observou a mensagem na fila, `8` eventos `status=deferred` e `status=expired`, e confirmou teardown sem recursos residuais. O resultado foi `EVIDENCE_SEND005_RETRY_EXPIRY` com `status=PASS` e `externalRelay=false`.
- `docker compose ... config --quiet` passou; o probe terminou com exit 0. A evidência promove SEND-005 de `NOT_TESTED` para `PARTIAL`: a fixture prova o mecanismo e a expiração local, mas não prova SLAs de MX remoto nem homologação externa.
- Contagem da matriz local agora: `13 PASS / 67 PARTIAL / 40 NOT_TESTED`; percentual oficial estrito permanece `10,83%`.

### Bloco 2026-12-17 — SEND-006: supressão somente por endereço inválido ou reclamação

- `apps/web/src/server/service/ses-hook-parser.ts` passou a distinguir bounce permanente de endereço (`5.1.x` ou subtipo `NoEmail`) de rejeição de política/reputação (`5.7.x`, conteúdo ou conta). Somente o primeiro alimenta a supressão; reclamações continuam sendo supressões confiáveis.
- Regressão em `ses-hook-parser.unit.test.ts`: `16/16` testes aprovados, incluindo endereço `550 5.1.1` suprimido e política `550 5.7.1` não suprimida. Typecheck web, ESLint e `git diff --check` passaram.
- SEND-006 foi promovido de `NOT_TESTED` para `PARTIAL`; ainda falta ensaio SMTP/SES real, revisão independente e validação de todos os códigos de provedores externos.
- Contagem da matriz local agora: `13 PASS / 68 PARTIAL / 39 NOT_TESTED`; percentual oficial estrito permanece `10,83%`.

### Bloco 2026-12-17 — SEND-007: controles locais de abuso outbound

- A implementação existente foi verificada nos pontos de entrada de envio: `LimitService` reserva atomicamente a cota de novo remetente por tenant/dia/destinatário e reutiliza a reserva pelo `emailId`; o ramp começa em `200/dia`, cresce condicionado a histórico limpo e envia aviso com caminho de apelação.
- `sending-rules-service` pausa campanhas/equipe ou bloqueia spam trap e limiares de bounce/complaint, com ações transacionais, idempotência por estado, alertas e mensagens ao tenant; `SENDING_RULES_MODE` permanece fail-safe em alert-only quando não está explicitamente em `enforce`.
- Testes direcionados `new-sender-ramp.unit.test.ts`, `limit-service.unit.test.ts` e `sending-rules-service.unit.test.ts`: `3 arquivos / 47 testes` aprovados, incluindo limite 200, BCC contado por destinatário, retry idempotente, pausa, bloqueio, spam trap, alertas e apelação por resposta.
- SEND-007 promovido de `NOT_TESTED` para `PARTIAL`; rate/burst por janela curta, scan de conteúdo e revisão manual operacional ainda não estão implementados/verificados.
- Contagem da matriz local agora: `13 PASS / 69 PARTIAL / 38 NOT_TESTED`; percentual oficial estrito permanece `10,83%`.

### Evidência complementar 2026-12-17 — SEND-007: Guard de conteúdo e rate limit da API

- `guard-service` foi reexecutado: `32/32` testes aprovados. A revisão usa hash de conteúdo, hold de 10 minutos para campanhas de tenants novos enquanto o Guard está vivo, amostra conteúdo/assunto com destinatários reduzidos a domínios, exige `emailIds` do próprio tenant para uma pausa com abuso e envia instrução de apelação sem vazar links/domínios nos assuntos citados.
- `hono.api.test.ts`: `8/8` testes aprovados, incluindo headers `X-RateLimit-*`, resposta `429` quando a cota por tenant é excedida e `503` fail-closed quando Redis fica indisponível. Isso comprova rate/burst de requisições da API, não ainda um token bucket de destinatários para SMTP/worker.
- SEND-007 continua `PARTIAL`: scan de conteúdo é revisão Guard assistida, e o rate limit de destinatários por transporte, revisão manual operacional e homologação externa ainda precisam de fechamento.

### Bloco 2026-12-17 — SEND-007: rate/burst de destinatários no worker

- `LimitService` passou a reservar atomicamente, por tenant e minuto UTC, o número de destinatários de cada `emailId`; retry do mesmo email reutiliza a reserva e não consome a janela duas vezes.
- O script Redis rejeita tanto burst acima de `EMAIL_RECIPIENT_BURST_LIMIT` quanto volume acumulado acima de `EMAIL_RECIPIENT_RATE_LIMIT_PER_MINUTE`; defaults documentados são `200` por email e `1000` por minuto, configuráveis por ambiente.
- Redis indisponível ou timeout não libera envio: o worker retorna `EMAIL_RECIPIENT_RATE_LIMITED` e registra o bloqueio. A mensagem da UI diferencia limitação temporária de upgrade de plano.
- `limit-service.unit.test.ts`: `16/16` testes aprovados no alvo isolado; suíte unitária completa: `97/97` arquivos e `716/716` testes, exit 0. Typecheck e ESLint dos arquivos alterados terminaram exit 0.
- SEND-007 permanece `PARTIAL`: ainda faltam scan de conteúdo com decisão manual operacional, ensaio externo/produção, revisão independente e homologação dos limites com tráfego real.

### Bloco 2026-12-17 — SEC-005: lockout SMTP distribuído

- O SMTP edge agora envia a origem da sessão ao endpoint privado de autenticação. O control-plane aplica uma decisão atômica Redis por hash de `origem + usuário`, com limite padrão de 5 falhas em janela/lockout de 900 segundos, e limpa a chave após autenticação válida.
- Falha do Redis no caminho de autenticação retorna 503 fail-closed; tentativa bloqueada retorna 429 com `Retry-After`. A origem e o usuário não aparecem na chave Redis nem na resposta.
- Evidência local: limiter distribuído `3/3` testes, SMTP `3 arquivos/8 testes`, build SMTP CJS/DTS exit 0, typecheck web exit 0 e ESLint direcionado exit 0. O ensaio de integração do lockout fica coberto no CI com Postgres/Redis.
- SEC-005 promovido de `NOT_TESTED` para `PARTIAL`; fail2ban/CrowdSec, tarpit específico de SMTP AUTH, alertas operacionais, brute force em portas públicas e homologação Oracle continuam pendentes.

### Bloco 2026-12-25 — SEC-005: evento seguro de lockout SMTP

- `apps/web/src/server/smtp-auth-rate-limit.ts` agora emite o evento
  estruturado `SMTP AUTH lockout enforced` quando Redis recusa a tentativa.
  O evento contém apenas o fingerprint SHA-256 de origem/usuário e a duração
  do lockout; IP, usuário e segredo não são registrados.
- `smtp-auth-rate-limit.unit.test.ts` passou **3/3** testes, incluindo a
  asserção adversarial de ausência dos valores sensíveis no log. O manifesto
  local passou com **1 registro / 58 artefatos**.
- Web Tests #1507 falhou no gate de manifesto stale; o manifesto foi
  regenerado e publicado em `a8bd63ac`. Web Tests #1508 / run
  `51828412946` concluiu `success` em 9m03s com todos os gates e integração.
- SEC-005 permanece `PARTIAL`: falta ligar o evento a alertas operacionais
  reais e validar fail2ban/CrowdSec, tarpit/dicionário, brute force público e
  Oracle/produção.

### Bloco 2026-12-25 — SEC-003: revogação atômica em mudanças de associação

- `TeamService.updateTeamUserRole` e `TeamService.deleteTeamUser` agora
  executam a alteração de associação e `session.deleteMany` dentro da mesma
  transação Prisma. Uma mudança de permissão não deixa sessão antiga ativa
  nem fica parcialmente aplicada se a revogação falhar.
- O helper centralizado está em `apps/web/src/server/session-revocation.ts`;
  o teste dedicado passou **1/1** e a suíte auth relacionada passou **19/19**.
- Web Tests #1511 / run `51832665371`, SHA `a1aff417`, concluiu
  `completed/success` em 7m56s com todos os gates e integração.
- SEC-003 segue `PARTIAL`: não existe fluxo de senha no produto e troca de
  e-mail ainda não foi homologada; a parte de mudança de permissões está
  verificada.
- CI do commit `c579ccb`: GitHub Actions push `49961608905` e Pull Request `49961615187` concluíram `success`; typecheck, lint, manifesto, supply-chain, ARM64, MCP, build, migrations, unitários, tRPC, API e integração passaram. O aviso de depreciação Node.js 20 pertence às actions existentes e não falhou o workflow.

- Web Tests #1512 / run `51833856384`, commit `a8409440`: terminou
  `completed/success` e confirmou o checkpoint documental publicado, com
  typecheck, lint, manifesto, supply-chain, ARM64, MCP, build, unit, tRPC, API
  e integração. SEC-003 permanece `PARTIAL` pelas lacunas de senha e e-mail.

- Web Tests #1513 / run `51835678974`, commit `708bcae4`: terminou
  `completed/success` em 10m00s, com todos os gates e integração. O CI
  confirmou o registro documental do SEC-003; nenhuma promoção de requisito
  foi feita.

- Web Tests #1515 / run `51839283461`, commit `5de20677`: falhou no fixture
  de integração Stripe por duplicidade de entitlements seedadas (`P2002`). A
  causa foi corrigida em `b90c9cdb`.
- Web Tests #1517 / run `51842182413`, commit `fe9ddf16`: terminou
  `completed/success` com todos os gates e integração real. A prova de
  reembolso confirmou revogação durável no banco, mas SEC-011 permanece
  `PARTIAL` sem homologação do gateway Stripe live.

### Bloco 2026-12-17 — SEC-004: OAuth externo opt-in

- `OAUTH_ENABLED=false` passou a ser o default validado no ambiente; GitHub/Google só entram no `authOptions` quando a flag é explicitamente `true` e o par completo de credenciais existe.
- `getProviders()` ganhou teste de regressão que confirma que, com OAuth desligado, somente o provider local de e-mail fica disponível. Exemplos de ambiente e `turbo.json` foram atualizados.
- SEC-004 promovido de `NOT_TESTED` para `PARTIAL`; TOTP obrigatório para administradores, recovery codes offline, break-glass independente de e-mail e prova de egress continuam pendentes.

### Evidência CI SEC-004 — 2026-12-17

- Commit `ae8b5de`: push `49963653568` concluiu `success` e o Pull Request `49963658632`, após rerun do job falho, concluiu `success`.
- A primeira execução do PR falhou somente no cenário C04 SMTP/MTA (`33 passed`, `1 failed`, `3 skipped`); o rerun passou todos os gates, confirmando flutuação do ambiente/teste e não regressão do OAuth opt-in.
- O aviso de Node.js 20 pertence às actions existentes e não falhou o workflow.

### Bloco 2026-12-17 — OPS-011: kill switch no inbound

- `apps/inbound` passou a receber switches independentes de forwarding e mailbox; o filtro é aplicado no resolvedor de tenant, no `RCPT TO` e no worker do spool.
- Um módulo desligado rejeita novas entradas antes de `DATA`; mensagens já no spool permanecem pendentes e retomam após reativação, sem descarte ou entrega enquanto o módulo estiver desligado.
- `docker/mail-own/compose.yml` encaminha `DZ23_MODULE_FORWARD_ENABLED` e `DZ23_MODULE_MAILBOX_ENABLED` ao daemon inbound, com default seguro `true` para compatibilidade local.
- Evidência local: suíte inbound `5 arquivos / 46 testes`, exit 0; build TypeScript do pacote inbound, `bash -n docker/mail-own/postfix/entrypoint.sh`, três validações `docker compose config --quiet` e `git diff --check` terminaram exit 0.
- OPS-011 promovido de `NOT_TESTED` para `PARTIAL`. Ainda faltam kill switch efetivo no worker SEND/MTA, política persistida, canary por tenant, rollout gradual, rollback auditado e telemetria operacional.
- CI do commit `83db133`: push `49968729580` e Pull Request `49968734928` concluíram `success`; typecheck, lint, manifesto, governança, supply-chain, ARM64, MCP, build, migrations, unitários, tRPC, API e integração passaram. O aviso de Node.js 20 pertence às actions existentes e não falhou o workflow.

### Bloco 2026-12-17 — OPS-011: enforcement do SEND worker e transporte direto

- `EmailQueueService` agora não cria workers quando `DZ23_MODULE_SEND_ENABLED=false`, grava novos envios single/bulk no outbox como `PENDING` sem tocar Redis e deixa jobs já consumidos pendentes antes de qualquer SMTP.
- A recuperação do outbox não reivindica linhas com SEND desligado; quando reativada/reiniciada, ela também considera `availableAt` futuro e reaplica o atraso no BullMQ. `markMailOutboxPending` passou a aceitar somente estados não terminais, impedindo `COMPLETED -> PENDING` por job stale.
- `mailer.ts` falha fechado antes dos envios SMTP diretos de sistema e `alias-service.ts` falha fechado antes de criar/verificar destino quando o módulo FORWARD está desligado.
- Evidência local: `email-queue-service.unit.test.ts`, `mail-outbox.unit.test.ts`, `module-entitlements.unit.test.ts`, `mailer-kill-switch.unit.test.ts` e `alias-service.kill-switch.unit.test.ts`: `5 arquivos / 35 testes` aprovados; typecheck web e `git diff --check` passaram.
- Revisão independente encontrou e foi incorporada para corrigir: caminhos SMTP fora do worker, reabertura de outbox terminal e jobs agendados sem recovery. O bloco continua `PARTIAL`: ainda faltam ensaio real Postgres/Redis/restart contra MTA, canário por tenant, rollout persistido, rollback auditado, telemetria e CI do novo SHA.
- Contagem da matriz permanece `13 PASS / 72 PARTIAL / 35 NOT_TESTED`; percentual estrito permanece `10,83%`.
- CI do commit `f764ac4`: push `49973653095` e Pull Request `49973658066` concluíram `success`; os gates remotos passaram. O aviso de Node.js 20 pertence às actions existentes e não falhou o workflow.

### Bloco 2026-12-17 — TST-001: bootstrap local com dois tenants e 20.000 mensagens

- `pnpm bootstrap:test` foi adicionado como harness de uma chamada: sobe Postgres 16 + Valkey 8.1 pinado, aplica migrations e executa seed determinístico.
- O seed cria dois tenants sintéticos, um mailbox por tenant e 10.000 mensagens por mailbox, com conteúdo de busca pt-BR; `pnpm bootstrap:test:down` removeu a rede, containers e volumes da fixture.
- Execução real: portas padrão `54329/6380` estavam ocupadas; a repetição isolada em `55429/56380` aplicou 84 migrations, criou `totalMessages=20000` e terminou com `syntheticOnly=true`; teardown exit 0.
- Arquivo de uso e limitações: `docs/dz23/TST-001-HARNESS.md`. O requisito foi promovido de `NOT_TESTED` para `PARTIAL`; Stalwart/Postfix/Rspamd, ARM64, máquina limpa e homologação externa permanecem pendentes.
- Contagem da matriz agora: `13 PASS / 73 PARTIAL / 34 NOT_TESTED`; percentual estrito permanece `10,83%`.
- CI do commit `5efb49b`: push `49976410272` e Pull Request `49976417019` concluíram `success`; os gates remotos passaram. O aviso de Node.js 20 pertence às actions existentes e não falhou o workflow.

### Bloco 2026-12-17 — SEC-001: baseline ASVS rastreável

- `docs/dz23/SEC-001-ASVS-CHECKLIST.md` criou o baseline por categoria, alvo ASVS L2, regra de evidência e lacunas explícitas.
- O checklist foi mantido como `PARTIAL`: documentação e evidências existentes foram vinculadas, mas o corpus defensivo SEC-006, revisão LGPD, probes de egress e revisão independente ainda não foram executados integralmente.
- A matriz foi atualizada de `NOT_TESTED` para `PARTIAL`; nenhum PASS foi declarado por documentação estática.
- Contagem permanece `13 PASS / 74 PARTIAL / 33 NOT_TESTED`; percentual estrito permanece `10,83%`.

### Bloco 2026-12-17 — OPS-009: runbooks operacionais

- `docs/dz23/OPS-009-RUNBOOKS.md` criou dez procedimentos versionados: incidente, reputação, fila, disco, restore, DKIM, suspensão de tenant, outage, migração MX e rollback.
- Cada procedimento define pré-condições, contenção, verificação, rollback e formato de evidência, sem comandos destrutivos genéricos nem segredos.
- OPS-009 foi promovido de `NOT_TESTED` para `PARTIAL`; os dez ensaios com métricas, RTO/RPO, ambiente offsite e revisão operacional ainda não foram executados.
- Contagem permanece `13 PASS / 75 PARTIAL / 32 NOT_TESTED`; percentual estrito permanece `10,83%`.

### Bloco 2026-12-17 — SEC-006: corpus defensivo autorizado

- `docs/dz23/SEC-006-DEFENSIVE-CORPUS.md` consolidou 13 cenários negativos, testes existentes, critérios de evidência, ordem de execução e regras de segurança.
- SEC-006 foi promovido de `NOT_TESTED` para `PARTIAL`; ainda falta uma execução integrada em fixture isolada, especialmente para XSS, CSRF/session fixation, SSRF avançado e downgrade TLS.
- Contagem permanece `13 PASS / 76 PARTIAL / 31 NOT_TESTED`; percentual estrito permanece `10,83%`.

### Bloco 2026-12-17 — OPS-012: segurança de migrations

- `docs/dz23/OPS-012-MIGRATION-SAFETY.md` inventariou migrations aditivas, alterações de coluna, `DROP INDEX`, `DROP CONSTRAINT` e cascatas, sem classificar operações destrutivas como seguras.
- O procedimento expand/backfill/converge/contract e rollback compensatório foi definido, com backup, restore, RTO/RPO e isolamento de duas tenants como critérios.
- OPS-012 foi promovido de `NOT_TESTED` para `PARTIAL`; ainda falta executar o ensaio completo expand/contract/restore e obter aprovação SRE/owner.
- Contagem permanece `13 PASS / 77 PARTIAL / 30 NOT_TESTED`; percentual estrito permanece `10,83%`.

### Bloco 2026-12-17 — SEC-007: mapa de dados LGPD

- `docs/dz23/SEC-007-LGPD-DATA-MAP.md` documentou papéis provisórios, classes de dados, origem/uso/retenção, direitos do titular, legal hold, incidente e subprocessadores/região.
- SEC-007 foi promovido de `NOT_TESTED` para `PARTIAL`; DPA, base legal, prazos definitivos, decisões do owner e ensaio sintético multi-recurso continuam pendentes.
- Contagem permanece `13 PASS / 78 PARTIAL / 29 NOT_TESTED`; percentual estrito permanece `10,83%`.

### Bloco 2026-12-17 — TST-003: matriz de caos

- `docs/dz23/TST-003-CHAOS-MATRIX.md` consolidou 13 cenários de caos, probes existentes, estados, critérios de recuperação e cleanup.
- TST-003 foi promovido de `NOT_TESTED` para `PARTIAL`; network partition, clock skew, DNS fail, cert expiry negativo e execução única da matriz continuam pendentes.
- Contagem permanece `13 PASS / 79 PARTIAL / 28 NOT_TESTED`; percentual estrito permanece `10,83%`.

### Evidência complementar 2026-12-17 — OPS-002/F0-S8 orçamento de recursos

- `probe-resource-budget.ps1 -Samples 3 -SampleSeconds 1 -BudgetGiB 12 -SmtpPort 11049 -SubmissionPort 11611` subiu Postfix/Rspamd/Valkey/Stalwart em fixture descartável.
- Resultado: `max_total_rss=0.311GiB`, `within_budget=True`; Rspamd `0.282GiB`, Stalwart `0.022GiB`, Postfix `0.004GiB`, mail-cache `0.004GiB`; volumes observados e teardown concluído.
- A evidência é local e não comprova carga-alvo, swap, alertas, shape Oracle, custo ou produção.

### NOT_VERIFIED 2026-12-17 — TST-003 dual-route chaos retry

- `probe-dual-route-e2e.ps1 -ProjectName dz23-chaos-dual-20261217 -NoBuild -ChaosMailboxFailure` não produziu status PASS: imagens locais ausentes dispararam build implícito sem progresso observável e o processo foi interrompido.
- Cleanup explícito com variáveis sintéticas removeu o projeto; verificação final: `containers=0 volumes=0`.
- A tentativa não é contada como falha do produto nem como PASS; o próximo ensaio deve pré-construir imagens e validar a cadeia de forwarding antes da injeção.

### Correção e PASS local 2026-12-17 — TST-003 CHAOS-11

- A falha `remaining=1` era do harness: `ConvertFrom-Json` retornava `$null` para `[]` e `@($null)` inflava a contagem. O probe agora normaliza `null` como coleção vazia.
- Reteste com imagens pré-construídas e `-NoBuild -ChaosMailboxFailure`: `exit 0`, `status=PASS`, forwarding com exatamente uma mensagem, mailbox com exatamente uma mensagem e `finalSpool.remaining=0`.
- Teardown verificado: `containers=0 volumes=0`. CHAOS-11/FWD-007 ficam PASS no escopo local; TST-003 segue PARTIAL porque a execução única de todos os cenários ainda não foi realizada.

### Evidência complementar 2026-12-17 — TST-003 e egress

- `docker/mail-own/probe-egress-policy.ps1` terminou exit 0 em redes Docker descartáveis: `mta_to_mx_25_allowed=True`, `web_to_mx_25_blocked=True`, `web_to_external_blocked=True`, `mta_network_internal=True`, `egress_internal=False`, `web_network_internal=True`.
- O erro de resolução/conexão observado na tentativa da rede web foi a recusa esperada; cleanup removeu containers e redes. Isso cobre segmentação/egress local, não network partition, DNS público ou produção.

### Evidência complementar 2026-12-17 — OPS-012 restore drill local

- Fixture Postgres descartável na porta 55432 aplicou 84 migrations com `pnpm --filter web test:integration:prepare:local`.
- Banco `usesend_test` foi copiado por `pg_dump | psql` para `usesend_restore`; comparação do catálogo registrou `source_migrations=84 restored_migrations=84`.
- O banco restaurado e a fixture foram removidos sem recursos residuais. Esta evidência prova restore local do estado atual, não rollback expand/contract, DR offsite ou aprovação de produção; OPS-012 permanece `PARTIAL`.

### Evidência complementar 2026-12-17 — SEC-006 fixture autorizada

- `apps/web/src/test/setup/setup-env.ts` passou a fornecer `FROM_EMAIL=no-reply@example.test` sintético, permitindo execução local reproduzível sem alterar OAuth.
- Corpus defensivo unitário direcionado: 8 arquivos / 43 testes, exit 0.
- Fixture descartável Postgres 16 + Valkey 8.1 em portas 55431/56382: 84 migrations aplicadas; `mailbox.trpc.integration.test.ts` passou 7/7 com `RUN_INTEGRATION=true`.
- A busca de 10.000 mensagens registrou `count=10000`, 20 amostras e `p95=487.78ms`; teardown removeu containers, volumes e rede.
- SEC-006 permanece `PARTIAL`: a execução cobre isolamento/mailbox e controles unitários, mas não os 13 cenários completos, XSS/CSRF/SSRF avançado/downgrade TLS integrados.

### Complemento 2026-12-17 — OPS-009: verificação estrutural no CI

- `scripts/verify-ops-runbooks.mjs` e `pnpm ops:runbooks:verify` validam os dez IDs, seções obrigatórias e ausência de padrões de segredos no documento.
- O workflow `Web Tests` passou a executar essa verificação antes dos gates de infraestrutura. Execução local: `OPS-009 structure verified`, exit 0.
- Isto protege a integridade do runbook, mas não substitui os dez ensaios operacionais; OPS-009 permanece `PARTIAL`.

### Complemento 2026-12-17 — Gate 4 Stalwart / Mailbox

- `probe-stalwart-provision.ps1 -SearchCount 10000` concluiu com exit 0: 10.000 mensagens sintéticas, FTS p95 local de 802,44 ms, JMAP/TLS 1.2/1.3, quota, isolamento cross-account, runtime read-only, restart/restore, IMAP TLS e ManageSieve aprovados.
- `fts_unaccent=False` e `fts_stemming=False`; ARM64, licença/edição, Oracle, carga concorrente, revisão independente e demo do dono continuam pendentes.
- Evidência sanitizada: `docs/dz23/STALWART-E2E-2026-12-17.md`. TST-007 permanece `NOT_TESTED` e a fatia Stalwart permanece `PARTIAL`.

### Complemento 2026-12-17 — Gates 0 e 5 do TST-007

- Gate 0 passou: manifesto, change-control, autoridade, topologia, egress, supply-chain e OPS-009 retornaram exit 0.
- Gate 5 passou localmente: inbound 5 arquivos/46 testes, smtp-server 7/31 e web forwarding/outbox 2/12.
- Evidência: `docs/dz23/TST-007-GATE0-5-2026-12-17.md`. TST-007 continua `NOT_TESTED` por faltar sessão única dos Gates 1–4 e revisão do proprietário.
- Evidência de sessão integrada 2026-12-17 — Gates 0–4 executados em sequência com o commit `abed9cb`: Gate 1 criou 2 tenants e 20.000 mensagens em portas alternativas; Gate 2 reconciliou accepted/deferred/bounced no Postfix/MX controlado; Gate 3 passou SRS/ARC/revogação/exactly-one; Gate 4 criou 10.000 mensagens com FTS p95 local 127,81 ms e aprovou JMAP/TLS/IMAP/ManageSieve/restore. Artefato `docs/dz23/TST-007-SESSION-2026-12-17.md`. TST-007 segue PARTIAL/NOT_TESTED por revisão do proprietário, Gate 5 não estar na mesma sessão, ARM64, Oracle e homologação.
- Evidência parcial 2026-12-17 — `probe-egress-policy.ps1` terminou exit 0 com MTA→MX25 permitido, web→MX25/externo bloqueados e cleanup; `pnpm egress:verify` encontrou 0 violações de dependências Resend/ImprovMX. TST-004 continua PARTIAL por faltar pcap/nftables/OCI, máquina limpa e prova de produção. Artefato `docs/dz23/TST-004-AUTONOMY-2026-12-17.md`.
- Evidência parcial 2026-12-17 — `pnpm --filter web test:coverage` passou 121 arquivos/874 testes, com statements 39,85%, branches 35,71%, functions 34,71% e lines 40,24%. Sem mutation score e sem threshold aprovado; TST-008 foi promovido de NOT_TESTED para PARTIAL. Artefato `docs/dz23/TST-008-COVERAGE-2026-12-17.md`.
- Reexecução controlada de TST-007 em 2026-12-17: Gates 0, 1, 2 e 4 executados no commit `115d926`; fixture criou 2 tenants/20.000 mensagens, Send reconciliou accepted/deferred/bounced e Mailbox mediu FTS p95 de 182,78 ms. Gate 3 ficou BLOCKED_TECHNICAL porque a imagem `mail-web` ausente exigiu build explícito e o BuildKit permaneceu sem progresso; teardown limpo. Artefato `docs/dz23/TST-007-RETRY-2026-12-17.md`; TST-007 fica PARTIAL, sem promoção a PASS.
- Revalidação Forward 2026-12-17 no commit `f4deca6`: imagens locais `mail-web`, `inbound` e `postfix` construídas explicitamente; `probe-dual-route-e2e.ps1 -ProjectName dz23-demo-forward-4 -NoBuild` passou com retry, rejeição 554/550, SRS único, ARC completo, preservação de From/Reply-To/DKIM/corpo, revogação sem entrega e exatamente uma mensagem no sink e na caixa. Teardown limpo. FWD-003/FWD-004 continuam PARTIAL e FWD-007 permanece PASS no escopo local; Oracle, provedores públicos e revisão independente continuam pendentes.
- Correção de build-time queue runtime em 2026-12-17: `contact-queue-service.ts` e `webhook-service.ts` agora criam Queue/Worker sob demanda e não conectam ao Redis durante `phase-production-build`; `runtime.unit.test.ts` passou 2/2, typecheck/lint/Prettier/diff-check passaram. Docker build não chegou ao Next por timeout externo no `pnpm install` do `turbo prune`; estado registrado como BLOCKED_BY_EXTERNAL_DEPENDENCY, sem promoção indevida a PASS.
- FWD-008 — importação de aliases: a página de aliases agora envia CSV UTF-8 para o endpoint tenant-scoped, informa andamento e invalida a lista após sucesso. `alias-csv.unit.test.ts` e `alias-service.unit.test.ts` passaram 5/5; FWD-008 continua PARTIAL porque a execução de cutover MX/DNS e rollback ainda depende de ambiente autorizado.
- FWD-008 — cutover persistente: `MxCutoverPlan` e a migration `20261217100000_mx_cutover_plans` adicionam plano tenant-scoped no Postgres, validação de domínio/MX e transições condicionais com rollback; aliases page/router expõem o fluxo sem tocar DNS automaticamente. `mx-cutover-service.unit.test.ts` + testes de aliases passaram 9/9; Prisma validate, typecheck e lint direcionado passaram. O ensaio público de DNS/MX permanece pendente.

### Bloco 2026-12-17 — Auditoria transacional do cutover MX

- Criação e transições de `MxCutoverPlan` agora usam transação única com o `AuditLog` hash-chain existente.
- Cada criação registra `MX_CUTOVER_PLAN_CREATED`; cada transição registra `MX_CUTOVER_<estado>` com snapshots `before` e `after`, sempre sob `teamId`.
- Regressões: `mx-cutover-service.unit.test.ts` + `audit-log.unit.test.ts`, 2 arquivos/13 testes; typecheck, ESLint direcionado e Prettier passaram.
- FWD-008 continua `PARTIAL`: a auditoria local não prova DNS/MX real, rollback operacional, Oracle, provedores públicos ou revisão independente.

### Complemento 2026-12-17 — autorização tRPC do cutover MX

- `aliases.trpc.test.ts` agora verifica que criação e leitura recebem o `teamId` autenticado, que membros não mutam o cutover e que o módulo FORWARD desabilitado bloqueia mutações.
- Resultado: 8/8 testes tRPC, typecheck, ESLint direcionado, Prettier e diff-check aprovados.
- A camada tRPC usa mocks de serviço por isolamento; o comportamento transacional e a hash-chain seguem cobertos nos testes do serviço. FWD-008 permanece `PARTIAL` por DNS/MX externo e revisão independente pendentes.

### Bloco 2026-12-17 — observação DNS do cutover MX

- `inspectMxCutoverPlan` adiciona consulta tenant-scoped de MX usando o resolver do runtime, com normalização, prioridade, comparação aos conjuntos anterior/candidato e estados explícitos `RESOLVED`, `NOT_FOUND` e `ERROR`.
- O router e a página de aliases exibem a verificação como leitura; não há alteração automática de DNS nem transição automática de estado.
- Regressões: serviços e router, 2 arquivos/15 testes; typecheck, ESLint, Prettier e diff-check passaram.
- FWD-008 continua `PARTIAL`: consulta DNS local não equivale a Oracle, domínio autorizado, TCP25, provedores públicos, propagação, rollback operacional ou revisão independente.

### Bloco 2026-12-17 — gate local para ativação MX

- `MxCutoverPlan` agora persiste `dnsState`, `observedMx` e `dnsCheckedAt`.
- `verifyMxCutoverPlan` salva e audita o resultado DNS; `activateMxCutover` exige estado `RESOLVED` e correspondência do conjunto candidato, falhando fechado nos demais casos.
- Migration `20261217100000_mx_cutover_plans` ampliada; regressões de serviço/router: 18 testes aprovados; Prisma format/validate, typecheck, ESLint, Prettier e diff-check passaram.
- FWD-008 segue `PARTIAL`: o gate é local e não comprova DNS público, propagação, Oracle, TCP25, entrega externa, rollback operacional ou revisão independente.

### Complemento 2026-12-17 — frescor da confirmação DNS

- `activateMxCutover` agora exige `dnsCheckedAt` dentro de uma janela máxima de 15 minutos, além de `RESOLVED` e correspondência do candidato.
- Regressão para verificação expirada adicionada; suíte direcionada terminou com 19 testes, typecheck, ESLint, Prettier e diff-check aprovados.
- FWD-008 continua `PARTIAL`: a janela de frescor é proteção local e não prova propagação pública, Oracle, TCP25, entrega externa ou rollback operacional.

### Evidência de integração 2026-12-17 — cutover MX persistido

- Fixture Docker isolada `dz23-mx-integration` em Postgres/Valkey nas portas 55431/56382 aplicou 85 migrations.
- `RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/service/mx-cutover-service.integration.test.ts` executou 2/2 testes em 23,89s: observação antiga bloqueou `ACTIVE`; observação candidata permitiu uma ativação e rejeitou replay; quatro ações de auditoria foram conferidas no banco real.
- Teardown confirmou remoção de containers, volumes e rede da fixture. O resolver DNS foi mockado de forma explícita para isolar o banco; a prova não cobre DNS público, Oracle, propagação, TCP25 ou provedores externos.

### Bloco 2026-12-17 — importação IMAP de origem autorizada

- `imap-mailbox-import.ts` adiciona importação tenant-scoped usando ImapFlow 2.15.0 e `mailparser` já compatível com o workspace.
- O fluxo valida host público, usa TLS com `rejectUnauthorized`, não persiste senha, limita 10.000 mensagens/25 MiB, deduplica por fingerprint de origem + UID, valida MIME/attachments e registra `MailboxImportRun` para rollback seletivo.
- Router `mailbox.importFromImap` e `rollbackImapImport` exigem administrador do módulo MAILBOX; migration `20261217123000_mailbox_import_runs` adiciona a ownership durável do lote.
- Evidência local: 3 testes de importação/rollback + 2 de sincronização Stalwart, typecheck, ESLint, Prettier, diff-check e Prisma validate com `DATABASE_URL` sintética passaram. BOX-009 foi promovido de `NOT_TESTED` para `PARTIAL`.
- Pendências: servidor IMAP autorizado real, attachments em storage real, E2E visual, cliente Thunderbird/móvel e revisão/homologação do proprietário.

### Bloco 2026-12-17 — interface administrativa da migração IMAP

- `mailbox/page.tsx` agora expõe o fluxo comercial de migração: host, porta, TLS, usuário, senha transitória e pasta de origem; a senha é limpa após conclusão e não aparece em estado persistente.
- A página mostra estado de importação, contagens de novas/duplicadas, erro operacional e os últimos lotes; rollback exige confirmação explícita e invalida mensagens/listagem após sucesso.
- `mailbox.listImapImports` mantém o escopo pelo tenant e exige administrador do módulo MAILBOX; typecheck, ESLint, Prettier e diff-check passaram.
- BOX-009 permanece `PARTIAL` até ensaio com servidor IMAP autorizado, storage real, E2E visual e aceite do proprietário.

### Bloco 2026-12-17 — contrato tRPC dos erros de cutover

- O router `aliases` agora converte `MX_CUTOVER_DNS_NOT_VERIFIED` em `PRECONDITION_FAILED` com mensagem operacional e `MX_CUTOVER_NOT_FOUND` em `NOT_FOUND`.
- `verifyMxCutoverPlan`, `beginMxCutoverParallel`, `activateMxCutover` e `rollbackMxCutover` passaram a usar o mesmo boundary de tratamento, evitando expor erros internos ao cliente.
- Regressões: `aliases.trpc.test.ts` + `mx-cutover-service.unit.test.ts`, 20 testes aprovados; typecheck, ESLint, Prettier e diff-check aprovados.
- FWD-008 segue `PARTIAL`: o contrato de API está verificado, porém DNS público, Oracle, TCP25, rollback operacional e revisão independente permanecem pendentes.

### Bloco 2026-12-17 — endurecimento da migração IMAP

- A importação agora exige TLS, porta válida e credenciais não vazias antes de criar lote ou abrir socket.
- Hostnames são resolvidos uma vez, todos os endereços privados são rejeitados e o cliente conecta ao IP público validado com SNI do hostname; isso evita DNS rebinding entre a validação SSRF e a conexão.
- `imap-mailbox-import.unit.test.ts`: 5/5; typecheck, ESLint, Prettier e `git diff --check` aprovados.
- BOX-009 permanece `PARTIAL`: não houve conexão com servidor IMAP autorizado real nem homologação externa.

### Bloco 2026-12-17 — provisionamento de domínio sem SES no modo próprio

- `provisionOwnedDomainDkim` gera a chave RSA-2048 e devolve somente a pública e o ciphertext; o plaintext é usado apenas no boundary de criptografia.
- `domain-service.ts` agora ramifica explicitamente por `DZ23_MAIL_TRANSPORT`: SMTP próprio cria `Domain` + `DkimKey` em transação e remove sem chamar SES; o modo legado continua separado.
- `docker/prod/compose.yml` exige `DZ23_DKIM_MASTER_KEY`; `turbo.json` declara o segredo no ambiente de build/lint sem armazená-lo no Git.
- Regressões: 27 testes direcionados, typecheck, lint, Prettier e diff-check aprovados.
- C02/SEND-003 permanecem `PARTIAL`: ainda falta materialização/reload do Rspamd real, DNS próprio verificado, assinatura por mensagem e revisão independente.
- Correção de verificação DNS própria em 2026-12-17: a migration `20261217150000_owned_domain_verification_token` persiste o desafio TXT para domínios criados no transporte SMTP próprio; `owned-dns-verification.ts` lê TXT/MX com resolver injetável, junta chunks TXT e detecta `MISSING/MISMATCH/UNEXPECTED`; `refreshDomainVerification` não chama SES quando a identidade é própria e atualiza status de forma fail-closed. Suíte unitária completa: 105 arquivos/750 testes; typecheck, ESLint, Prettier e diff-check passaram. `prisma validate` passou com URL sintética; fixture de migração local não iniciou porque 127.0.0.1:54329 não estava disponível. C02/SEND-003 seguem PARTIAL até DNS público, Rspamd runtime/reload, assinatura observada e revisão independente.
- Evidência complementar 2026-12-17: `rspamd-dkim-controller.ts` adiciona boundary HTTP interno com `/stat`, `/ping`, timeout e autenticação opcional; 5/5 testes direcionados passaram. Fixture Docker descartável `dz23-dkim-runtime-20261217` construiu e iniciou Postfix/Rspamd/inbound; após corrigir newline dos mapas e ownership da chave para UID 11333, SMTP real em `11025` produziu `DKIM-Signature` e o log `DKIM_SIGNED{example.test:s=dz23}`. Teardown removeu containers, volumes e redes. C02/SEND-003 continuam `PARTIAL` por DNS público, Oracle, reload de produção, entrega externa e revisão independente pendentes.
- Reconciliação documental: `docs/dz23/AUTHORITY-MATRIX.md` agora marca DKIM sign/verify como `PARTIAL`, com a assinatura local observada no fixture e sem promover indevidamente verificação pública/produção.
- Correção RSPAMD-001/002/003/006 em 2026-12-17: o adapter passou a se chamar `refresh`, sem alegar que `/stat` recarrega processo; o job `rspamd-dkim-reconciliation-job.ts` foi ligado ao startup condicionado a root/controller/master key e reconcilia todas as equipes ativas por tenant; controller 11334 deixou de ser publicado no host; URL HTTP externa, credenciais na URL e timeout inválido são rejeitados. Suíte web: 107 arquivos/753 testes, typecheck/lint/Prettier/diff-check aprovados. RSPAMD-004/005 permanecem pendentes: ainda falta confirmação por assinatura após cada rotação e rollback transacional de arquivos quando a aplicação falha; produção/Oracle não verificados.
- Correção RSPAMD-005 e evidência de rotação em 2026-12-17: `rspamd-dkim-reloader.ts` agora captura os mapas e chaves existentes, remove arquivos novos e restaura o snapshot quando sincronização, refresh ou healthcheck falha; teste unitário 3/3 confirmou restauração dos mapas e remoção da chave parcial. `rspamd-dkim-materializer.integration.test.ts` adicionou cenário Postgres que cria a chave inicial, gira para `refresh-new`, aposenta `refresh-old` e exige `refresh` + `healthcheck` em ambas as aplicações, validando que apenas o seletor novo permanece nos mapas. Typecheck web, ESLint, Prettier e diff-check passaram. A integração Postgres foi `SKIP` local por ausência de `RUN_INTEGRATION`; CI deve fornecer a execução. RSPAMD-004 continua PARTIAL por ainda faltar assinatura observada especificamente após cada rotação; Oracle, DNS público e revisão independente permanecem pendentes.
- Smoke operacional RSPAMD-004 em 2026-12-17: fixture `dz23-dkim-rotation-20261217` enviou duas mensagens SMTP reais através de Postfix→Rspamd→inbound; a primeira recebeu `s=old` e `DKIM_SIGNED{rotation.example.test:s=old}`, a segunda, após troca/releitura dos mapas, recebeu `s=new` e `DKIM_SIGNED{rotation.example.test:s=new}`. Teardown removeu containers, volumes e redes. RSPAMD-004 agora tem evidência local de rotação real, mas permanece `PARTIAL` por não cobrir DNS/verificação externa, Oracle, produção e revisão independente.
- Janela de provisionamento reduzida em 2026-12-17: `rspamd-dkim-reconciliation-job.ts` passou a enfileirar `startup-reconciliation` imediatamente após registrar o scheduler de 60 segundos. O caminho continua condicionado a `DZ23_MAIL_TRANSPORT=smtp`, Redis, root Rspamd, controller e master key; a reconciliação periódica permanece como recuperação de restart/rotação.
- Boundary de agendamento verificado em 2026-12-17: `rspamd-dkim-reconciliation-schedule.ts` centraliza scheduler de 60s e job imediato; `rspamd-dkim-reconciliation-schedule.unit.test.ts` passou 2/2, incluindo falha fechada sem enqueue quando o scheduler falha. Typecheck, ESLint, Prettier e diff-check passaram.
  EVIDENCE/PARTIAL: 2026-12-17, `rspamd-dkim-reconciliation-startup.integration.test.ts` + Postgres/Valkey descartáveis em portas 55432/56380 -> o módulo de produção foi importado com um `DkimKey` ACTIVE persistido, o startup-reconciliation foi consumido pelo Worker BullMQ, os mapas/chave foram materializados e o controller HTTP interno recebeu `statRequests=2`/`pingRequests=2`; 1/1 passou, 87 migrations aplicadas, teardown sem resíduos. `C02`/`SEND-003` seguem `PARTIAL` porque a prova usa controller controlado e não substitui Rspamd de produção, DNS/Oracle, entrega externa ou revisão independente.
  EVIDENCE/PARTIAL: 2026-12-17, `docker/prod/compose.yml` + `docker/mail-own/compose.yml` + `docker/prod/compose.mail-own.yml` com valores fixture -> `docker compose config --quiet` exit 0; JSON mesclado resolveu 11 serviços, `usesend` em `default,mail`, `SMTP_HOST=postfix`, `DZ23_RSPAMD_DKIM_ROOT=/var/lib/rspamd`, controller `http://rspamd:11334`, volume `/var/lib/rspamd` e `rspamd` sem portas publicadas. Topologia declarada validada; Oracle, firewall/egress, DNS/PTR/TCP25, entrega externa e Rspamd de produção permanecem não verificados.
  `up --wait` com `docker/prod` como primeiro arquivo não chegou a criar containers porque o Compose resolveu o contexto relativo do Postfix como `docker/prod/postfix`; a ordem correta é `mail-own`, `prod`, overlay. Fixture removida sem resíduos; runtime ainda não é PASS.
  Na mesma fixture, a imagem remota fixada iniciou `pnpx prisma@6.6.0` e tentou baixar pnpm do registry, enquanto `docker/start.sh` local usa o CLI Prisma empacotado. O overlay passou a construir `docker/Dockerfile` local com `pull_policy: build`; a repetição do runtime deve validar ausência dessa tentativa de download.
  EVIDENCE/PARTIAL: 2026-12-17, fixture combinada com imagem local previamente construída e `docker compose ... up -d --no-build --wait` -> todos os serviços saudáveis; `usesend` iniciou com CLI Prisma empacotado e `node apps/web/server.js`, sem `pnpx`, Corepack ou download de registry; redes `default,mail`, volume `/var/lib/rspamd` RW e portas Rspamd não publicadas confirmados por `docker inspect`; teardown com `down -v --remove-orphans` concluído. O build limpo do Dockerfile sofreu timeout externo ao baixar `next@15.5.29`, portanto o build reproduzível e a operação Oracle permanecem PARTIAL.
  EVIDENCE/PARTIAL: 2026-12-17, `docker/prod/compose.mail-own.yml` passou a exigir `DZ23_USESEND_IMAGE` e `pull_policy: never`, sem build; `docker/prod/compose.mail-own-build.yml` isola a compilação controlada; `.github/workflows/publish-dz23-image.yml` publica a imagem própria no GHCR por SHA com cache BuildKit. Os dois modos passaram `docker compose config --quiet`; workflow, digest GHCR real e execução Oracle ainda não verificados.
  EVIDENCE/PARTIAL: 2026-12-17, rota pública `apps/web/src/app/legal/source/page.tsx` + `docs/dz23/SOURCE-OFFER.md` -> mecanismo implementado para identificar repositório, SHA servido e inventário SPDX sem sessão. `C10` permanece PARTIAL: Q08, revisão jurídica, notices completos e digest do artefato publicado ainda não verificados.
  EVIDENCE/PARTIAL: 2026-12-17, fixture `dz23-prod-mail-runtime-20261217` com `docker/mail-own/compose.yml`, `docker/prod/compose.yml` e `docker/prod/compose.mail-own.yml` + `up -d --no-build --wait` -> nove serviços saudáveis; `usesend` usou `dz23send/usesend-owned:fixture`, redes `default,mail`, CLI Prisma empacotado sem `pnpx`/Corepack/registry nos logs, Rspamd sem portas publicadas e volume DKIM RW. `down -v --remove-orphans` removeu recursos. `PROD-MAIL-INTEGRATION` continua PARTIAL por digest GHCR, build limpo, Oracle, egress/firewall, DNS/PTR/TCP25 e entrega externa ausentes.

## Atualização 2026-12-17 — isolamento global de filas na integração

- Causa reproduzida: fixtures compartilhavam Postgres/Valkey enquanto workers BullMQ de Email, Webhook e Contact permaneciam ativos; teardown prematuro podia deixar handlers em voo ou falhar ao fechar uma instância não compatível.
- Correção: `apps/web/src/test/integration/helpers.ts` centraliza o reset dos workers/queues, fecha graciosamente com limite de 5s, desconecta como fallback, filtra objetos pela interface real, limpa mapas/estado e serializa `TRUNCATE` + catálogo com advisory lock; o C04 reutiliza o helper.
- EVIDENCE: `pnpm --filter web test:integration` com Postgres/Valkey descartáveis → 36 arquivos PASS, 3 SKIP; 91 testes PASS, 12 SKIP; exit 0. Testes focados C04 4/4, cleanup 6/6 e caos Valkey 2/2; typecheck, Prettier e diff-check PASS.
- Limitação: isto prova apenas a estabilidade da suíte de integração local. Não promove requisitos de produção/Oracle/DNS/MX/entregabilidade nem altera o progresso estrito da matriz.

### Atualização 2026-12-18 — reconciliação de `queue-ID` entre tentativas

O ensaio integrado `postfix-reconciler.integration.test.ts` agora cobre o
mesmo destinatário em duas tentativas do mesmo `EmailId`: a primeira termina
`DEFERRED` com `FIRSTQ1`, a segunda termina `ACCEPTED` com `RETRYQ2`, e o replay
do log da segunda tentativa mantém exatamente duas linhas, uma por tentativa.
Fixture descartável `dz23-reconc-test` (87 migrations, Postgres/Valkey em
55432/56382) executou **1 arquivo / 7 testes aprovados**, exit 0, com teardown
sem recursos restantes. TST-008 segue `PARTIAL`: faltam ensaio de reinício do
MTA em Oracle/produção, operação externa e revisão independente.

### Atualização 2026-12-18 — estados monotônicos do Postfix reconciler

Foi reproduzida e corrigida uma condição de replay: o `MESSAGE_ID` era
persistido antes do evento de entrega, fazendo o aceite SMTP inicial parecer
terminal e permitindo risco de downgrade em logs atrasados. O reconciliador
agora pré-indexa os Message-ID, aplica os estados por destinatário e só depois
grava os `queue-ID`s; `DEFERRED` pode evoluir de `ACCEPTED` apenas enquanto o
`queueId` ainda é nulo, e não rebaixa uma aceitação MTA final.
Fixture descartável `dz23-recon-monotonic` executou 87 migrations e **8/8
testes de integração aprovados**, com teardown limpo. TST-008 continua
`PARTIAL` por não cobrir Oracle/produção, MX externo e revisão independente.
Na mesma tranche, a transição final `ACCEPTED` limpa `errorCode` residual de
um deferred anterior; a integração reexecutada aprovou 8/8.

### Atualização 2026-12-18 — Rspamd read-only

O serviço Rspamd do stack próprio agora usa `read_only: true` e tmpfs em
`/run`/`/tmp`, mantendo somente `rspamd-data` como volume de estado. Smoke
test descartável `dz23-rspamd-hardening` confirmou healthcheck `healthy`,
`ReadonlyRootfs=true` e teardown completo. SEC-002 segue `PARTIAL`: ainda
faltam Postfix, seccomp, hardening uniforme e homologação da composição de
produção.
### 2026-12-18 — ownership seguro da chave ARC

O compose do mail-own agora usa um volume dedicado `rspamd-arc`. Um init
temporário root-only com `CAP_CHOWN` e `CAP_DAC_OVERRIDE` prepara ownership
`1000:1000`; o gerador Node roda como `1000:1000`, rootfs somente leitura e
`cap_drop: ALL`. Smoke `dz23-rspamd-arc-isolated` confirmou init/key exit 0,
chave 0644 legível no Rspamd e health inicial healthy. O smoke
`dz23-rspamd-arc-restart` confirmou health healthy e a chave presente após
restart; teardown limpo. Nenhuma mudança foi commitada ou enviada.

### Atualização 2026-12-25 — SEC-011: refund e entitlement MCP

Web Tests #1520 / run `51845657732`, no SHA `45e6a7f6`, terminou
`completed/success` depois de a integração `stripe-refund.integration.test.ts`
passar também pela asserção de todos os `ProductModule` sem entitlement após o
refund. O run aprovou typecheck, lint, manifesto, supply-chain, ARM64, MCP,
build, unitários, tRPC, API e integração. A falha anterior #1519 foi de lint
por identificador reservado e foi corrigida renomeando `module` para
`productModule`; não houve desativação de gate. SEC-011 segue `PARTIAL`: a
revogação durável foi verificada em banco real, mas Stripe live, assinatura e
replay externos e reconciliação ainda não foram homologados.

### Atualização 2026-12-26 — envelope seguro de templates MCP

O teste de integração passou a desembrulhar o campo `data` somente quando a
resposta contém `untrustedContent: true`, preservando a política de tratar o
conteúdo como não confiável. O CI remoto `51870610379`, SHA `97dca1bf`, passou
typecheck, lint, manifesto, supply-chain, ARM64, MCP, build, unitários, tRPC,
API e integração. A falha intermediária do SHA `81601284` foi stale de
manifesto e não falha de produto. Nenhum requisito foi promovido: o estado
estrito continua 16,67% (20/120).

### Atualização 2026-12-26 — suíte direcionada de segurança local

Execução local real: 6 arquivos / 132 testes PASS, exit code 0, cobrindo
auth passwordless, callback sem verificação, rate limit fail-closed, SSRF por
IP/DNS/rebinding, redirects, webhooks e normalização de busca pt-BR. A suíte
não substitui HTTP completo, Oracle, DNS público, Stripe live, WAF ou revisão
jurídica; o estado estrito permanece 16,67% (20/120).

### Atualização 2026-12-26 — remoção de credenciais dos logs de desenvolvimento

Foi corrigido `apps/web/src/server/mailer.ts`: magic-link URL, OTP, invite URL,
destinatário e nome de equipe não são mais enviados ao logger no caminho de
desenvolvimento; somente host e tipo fixo permanecem. A regressão negativa em
`mailer-dev-logging.unit.test.ts` passou com as regressões de mailer: 3 arquivos
e 8 testes, exit code 0. O manifesto foi regenerado/verificado no SHA
`81c5d078`. O controle de logging permanece PARTIAL até a sanitização de PII em
texto livre e a homologação operacional; percentual oficial inalterado em
16,67% (20/120). CI remoto desse SHA ainda não foi concluído.

### Atualização 2026-12-26 — mascaramento de PII em texto livre

`safeText` agora mascara e-mail, telefone, cartão e IBAN em mensagens de erro
livres, além dos tokens e campos estruturados existentes. O teste negativo
`safe-error.unit.test.ts`, junto com o teste de logs de desenvolvimento, passou
com 2 arquivos / 5 testes, exit code 0. Commit de código: `0e7de9b5`; manifesto
e checkpoint ainda precisam ser regenerados para este bloco. O controle 9 segue
PARTIAL e o percentual oficial segue 16,67% (20/120).

### Atualização 2026-12-26 — F1 redesign visual da fundação

Com autorização do dono, a F1 foi implementada localmente: tokens dark-first
com paridade light, corpo da landing em sans, tema padrão dark, shell com
largura responsiva, sidebar agrupada pelos três módulos vendáveis e
`prefers-reduced-motion` global. Prettier focal e `git diff --check` passaram.
O lint focal local está NOT_VERIFIED por ausência de `eslint-plugin-turbo` no
checkout; a validação completa ocorrerá no CI do novo SHA. A inspeção real em
navegador e screenshots ainda está NOT_TESTED. Percentual oficial permanece
16,67% (20/120); CI e manifesto da F1 pendentes.

### Atualização 2026-12-26 — barreira de exclusão lógica pública

Auditoria adversarial encontrou que `mailbox-public-service.ts` não aplicava
`deletedAt: null` em listagem/contagem, detalhe e contexto das ações de
reply/reply-all/forward. A correção adicionou o predicado nos três pontos;
`mailbox-public-service.deleted-at.unit.test.ts` passou com 1 arquivo / 3
testes, exit code 0, incluindo rejeição antes do reply. O caminho MCP consome
essa mesma camada, mas a integração com banco real/MCP end-to-end ainda não foi
homologada. O item 6 permanece PARTIAL e o percentual oficial permanece
16,67% (20/120). CI remoto e manifesto deste bloco estão pendentes.

### Atualização 2026-12-26 — URL de callback sem dados sensíveis no log

O serviço legado de configuração SES deixou de registrar a URL inteira; o novo
`safeUrlLogContext()` conserva apenas protocolo e hostname. A regressão com
userinfo e token em query passou junto com a suíte de logs/PII: 2 arquivos / 6
testes, exit code 0. Commit de código `92ab2381`; manifesto e CI ainda precisam
ser atualizados/verificados. O controle 9 segue PARTIAL e o percentual oficial
segue 16,67% (20/120).

### Atualização 2026-12-26 — redaction de erros Stripe persistidos

`failStripeEvent()` passou a usar `safeErrorMessage()` antes de guardar
`StripeEvent.lastError`, evitando persistir PII, cartão e tokens oriundos de
mensagens do provedor. O teste negativo e as regressões de observabilidade
passaram com 3 arquivos / 8 testes, exit code 0. Commit de código: `407e2ba4`;
manifesto e CI ainda precisam ser atualizados/verificados. O controle 9 segue
PARTIAL e o percentual oficial segue 16,67% (20/120).

### Atualização 2026-12-26 — F2 workspace responsivo da mailbox

A mailbox recebeu a primeira fatia visual do fluxo 3-em-1: navegação de
pastas, lista e leitor de conversa em composição responsiva. Desktop largo usa
três colunas; tablet usa navegação em linha própria e dois painéis; mobile
empilha os conteúdos. Hooks, mutations, rotas, contratos e RBAC existentes não
foram alterados. Prettier focal, `git diff --check`, `tsc --noEmit --pretty
false` e o manifesto (58 artefatos) passaram. O CI remoto do SHA
`61092c65` (`51891866077`) terminou PASS em 6m55s com todos os gates. A
inspeção visual real, acessibilidade automatizada e performance continuam
NOT_VERIFIED por dependência de fixture/auth e instabilidade do browser local;
o requisito visual não foi promovido e o percentual oficial permanece 16,67%
(20/120).

### Atualização 2026-12-26 — F2 composição recolhível e CI verde

O fluxo de mailbox passou a esconder configurações secundárias por padrão:
`Configurações da caixa` reúne o Sieve e `Novo rascunho` é uma seção recolhível.
O atalho de teclado `c` abre a seção antes de focar o campo de destinatários,
preservando a affordance anterior. Nenhuma mutation, rota, contrato ou regra de
RBAC foi alterada.

EVIDENCE: Prettier e `git diff --check` → PASS; manifesto regenerado/verificado
com 58 artefatos em 1 registro → PASS; CI remoto `51898986470` para o SHA
`d4bf4bb84dbe5f51e0039271674dd1a07954723e` → PASS terminal em 10m01s, incluindo
typecheck, lint, segurança, MCP, build de produção e testes unit/API/tRPC/
integração. O primeiro CI do código (`51898617309`) falhou exclusivamente por
manifesto stale apontando para `61092c65`; o manifesto foi atualizado no commit
`d4bf4bb8` e o reteste verde comprovou a correção.

A inspeção visual autenticada, axe, reflow/zoom e métricas de performance ainda
permanecem `NOT_VERIFIED`; portanto o progresso oficial continua **16,67%
(20/120)** e a ETA continua **5–11 dias úteis adicionais**.

### Atualização 2026-12-26 — F2 administração e IMAP recolhíveis

As seções de administração de caixas e migração IMAP também foram retiradas do
fluxo principal por padrão. Elas continuam disponíveis para administradores,
com os mesmos formulários, mutations, validações, rollback e escopo por tenant.

EVIDENCE: Prettier e `git diff --check` → PASS; manifesto regenerado/verificado
com 58 artefatos → PASS; CI remoto `51901562297` no SHA
`cac0a61e4495661ce72b1b7a005922eedfc2b9d5` → PASS terminal em 10m08s, incluindo
typecheck, lint, segurança, MCP, build e testes unit/API/tRPC/integração.

A homologação visual autenticada, axe, reflow/zoom e performance seguem
`NOT_VERIFIED`; o progresso oficial permanece **16,67% (20/120)** e a ETA
permanece **5–11 dias úteis adicionais**.
