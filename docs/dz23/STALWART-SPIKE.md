# Spike C07 — Stalwart / caixa

Data: 2026-12-12 · imagem `stalwartlabs/stalwart:v1.2.4` · fixture `docker/mail-own` · `linux/amd64`

## Estado honesto

`PARTIAL / NOT_TESTED` para F0-S4. A imagem inicia, mas uma instalação nova entra em bootstrap mode; isso não prova conta, autenticação, JMAP, IMAP, Sieve, FTS, restore ou isolamento. A configuração atual também não conecta Postfix ao Stalwart por LMTP.

## Observação executada

| Checagem | Resultado |
|---|---|
| `docker compose -f docker/mail-own/compose.yml up -d --wait` | ✅ Stalwart saudável em `linux/amd64` |
| `docker image inspect stalwartlabs/stalwart:v1.2.4` | ✅ revision `efe45e298babd96a7c20118bdb465990ff73a754`, versão OCI `v1.2`; label de licença vazio, portanto licença não foi inferida |
| `docker stats --no-stream` | 🌗 Stalwart `11.6MiB`, Postfix `3.793MiB`, Rspamd `296.7MiB`, Redis `3.598MiB` no momento da leitura; não é RSS p95 nem carga de produção |
| `HEAD http://127.0.0.1:18080/admin` em volume recém-criado | ⚠️ `404`; bootstrap sem WebUI disponível nessa leitura |
| `HEAD http://127.0.0.1:18080/` em volume recém-criado | ⚠️ `404` |
| teardown `down -v` | ✅ containers, rede e volumes temporários removidos |

## Decisões e limites

- O uso de T-A continua provisório; a escolha Community/Enterprise permanece pendente de Q07 e de prova das funções requeridas.
- Não foi gravada credencial bootstrap, token ou senha no repositório, logs de evidência ou vault.
- A documentação oficial descreve bootstrap via `Bootstrap/set`, JMAP de gestão em `/jmap/`, diretório interno e stores separados; ainda falta executar essa configuração em fixture controlada.

## Próxima prova

1. Fixar uma configuração declarativa de laboratório sem segredo no Git (segredo somente por ambiente efêmero).
2. Provisionar um domínio e duas caixas de tenants distintos.
3. Provar JMAP, IMAP TLS, Sieve, FTS, restore e isolamento negativo.
4. Conectar Postfix→LMTP e registrar o resultado na matriz de autoridade.

## Evidência

`EVIDENCE: docker compose -f docker/mail-own/compose.yml up -d --wait; docker image inspect ...; docker stats --no-stream ...; HEAD /admin,/ -> Stalwart saudável, imagem v1.2/revision efe45e..., amostras de memória e 404 em volume novo; down -v executado.`

Referências técnicas: [bootstrap mode](https://www.stalwart.email/docs/configuration/bootstrap-mode/), [Bootstrap JMAP object](https://www.stalwart.email/docs/ref/object/bootstrap/), [management overview](https://www.stalwart.email/docs/management/).
