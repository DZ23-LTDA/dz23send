# TST-007 — Roteiro único de demonstração por gate

Estado: `NOT_TESTED` até o proprietário executar o roteiro em uma sessão
descartável e registrar os artefatos. Este documento organiza comandos reais;
não substitui sua execução nem transforma fixture sintética em homologação.

## Objetivo

Demonstrar, em uma sessão reproduzível, dois tenants sintéticos e os três
módulos comerciais do DZ23SEND:

1. **Send** — API/SMTP próprio, outbox durável e reconciliação;
2. **Forward** — alias, destino verificado, roteamento e falha parcial;
3. **Mailbox** — caixa própria, JMAP/IMAP, busca e rascunho.

Também devem ser demonstradas uma recusa de política, replay idempotente,
kill switch independente e limpeza completa da fixture.

## Pré-condições

- Docker funcional e nenhuma credencial de produção carregada no shell.
- Apenas endereços `.test`, senhas efêmeras e portas locais descartáveis.
- Branch/commit registrados antes do ensaio:

```powershell
git branch --show-current
git rev-parse HEAD
git status --short
```

## Gate 0 — verificação estática

Executar na raiz do repositório:

```powershell
pnpm evidence:manifest verify
pnpm change-control:verify
pnpm authority:verify
pnpm topology:verify
pnpm egress:verify
pnpm supply-chain:verify
pnpm ops:runbooks:verify
```

Resultado esperado: todos os comandos terminam com exit code `0`. Guardar a
saída sanitizada no transcript; qualquer `FAIL` interrompe a demonstração.

## Gate 1 — dois tenants e corpus sintético

```powershell
pnpm bootstrap:test
```

O bootstrap deve registrar `syntheticOnly=true`, dois tenants isolados e
10.000 mensagens sintéticas por caixa. O ambiente é descartável; ao terminar,
executar `pnpm bootstrap:test:down`.

## Gate 2 — send próprio

Executar o probe de MX controlado em portas descartáveis:

```powershell
pwsh -File docker/mail-own/probe-send-mx-e2e.ps1 `
  -TestProject dz23-demo-send-test `
  -MailProject dz23-demo-mail `
  -PostgresPort 15460 `
  -RedisPort 6410 `
  -SmtpPort 11240
```

Registrar queue-ID, `DeliveryRecipient` por destinatário, transcript SMTP,
hash da mensagem e teardown. O ensaio deve separar `accepted`, `deferred` e
`bounced`; não declarar entrega externa.

## Gate 3 — forward próprio

```powershell
pwsh -File docker/mail-own/probe-dual-route-e2e.ps1 `
  -ProjectName dz23-demo-forward `
  -NoBuild
```

Confirmar alias+mailbox, destino verificado, SRS/ARC quando configurados,
exactly-one por destino e rejeição de destinatário inválido. Reexecutar o
mesmo evento para demonstrar idempotência; remover/revogar o destino e
confirmar que uma nova mensagem não é entregue.

## Gate 4 — mailbox própria

```powershell
pwsh -File docker/mail-own/probe-stalwart-provision.ps1 -SearchCount 10000
```

Registrar JMAP session, `Mailbox/get`, `Email/query`, IMAP TLS, ManageSieve,
quota, isolamento cross-tenant, restore e p95 de busca. A prova local não
substitui ARM64, licença, Oracle, carga de produção ou clientes IMAP externos.

## Gate 5 — recusas e kill switches

Executar as suítes que cobrem as recusas e replay:

```powershell
pnpm --filter=inbound test
pnpm --filter=smtp-server test
pnpm --filter=web exec vitest run -c vitest.unit.config.ts `
  src/server/service/forwarding-router.unit.test.ts `
  src/server/mail/mail-outbox.unit.test.ts
```

Registrar pelo menos uma recusa de RCPT inválido, uma tentativa com destino
não verificado, uma repetição da mesma chave/Message-ID e a recusa de cada
módulo com seu kill switch desligado. `PASS` só vale para o escopo realmente
executado.

## Encerramento e evidência

```powershell
pnpm bootstrap:test:down
docker ps --format '{{.Names}}'
docker volume ls --format '{{.Name}}'
git status --short
```

O transcript deve conter data/hora, commit, ambiente, comandos, exit codes,
limitações e revisão do proprietário. Recursos remanescentes da fixture
invalidam o encerramento limpo e devem ser investigados antes de um novo
ensaio.

Enquanto este roteiro não for executado em uma sessão única com os artefatos
acima, TST-007 permanece `NOT_TESTED` na matriz.
