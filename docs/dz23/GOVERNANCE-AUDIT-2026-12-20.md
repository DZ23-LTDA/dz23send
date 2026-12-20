# Auditoria GOV-001…GOV-007 — 2026-12-20

Status da auditoria: **concluída sem promoção indevida**.

Escopo: `MATRIZ-DZ23SEND-V7.csv`, `GOAL-DZ23SEND-V7.txt`,
`PLANO-MESTRE-DZ23SEND-V7.md`, `PLANO-MESTRE-DZ23SEND-V8.md`, decisões do
dono e documentos/verificadores de governança do repositório.

Não foram usados segredos, rede, produção, Oracle ou dados reais. Nenhum
requisito foi promovido a `PASS` apenas por inspeção documental.

## Resultado por requisito

| ID      | Estado    | Evidência executada                                                                                                                                                   | Limitação que impede PASS                                                                                                                  |
| ------- | --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| GOV-001 | `PARTIAL` | `Import-Csv MATRIZ-DZ23SEND-V7.csv`: 120 linhas, 120 IDs únicos, todos com `test_id` e `status`; `evidencia_ref` ausente em 26 linhas                                 | A matriz ainda tem requisitos sem referência de evidência, portanto a rastreabilidade completa não está provada                            |
| GOV-002 | `PARTIAL` | `pnpm change-control:verify`: 2 fontes no repositório, 11 marcadores e 4 checagens semânticas; V6→V7→adendo V7/V8 referenciados e reconciliados                       | A linha GOV-002 ainda tem `evidencia_ref` vazio na matriz; revisão independente e aceite formal do dono continuam ausentes                 |
| GOV-003 | `PARTIAL` | `docs/dz23/ADR-006-f0-decision-register.md` indexa topologia, store, busca, DKIM, MCP, fila, storage e licença                                                        | O próprio registro informa que autenticação não possui ADR dedicada e que decisões finais/licença/revisão independente continuam pendentes |
| GOV-004 | `PASS`    | Verificação textual dos 24 termos obrigatórios em `docs/dz23/GLOSSARY.md`: `terms_expected=24`, `terms_missing=0`; `pnpm authority:verify` passou                     | O PASS é somente do glossário e não aprova os requisitos operacionais que usam os termos                                                   |
| GOV-005 | `PARTIAL` | V8, GOAL V7 e `OWNER-DECISIONS.md` agora têm escopo MCP consistente; os recursos fora do lançamento permanecem descritos e o MCP exige permissão/capability explícita | Não há evidência de homologação completa do build/painel e continuam pendentes hardening, revisão independente e release                   |
| GOV-006 | `PARTIAL` | Q01–Q20 estão presentes; `OWNER-DECISIONS.md` registra silêncio como não aprovação e mantém defaults seguros                                                          | As decisões materiais do dono continuam sem resposta explícita; default seguro não equivale a aprovação                                    |
| GOV-007 | `PARTIAL` | `docs/quality-loop/acceptance.md` foi reconciliado com V7/V8; F4 exige F0–F3, Oracle e autorização do dono                                                            | F0/F1 permanecem parciais, F2 está bloqueado por dependências externas e F3/F4 não foram aceitos                                           |

## Correções aplicadas

- `docs/dz23/CHANGE-CONTROL.md` agora registra V6, V7, o adendo `GOAL V7` e
  `PLANO V8`, deixando explícito que V8 supersede somente o escopo de MCP e não
  altera o status da matriz V7.
- `scripts/verify-change-control.mjs` agora verifica a existência das sete
  fontes da cadeia, onze marcadores de controle e quatro relações semânticas de
  supersessão/status.
- `docs/quality-loop/acceptance.md` deixou de tratar MCP como fora do runtime e
  passou a registrar `MCP-001` como fatia operacional parcial, coerente com V8.

## Verificações executadas

```text
git diff --check                                  PASS / exit 0
pnpm change-control:verify                        PASS / exit 0
  change control verified: 2 repository sources,
  11 referenced markers, 4 semantic checks
pnpm authority:verify                             PASS / exit 0
  functions=15, required=15, duplicates=0,
  missing=0, malformed=0
pnpm evidence:manifest verify                     PASS / exit 0
  verified 1 manifest records and 37 evidence artifacts
pnpm ops:runbooks:verify                          PASS / exit 0
  10 runbooks, 8 required markers
Import-Csv + invariantes de rastreabilidade       PASS estrutural
  rows=120, unique_ids=120, duplicate_ids=0,
  missing_test=0, missing_status=0,
  missing_evidence_ref=26
Glossário                                           PASS estrutural
  24 termos esperados, 0 ausentes
```

## Estado do workspace

Não foi feito commit nem push durante a auditoria. As alterações concorrentes
do manifesto foram posteriormente reconciliadas no ramo principal e a
verificação atual passou: `verified 1 manifest records and 37 evidence
artifacts`. O relatório mantém as limitações de revisão independente e não
transforma a validação do manifesto em homologação externa.

## Próximas ações priorizadas

1. Preencher `evidencia_ref` das 26 linhas faltantes somente após executar ou
   localizar evidência reproduzível para cada requisito.
2. Criar ADR dedicada para autenticação e registrar a decisão final de licença
   somente com decisão real do dono.
3. Executar a rubrica GOV-005 contra o build/painel no SHA atual, incluindo
   testes negativos de permissão e confirmação, sem confundir teste MCP com
   homologação de produção.
4. Obter respostas do dono para Q01–Q20 quando a decisão exigir autorização
   externa, gasto, publicação ou mudança irreversível.
5. Manter GOV-007 parcial até F0–F3 e as dependências Oracle serem realmente
   homologadas.
