# Histórico V1–V3 — PoC-2 MCP leitura

> Este relatório pertence aos planos anteriores e não é aceite do V5. MCP está no backlog de expansão.

## Resultado

**Decisão: segue para homologação.** O app `apps/mcp-server` usa `@modelcontextprotocol/sdk@1.32.2`, Streamable HTTP em `/mcp`, API key Bearer e cinco ferramentas read-only: `list_domains`, `get_domain_status`, `list_emails`, `get_email_status`, `get_usage`.

O MCP chama a API pública autenticada; não acessa Prisma nem SQL. Limites de paginação são validados no schema do MCP e novamente pela API. Conteúdo de e-mail é devolvido com `untrustedContent: true`.

## Evidências

EVIDENCE: `apps/mcp-server/src/auth.unit.test.ts` → 5 casos de autenticação, incluindo formatos inválidos.

EVIDENCE: `apps/mcp-server/src/server.ts` → cinco ferramentas e transporte Streamable HTTP.

## Limites

Cliente MCP real, chave revogada e chave sem escopo ainda não foram homologados em execução integrada; REQ-010 permanece NOT_TESTED.
