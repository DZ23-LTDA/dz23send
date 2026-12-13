# Revisão de dependências de produção

Data: 2026-12-13  
Estado: `PARTIAL` — pendência de segurança aberta

## Achado

`pnpm audit --prod --json` encontrou o advisory `GHSA-mrhx-c7xc-m3w5` em `zod@3.25.76`, com severidade alta: validação de coleções restritas excessivamente grandes pode consumir memória. O pacote aparece no web, no MCP e na UI.

## Verificação da tentativa de correção

Foi testado o upgrade dos três importers para `zod@^4.6.6`. O audit passou com zero vulnerabilidades, mas a migração causou incompatibilidades de API/tipos no código existente e alterou o formato esperado de erros:

- typecheck do web falhou em múltiplos schemas, resolvers e contratos de tipos;
- tRPC caiu para `42/43` testes;
- API caiu para `86/89` testes.

A alteração foi revertida antes de publicação. O estado publicado continua verde: Zod 3.25.76, typecheck 0, tRPC `43/43`, API `89/89`.

## Próxima correção necessária

Tratar a atualização para Zod 4 como uma fatia própria, com:

1. matriz de compatibilidade de `zod`, `@hookform/resolvers`, `@hono/zod-openapi`, `zod-to-json-schema` e SDK MCP;
2. migração dos schemas que usam `required_error`, coerção e tipos de entrada/saída;
3. contrato explícito para serialização de `ZodError` na API;
4. typecheck, unit, tRPC, API, integração e build completos;
5. novo `pnpm audit --prod` sem vulnerabilidades.

Até esse ciclo ser concluído, este requisito permanece `PARTIAL` e não deve ser apresentado como security gate aprovado.

## Mitigação publicada

Enquanto a migração não é concluída, a API pública aplica limite de 30 MiB no corpo HTTP antes da autenticação e do parse dos schemas. Corpos acima do limite retornam `413 PAYLOAD_TOO_LARGE` e não alcançam o handler. O teste dedicado passou, a suíte API ficou em `90/90`, typecheck e lint passaram. Esta mitigação reduz a superfície de memória, mas não substitui a atualização do Zod nem altera o status `PARTIAL` do advisory.
