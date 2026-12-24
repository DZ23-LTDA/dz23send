# DZ23SEND — Plano de Execução do Goal

## Resultado esperado

Produto DZ23SEND pronto para venda e operação responsável, sem lixo no
repositório, sem código fictício, com isolamento entre tenants, CI verde,
evidências reproduzíveis e documentação de continuidade suficiente para outro
agente assumir o trabalho sem depender do histórico do chat.

## Gates de entrega

| Gate | Critério | Evidência mínima |
|---|---|---|
| G0 | requisitos, arquitetura, riscos e decisões reconhecidos | matriz, plano, ADRs, checkpoint |
| G1 | fatia implementada e testes afetados aprovados | unit, typecheck, lint, contrato |
| G2 | integração e regressão aprovadas | Postgres/Valkey real no CI, ARC/E2E |
| G3 | homologação funcional, visual, segurança e acessibilidade | browser/runtime, screenshots, security checks |
| G4 | release readiness, rollback, documentação e revisão independente | runbooks, manifest, review, aceite |

## Regra de progresso

O percentual oficial é calculado somente pela matriz obrigatória:

`PASS obrigatório verificado / total obrigatório`.

Implementado localmente, mas sem integração ou homologação, permanece
`PARTIAL` ou `NOT_TESTED` conforme a evidência. CI verde de uma fatia não
significa projeto finalizado.

## Ordem de trabalho atual

1. Continuar a auditoria DAT-001 das relações escalares restantes, promovendo
   somente vínculos com proprietário tenant/domain inequívoco e teste ARC-009.
2. Completar MCP read-only tenant-scoped e seus testes de boundary, incluindo
   catálogo, autorização e ausência de vazamento entre tenants.
3. Completar envio/recebimento real e reconciliação, distinguindo fixture de
   runtime externo.
4. Homologar webmail, IMAP/JMAP, busca, labels, drafts, responsividade e
   acessibilidade.
5. Executar revisão adversarial de segurança, multitenancy, LGPD técnica,
   observabilidade, performance e operação.
6. Solicitar/recolher revisão de advogado brasileiro para textos legais.
7. Executar G4 e só então considerar release-ready.

## Artefatos de continuidade publicados

As fontes do proprietário usadas para esta execução estão versionadas em
`docs/dz23/OWNER-SOURCE/`. O cálculo oficial usa as 120 linhas da matriz V7;
a matriz V8 é um registro complementar específico do MCP e não substitui a
matriz obrigatória. Para retomar o trabalho, confirmar branch, SHA, manifesto,
CI do SHA e o último bloco de `docs/dz23/CHECKPOINT.md` antes de editar.

## Política de CI

O estado mais recente do GitHub deve ser verde. Runs vermelhos históricos são
preservados como evidência de diagnóstico, mas não são tratados como PASS.
Nenhuma correção pode esconder falhas desabilitando teste, removendo
constraint, usando mock como integração ou alterando o critério de aceite.

## Política de handoff

Ao trocar de IA, o agente sucessor deve continuar pelo
`docs/dz23/AI-HANDOFF.md`, confirmar o SHA real no GitHub e registrar toda
mudança em `CHECKPOINT.md`. O handoff deve sempre conter o próximo comando ou
próximo bloco exato, além do estado `PASS`, `PARTIAL`, `NOT_TESTED` ou
`BLOCKED_*` de cada verificação relevante.
