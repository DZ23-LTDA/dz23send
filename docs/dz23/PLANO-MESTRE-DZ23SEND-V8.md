# PLANO-MESTRE-DZ23SEND-V8 — plano consolidado do MCP operacional

Data: 2026-12-19 · Dono: Leandro Prado / DZ23

Este documento supersede somente as decisões de escopo e lançamento do MCP no
`PLANO-MESTRE-DZ23SEND-V7.md`. Todos os requisitos de Send, Forward, Mailbox,
segurança, operação, Oracle, billing e release continuam válidos no V7 até
serem alterados por decisão posterior.

O V7 permanece como histórico. Onde o V7 disser “MCP fora do lançamento” ou
“somente leitura”, prevalece este V8 e a decisão de 18/12/2026 registrada em
`OWNER-DECISIONS.md`. Isso altera o escopo aprovado, não o status de execução:
nenhuma linha da matriz vira PASS apenas por esta revisão.

## 1. Mudança aprovada

O MCP é um plano de controle opcional, operacional e tenant-scoped. Agentes de
IA poderão usar o DZ23 em projetos para consultar, criar, atualizar e
configurar recursos de Send, Forward e Mailbox através da API pública, com a
mesma separação de organização, domínio, permissão e quota aplicada à UI/API.

Não haverá acesso MCP direto a banco, Redis, Stalwart, Postfix, filesystem ou
containers. O MCP chama somente operações públicas nomeadas e autorizadas; a
regra de negócio continua na API DZ23. O caminho de e-mail não depende do MCP
e deve continuar funcionando quando o MCP estiver desligado.

## 2. Capacidades do primeiro corte

| Área | Operações previstas | Proteções |
|---|---|---|
| Send | domínios/verificação, chaves, templates, webhooks, supressões, envio, status e uso | domínio/permissão, quota, idempotência, confirmação para envio/credencial/DNS |
| Forward | aliases, destinos, regras MX, ativação/revogação e reconciliação | tenant, anti-SSRF, confirmação para MX/remoção, auditoria |
| Mailbox | caixas, labels, filtros, rascunhos, busca, mensagens e configurações suportadas | tenant, conteúdo não confiável, confirmação para exclusão/credencial |
| Diagnóstico | logs sanitizados, métricas, quota, saúde e instruções DNS | sem secrets, paginação, redaction, sempre read-only |

As ferramentas são classificadas em: (A) leitura/diagnóstico; (B)
configuração reversível com confirmação e idempotência; (C) alto impacto —
envio, DNS/MX, exclusão, revogação/rotação de credencial e billing — com
confirmação explícita, prévia descritiva, auditoria e kill switch por módulo.
Uma ferramenta não pode alterar de nível apenas por argumento do modelo.

## 3. Contrato de ferramentas

Toda ferramenta declara `readOnlyHint`, `destructiveHint` e o escopo de
permissão. Mutações exigem `idempotencyKey`; alto impacto exige `confirm: true`
e retorna `confirmationRequired` quando ausente. O servidor deriva o tenant
exclusivamente da chave Bearer e rejeita override no input.

Auditoria mínima: ator MCP/chave parcial, tenant, ferramenta, recurso,
correlation ID, idempotency key, confirmação, decisão e resultado. Segredos não
voltam ao modelo; credencial criada pode ser exibida uma única vez somente se o
contrato de segurança autorizar.

## 4. Sequenciamento

1. Separar `MCP_READ` e `MCP_WRITE` sem conceder `FULL` implicitamente.
2. Fechar leitura: paginação, limites, redaction e ausência de `tenantId` do modelo.
3. Implementar mutações verticais com schema, confirmação, idempotência, API,
   auditoria e teste de dois tenants.
4. Implementar status/instruções DNS sanitizadas.
5. Integrar Forward e Mailbox por fatias disjuntas, sem acesso direto ao banco.
6. Testar cross-tenant, chave revogada, permission mismatch, replay, payload
   grande, prompt injection, rate limit, timeout, kill switch e MCP desligado.
7. Homologar cliente MCP real e CI verde antes de promover requisito.

## 5. Gates de aceitação

- `MCP-ISOLATION`: dois tenants não cruzam dados nem efeitos.
- `MCP-AUTHZ`: `MCP_READ` não muta; `MCP_WRITE` só executa operações permitidas.
- `MCP-IDEMPOTENCY`: retry não duplica recursos ou envio.
- `MCP-CONFIRMATION`: alto impacto falha fechado sem confirmação.
- `MCP-AUDIT`: toda mutação deixa log sanitizado e correlation ID.
- `MCP-OFFLINE`: desligar MCP não interrompe Send/Forward/Mailbox.
- `MCP-CI`: testes, typecheck, lint, build e integração com CI verde.

Nenhum gate aceita mock como prova de integração. `IMPLEMENTED`,
`LOCAL_VERIFIED`, `HOMOLOGATED` e `RELEASE_READY` permanecem estados distintos.

## 6. Estado e limites

As fatias mutantes de Send, Forward e Mailbox usam API pública, capability
nomeada, tenant derivado da credencial, confirmação quando aplicável,
idempotência e auditoria. Isso não promove o MCP a `RELEASE_READY`: DNS/MX
externos, storage/store real, Oracle, cliente MCP real, revisão independente e
homologação continuam requisitos verificáveis separados na matriz.
