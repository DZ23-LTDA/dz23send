# Plano MCP operacional DZ23 — V8

Data: 2026-12-18
Escopo: MCP tenant-scoped para agentes de IA configurarem Send, Forward e Mailbox
Fonte: `docs/dz23/OWNER-DECISIONS.md` e `ADR-007-mcp-operational-control-plane.md`

## Objetivo e limites

O MCP é um plano de controle sobre a API pública DZ23. Ele nunca acessa banco,
Redis, Stalwart, Postfix ou containers diretamente. A identidade do tenant vem
da chave Bearer e é recalculada no servidor; `tenantId` recebido pelo modelo não
é autoridade. Os módulos de e-mail continuam operando sem o processo MCP.

Cada mutação entra somente com ferramenta nomeada, confirmação, idempotência,
auditoria, teste negativo de isolamento e integração real. `MCP_WRITE` não é
uma chave genérica para todas as rotas POST/PUT/PATCH/DELETE.

## Matriz de capacidades (deny-by-default)

| Módulo                       | Operação MCP                                    | Método/rota pública              | Permissão                 | Confirmação                             | Estado                                 |
| ---------------------------- | ----------------------------------------------- | -------------------------------- | ------------------------- | --------------------------------------- | -------------------------------------- |
| Todos                        | leitura tenant-scoped                           | GET enumerado em `isMcpReadPath` | `MCP_READ` ou `MCP_WRITE` | não                                     | VERIFICADO para ferramentas existentes |
| Send                         | `send_email`                                    | `POST /api/v1/emails`            | `MCP_WRITE`               | sim                                     | VERIFICADO local + integração real     |
| Send                         | `create_domain`                                 | `POST /api/v1/domains`           | `MCP_WRITE`               | sim                                     | VERIFICADO local + integração real     |
| Forward                      | aliases, destinos, MX, reconciliação            | rota própria nomeada             | `MCP_WRITE`               | sim para DNS/MX/revogação               | NÃO IMPLEMENTADO                       |
| Mailbox                      | caixas, labels, filtros, rascunhos/configuração | rota própria nomeada             | `MCP_WRITE`               | sim para credencial/exclusão            | NÃO IMPLEMENTADO                       |
| Billing/credenciais/segredos | qualquer mutação                                | nenhuma rota liberada nesta fase | `MCP_WRITE`               | confirmação forte + política específica | BLOQUEADO até ADR/contrato             |

Implementação da barreira: `apps/web/src/server/public-api/mcp-capabilities.ts`.
Uma rota mutante nova deve ser adicionada explicitamente à tabela e receber uma
ferramenta MCP correspondente antes de aceitar `MCP_WRITE`.

O contexto mutante também exige assinatura HMAC interna com timestamp, nonce,
hash do corpo, ferramenta, confirmação, correlação e idempotency key. O nonce é
reservado em Redis com `NX` para rejeitar replay; ausência do segredo, assinatura
inválida ou Redis indisponível falha fechado. Leituras não carregam esse contexto
mutante e continuam limitadas às rotas enumeradas.

## Contrato obrigatório de ferramenta mutante

1. Input validado por schema, com limites de tamanho e sem autoridade de tenant.
2. `confirm: true` para envio, DNS/MX, destruição, revogação, credencial e billing.
3. `idempotencyKey` obrigatório, namespace por operação e tenant, com replay do
   mesmo resultado e sem duplicação.
4. Auditoria sanitizada com tenant, ator `mcp`, ferramenta, recurso, decisão,
   confirmação, resultado, correlation ID e identificador não secreto quando aplicável.
5. Autorização server-side antes de qualquer efeito; decisão de segurança falha
   fechado se o auxiliar necessário estiver indisponível.
6. Testes positivo, tenant cruzado, chave read-only, confirmação ausente, bypass
   direto da API e replay.
7. Desligar MCP não interrompe API, SMTP, Forward ou Mailbox.

## Fatias e gates

| Fatia | Conteúdo                                        | Aceite mínimo                                                                       | Estado                  |
| ----- | ----------------------------------------------- | ----------------------------------------------------------------------------------- | ----------------------- |
| M0    | transporte, auth, leitura e limites             | dois tenants, chave revogada/read-only, build/typecheck                             | VERIFICADO parcialmente |
| M1    | matriz central + `create_domain` + `send_email` | deny-by-default, confirmação, idempotência, audit e Postgres/Redis real descartável | VERIFICADO local        |
| M2    | Forward                                         | aliases/destinos/MX/reconciliação, DNS explícito e rollback                         | PENDENTE                |
| M3    | Mailbox                                         | caixas/labels/filtros/rascunhos/configuração sem segredo exposto                    | PENDENTE                |
| M4    | hardening operacional                           | rate/quotas, limites completos, timeouts, kill switch e revisão independente        | PENDENTE                |
| M5    | homologação                                     | CI verde, E2E, Oracle autorizada, rollback e aceite do dono                         | PENDENTE                |

## Evidência atual

- `pnpm --filter web exec vitest run -c vitest.config.ts src/server/public-api/hono.api.test.ts src/server/public-api/mcp-signature.unit.test.ts`
  → 11/11 testes, incluindo deny-by-default de `MCP_WRITE` e assinatura HMAC.
- `pnpm --filter web typecheck` → exit 0.
- `pnpm --filter @dz23/mcp-server test` → 4 arquivos/12 testes; build e
  typecheck do servidor MCP → exit 0.
- A integração real `mcp.integration.test.ts` comprovou 1/1 contra
  Postgres/Redis descartáveis, incluindo `create_domain`, `send_email`,
  isolamento entre tenants e rejeição de replay/bypass do contexto MCP.
- CI verde remoto é requisito para publicar o próximo commit; evidência local
  não equivale a homologação Oracle ou produção.

## Próxima fatia

Implementar Forward como fatia vertical: contrato MCP para aliases/destinos e
plano de MX, confirmação para cutover/rollback, idempotência, auditoria,
isolamento entre tenants e integração real antes de qualquer push.
