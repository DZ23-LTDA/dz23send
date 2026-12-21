# COM-004 — pacote de onboarding e operação

## Escopo

Este pacote cobre a presença dos artefatos de onboarding, configuração DNS,
SMTP/IMAP/JMAP, OpenAPI, changelog, runbook, ADRs, status page e
`security.txt`. Ele não transforma homologação externa, disponibilidade ou
entrega em Inbox em fatos já provados.

## Evidência local

| Item             | Artefato                                              | Estado                                                |
| ---------------- | ----------------------------------------------------- | ----------------------------------------------------- |
| Onboarding e DNS | `ONBOARDING-DZ23SEND.md`                              | presente, conteúdo sanitizado                         |
| API              | `PUBLIC-API.md`, `/api/v1/doc`, `/api/v1/ui`          | presente; contrato validado por testes existentes     |
| MCP              | `MCP-OPERATIONAL-PLAN.md`, ADR-007/008                | presente; escopo tenant-scoped documentado            |
| Operação         | `RUNBOOK-OPERACAO-DZ23SEND.md`, `OPS-009-RUNBOOKS.md` | presente; pré-condição, rollback e evidência exigidos |
| Mudanças         | `CHANGELOG-DZ23SEND.md`                               | presente; não declara homologação ausente             |
| Status           | `apps/web/src/app/status/page.tsx`                    | página estática, sem métricas inventadas              |
| Disclosure       | `apps/web/public/.well-known/security.txt`            | verificado pelo `security-txt:verify`                 |

## Verificações

- `pnpm security-txt:verify` — deve terminar com `security.txt verified`.
- `pnpm ops:runbooks:verify` — deve validar os dez runbooks e os guardrails.
- `pnpm --filter web typecheck` — deve validar a rota `/status`.
- `git diff --check` — não deve encontrar whitespace inválido.
- CI `Web Tests` — é o gate remoto para build, lint, testes e manifesto.

## Limitações

COM-004 continua `PARTIAL` até revisão independente e até a documentação ser
homologada junto com o fluxo real do piloto. Este arquivo comprova a presença
e o conteúdo dos artefatos; não comprova operação externa, RTO/RPO, entrega em
Inbox, SLA ou autorização fiscal/jurídica.
