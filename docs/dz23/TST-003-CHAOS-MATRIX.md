# TST-003 — Matriz de caos em fixture descartável

Status: `PARTIAL` — matriz e critérios de execução definidos; não há uma execução única de todos os cenários.

## Guardrails

Executar apenas em Compose efêmero, com tenants/endereço sintéticos, sem DNS/SMTP público e sem dados reais. Cada caso exige snapshot antes, injeção controlada, resultado esperado, logs redigidos, verificação de não duplicidade/perda e teardown. Falha de cleanup reprova o caso.

| ID       | Cenário                           | Probe/referência                                | Estado                                                    |
| -------- | --------------------------------- | ----------------------------------------------- | --------------------------------------------------------- |
| CHAOS-01 | término abrupto durante DATA      | `probe-mail-outbox-real-postfix.ps1`            | PARTIAL — fixture real já exercitada, não matriz completa |
| CHAOS-02 | disco cheio                       | `probe-resource-budget.ps1`                     | PARTIAL — RSS/volumes, não escrita cheia com recuperação  |
| CHAOS-03 | DB indisponível                   | outbox/integration fixtures                     | PARTIAL — casos localizados, falta caos combinado         |
| CHAOS-04 | descarte completo do Valkey       | `probe-mail-outbox-real-postfix.ps1`            | PARTIAL — cenário combinado existente, ampliar matriz     |
| CHAOS-05 | network partition                 | `probe-egress-policy.ps1` / Compose             | NOT_TESTED — injeção isolada ainda pendente               |
| CHAOS-06 | clock skew                        | scripts de fixture                              | NOT_TESTED                                                |
| CHAOS-07 | DNS fail                          | Compose/MX controlado                           | NOT_TESTED                                                |
| CHAOS-08 | cert expiry/TLS downgrade         | probes TLS Stalwart/SMTP                        | PARTIAL — handshake positivo, negativos pendentes         |
| CHAOS-09 | carga de mensagens classificadas  | seed-search + mailbox integration               | PARTIAL — 10k sintéticas, classes de abuso pendentes      |
| CHAOS-10 | backscatter/loop/open relay       | forwarding/inbound probes                       | PARTIAL — recusas locais, cenário combinado pendente      |
| CHAOS-11 | partial failure mailbox+forward   | `probe-dual-route-e2e.ps1 -ChaosMailboxFailure` | PASS local do cenário específico                          |
| CHAOS-12 | restart/retry/replay/out-of-order | outbox/reconciliation probes                    | PARTIAL — cobertura por fluxo, não matriz única           |
| CHAOS-13 | 4xx/5xx, DSN e bounce             | controlled MX/send probes                       | PARTIAL — MX controlado, externo não verificado           |

## Resultado mínimo por cenário

- preservar o ID lógico e o estado durável antes da injeção;
- provar se o evento é recuperável, retryable ou terminal;
- impedir duplicidade previsível e replay indevido;
- registrar queue-ID/tenant/mailbox quando aplicável;
- confirmar isolamento e ausência de dados cruzados;
- remover containers, volumes, redes e processos ao final.

## Ordem recomendada

1. Rodar CHAOS-01/03/04 em Postgres/Valkey/Postfix descartáveis.
2. Rodar CHAOS-05/07/08 em redes e certificados somente locais.
3. Rodar CHAOS-09/10/13 com corpus sintético e MX controlado.
4. Rodar CHAOS-06 com relógio virtualizado, sem alterar o relógio do host.
5. Repetir CHAOS-11/12 com snapshots antes/depois e revisão independente.

## Lacunas

## Evidência local adicional

`probe-egress-policy.ps1` terminou exit 0 em redes Docker descartáveis: MTA→MX25 permitido; web→MX25 e web→externo bloqueados; flags de rede interna conforme esperado; containers e redes removidos.

Tentativa inicial `probe-dual-route-e2e.ps1 -ProjectName dz23-chaos-dual-20261217 -NoBuild -ChaosMailboxFailure` ficou `NOT_VERIFIED` porque imagens locais ausentes acionaram build implícito sem progresso; o processo foi interrompido e cleanup confirmou zero containers/volumes. Não é evidência de PASS.

Correção e reteste: o verificador tratava o JSON vazio `[]` do spool como `@($null)` no PowerShell, contando falsamente um registro restante. A normalização foi corrigida em `probe-dual-route-e2e.ps1`. Com imagens pré-construídas, `-NoBuild -ChaosMailboxFailure` terminou `exit 0`, `status=PASS`, `forwarding.exactlyOneMatchingRow=true`, `mailbox.exactlyOneMatchingMessage=true` e `finalSpool.remaining=0`; teardown confirmou zero containers/volumes. CHAOS-11 fica PASS local, enquanto TST-003 permanece PARTIAL pela matriz completa ainda não executada.

Network partition, clock skew, DNS failure, certificate expiry negativo e todos os cenários combinados ainda precisam de execução com log completo. Esta matriz não autoriza testes externos nem declara disponibilidade/segurança de produção.
