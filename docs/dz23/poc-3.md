# Histórico V1–V3 — PoC-3 Inbound gerenciado

> Este relatório pertence aos planos anteriores e não é aceite do V5. ImprovMX foi retirado do runtime vigente.

## Resultado

**Decisão: ajusta e mantém opção B local.** O módulo `apps/inbound` demonstra alias exato, catch-all, rejeição de destinatário sem rota, três destinos configuráveis e spool atômico persistido em disco.

## Evidências

EVIDENCE: `apps/inbound/src/index.unit.test.ts` → quatro testes, incluindo reinício lógico do worker e preservação da mensagem quando a entrega falha.

EVIDENCE: `apps/inbound/src/index.ts` → `DurableSpool`, `routeRecipient` e `InboundWorker`.

## Bloqueios

SES Receiving, domínio de teste, resultados SPF/DKIM/DMARC e custo real por 10 mil mensagens exigem conta AWS/domínio e não foram simulados. A opção A permanece BLOCKED por dependência externa; a opção B está pronta para integração com Mailpit.
