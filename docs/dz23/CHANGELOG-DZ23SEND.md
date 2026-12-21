# Changelog DZ23SEND

Este arquivo registra mudanças publicadas no produto. Datas e SHAs devem ser
preenchidos a partir do Git; não usar este documento para declarar homologação
de um recurso que ainda esteja `PARTIAL` ou `NOT_TESTED` na matriz.

## 2026-12-21 — `b765858b4bf7272608db4798ca910cfdbbdb4bd1`

- Menu padrão alinhado ao escopo de lançamento; marketing fica oculto por
  padrão e exige `DZ23_ENABLE_MARKETING=true`.
- Rotas de marketing sem opt-in retornam 404.
- MCP operacional tenant-scoped mantém confirmação, idempotência e auditoria
  para operações mutantes.
- Guia de onboarding, runbook de operação e página de status foram publicados.
- O verificador de documentação de lançamento foi adicionado ao workflow
  `Web Tests` neste commit.

Commit anterior do pacote inicial: `e5555e45945b84f160489e9083062975781a0da4`.

## Convenção

- `Added`: capacidade nova verificável.
- `Changed`: comportamento existente alterado.
- `Fixed`: defeito corrigido com teste ou evidência.
- `Security`: mudança de segurança, autorização ou privacidade.
