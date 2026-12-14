# ADR-003 — Busca local normalizada como fallback

Status: decidido para o lançamento local; homologação de carga da projeção ainda pendente.

## Contexto

O probe do Stalwart v1.2.4 comprovou busca literal pt-BR e p95 de 364,34 ms em 10.000 mensagens, mas os canários `acao` e `mensagens` não provaram normalização sem acento nem stemming no FTS do store. O produto não pode depender de um SaaS de busca nem afirmar recursos que o motor não demonstrou.

## Decisão

- Stalwart continua sendo a fonte do conteúdo da caixa e o FTS primário quando o store está configurado.
- A projeção `MailboxMessage.searchText` no Postgres DZ23 é o fallback local mediado pelo backend. Ela normaliza Unicode para remover acentos e aplica uma regra conservadora para plurais simples.
- A consulta do webmail combina `searchText` normalizado com os campos literais existentes; mensagens antigas sem projeção continuam encontráveis pela busca literal até serem sincronizadas ou backfilladas.
- Não haverá Meilisearch, API externa ou relay de busca no runtime.
- O fallback não mascara indisponibilidade do store: erro de sincronização continua explícito e auditável.

## Evidência

- `mailbox-search.unit.test.ts`: 3/3 testes de normalização.
- `mailbox.trpc.integration.test.ts`: CI confirmou consulta autenticada sem acento (`acao` → `Ação`) e plural simples (`mensagens` → `Mensagem`) após a migração `20261214120000_dz23_mailbox_search_projection`.
- GitHub Actions do commit `d05dda603c4066199727b007387c78323e9e8065`: push `49224705135` e pull request `49224710435`, ambos `success`.

## Limitações

F0-S10 permanece `PARTIAL`: ainda falta medir p95 da consulta pela rota do webmail sobre uma projeção local de 10.000 mensagens, validar stemming além da regra simples e executar a prova em ARM64.
