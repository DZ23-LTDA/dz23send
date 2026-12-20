# Acceptance — DZ23SEND F0–F4

Fonte vigente: `GOAL-DZ23SEND-V7.txt`, `PLANO-MESTRE-DZ23SEND-V8.md` e
`MATRIZ-DZ23SEND-V7.csv`. O V8 supersede somente o escopo de MCP; os demais
requisitos do Plano V7 continuam vigentes. Os planos V1–V6 ficam históricos,
exceto pelos trechos explicitamente mantidos na cadeia de change control.

## Critério de encerramento

F4 só pode ser marcado como `VERIFIED_COMPLETE` quando F0–F3 e os três módulos estiverem
homologados na Oracle, com autorização do dono. Dependências externas ficam
`BLOCKED_BY_EXTERNAL_DEPENDENCY`; não são simuladas como PASS.

| ID      | Aceite resumido                                                                                                             | Estado inicial                                                                                |
| ------- | --------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| F0-001  | Inventário, baseline, licenças e contratos próprios                                                                         | 🌗 baseline local; licença/egress/decisão de motores ⬜                                       |
| F0-002  | Postfix + Rspamd e Stalwart: build/boot ARM64, fila e restore                                                               | ⬜                                                                                            |
| F0-003  | Comparação Postal e decisão do MTA/storage canônicos                                                                        | ⬜                                                                                            |
| F1-001  | Dois tenants e três módulos no ambiente local próprio                                                                       | 🌗 entidades/API/SMTP/aliases/caixas iniciais; integração própria ⬜                          |
| F1-002  | MX, aliases, caixa persistente, webmail e rotas dupla/alias/caixa                                                           | ⬜                                                                                            |
| F1-003  | Conversas, rascunhos, busca, etiquetas, filtros e anexos                                                                    | ⬜                                                                                            |
| F1-004  | IMAP/JMAP, antispam, SRS/ARC, bounces e sem open relay                                                                      | ⬜                                                                                            |
| F2-001  | Homologação Oracle, TCP 25, DNS, PTR, TLS e transporte direto                                                               | BLOCKED_BY_EXTERNAL_DEPENDENCY                                                                |
| F2-002  | Dois tenants com troca real de ida/volta e webmail                                                                          | BLOCKED_BY_EXTERNAL_DEPENDENCY                                                                |
| F3-001  | Catálogo, cotas, cobrança manual, backups, RTO/RPO e operação                                                               | ⬜                                                                                            |
| F3-002  | Painel responsivo/a11y, auditoria e suporte                                                                                 | ⬜                                                                                            |
| F4-001  | Segurança/licenças, bloqueadores tratados e aprovação do dono                                                               | NOT_TESTED                                                                                    |
| MCP-001 | MCP operacional tenant-scoped sobre a API pública, com leitura, mutações autorizadas, confirmação, idempotência e auditoria | 🌗 implementado por fatias; hardening, revisão independente e homologação continuam pendentes |

## Convenções

- `⬜` não iniciado;
- `🌗` em execução/parcial;
- `✅` self-verified com evidência;
- `⚠️` dependência ou risco aberto;
- `❌` falhou;
- `➡️` próxima ação;
- `🟣` decisão do proprietário.
