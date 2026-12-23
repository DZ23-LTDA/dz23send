# Produção: integração do web app com o mail stack próprio

Este overlay conecta o serviço `usesend`, o submission SMTP próprio, o Postfix
e o Rspamd operados pela DZ23. O submission SMTP é o boundary público de
AUTH tenant-scoped em 587/465; o Postfix permanece o MTA/MX e não substitui a
autenticação de tenants. O overlay não publica o controller do Rspamd e não
introduz relay externo.
O overlay produtivo exige uma imagem publicada pela DZ23 e nunca compila a
aplicação no host Oracle. O build local fica somente no overlay controlado de
build.

## Composição autorizada

```powershell
docker compose `
  -f docker/mail-own/compose.yml `
  -f docker/prod/compose.yml `
  -f docker/prod/compose.mail-own.yml `
  config --quiet
```

O mesmo conjunto de arquivos deve ser usado no `up`. O projeto Compose precisa
ser único para que `usesend`, `postfix` e `rspamd` compartilhem a rede interna
`mail` e o volume nomeado `rspamd-data`.

Defina `DZ23_USESEND_IMAGE` com uma referência imutável, preferencialmente um
digest de imagem GHCR publicado pelo workflow da DZ23. Defina também
`SMTP_HOST=postfix` antes de executar o comando. O compose base exige esse
valor e o overlay não remove essa proteção. Defina `DZ23_SMTP_IMAGE` com a
imagem imutável do submission SMTP, `DZ23_SMTP_AUTH_TOKEN` com o mesmo segredo
privado usado pelo web app e `DZ23_SMTP_TLS_KEY_FILE`/
`DZ23_SMTP_TLS_CERT_FILE` com caminhos locais para o certificado do listener.
O serviço falha fechado sem os dois certificados. Clientes usam `587` com
STARTTLS ou `465` com TLS implícito; `25` continua sendo o listener MX do
Postfix. O runtime não deve receber acesso de saída ao registry de pacotes;
com `pull_policy: never`, as imagens devem ser pré-carregadas no host antes de
restringir o egress.

Para construir uma fixture local ou uma imagem controlada antes da publicação,
adicione o overlay separado:

```powershell
$env:DZ23_USESEND_IMAGE = 'dz23send/usesend-owned:fixture'
docker compose `
  -f docker/mail-own/compose.yml `
  -f docker/prod/compose.yml `
  -f docker/prod/compose.mail-own.yml `
  -f docker/prod/compose.mail-own-build.yml `
  build usesend
```

## Fronteiras

- `usesend` submete ao serviço `postfix:25` na rede interna; não há smarthost.
- `smtp-submission` publica somente 587/465 e relaya autenticado para a API
  interna `usesend`; ele não recebe a rede `mta-egress`.
- `usesend` alcança `rspamd:11334` somente pela rede `mail`.
- O controller Rspamd não possui `ports` publicado no host.
- O volume `rspamd-data` contém os mapas e chaves DKIM materializados pelo
  worker; o `DZ23_DKIM_MASTER_KEY` continua obrigatório no serviço web.
- O serviço `postfix` mantém a saída SMTP pela rede `mta-egress`; isso exige
  regras de firewall/egress do host e não é provado por `compose config`.

## Verificação local

```powershell
$env:POSTGRES_USER = 'usesend'
$env:POSTGRES_PASSWORD = 'fixture-only'
$env:POSTGRES_DB = 'usesend'
$env:DATABASE_URL = 'postgresql://usesend:fixture-only@postgres/usesend'
$env:NEXTAUTH_URL = 'https://mail.example.invalid'
$env:NEXTAUTH_SECRET = 'fixture-only-secret'
$env:AWS_DEFAULT_REGION = 'us-east-1'
$env:REDIS_URL = 'redis://redis:6379/0'
$env:DZ23_DKIM_MASTER_KEY = 'fixture-only-32-byte-master-key-0000'
$env:FROM_EMAIL = 'no-reply@example.invalid'
$env:RUSTFS_ACCESS_KEY = 'fixture-access'
$env:RUSTFS_SECRET_KEY = 'fixture-secret'
$env:SMTP_HOST = 'postfix'
$env:DZ23_USESEND_IMAGE = 'ghcr.io/dz23-ltda/dz23send-web@sha256:REPLACE_WITH_PUBLISHED_DIGEST'

docker compose `
  -f docker/mail-own/compose.yml `
  -f docker/prod/compose.yml `
  -f docker/prod/compose.mail-own.yml `
  config --quiet
```

Essa verificação valida apenas a topologia declarada. Não equivale a
homologação na Oracle, entrega externa, PTR/TCP 25, firewall ou Inbox.

## Evidência de fixture integrada

Em 2026-12-17, uma fixture descartável com projeto Compose único e tags locais
previamente construídas foi iniciada com:

```text
docker compose -p dz23-prod-mail-runtime-20261217 \
  -f docker/mail-own/compose.yml \
  -f docker/prod/compose.yml \
  -f docker/prod/compose.mail-own.yml up -d --no-build --wait
```

Resultado observado: `inbound`, `postfix`, `rspamd`, `mail-cache`, `stalwart`,
Postgres, Valkey, RustFS e `usesend` ficaram saudáveis. O `usesend` usou
`dz23send/usesend-owned:fixture`, ficou nas redes `default` e `mail`, executou
o CLI Prisma empacotado e não apresentou `pnpx`, Corepack ou download de
registry nos logs de inicialização. O Rspamd não publicou portas no host e o
volume `/var/lib/rspamd` foi montado com escrita para o materializador DKIM.

O projeto foi desmontado com `down -v --remove-orphans`; não foram mantidos
containers, redes ou volumes da fixture. Esta evidência é local e sintética:
não comprova digest GHCR, build limpo, Oracle, firewall/egress real, DNS/PTR,
TCP 25 ou Inbox de provedor externo.
