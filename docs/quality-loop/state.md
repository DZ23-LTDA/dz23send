# Quality loop state — DZ23SEND

- Data: 2026-12-12
- Fase: F0 — viabilidade do transporte próprio
- Branch: `dz23/main`
- HEAD: `6d8882699ba8c9ff1f7d5b903f546ab386c9d7a6`
- Status: `🌗 IN_PROGRESS`
- Próxima fatia: executar F0-S3/F0-S4 com ARM64, correlação de fila, provisionamento JMAP/IMAP e comparar T-B/T-C.

## Verificado

- ✅ F0-01: clone local da tag `v1.11.0`, branch `dz23/main`, remote `upstream`.
- 🟣 F0-02: ZIP não é requisito do objetivo vigente; trabalho segue sem ele.
- ✅ F0-03: inventário formal registrado em `docs/dz23/ORIGEM.md`.
- ✅ M0 parcial: instalação, migration vazia, infraestrutura, unit, API, integração, typecheck e build com ambiente sintético verificados; avisos/lint upstream permanecem.
- 🌗 M1 parcial: tenants, API/SMTP, outbox, aliases, destinos, entidades de caixas, drafts, UI inicial e adaptador SMTP próprio têm base local; MX integrado, JMAP/IMAP, webmail completo e reconciliação ainda não implementados.

## Não verificado

- ⚠️ Node 24.22.3 não está ativo; pnpm 11.11.0 foi executado via npx.
- ⚠️ lint root falha no pacote upstream `usesend-js` por `eslint` ausente no contexto do pacote.
- 🌗 F0: lab amd64 saudável; escolha e operação integrada dos motores próprios ainda não aceita.
- ⬜ F1: armazenamento canônico de caixas, webmail, JMAP/IMAP, antispam e MTA próprio.
- BLOCKED_BY_EXTERNAL_DEPENDENCY: Oracle, domínio, firewall/NSG, IP/PTR e testes SMTP externos.

## Evidência

EVIDENCE: `git -C app status --short --branch` → branch `dz23/main` com alterações locais auditáveis.

EVIDENCE: `git -C app log -1` → HEAD `6d8882699ba8c9ff1f7d5b903f546ab386c9d7a6`, tag `v1.11.0`.

EVIDENCE: `pnpm test:web:integration:full` → 7 arquivos e 25 testes aprovados; compose de teste removido.

EVIDENCE: `pnpm --filter @dz23/inbound test` e `pnpm --filter @dz23/mcp-server test` → 4 e 5 testes aprovados.

EVIDENCE: `Get-Content GOAL-DZ23SEND-V5.txt`, `PLANO-MESTRE-DZ23SEND-V6.md` e `MATRIZ-DZ23SEND-V6.csv` → runtime próprio obrigatório; gates F0–F4 e status operacionais permanecem abertos.

EVIDENCE: `SKIP_ENV_VALIDATION=true NODE_ENV=production REDIS_URL=redis://127.0.0.1:6379 NEXTAUTH_URL=http://localhost:3000 pnpm turbo build --filter=web` → 4 tarefas concluídas, exit 0, com avisos upstream.

EVIDENCE: `pnpm exec node -e "...nodemailer..."` em `127.0.0.1:11025` → Postfix aceitou fixture e registrou queue-ID `A69692E487A`; teste externo e integração DZ23-ID ainda pendentes.
