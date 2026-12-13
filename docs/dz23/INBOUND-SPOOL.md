# Boundary do inbound e spool durável

Estado: `PARTIAL` — o boundary local de roteamento e persistência foi recuperado para fonte rastreável e coberto por testes; a conexão com SMTP/Postfix, MX, filtros antispam, SRS/ARC e o cutover ainda não é aceite.

## Contrato implementado

- `routeRecipient` normaliza o destinatário e resolve somente a tabela do `tenantId` informado.
- Catch-all é opt-in por tenant e não é ativado por ausência de uma rota explícita.
- `DurableSpool` grava JSON por arquivo com escrita temporária seguida de rename, rejeita payload acima de 25 MiB e trata o mesmo `id` como enqueue idempotente.
- `InboundWorker` limita o fan-out a dez destinos, exige `destination.tenantId === message.tenantId`, marca cada destino entregue e remove o item somente quando todos os destinos terminam.
- Falha em um destino preserva o registro e os destinos já concluídos; um retry não reentrega os destinos marcados.
- O contrato é **at-least-once**: uma falha entre a entrega externa e `markDelivered` ainda pode produzir duplicação; deduplicação final exige idempotency key no consumidor/MTA.

## Limite de aceite

Este boundary não implementa nem prova aceitação SMTP, RCPT/DATA, DNSBL, Rspamd/AV, quarentena, SRS, ARC, DSN sem backscatter, MX cutover ou entrega real no Postfix. `routeToken` e `routingHistory` são transportados no envelope, mas a autenticação do token continua sendo responsabilidade do núcleo de forwarding e não é revalidada por este slice.

`EVIDENCE: apps/inbound/src/index.ts + apps/inbound/src/index.unit.test.ts -> build TypeScript exit 0; 2 arquivos / 6 testes aprovados cobrindo rota normalizada, catch-all desabilitado, falha parcial persistente, retry sem redelivery e rejeição cross-tenant.`
