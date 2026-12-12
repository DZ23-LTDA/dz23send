# Modo SaaS e self-hosted

## Contrato

`DZ23_SAAS_MODE=true` é a flag explícita do fork. Ela complementa `NEXT_PUBLIC_IS_CLOUD` e é lida no servidor; quando ligada, `isCloud()` também retorna verdadeiro e `isSaaSMode()` identifica o modo comercial.

| Capacidade | Self-hosted | SaaS DZ23 |
|---|---|---|
| `NEXT_PUBLIC_IS_CLOUD` | falso por padrão | pode ser falso no build |
| `DZ23_SAAS_MODE` | falso | verdadeiro em runtime |
| API rate limit | desabilitado pelo fluxo upstream | aplicado por organização |
| URLs privadas de webhook | permitidas se `WEBHOOK_ALLOW_PRIVATE_URLS=true` | sempre bloqueadas |
| isolamento | `teamId` upstream | `teamId` upstream + chave/org |
| administração | instalação local | variável administrativa, nunca primeira conta |

O bloqueio de URLs privadas é aplicado na função comum de conexão, não apenas no parâmetro de configuração: loopback, RFC1918, link-local e metadata continuam recusados em SaaS mesmo se a variável legada estiver configurada incorretamente.

EVIDENCE: `apps/web/src/env.js`, `apps/web/src/utils/common.ts` e `apps/web/src/server/utils/outbound-url-guard.ts` → flag explícita e bloqueio efetivo.

EVIDENCE: `apps/web/src/server/utils/outbound-url-guard.unit.test.ts` → caso SaaS com `WEBHOOK_ALLOW_PRIVATE_URLS=true` continua rejeitando metadata address.
