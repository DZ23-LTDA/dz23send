# ADR-006 — Registro de decisões F0 e evidência de governança

Estado: `PARTIAL`.

Este documento é o índice verificável das decisões exigidas pelo plano F0. Ele não substitui as ADRs detalhadas nem converte uma decisão provisória em homologação de produção.

| Decisão F0 | Registro | Estado | Limitação explícita |
| --- | --- | --- | --- |
| Topologia | [ADR-001](ADR-001-topologia-f0.md) | `PARTIAL` | Oracle, egress público, LMTP, ARM64 de produção e carga ainda não homologados |
| Motor/store | [ADR-002](ADR-002-stalwart-mediated-store.md) | `PARTIAL` | E2E do store e storage privado real ainda pendentes |
| Busca | [ADR-003](ADR-003-search-fallback.md) | `PARTIAL` | stemming amplo e validação ARM64 ainda pendentes |
| DKIM/autoridade | [ADR-003-dkim-authority-rspamd-provisional](ADR-003-dkim-authority-rspamd-provisional.md), [ADR-004](ADR-004-dkim-secret-boundary-proposal.md) | `PARTIAL` | decisão final do dono e emissão/rotação operacional ainda pendentes |
| MCP | [ADR-007](ADR-007-mcp-operational-control-plane.md) ([histórico ADR-005](ADR-005-mcp-readonly.md)) | `PARTIAL` | plano operacional tenant-scoped em progresso; DNS/MX externo, store real, hardening completo, revisão independente e homologação comercial/produção ainda pendentes |
| Autenticação | `OWNER-DECISIONS.md` e contratos existentes | `PARTIAL` | não há ADR dedicada; revisão de produção e matriz completa de threat model permanecem pendentes |
| Fila/outbox | [ADR-001](ADR-001-topologia-f0.md), testes de outbox/MTA | `PARTIAL` | operação Oracle, alertas e recuperação de produção ainda pendentes |
| Storage/anexos | [ADR-002](ADR-002-stalwart-mediated-store.md) | `PARTIAL` | escolha final de objeto privado versus blob Stalwart ainda não aceita pelo dono |
| Licença/supply chain | `LICENSES-SPDX.md`, `runtime-components.spdx.json` | `PARTIAL` | revisão jurídica e assinatura/verificação cosign ainda pendentes |

## Critério de atualização

Uma linha só pode virar `PASS` quando existir decisão aprovada, implementação ou configuração correspondente, teste executado e evidência reproduzível. Este índice registra ausência de prova como pendência; não usa a existência de um arquivo como prova de funcionamento.

## Evidência local

`EVIDENCE: rg --files docs/dz23 | rg 'ADR|LICENSES-SPDX|runtime-components'` encontrou os registros listados; inspeção das ADRs confirmou estado e limitações acima. A matriz externa deve apontar para este arquivo e permanecer `PARTIAL` até a revisão independente.
