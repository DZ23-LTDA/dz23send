# Histórico V1–V3 — PoC-1 Modo SaaS

> Este relatório pertence aos planos anteriores e não é aceite do V5. O runtime vigente exige transporte próprio.

## Resultado

**Decisão: ajusta antes do beta.** A base upstream já filtra recursos por `teamId`, e a flag SaaS/SSRF foi implementada. O teste cruzado completo A/B cobrindo painel, jobs e arquivos ainda precisa ser executado com duas organizações reais no banco de teste.

## Evidências

- `getTeamFromToken` resolve a organização pela API key e os handlers públicos usam o `team.id` nas consultas.
- `apps/web/src/server/utils/outbound-url-guard.unit.test.ts` cobre loopback, RFC1918, link-local e metadata, incluindo SaaS forçando bloqueio.
- `apps/web/src/server/api/trpc.ts` aplica `teamId` nos procedimentos autenticados.

## Próxima fatia

Criar fixture A/B com dois times, chaves revogadas e jobs executados em banco vazio; publicar matriz de tentativas cruzadas antes de marcar REQ-006/007 como PASS.
