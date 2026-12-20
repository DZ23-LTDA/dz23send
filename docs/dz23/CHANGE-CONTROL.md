# DZ23SEND — Controle de mudança

Status: PARTIAL — registro e verificador implementados; aprovação independente e aceite final do dono continuam pendentes.

## Fonte de autoridade

1. `OWNER-DECISIONS.md` é a autoridade das decisões de negócio.
2. `GOAL-DZ23SEND-V6.txt` é o objetivo-base histórico; `GOAL-DZ23SEND-V7.txt`
   registra o adendo aprovado de MCP.
3. `PLANO-MESTRE-DZ23SEND-V7.md` e `MATRIZ-DZ23SEND-V7.csv` continuam sendo a
   base de requisitos até existir uma nova matriz aprovada.
4. `PLANO-MESTRE-DZ23SEND-V8.md` supersede exclusivamente as decisões de escopo
   e lançamento do MCP no V7; não promove status da matriz.

## Linhagem e supersessão

| Versão    | Artefatos                                            | Estado                | Relação                                                                                |
| --------- | ---------------------------------------------------- | --------------------- | -------------------------------------------------------------------------------------- |
| V6        | GOAL-DZ23SEND-V6.txt                                 | histórico de objetivo | supersedido operacionalmente pelo Plano V7                                             |
| V7        | PLANO-MESTRE-DZ23SEND-V7.md + MATRIZ-DZ23SEND-V7.csv | vigente               | aprovado como base de execução; alterações materiais exigem decisão do dono            |
| V7 adendo | GOAL-DZ23SEND-V7.txt                                 | vigente para MCP      | supersede somente o trecho de MCP do V6/V7; não altera os demais requisitos            |
| V8        | PLANO-MESTRE-DZ23SEND-V8.md                          | vigente para MCP      | supersede somente escopo/lançamento do MCP; a matriz V7 permanece autoridade de status |

Uma alteração material deve registrar: decisão do dono, motivo, impacto, requisitos afetados, estratégia de migração/rollback e novo identificador de versão. A versão anterior permanece arquivada e não é sobrescrita.

## Regra de publicação

Nenhuma mudança de escopo, módulo, requisito obrigatório ou critério de aceite pode ser promovida a PASS somente por alteração de código. É obrigatório atualizar a decisão/ADR aplicável, a matriz e a evidência correspondente. O verificador automatizado valida a presença e a coerência mínima deste registro; ele não substitui revisão independente nem aceite do dono.

EVIDENCE: `pnpm change-control:verify` valida as fontes V6/V7/V8, o adendo de
MCP, a relação de supersessão, arquivamento, rollback e revisão independente
sem rede ou segredo. A validação é documental e não substitui aprovação do dono.
