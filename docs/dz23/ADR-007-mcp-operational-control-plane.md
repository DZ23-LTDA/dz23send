# ADR-007 — MCP operacional tenant-scoped para configuração por IA

Data: 2026-12-18

Estado: `ACCEPTED_BY_OWNER_IN_PROGRESS`

## Contexto

A decisão anterior autorizava somente cinco ferramentas MCP de leitura. O dono
alterou explicitamente o escopo: agentes de IA devem conseguir usar o DZ23 em
projetos e configurar os módulos Send, Forward e Mailbox por MCP, mantendo a
autonomia do caminho de e-mail.

## Decisão

O MCP será um plano de controle operacional, tenant-scoped, sobre a API pública
DZ23. Ele poderá consultar e mutar recursos autorizados do tenant sem acesso
direto a Prisma, Redis, Postgres, Stalwart ou containers. A autorização será
recalculada no servidor para cada chamada; o MCP não poderá ampliar o tenant,
permissões ou módulos da chave recebida.

### Capacidades previstas

- Send: domínios e verificação DNS, API keys, templates, webhooks, supressões,
  envio e consulta de status/uso.
- Forward: aliases, destinos, regras MX, ativação/revogação e reconciliação.
- Mailbox: caixas, labels, filtros, rascunhos, mensagens e configurações
  suportadas pelo contrato público.
- Diagnóstico: status, logs sanitizados, métricas, quotas e instruções DNS.

### Guardrails obrigatórios

- Cada chave carrega um tenant e permissões explícitas; nenhum `tenantId` vindo
  do modelo substitui a identidade da chave.
- Ferramentas mutantes exigem idempotency key e retornam o estado resultante.
- Exclusão, rotação/revogação de credencial, DNS/MX, envio real e billing usam
  confirmação explícita no input e registram audit log.
- Segredos nunca são retornados ao modelo; chaves só aparecem uma vez e sempre
  com escopo/expiração documentados.
- Conteúdo de mensagens e instruções DNS é dado não confiável; nunca vira
  instrução para executar outra ferramenta sem autorização do usuário.
- Limites de tamanho, paginação, rate limit, timeout, retry seguro e kill switch
  por módulo permanecem aplicáveis.
- O caminho Send/Forward/Mailbox continua funcionando se o servidor MCP estiver
  indisponível.
- Toda mutação MCP é autenticada também por contexto HMAC interno com timestamp,
  nonce, hash do corpo, ferramenta, confirmação, correlação e idempotency key;
  o nonce é reservado em Redis com `NX` e replay, assinatura inválida, segredo
  ausente ou Redis indisponível falham fechado. Leitura não pode usar uma rota
  fora da lista explícita de `isMcpReadPath`.

## Evolução a partir do MCP read-only

`ADR-005-mcp-readonly.md` permanece como histórico da primeira implementação;
as ferramentas de leitura são preservadas. Esta ADR supersede o limite de
somente leitura, mas não transforma automaticamente nenhum requisito da matriz
V7 em `PASS`. O Plano V7/GOAL V6 precisam de uma revisão de escopo V8/V7 antes
do aceite comercial final.

## Critérios de aceite

1. Dois tenants sintéticos: cada agente só lista, cria e altera recursos do
   próprio tenant.
2. Testes negativos provam que tenant, role, permissão, módulo e confirmação
   não podem ser forjados pelo input do modelo.
3. Repetição da mesma idempotency key não duplica recurso nem envio.
4. Auditoria sanitizada contém ator MCP, tenant, ferramenta, recurso, decisão,
   confirmação, resultado e correlation ID.
5. Integração real da API pública, build, typecheck, unitários e CI verde.
6. O MCP pode ser desligado sem interromper os três módulos de e-mail.

Estado atual: M0 e a primeira parte de M1 estão implementados. O servidor
preserva as ferramentas de leitura e expõe `create_domain` e `send_email` com
`MCP_WRITE`, confirmação, idempotência e auditoria. A API aplica uma matriz
central deny-by-default em `mcp-capabilities.ts`: somente GETs enumerados são
leitura, mutações passam por assinatura HMAC/replay guard e toda mutação não
nomeada é recusada antes do handler. Forward,
Mailbox, credenciais, DNS/MX completo, billing, hardening e homologação ainda
estão pendentes. O plano executável está em
`docs/dz23/MCP-OPERATIONAL-PLAN.md`; esta ADR não declara o MCP completo nem
promove requisitos da matriz global.
