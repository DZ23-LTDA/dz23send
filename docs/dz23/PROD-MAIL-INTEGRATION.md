# Produção: integração do web app com o mail stack próprio

Este overlay conecta o serviço `usesend` ao Postfix e ao Rspamd operados pela
DZ23. Ele não publica o controller do Rspamd e não introduz relay externo.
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
valor e o overlay não remove essa proteção. O runtime não deve receber acesso
de saída ao registry de pacotes; com `pull_policy: never`, a imagem deve ser
pré-carregada no host antes de restringir o egress.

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
