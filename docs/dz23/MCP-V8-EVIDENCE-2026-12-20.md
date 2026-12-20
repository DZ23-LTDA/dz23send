---
tipo: evidencia
agente: Codex
projeto: dz23send
data: 2026-12-20
tags: [mcp, tenant-scoped, streamable-http, authorization, security]
---

# MCP V8 — evidência do corte operacional

## Escopo verificado

Este registro cobre os quatro primeiros requisitos do adendo MCP V8:

- `MCP-001`: boundary Streamable HTTP em `/mcp`, sem acesso direto ao banco e
  sem dependência do caminho de e-mail;
- `MCP-002`: Bearer key, permissão explícita, revogação e ausência de escopo;
- `MCP-003`: isolamento entre dois tenants sintéticos;
- `MCP-004`: conteúdo de mensagem marcado como não confiável e erros upstream
  sanitizados.

## Evidência executada

`EVIDENCE: pnpm --filter mcp-server test | 4 arquivos, 29 testes aprovados,
exit code 0 | apps/mcp-server/src/mcp.integration.test.ts usa
@modelcontextprotocol/sdk Client + StreamableHTTPClientTransport, dois tenants,
MCP_READ/MCP_WRITE, revogação, confirmação, idempotência e sanitização.`

`EVIDENCE: pnpm --filter mcp-server exec tsc --noEmit --pretty false | exit
code 0 | commit 62003e5bedb7c6d4d16169aaa525c900de52d2b0.`

`EVIDENCE: pnpm --filter mcp-server build | tsup success, exit code 0 | bundle
apps/mcp-server/dist/server.js.`

`EVIDENCE: GitHub Actions Web Tests run 50629232535 | completed/success | head
SHA 470c8c4e3bfa5337031383e8b4d5b7e3e5b0e299 | typecheck, lint, supply-chain,
build, unit, tRPC, API e integração aprovados.`

`EVIDENCE: apps/mcp-server/src/mcp.integration.test.ts também verifica pelo
cliente oficial que billing, oracle_query, tcp25_connect, production_deploy e
execute_sql não aparecem no catálogo MCP_WRITE e retornam erro quando chamados;
pnpm --filter mcp-server test -> 4 arquivos/29 testes, exit code 0.`

`EVIDENCE: apps/web/src/server/public-api/mcp.integration.test.ts verifica o
AuditLog persistido após create_domain: actor=mcp, operation, correlationId e
ausência do segredo interno e da idempotency key; audit-log.unit.test.ts +
mcp-capabilities.unit.test.ts -> 2 arquivos/20 testes, exit code 0; typecheck,
lint e diff check aprovados.`

## Limites da evidência

O ensaio usa API fixture isolada para proteger o boundary MCP e API persistida
em banco descartável para a auditoria. Ele não comprova Oracle, DNS/MX público,
produção, cliente comercial externo, revisão independente ou operação de
billing. Os cinco requisitos do adendo V8 estão `PASS` no nível de requisito;
isso não promove o produto a `RELEASE_READY`.
