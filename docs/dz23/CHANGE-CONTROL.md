# DZ23SEND — Controle de mudança

Status: PARTIAL — registro e verificador implementados; aprovação independente e aceite final do dono continuam pendentes.

## Fonte de autoridade

1. `OWNER-DECISIONS.md` é a autoridade das decisões de negócio.
2. `GOAL-DZ23SEND-V6.txt` define o objetivo aprovado.
3. `PLANO-MESTRE-DZ23SEND-V7.md` é a versão operacional vigente.
4. `MATRIZ-DZ23SEND-V7.csv` é a rastreabilidade de requisitos e evidências.

## Linhagem e supersessão

| Versão | Artefatos                                            | Estado                | Relação                                                                     |
| ------ | ---------------------------------------------------- | --------------------- | --------------------------------------------------------------------------- |
| V6     | GOAL-DZ23SEND-V6.txt                                 | histórico de objetivo | supersedido operacionalmente pelo Plano V7                                  |
| V7     | PLANO-MESTRE-DZ23SEND-V7.md + MATRIZ-DZ23SEND-V7.csv | vigente               | aprovado como base de execução; alterações materiais exigem decisão do dono |

Uma alteração material deve registrar: decisão do dono, motivo, impacto, requisitos afetados, estratégia de migração/rollback e novo identificador de versão. A versão anterior permanece arquivada e não é sobrescrita.

## Regra de publicação

Nenhuma mudança de escopo, módulo, requisito obrigatório ou critério de aceite pode ser promovida a PASS somente por alteração de código. É obrigatório atualizar a decisão/ADR aplicável, a matriz e a evidência correspondente. O verificador automatizado valida a presença e a coerência mínima deste registro; ele não substitui revisão independente nem aceite do dono.

EVIDENCE: `pnpm change-control:verify` valida as fontes e os marcadores de supersessão sem rede ou segredo.
