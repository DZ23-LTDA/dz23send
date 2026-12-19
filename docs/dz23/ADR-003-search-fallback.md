# ADR-003 — Busca local normalizada como fallback

Status: decidido para o lançamento local; homologação de carga da projeção ainda pendente.

## Contexto

O probe do Stalwart v1.2.4 comprovou busca literal pt-BR e p95 de 364,34 ms em 10.000 mensagens, mas os canários `acao` e `mensagens` não provaram normalização sem acento nem stemming no FTS do store. O produto não pode depender de um SaaS de busca nem afirmar recursos que o motor não demonstrou.

## Decisão

- Stalwart continua sendo a fonte do conteúdo da caixa e o FTS primário quando o store está configurado.
- A projeção `MailboxMessage.searchText` no Postgres DZ23 é o fallback local mediado pelo backend. Ela normaliza Unicode para remover acentos e aplica uma regra conservadora para plurais simples.
- A consulta do webmail divide a entrada em termos normalizados e exige todos
  eles, sem depender da ordem; cada termo combina `searchText` normalizado com
  os campos literais existentes. Mensagens antigas sem projeção continuam
  encontráveis pela busca literal até serem sincronizadas ou backfilladas.
- Não haverá Meilisearch, API externa ou relay de busca no runtime.
- O fallback não mascara indisponibilidade do store: erro de sincronização continua explícito e auditável.

## Evidência

- `mailbox-search.unit.test.ts`: 3/3 testes de normalização.
- `mailbox.trpc.integration.test.ts`: CI confirmou consulta autenticada sem acento (`acao` → `Ação`) e plural simples (`mensagens` → `Mensagem`) após a migração `20261214120000_dz23_mailbox_search_projection`.
- GitHub Actions do commit `d05dda603c4066199727b007387c78323e9e8065`: push `49224705135` e pull request `49224710435`, ambos `success`.

## Limitações

O teste tRPC de 10.000 mensagens mediu `p95_ms=9.65` em 20 consultas após warm-up, abaixo do candidato de 800 ms; C09 foi promovido a `PARTIAL` por esse indicador. F0-S10 permanece `PARTIAL` por stemming além da regra simples e prova ARM64 ainda pendentes.
