# Quality loop state — DZ23SEND

- Data: 2026-12-13
- Fase: F0/F1 — transporte próprio e webmail em execução
- Branch: `dz23/main` / publicação `codex/dz23send-v5-f0`
- HEAD: `cae137ebb5f42939e590d2bcdca5db29adef26b8` (último commit publicado; próximo commit registrará a correção do fixture de login)
- Status: `🌗 IN_PROGRESS`
- Próxima fatia: conectar o webmail ao store canônico Stalwart por backend mediado, depois executar E2E autenticado e sincronização IMAP/JMAP; F0 externo/ARM64 segue separado.

## Verificado

- ✅ F0-01: clone local da tag `v1.11.0`, branch `dz23/main`, remote `upstream`.
- 🟣 F0-02: ZIP não é requisito do objetivo vigente; trabalho segue sem ele.
- ✅ F0-03: inventário formal registrado em `docs/dz23/ORIGEM.md`.
- ✅ M0 parcial: instalação, migration vazia, infraestrutura, unit, API, integração, typecheck e build com ambiente sintético verificados; avisos/lint upstream permanecem.
- 🌗 M1 parcial: tenants, API/SMTP, outbox, aliases, destinos, entidades de caixas, drafts, UI webmail, resposta/encaminhamento e adaptador SMTP próprio têm base local; store canônico Stalwart mediado, MX integrado e sincronização JMAP/IMAP ainda não implementados.

## Não verificado

- ⚠️ Node 24.22.3 não está ativo; pnpm 11.11.0 foi executado via npx.
- ⚠️ lint root falha no pacote upstream `usesend-js` por `eslint` ausente no contexto do pacote.
- 🌗 F0: lab amd64 saudável; escolha e operação integrada dos motores próprios ainda não aceita.
- ⬜ F1: armazenamento canônico de caixas, webmail, JMAP/IMAP, antispam e MTA próprio.
- BLOCKED_BY_EXTERNAL_DEPENDENCY: Oracle, domínio, firewall/NSG, IP/PTR e testes SMTP externos.

## Evidência

EVIDENCE: `git -C app status --short --branch` → branch `dz23/main`, publicação `codex/dz23send-v5-f0`; antes da fatia atual, worktree limpo em `cae137e`.

EVIDENCE: `git -C app log -1; git ls-remote dz23 refs/heads/codex/dz23send-v5-f0` → HEAD local e publicação confirmados em `cae137ebb5f42939e590d2bcdca5db29adef26b8` antes da fatia atual.

EVIDENCE: `docker compose ... up -d --force-recreate --no-build mail-web; Invoke-WebRequest http://127.0.0.1:3000/login` → `FROM_EMAIL` fixture-only habilitou o provider e `/login` respondeu HTTP 200; tela visual renderizada, sem autenticação ou mailbox E2E aceitos.

EVIDENCE: `pnpm test:web:integration:full` → 7 arquivos e 25 testes aprovados; compose de teste removido.

EVIDENCE: `pnpm --filter @dz23/inbound test` e `pnpm --filter @dz23/mcp-server test` → 4 e 5 testes aprovados.

EVIDENCE: `Get-Content GOAL-DZ23SEND-V5.txt`, `PLANO-MESTRE-DZ23SEND-V6.md` e `MATRIZ-DZ23SEND-V6.csv` → runtime próprio obrigatório; gates F0–F4 e status operacionais permanecem abertos.

EVIDENCE: `SKIP_ENV_VALIDATION=true NODE_ENV=production REDIS_URL=redis://127.0.0.1:6379 NEXTAUTH_URL=http://localhost:3000 pnpm turbo build --filter=web` → 4 tarefas concluídas, exit 0, com avisos upstream.

EVIDENCE: `pnpm exec node -e "...nodemailer..."` em `127.0.0.1:11025` → Postfix aceitou fixture e registrou queue-ID `A69692E487A`; teste externo e integração DZ23-ID ainda pendentes.
