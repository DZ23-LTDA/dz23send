# Matriz de autoridade — DZ23SEND V5/V6

Status do artefato: especificação inicial; nenhuma linha abaixo é aceite operacional sem evidência do manifest.

| Função | Autoridade prevista | Fronteira | Evidência exigida | Estado |
|---|---|---|---|---|
| TLS SMTP/AUTH | Postfix | 587/465 autenticados; 25 sem AUTH | transcript TLS e recusa | NOT_TESTED |
| SPF/DKIM/DMARC/ARC/spam | Rspamd | único milter da rota escolhida | headers + eventos | NOT_TESTED |
| SRS | serviço local de forwarding | chamado pelo MTA | envelope ida/retorno | NOT_TESTED |
| AV/quarentena | scanner local a selecionar | spool privado | eventos de quarentena/liberação | NOT_TESTED |
| RCPT, rota e quota | serviço DZ23 + Postgres | decisão única para API/SMTP/webmail | decisão correlacionada | NOT_TESTED |
| Outbox | Postgres | coordena jobs; não substitui spool | rows antes do aceite | PARCIAL |
| Spool SMTP | um MTA por rota | fila durável única | queue-ID + restart | NOT_TESTED |
| Caixa, flags, busca e filtros | Stalwart/store escolhido mediado por DZ23 | tenant/caixa autenticados | JMAP/IMAP/Sieve | NOT_TESTED |
| Eventos e supressões | worker DZ23 | idempotência por destinatário | DSN e estados | NOT_TESTED |
| Billing/ledger | Postgres + billing DZ23 | sem gateway externo | ciclo idempotente | NOT_TESTED |

Regra: a mesma mensagem não pode receber duas filas SMTP concorrentes ou duas autoridades de assinatura. A matriz final deve ser atualizada por ADR após F0-S3.

EVIDENCE: `docs/dz23/F0-MAIL-STACK.md` → compose local saudável em amd64; integração milter/store/correlação ainda não executada.
