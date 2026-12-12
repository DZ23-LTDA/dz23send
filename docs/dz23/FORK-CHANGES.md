# Alterações do fork DZ23SEND — estado V5

## Arquivos novos

- `apps/mcp-server`: servidor MCP histórico; não é carregado pelo runtime do V5 e permanece no backlog de expansão.
- `apps/inbound`: base de roteamento/spool para a futura borda própria; ainda não conectado ao Postfix/Stalwart.
- `docs/dz23`: origem, baseline, modo SaaS, relatórios e critérios auditáveis.
- `docker/mail-own`: laboratório próprio Postfix/Rspamd/Stalwart/Redis.
- `apps/web/prisma`: aliases, outbox, ledger de consumo, caixas, mensagens e anexos.
- `scripts/run-integration.mjs` e `apps/web/scripts/run-test-command.mjs`: runners portáveis para Windows e POSIX.

## Arquivos upstream ajustados

- `apps/web/src/env.js`: flag `DZ23_SAAS_MODE`.
- `apps/web/src/utils/common.ts`: contrato de modo SaaS.
- `apps/web/src/server/utils/outbound-url-guard.ts`: bloqueio obrigatório de endereço privado em SaaS.
- `apps/web/src/server/service/new-sender-ramp.ts` e `sending-rules.ts`: formatação determinística em inglês para limites.
- `apps/web/src/editor-dependencies.unit.test.ts`: parser de lockfile tolerante a CRLF.
- `package.json` e `apps/web/package.json`: runners de integração portáveis.

Nenhum arquivo do clone `useSend-main` foi usado como destino de edição.
