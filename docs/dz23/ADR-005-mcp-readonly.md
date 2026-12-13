# ADR-005 — MCP opcional somente leitura

Status: ACEITO PARA V1 READ-ONLY · 2026-12-13

## Decisão

O DZ23 terá um servidor MCP opcional para integração com agentes e clientes compatíveis. A primeira versão é somente leitura, tenant-scoped e não é dependência do caminho Send, Forward ou Mailbox. O servidor usa HTTP Streamable MCP em `/mcp`, recebe uma chave Bearer no formato de chave pública DZ23 e delega autenticação, autorização e isolamento ao `/api/v1` da própria plataforma. Chaves destinadas ao MCP usam o escopo explícito `ApiPermission.MCP_READ`; a API permite somente GET para esse escopo.

Ferramentas v1:

- `list_domains`
- `get_domain_status`
- `get_email_status`
- `get_usage`
- `list_emails`

O servidor não acessa Prisma/SQL diretamente. Conteúdo de mensagens é tratado como não confiável e não é convertido em instrução. Ferramentas que enviem, apaguem, alterem domínio, alterem alias, gerenciem caixa ou modifiquem billing exigem decisão pontual do dono antes de existir. Mesmo que a chave seja reutilizada diretamente na API, métodos diferentes de GET são recusados.

## Consequências

O MCP pode ser instalado, atualizado ou removido sem interromper a entrega de e-mail. A homologação inicial cobre boundary HTTP, autenticação e contrato local; ainda não cobre cliente externo real, dois tenants com chaves reais, Oracle, DNS ou produção. A matriz V7 continua válida para os gates de lançamento; esta decisão acrescenta a integração opcional e não transforma F0–F4 em PASS.

## Evidência

`EVIDENCE: pnpm --filter @dz23/mcp-server test -> 3 arquivos / 9 testes; auth, forwarding Bearer, sanitização de erro e boundary HTTP aprovados.`

`EVIDENCE: pnpm --filter @dz23/mcp-server build; pnpm --filter @dz23/mcp-server exec tsc --noEmit; git diff --check -> build ESM, typecheck e diff check concluídos sem erro.`

`EVIDENCE: pnpm --filter @dz23/mcp-server test -> cliente oficial StreamableHTTP verificou tenantA/tenantB, chave revogada e chave sem escopo contra API fixture local.`

`EVIDENCE: RUN_INTEGRATION=true vitest src/server/public-api/mcp.integration.test.ts + Postgres/Redis descartáveis -> public API Hono real, 65 migrations, dois tenants com chaves persistidas isolados e chave revogada recusada; o teste não autoriza produção nem ferramenta mutante.`

`EVIDENCE: migration 20261213210000_add_mcp_read_permission + RUN_INTEGRATION=true vitest src/server/public-api/mcp.integration.test.ts -> 66 migrations; chave ApiPermission.MCP_READ leu via MCP e POST /api/v1/emails com a mesma chave retornou HTTP 403 com mensagem read-only.`
