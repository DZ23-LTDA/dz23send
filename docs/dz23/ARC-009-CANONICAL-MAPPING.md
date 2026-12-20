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

1. **DomainVerification** — hoje o estado/token ainda vive em colunas de
   `Domain`; falta uma entidade de verificação com ciclo de vida e token
   persistido somente em forma segura.
2. **MailboxQuota** — `MailboxQuota` agora existe em migration própria, é
   criado no provisionamento e tem unique por caixa; `Mailbox.quotaBytes` ainda
   é um espelho de compatibilidade durante o expand/contract. A remoção do
   espelho e a migração de leitores de escrita permanecem pendentes; os
   leitores de consulta já usam a entidade nova.
3. **DestinationVerification** — hoje o hash/expiração ficam em
   `ForwardingDestination`; falta a entidade de ciclo de vida/revalidação.
4. **RoutingRule** — hoje o encaminhamento é composto por `Alias`,
   `AliasDestination` e serviços de forwarding; falta uma regra versionada com
   precedência e constraint explícita.
5. **QuarantineItem** — hoje a quarentena inbound é durável em arquivo local
   atômico; falta decidir e implementar a autoridade persistida compatível com
   o modelo de tenant e com release/re-scan.

## Regra de promoção

ARC-009 permanece `PARTIAL` enquanto qualquer lacuna acima não tiver contrato,
migration/armazenamento apropriado, teste positivo e negativo, isolamento de
tenant e evidência de execução em Postgres ou no store operacional escolhido.

