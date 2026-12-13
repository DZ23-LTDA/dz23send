# F0 — viabilidade do mail stack próprio

## Hipótese testável

Postfix é o MTA inicial de borda, Rspamd é a filtragem e Stalwart é o armazenamento canônico de caixas/JMAP/IMAP/SMTP. A decisão ainda é `NOT_TESTED`: o compose é um laboratório isolado, não uma homologação Oracle nem uma configuração de produção.

## Laboratório

`docker/mail-own/compose.yml` fixa Rspamd `3.11`, Stalwart `v1.2.4`, Valkey `8.1-alpine` (Redis-protocol compatível) e constrói Postfix sobre Debian Bookworm. O parâmetro `MAIL_PLATFORM` permite repetir o boot em `linux/arm64`; por padrão, no Windows local, usa `linux/amd64` para não mascarar a ausência de uma VM ARM.

Comandos de F0:

```text
docker compose -f docker/mail-own/compose.yml config
MAIL_PLATFORM=linux/arm64 docker compose -f docker/mail-own/compose.yml build
MAIL_PLATFORM=linux/arm64 docker compose -f docker/mail-own/compose.yml up -d
docker compose -f docker/mail-own/compose.yml ps
docker compose -f docker/mail-own/compose.yml down -v
```

No Docker Desktop, o smoke ARM64 pode usar `docker/mail-own/compose.arm64-smoke.yml`, que suprime explicitamente o alerta `ARM64-COW-BUG` somente para Valkey descartável. Esse overlay não é configuração de produção: em Oracle ARM64 o kernel deve ser validado e o Valkey deve permanecer fail-closed se o kernel tiver esse defeito.

O Postfix foi deliberadamente configurado com `reject_unauth_destination`, sem relay aberto, e a fixture agora chama o milter Rspamd interno em `rspamd:11332`. O `milter_default_action=accept` é uma escolha explícita de laboratório, não uma política de produção. O adaptador web usa o SMTP próprio quando `DZ23_MAIL_TRANSPORT=smtp`; a configuração `ses` é somente compatibilidade de teste/legado e é recusada em produção. A consulta tenant/alias, fila durável, política DZ23 e eventos ainda precisam ser conectados pelo serviço DZ23 antes de qualquer uso comercial.

O contrato de assinatura local usa `docker/mail-own/rspamd/local.d/dkim_signing.conf`: `selector_map` seleciona a maior versão ativa por domínio, `path_map` usa `$selector` para resolver a chave e `use_milter_headers=true` permite ao milter inserir `DKIM-Signature`. `compose.dkim-smoke.yml` é somente um ensaio: habilita `sign_inbound` para a mensagem que entra pela porta 25 local; a configuração base mantém `sign_inbound=false`.

## Decisão pendente

- validar boot e health em ARM64 real;
- ligar Postfix ↔ Rspamd por milter e validar DKIM/ARC/SRS;
- provisionar uma caixa Stalwart e testar JMAP/IMAP, restore e isolamento;
- comparar Postal no mesmo roteiro e registrar licença, custo e manutenção;
- escolher um único MTA e um único armazenamento após evidência.

Referências consultadas: https://docs.rspamd.com/downloads/, https://www.stalwart.email/docs/install/platform/docker/, https://github.com/postalserver/postal.

EVIDENCE: `docker compose -f docker/mail-own/compose.yml build` → imagem Postfix construída com sucesso.

EVIDENCE: `docker buildx build --platform linux/arm64 --file docker/mail-own/inbound.Dockerfile --tag dz23-forwarding-inbound:arm64 --load .` + `docker buildx build --platform linux/arm64 --file docker/mail-own/postfix/Dockerfile --tag dz23-forwarding-postfix:arm64 --load docker/mail-own/postfix` → inbound e Postfix construídos/carregados como linux/arm64. O primeiro smoke do compose base falhou de forma segura no Valkey por `ARM64-COW-BUG`; o overlay de smoke é opt-in e não altera a configuração base.

EVIDENCE: `docker compose -f docker/mail-own/compose.yml up -d --wait` → Postfix, Rspamd, Valkey e Stalwart saudáveis em `linux/amd64`; `down -v` executado ao final.

EVIDENCE: com a fixture ativa, `pnpm --dir apps/web probe:own-smtp` usando `SMTP_HOST=127.0.0.1`, `SMTP_PORT=11025` e `SMTP_IGNORE_TLS=true` → Postfix aceitou `root@localhost`, gerou queue-ID `A69692E487A`, entregou localmente com `dsn=2.0.0` e removeu a fila; fixture desmontada depois. Ensaio local, não prova de entrega externa.

EVIDENCE: `docker compose ... up -d --build --wait` + `pnpm --dir apps/web probe:own-smtp` → `smtpd_milters=inet:rspamd:11332`, Rspamd registrou `proxy_milter_finish_handler`, Postfix gerou queue-ID `A8BF92E4CF0` e entregou com `dsn=2.0.0`; fixture desmontada depois. A prova é amd64 local e ainda não demonstra política DZ23, DKIM/ARC/SRS ou entrega externa.

EVIDENCE: `docker compose -p dz23-dkim-smoke -f docker/mail-own/compose.yml -f docker/mail-own/compose.dkim-smoke.yml up -d --wait` + mapa efêmero `selector_map/path_map` + SMTP `integration@integration.example.test` → Rspamd registrou `DKIM_SIGNED{integration.example.test:s=dz23-smoke}`, o spool recebeu `DKIM-Signature` e `grep BEGIN PRIVATE KEY` retornou 0; smoke amd64 local, com chave efêmera fora do Git, não é DNS/entrega externa/produção.

EVIDENCE: `docker compose -f docker/mail-own/compose.yml -f docker/mail-own/compose.collector.yml --profile collector build mail-web; ... up -d --force-recreate --wait mail-web; POST /api/v1/emails; Prisma após 18s` → worker real respondeu HTTP 200, `Email.latestStatus=SENT`, `MailOutbox=COMPLETED`, `DeliveryRecipient=ACCEPTED`, `queueId=D17C79D92E` e `transportMessageId` igual ao Message-ID estável; fixture descartada. Prova local amd64, não prova de entrega externa.
