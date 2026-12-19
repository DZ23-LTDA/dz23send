# ADR-005 — MCP opcional somente leitura (histórica)

Status: SUPERSEDED BY ADR-007 · 2026-12-19

> Esta ADR preserva a decisão e as evidências da primeira versão do MCP. Ela
> não descreve mais o contrato vigente. O escopo atual é o plano operacional
> tenant-scoped em [`ADR-007-mcp-operational-control-plane.md`](ADR-007-mcp-operational-control-plane.md)
> e em [`MCP-OPERATIONAL-PLAN.md`](MCP-OPERATIONAL-PLAN.md).

## Decisão

O DZ23 teve um servidor MCP opcional para integração com agentes e clientes compatíveis. A primeira versão era somente leitura, tenant-scoped e não era dependência do caminho Send, Forward ou Mailbox. O servidor usa HTTP Streamable MCP em `/mcp`, recebe uma chave Bearer no formato de chave pública DZ23 e delega autenticação, autorização e isolamento ao `/api/v1` da própria plataforma. Chaves destinadas à leitura usam o escopo explícito `ApiPermission.MCP_READ`; a API permite somente GET para esse escopo.

Ferramentas v1:

- `list_domains`
- `get_domain_status`
- `get_email_status`
- `get_usage`
- `list_emails`

O servidor não acessa Prisma/SQL diretamente. Conteúdo de mensagens é tratado como não confiável e não é convertido em instrução. Na versão histórica, ferramentas que enviassem, apagassem, alterassem domínio, alterassem alias, gerenciassem caixa ou modificassem billing exigiam decisão pontual do dono. Esse limite foi supersedido pela ADR-007: mutações autorizadas agora passam por ferramentas nomeadas, `MCP_WRITE`, confirmação, idempotência, auditoria e assinatura HMAC; `MCP_READ` continua somente leitura.

## Consequências

O MCP pode ser instalado, atualizado ou removido sem interromper a entrega de e-mail. A homologação histórica cobriu boundary HTTP, autenticação e contrato local; ainda não cobria cliente externo real, dois tenants com chaves reais, Oracle, DNS ou produção. A ADR-007 preserva esses limites e adiciona o plano de controle operacional; nenhuma das duas ADRs transforma F0–F4 em PASS.

## Evidência

`EVIDENCE: pnpm --filter @dz23/mcp-server test -> 4 arquivos / 12 testes; auth, forwarding Bearer, sanitização de erro, boundary HTTP e cliente oficial Streamable HTTP aprovados.`

`EVIDENCE: pnpm --filter @dz23/mcp-server build; pnpm --filter @dz23/mcp-server exec tsc --noEmit; git diff --check -> build ESM, typecheck e diff check concluídos sem erro.`

`EVIDENCE: pnpm --filter @dz23/mcp-server test -> cliente oficial StreamableHTTP verificou tenantA/tenantB, chave revogada e chave sem escopo contra API fixture local.`

`EVIDENCE: RUN_INTEGRATION=true vitest src/server/public-api/mcp.integration.test.ts + Postgres/Redis descartáveis -> public API Hono real, 65 migrations, dois tenants com chaves persistidas isolados e chave revogada recusada; o teste não autoriza produção nem ferramenta mutante.`

`EVIDENCE: migration 20261213210000_add_mcp_read_permission + RUN_INTEGRATION=true vitest src/server/public-api/mcp.integration.test.ts -> 66 migrations; chave ApiPermission.MCP_READ leu via MCP e POST /api/v1/emails com a mesma chave retornou HTTP 403 com mensagem read-only.`

`EVIDENCE: 2026-12-15, RUN_INTEGRATION=true vitest src/server/public-api/mcp.integration.test.ts + Postgres/Valkey descartáveis -> 79 migrations aplicadas; 1 arquivo/1 teste contra a API pública persistida, cinco ferramentas read-only, dois tenants, dois domínios, dois e-mails, isolamento de status/listagem, uso, conteúdo não confiável, chave MCP_READ somente leitura e chave revogada recusada.`

`LIMITATION: a evidência permanece local e não comprova Oracle, DNS, produção ou cliente externo homologado; a matriz continua PARTIAL até os critérios documentais e operacionais aplicáveis serem fechados.`
