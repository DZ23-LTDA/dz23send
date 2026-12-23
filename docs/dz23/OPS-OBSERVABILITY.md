# OPS-OBS — observabilidade local da produção

Este runbook cobre healthchecks locais do Compose de produção sem SaaS ou
conteúdo de e-mail. Ele distingue processo iniciado de serviço pronto.

## Correção

- `redis` usa `valkey-cli ping`;
- `usesend` consulta `GET /api/health`;
- `mcp` consulta `GET /health`;
- `usesend` aguarda Redis saudável;
- MCP e o overlay SMTP aguardam `usesend` saudável.

Esses sinais não são promessa de SLO, entrega, Inbox ou disponibilidade Oracle.

## Verificação

```text
node scripts/verify-prod-observability.mjs
docker compose -f docker/prod/compose.yml config --quiet
```

Healthchecks não devem imprimir payload, Authorization, cookies, tokens,
segredos ou corpo de mensagem. Em incidente, coletar somente estado, SHA da
imagem e logs já redigidos; remover fixtures e confirmar o teardown.

```text
docker run -d --rm --name dz23-ops-obs-valkey valkey/valkey:8.1-alpine valkey-server --save "" --appendonly no
docker exec dz23-ops-obs-valkey valkey-cli ping
docker rm -f dz23-ops-obs-valkey
```

`PONG` não comprova prontidão completa, carga, SMTP, MX, Inbox, produção ou
homologação independente.
