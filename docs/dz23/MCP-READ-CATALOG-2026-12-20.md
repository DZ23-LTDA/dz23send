# MCP read-only catalog evidence — 2026-12-20

Estado: `LOCAL_VERIFIED` — boundary MCP local, sem publicação ainda.

## Objetivo

Garantir que uma sessão autenticada com chave `MCP_READ` seja tenant-scoped e
publique somente ferramentas de leitura no catálogo MCP. Uma chave
`MCP_WRITE` continua podendo receber ferramentas de mutação, sujeitas a
confirmação explícita, idempotency key e autorização no serviço público.

## Alteração verificada

`apps/mcp-server/src/server.ts` agora recebe a permissão resolvida pela API
antes de registrar as ferramentas. Para `MCP_READ`, as ferramentas de escrita
são registradas internamente apenas como desabilitadas e não aparecem em
`tools/list`; `get_capabilities` e as ferramentas de leitura tenant-scoped
permanecem disponíveis. Para `MCP_WRITE`, o catálogo completo do módulo
habilitado permanece disponível.

## Evidência

- `pnpm --filter mcp-server exec tsc --noEmit --pretty false` → exit code 0.
- `pnpm --filter mcp-server test` → 4 arquivos, 29 testes aprovados, exit code 0.
- `pnpm --filter web exec vitest run src/server/public-api/mcp-capabilities.unit.test.ts src/server/public-api/mcp-signature.unit.test.ts --reporter=dot` → 2 arquivos, 11 testes aprovados, exit code 0.
- O teste de protocolo `apps/mcp-server/src/mcp.integration.test.ts` agora
  espera, para a chave `MCP_READ`, somente o conjunto de ferramentas de leitura
  e `get_capabilities`; o mesmo arquivo continua exercitando mutações com uma
  chave `MCP_WRITE` e confirmação/idempotência.

## Limitações

Esta prova usa fixtures locais e não demonstra DNS/MX externo, store Stalwart
de produção, Oracle, cliente de IA externo ou revisão independente. Não há
alegação de entrega remota, homologação comercial ou `PASS` global da matriz.
