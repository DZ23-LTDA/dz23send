# ARC-009 — mapa canônico de entidades

## Objetivo

Este documento evita que o requisito ARC-009 seja avaliado apenas por nomes de
modelos. Cada conceito canônico precisa ter uma autoridade única, constraints
verificáveis e um teste que cubra o escopo de tenant. Um nome diferente só é
aceito quando o contrato e a responsabilidade forem equivalentes.

## Equivalências implementadas

| Conceito ARC-009 | Autoridade atual | Evidência | Estado |
|---|---|---|---|
| Organization | `Team` | `schema.prisma`, factories/core | IMPLEMENTED |
| Membership/Role | `TeamUser` + `Role` | `schema.prisma`, testes de autorização | IMPLEMENTED |
| DomainVerification | `DomainVerification` | digest SHA-256, FK `(domainId,teamId)`, migration e ARC-009 | IMPLEMENTED (EXPAND) |
| DestinationVerification | `DestinationVerification` | backfill, versionamento e FK `(destinationId,teamId)` | IMPLEMENTED (EXPAND) |
| RoutingRule | `RoutingRule` | precedência, versão, backfill e FKs compostas | IMPLEMENTED (EXPAND) |
| Message | `Email` para envio; `MailboxMessage` para caixa | schema e integrações Send/Mailbox | IMPLEMENTED |
| MessageRecipient | `DeliveryRecipient` | unique `(emailId,address,attempt)` | IMPLEMENTED |
| DeliveryEvent | `EmailEvent` + `DeliveryRecipient` | eventos e reconciliação por destinatário | IMPLEMENTED |
| Suppression | `SuppressionList` | unique `(teamId,email)` | IMPLEMENTED |
| OutboxJob | `MailOutbox` | unique `emailId`, reconciliação pós-DATA | IMPLEMENTED |
| QueueAttempt | `DeliveryRecipient.attempt` | unique `(emailId,address,attempt)` | IMPLEMENTED |
| WebhookEndpoint | `Webhook` | tenant-scoped, status e egress no serviço | IMPLEMENTED |
| WebhookDelivery | `WebhookCall` | unique `(webhookId,eventId)` e replay state | IMPLEMENTED |
| CatalogVersion | `PlanCatalogVersion` | versão e vigência no Postgres | IMPLEMENTED |
| Entitlement | `TeamModuleEntitlement` | unique `(teamId,module)` | IMPLEMENTED |
| UsageLedger | `BillingLedgerEntry` para cobrança; `UsageEvent` para consumo | constraints de idempotência | IMPLEMENTED |
| Attachment | `MailboxMessageAttachment` | storage key privado e relação por mensagem | IMPLEMENTED |

## Lacunas que ainda impedem ARC-009 PASS

Estas não serão mascaradas por aliases ou documentação. Cada uma precisa de
implementação, autoridade e teste de integração antes da promoção:

1. **MailboxQuota** — o contrato de remoção do espelho `Mailbox.quotaBytes` foi
   implementado em `20261225130000_mailbox_quota_contract`; os leitores e
   escritores de produção usam `MailboxQuota`, e o caminho de reserva cria a
   linha canônica com default quando necessário. Falta executar a migration em
   Postgres limpo no CI antes de considerar a evidência integrada completa.
1. **QuarantineItem** — a quarentena inbound é recebida pelo endpoint interno
   e persistida no `QuarantineItem` tenant-scoped; o ARC-009 agora cobre
   idempotência por `(teamId,messageId)` e rejeição de team órfão. O adaptador
   JSON restante está explicitamente marcado como test-support e não é ligado
   ao daemon de produção. Falta o ensaio real de reinício, release e re-scan
   para fechar a autoridade operacional.

## Regra de promoção

ARC-009 permanece `PARTIAL` enquanto qualquer lacuna acima não tiver contrato,
migration/armazenamento apropriado, teste positivo e negativo, isolamento de
tenant e evidência de execução em Postgres ou no store operacional escolhido.

