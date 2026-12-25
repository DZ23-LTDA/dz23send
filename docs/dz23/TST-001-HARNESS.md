# TST-001 — Fixture local de desenvolvimento

## Uso

Na raiz do repositório:

```powershell
pnpm bootstrap:test
```

O comando sobe `docker/testing/compose.yml`, espera Postgres 16 e Valkey
8.1, aplica as migrations e executa
`apps/web/scripts/seed-search-fixture.mjs`. O seed cria dois tenants
sintéticos, um mailbox por tenant e 10.000 mensagens por mailbox (20.000 no
total), com conteúdo determinístico para busca pt-BR. Nenhum endereço real,
segredo ou serviço SaaS é usado.

Para evitar conflito com outra fixture, as portas podem ser substituídas sem
alterar o repositório:

```powershell
$env:POSTGRES_HOST_PORT="55429"
$env:REDIS_HOST_PORT="56380"
$env:DATABASE_URL="postgresql://usesend:password@127.0.0.1:55429/usesend_test"
$env:REDIS_URL="redis://127.0.0.1:56380/15"
pnpm bootstrap:test
```

Ao terminar:

```powershell
pnpm bootstrap:test:down
```

O teardown remove somente a rede e os volumes do projeto Compose de teste.

## Versões e limites

- Node e pnpm: versões declaradas em `.nvmrc` e `packageManager`.
- Postgres: imagem `postgres:16` pinada pelo digest
  `sha256:ce81150802644ddfac1db4da9e63be6f2a3818aa6ee98a7a28838aeea65dc37a`
  no Compose de teste.
- Valkey: imagem `valkey/valkey:8.1-alpine` pinada por digest.
- Stalwart, Postfix e Rspamd não fazem parte do bootstrap unitário; as probes
  `docker/mail-own/` sobem esses serviços em fixtures próprias.
- A fixture é compatível com x86/amd64. ARM64 depende da disponibilidade da
  imagem Postgres/Valkey e deve ser validado no job de smoke ARM64 do CI.
- O bootstrap prova preparação sintética local, não isolamento em Oracle,
  restore, entrega MX, carga de produção ou homologação externa.

## Evidência registrada

Reexecução atual em 19/12/2026 com portas descartáveis `55429/56380`:

```text
pnpm bootstrap:test
91 migrations applied
2 tenants; 10,000 messages per mailbox; totalMessages=20000; syntheticOnly=true
RUN_INTEGRATION=true vitest mailbox.trpc.integration.test.ts
1 file / 8 tests passed
pnpm bootstrap:test:down -> containers/network/volumes removed
```

Os testes cobriram a projeção normalizada, consulta sem acento, plural simples
e o orçamento de busca com 10.000 mensagens. A execução continua sendo uma
prova local descartável; não demonstra ARM64, Oracle, produção ou entrega MX.

Execução em 17/12/2026 com portas descartáveis `55429/56380`:

```text
pnpm bootstrap:test
84 migrations already applied
2 tenants; 10,000 messages per mailbox; totalMessages=20000; syntheticOnly=true
pnpm bootstrap:test:down -> containers/network/volumes removed
```

As portas padrão `54329/6380` estavam ocupadas por outra fixture; a falha foi
registrada e a mesma execução foi repetida com portas alternativas, sem
derrubar a fixture concorrente.

## Revalidação atual — 2026-12-22

Com `POSTGRES_HOST_PORT=55429` e `REDIS_HOST_PORT=56380`, o bootstrap aplicou
as 95 migrações e criou novamente dois tenants sintéticos, uma caixa por tenant
e `totalMessages=20000`. O teste direcionado
`mailbox.trpc.integration.test.ts -t "10k messages"` terminou com `1` arquivo
e `1` teste PASS, `14` testes não selecionados, duração `67.82s`, exit code `0`.
O teardown `pnpm bootstrap:test:down` removeu containers, volumes e rede; a
verificação posterior não encontrou containers `unsend-test` remanescentes.

Para reduzir variação de dependências na probe de correio, a imagem Postfix
agora instala versões Debian explícitas: `postfix=3.7.11-0+deb12u1`,
`ca-certificates=20250419~deb12u2` e `netcat-openbsd=1.219-1`. O build local
`docker build --platform linux/amd64 -f docker/mail-own/postfix/Dockerfile`
passou com exit code `0`; a imagem resultante foi inspecionada como
`linux/amd64`. Isso elimina a instalação não pinada do pacote no harness, mas
não substitui a prova ARM64, Oracle, restore, produção ou MX.

Revalidação após o pinamento do Postgres: `pnpm bootstrap:test` aplicou 95
migrações e criou dois tenants sintéticos, uma caixa por tenant e 20.000
mensagens totais. O teste `mailbox.trpc.integration.test.ts -t "10k
messages"` passou com `1` teste, `14` não selecionados, duração `48.90s` e
exit code `0`. `pnpm bootstrap:test:down` removeu containers, rede e volumes,
também com exit code `0`.

Esta execução confirma o orçamento local de busca sobre 10k mensagens, mas não
promove TST-001: ARM64 real, Oracle, restore, carga de produção e entrega MX
continuam fora desta prova.

## Gate CI oficial — 2026-12-25

O workflow `Web Tests` executou o gate `Verify TST-001 clean fixture harness`
no run `51785894373` / #1488, usando o `.nvmrc` sem `DZ23_ALLOW_VERSION_DRIFT`:

```text
node=v24.22.3
pnpm=11.11.0
fixture=TST-001
nodeVersion expected=24.22.3 actual=v24.22.3 matches=true
tenantCount=2
mailboxCount=2
messagesPerMailbox=[10000,10000]
totalMessages=20000
syntheticOnly=true
TST-001 teardown verified: containers, volumes, and networks removed
```

O gate terminou com `success` junto com typecheck, lint, build e testes do
workflow. Esta é a primeira execução com a versão exata do projeto e sem
drift. TST-001 ainda aguarda revisão independente do requisito antes da
promoção formal para `PASS`; a prova não cobre ARM64 real, Oracle, produção,
restore, MX ou homologação externa.

## Revalidação do harness e correção de regressão — 2026-12-25

O novo modo de verificação foi exercitado em portas descartáveis `55429/56380`.
Na primeira execução do tamanho oficial, o seed falhou com `Argument
teamId is missing` em `MailboxMessage`; após a correção, o `SearchIndexState`
também revelou a exigência composta `mailboxId + teamId`, e os labels exigiram
`mailboxId`. Esses três campos agora são preenchidos pelo seed, preservando o
isolamento tenant-scoped exigido pelas migrations atuais.

Evidência executada:

```text
pnpm bootstrap:test
125 migrations applied
2 tenants; 10,000 messages per mailbox; totalMessages=20000; syntheticOnly=true
verify-search-fixture: tenantCount=2, mailboxCount=2,
messagesPerMailbox=[10000,10000], totalMessages=20000
pnpm bootstrap:test:down
TST-001 teardown verified: containers, volumes, and networks removed
```

O ensaio foi executado com `DZ23_ALLOW_VERSION_DRIFT=1` porque a estação tinha
Node `v26.13.1`, enquanto `.nvmrc` declara `24.22.3`. O verificador registra a
divergência e, sem essa flag diagnóstica, falha fechado antes de aceitar o
fixture. Portanto, a execução prova o bootstrap/seed/teardown em amd64 local,
mas a compatibilidade de versão padrão ainda precisa ser confirmada no CI ou
em uma estação com Node `24.22.3`. Não há promoção automática de TST-001 a
`PASS`; ARM64 real, checkout limpo, restore, produção e homologação externa
continuam pendentes.
