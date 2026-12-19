---
tipo: decisao
agente: Codex
projeto: DZ23SEND
data: 2026-12-19
tags: [mcp, api-keys, credenciais, tenant-scope, seguranca]
---

# ADR-008 — Limite de credenciais do MCP

## Status

Aceita para a primeira superfície de credenciais do MCP.

## Decisão

O MCP pode listar metadados de chaves e criar/revogar somente chaves com
permissão `MCP_READ` ou `MCP_WRITE`. Não pode criar `FULL_ACCESS`, `SENDING`,
chaves administrativas, credenciais SMTP, segredos mestre, tokens de storage
ou configurações de billing.

Toda operação é tenant-scoped pelo contexto autenticado no servidor. A chave
recém-criada é retornada uma única vez; o token não aparece em listagens,
auditoria, logs ou no registro durável de idempotência. Reutilizar a mesma
chave de idempotência para uma criação de segredo retorna `NOT_UNIQUE`, nunca
revela novamente o token.

Criação e revogação exigem `MCP_WRITE`, ferramenta nomeada, confirmação
explícita, idempotency key, assinatura HMAC interna, nonce anti-replay e
auditoria sanitizada. A leitura exige `MCP_READ` ou `MCP_WRITE` e retorna
somente metadados da mesma tenant. Chaves não-MCP são rejeitadas pela própria
rota, mesmo que alcancem o endpoint público.

## Motivo

Isso atende à decisão do proprietário de permitir configuração operacional por
agentes sem transformar uma chave MCP em credencial administrativa genérica ou
criar um canal de recuperação de segredos. A separação também mantém billing,
DNS externo, SMTP e segredos de infraestrutura atrás de contratos próprios.

## Verificação

- Implementação: `apps/web/src/server/public-api/api/api-keys.ts`.
- Allowlist e ferramentas: `apps/web/src/server/public-api/mcp-capabilities.ts`
  e `apps/mcp-server/src/server.ts`.
- Regressão de segredo único e replay: `idempotency-resource.unit.test.ts`.
- Integração MCP local: 4 arquivos, 14 testes aprovados. O SHA
  `8c2df94266fd9c56438cf68b05faa77531223532` foi verificado pelo GitHub
  Actions Web Tests `50440125339`, com conclusão `completed/success`.

## Fora do escopo

Billing, credenciais SMTP, DNS autoritativo, master secrets, exportação de
segredos e rotação de credenciais externas continuam bloqueados até contrato,
threat model e homologação específicos.
