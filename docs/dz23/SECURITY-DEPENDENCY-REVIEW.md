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

## Revalidação da migração — 2026-12-15

Foi executado um ensaio controlado com `zod@4.6.6` nos importers web, MCP e UI, seguido de resolução do lockfile. O primeiro caminho também atualizou `@hono/zod-openapi` para a linha compatível com Zod 4; ele falhou no typecheck por incompatibilidades de `required_error`, coerção e tipos de entrada/saída dos resolvers, além de respostas tipadas das rotas OpenAPI. Manter o adaptador OpenAPI antigo reduziu a mudança de versão, mas deixou peers incompatíveis (`@hono/zod-openapi@0.10.1` exige Zod 3) e não eliminou os erros de contrato.

`EVIDENCE: pnpm --filter web exec tsc --noEmit --pretty false` após a tentativa Zod 4 → exit 2; falhas reproduzidas em formulários React Hook Form, schemas com `required_error`/`z.coerce`, tipos de payload e handlers OpenAPI. A alteração foi revertida antes de qualquer commit; o estado local voltou a `zod@3.25.76`, `@hono/zod-openapi@0.10.1`, typecheck web exit 0 e audit com 1 high.`

Conclusão: a migração continua sendo uma tranche L independente. O próximo ciclo deve fixar exatamente a versão patched, definir a estratégia para os contratos OpenAPI e os tipos `input/output`, migrar por domínio com testes de regressão e só então repetir o gate completo. O resultado deste ensaio não promove nem rebaixa requisitos da matriz.

## Primeiro domínio migrado — MCP

O importer `apps/mcp-server` foi separado da tentativa global e agora fixa `zod@4.6.6`. O servidor MCP passou a usar a versão patched sem alterar o web, a UI ou os contratos OpenAPI existentes.

`EVIDENCE: pnpm --filter @dz23/mcp-server test; pnpm --filter @dz23/mcp-server build; pnpm --filter @dz23/mcp-server exec tsc --noEmit -> 4 arquivos / 10 testes aprovados, build ESM e typecheck exit 0. pnpm audit --prod continua com 1 high porque os importers web/UI ainda usam zod@3.25.76.`

Para evitar que a coexistência temporária de Zod 3 e Zod 4 altere silenciosamente os tipos dos resolvers do web/UI, `pnpm-workspace.yaml` registra `packageExtensions` para `@hookform/resolvers` e fixa seu contexto em Zod 3 durante esta tranche. O lockfile comprova os contextos separados: resolvers web/UI com `zod@3.25.76` e MCP/SDK com `zod@4.6.6`.

Esta tranche reduz a exposição do MCP, mas não fecha o advisory global nem promove SEC-001 a PASS.

## Revalidação do checkout publicado — 2026-12-23

No checkout publicado `22f3f779ca822aa26f53edf5eeb871e8cacd0000`,
`pnpm audit --prod --json` foi executado novamente e retornou:

```text
info=0 low=0 moderate=0 high=0 critical=0
dependencies=996 optionalDependencies=161 totalDependencies=1157
exit code=0
```

O `apps/web/package.json` atualmente fixa `zod` em `^4.6.6` e o importer do
MCP fixa `zod` em `4.6.6`; o lockfile resolve a mesma linha patched. Portanto,
o advisory histórico de `zod@3.25.76` não é mais observado no audit de
produção deste checkout. A mitigação de limite de corpo continua válida como
defesa em profundidade.

Isso atualiza a evidência do audit de dependências, mas não promove `SEC-001`:
o requisito continua `PARTIAL` por exigir checklist ASVS completo, revisão
independente e corpus adversarial, que têm escopo maior que o audit de pacotes.
