---
tipo: revisao-independente
agente: Pauli
projeto: DZ23SEND
data: 2026-12-21
tags: [fwd-004, forwarding, review, evidence]
---

# FWD-004 — revisão independente

## Escopo

Revisão independente do requisito `FWD-004` no HEAD `a72d2751`, cobrindo a
implementação de tokens de rota, histórico de roteamento, limite de saltos,
verificação de destino, ponte produtiva inbound e o harness do E2E dual-route.

Arquivos inspecionados:

- `apps/web/src/server/service/forwarding-router.ts`;
- `apps/web/src/server/service/forwarding-router.unit.test.ts`;
- `apps/inbound/src/index.ts`;
- `apps/inbound/src/server.ts`;
- `apps/web/src/app/api/internal/inbound/deliver/route.ts`;
- `docker/mail-own/probe-dual-route-e2e.ps1`;
- `docs/dz23/FWD-004-EVIDENCE-2026-12-21.md`.

## Evidência confirmada

- O token interno possui `audience`, `issuedAt` e `expiresAt`.
- A implementação rejeita audiência incompatível, expiração e emissão futura
  além da tolerância configurada.
- A cadeia local documentada cobre dois aliases, aceitação SMTP, segundo salto
  durável, reinício do processo inbound, término do loop e spool final vazio.
- No HEAD revisado, os testes focados e a suíte inbound já estavam aprovados:
  forwarding/web `3 arquivos / 22 testes`; inbound `12 arquivos / 126 testes`.

## Lacunas que impedem `PASS`

1. A execução E2E documentada como evidência anterior precede o hardening de
   audiência e freshness; ela não substitui uma execução pós-hardening.
2. O novo E2E pós-hardening não foi concluído neste ambiente: o provisionador
   local/Docker ficou sem resposta antes da prova completa do fluxo.
3. Falta revisão independente sem achados altos após a execução pós-hardening,
   além de confirmar teardown limpo e ausência de entrega duplicada.

## Veredito

`FWD-004 = PARTIAL`. A evidência atual é forte como `LOCAL_VERIFIED`, mas não
é suficiente para promoção a `PASS`. Não houve relaxamento do critério de
aceite nem promoção na matriz.

## Próxima prova exigida

Executar o harness atual com dois aliases, restart real do inbound, SMTP,
verificação de token/audience/history, corte terminal do loop, spool vazio,
zero duplicidades e teardown limpo; depois anexar a revisão final e atualizar
a matriz somente se todos os critérios forem observados.

