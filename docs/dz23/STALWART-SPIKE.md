# Spike C07 — Stalwart / caixa

Data: 2026-12-12 · imagem `stalwartlabs/stalwart:v1.2.4` · fixture `docker/mail-own` · `linux/amd64`

## Estado honesto

`PARTIAL` para F0-S4. A imagem inicia, o bootstrap JMAP, duas contas autenticáveis, JMAP Mail, IMAP TLS, ManageSieve, busca pt-BR, quota de mensagens, isolamento entre contas, corpus de 10.000 mensagens e restore dos volumes em runtime novo foram exercitados em fixture efêmera; isso ainda não prova ARM64, licença/edição formal, tenants Enterprise, LMTP ou operação de produção.

## Observação executada

| Checagem                                                                                                                                                           | Resultado                                                                                                                                                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docker compose -f docker/mail-own/compose.yml up -d --wait`                                                                                                       | ✅ Stalwart saudável em `linux/amd64`                                                                                                                                                                                                                                |
| `docker image inspect stalwartlabs/stalwart:v1.2.4`                                                                                                                | ✅ revision `efe45e298babd96a7c20118bdb465990ff73a754`, versão OCI `v1.2`; label de licença vazio, portanto licença não foi inferida                                                                                                                                 |
| fixture `mail-own` após correção                                                                                                                                   | ✅ `stalwart-config` persiste `/etc/stalwart` e `stalwart-data` persiste `/var/lib/stalwart`, cobrindo o `--config` e o `RocksDb` retornados pelo bootstrap                                                                                                          |
| `docker stats --no-stream`                                                                                                                                         | 🌗 Stalwart `11.6MiB`, Postfix `3.793MiB`, Rspamd `296.7MiB`, Valkey `3.598MiB` no momento da leitura; não é RSS p95 nem carga de produção                                                                                                                           |
| `HEAD http://127.0.0.1:18080/admin` em volume recém-criado                                                                                                         | ⚠️ `404`; bootstrap sem WebUI disponível nessa leitura                                                                                                                                                                                                               |
| `HEAD http://127.0.0.1:18080/` em volume recém-criado                                                                                                              | ⚠️ `404`                                                                                                                                                                                                                                                             |
| fixture efêmera com `STALWART_RECOVERY_ADMIN` + `x:Bootstrap/get`                                                                                                  | ✅ JMAP de bootstrap respondeu; credencial usada somente por ambiente efêmero e redigida                                                                                                                                                                             |
| `x:Bootstrap/set` declarativo + restart + `https://127.0.0.1:18443/jmap/session`                                                                                   | 🌗 `set` aceitou hostname/domínio de laboratório e a sessão HTTPS respondeu `200`; criação de conta, JMAP Mail e dados de caixa ainda não foram provados                                                                                                             |
| `docker/mail-own/probe-stalwart-provision.ps1` com segredo somente no ambiente do processo                                                                         | ✅ sessão HTTPS, `x:Domain/set` e `x:Account/set` aceitos; domínio `probe.example.test` e contas `alice`/`bob` criados em fixture limpa; senha de usuário não foi inferida nem persistida                                                                            |
| probe de usuário e caixa (`JMAP session`, `Mailbox/get`, `Email/set`, `Email/query` com `ação`, IMAP STARTTLS/LOGIN/SELECT, ManageSieve STARTTLS/AUTH/LISTSCRIPTS) | ✅ todos os checks retornaram `True` na execução limpa; mensagem sintética e credenciais foram descartadas com a fixture                                                                                                                                             |
| cópia dos volumes para volumes novos + runtime recriado sem recovery admin + sessão/busca                                                                          | ✅ `restore_user_session_and_fts=True`; a mensagem sintética foi encontrada no runtime restaurado                                                                                                                                                                    |
| quota `maxEmails=1` + segunda criação e leitura cross-account                                                                                                      | ✅ `quota_enforced=True` com erro `overQuota`; `isolation_cross_account=True` com acesso de `alice` ao `bob` rejeitado e busca de `bob` sem mensagem de `alice`                                                                                                      |
| handshake HTTPS local com TLS 1.2 e TLS 1.3                                                                                                                        | ✅ `tls12=True tls13=True`; não prova ACME, renovação, hostname público ou cadeia de CA                                                                                                                                                                              |
| `probe-stalwart-provision.ps1 -SearchCount 10000`                                                                                                                  | 🌗 `bulk_created=10000`, busca literal pt-BR `fts_ptbr=True`, 20 consultas após indexação, `fts_p95_ms=364.34`, média `fts_elapsed_ms=254.84`; canários sem acento/stemming retornaram `False`; ingestão sintética levou `320784ms`, com cleanup de volumes ao final |
| listeners pós-setup em fixture efêmera                                                                                                                             | 🌗 portas IMAP TLS 993 e ManageSieve 4190 aceitaram conexão TCP; handshake/autenticação e operações ainda não foram provados                                                                                                                                         |
| teardown `down -v`                                                                                                                                                 | ✅ containers, rede e volumes temporários removidos                                                                                                                                                                                                                  |

## Decisões e limites

- O uso de T-A continua provisório; a escolha Community/Enterprise permanece pendente de Q07 e de prova das funções requeridas.
- Não foi gravada credencial bootstrap, token ou senha no repositório, logs de evidência ou vault.
- O FTS literal do Stalwart não demonstrou `acao` sem acento nem `mensagens` como stemming; o fallback local normalizado foi decidido em `docs/dz23/ADR-003-search-fallback.md` e validado pela rota tRPC.
- A documentação oficial descreve bootstrap via `Bootstrap/set`, JMAP de gestão em `/jmap/`, diretório interno e stores separados; bootstrap, provisionamento, autenticação, operações básicas de caixa, quota, isolamento entre contas e restore de fixture foram exercitados, mas ainda faltam tenants Enterprise e LMTP.

## Próxima prova

1. Fixar uma configuração declarativa de laboratório sem segredo no Git (segredo somente por ambiente efêmero).
2. Provar isolamento negativo entre tenants Enterprise e reconciliação com LMTP.
3. Conectar Postfix→LMTP e registrar o resultado na matriz de autoridade.

## Evidência

`EVIDENCE: docker compose -f docker/mail-own/compose.yml up -d --wait; docker image inspect ...; docker stats --no-stream ...; HEAD /admin,/ -> Stalwart saudável, imagem v1.2/revision efe45e..., amostras de memória e 404 em volume novo; down -v executado.`

`EVIDENCE: docker run stalwartlabs/stalwart:v1.2.4 com volume descartável e STALWART_RECOVERY_ADMIN efêmero; x:Bootstrap/get + x:Bootstrap/set; restart; curl HTTPS /jmap/session; Test-NetConnection 993/4190 -> bootstrap JMAP aceito, sessão HTTPS 200 e listeners TCP disponíveis; senha não registrada, volume removido, operações de caixa ainda não aceitas.`

`EVIDENCE: volumes separados montados em /var/lib/stalwart e /etc/stalwart; bootstrap container removido e runtime recriado sem STALWART_RECOVERY_ADMIN; curl -k -u <credencial efêmera> https://127.0.0.1:18444/jmap/session -> HTTP 200; esta checagem histórica antecede o harness de provisionamento e não cobre Domain/set/Account/set.`

`EVIDENCE: $env:DZ23_STALWART_BOOTSTRAP_PASSWORD='<efêmero>'; .\docker\mail-own\probe-stalwart-provision.ps1 -> session_https=True domain_created=True accounts_created=True; x:Domain/set e x:Account/set retornaram created para fixture limpa; containers e volumes removidos no finally.`

`EVIDENCE: mesma execução efêmera -> session_https=True user_session_https=True domain_created=True accounts_created=True mailbox_read=True email_created=True fts_ptbr=True imap_tls_login_select=True managesieve_tls_auth_list=True; nenhuma senha ou corpo de resposta foi persistido.`

`EVIDENCE: mesma execução -> runtime original parado; data/config copiados para volumes novos; runtime restaurado sem STALWART_RECOVERY_ADMIN; restore_user_session_and_fts=True; volumes e containers descartados no finally. Isto é restore de fixture, não DR Oracle nem RTO/RPO de produção.`

`EVIDENCE: mesma execução -> quota maxEmails=1 aceitou a primeira mensagem e recusou a segunda com overQuota; alice não acessou o accountId de bob (accountNotFound) e bob não encontrou a mensagem de alice; containers/volumes removidos no finally.`

`EVIDENCE: mesma execução -> tls12=True tls13=True no listener HTTPS local; protocolo antigo/ACME/renovação/hostname público não foram inferidos.`

`EVIDENCE: $env:DZ23_STALWART_BOOTSTRAP_PASSWORD='<efêmero>'; .\docker\mail-own\probe-stalwart-provision.ps1 -SearchCount 10000 -> search_count=10000 bulk_created=10000 bulk_elapsed_ms=57604 fts_elapsed_ms=49 session_https=True tls12=True tls13=True user_session_https=True domain_created=True accounts_created=True mailbox_read=True email_created=True quota_enforced=True fts_ptbr=True isolation_cross_account=True restore_user_session_and_fts=True imap_tls_login_select=True managesieve_tls_auth_list=True; fixture removida no finally.`

`EVIDENCE: $env:DZ23_STALWART_BOOTSTRAP_PASSWORD='<efêmero>'; .\docker\mail-own\probe-stalwart-provision.ps1 -SearchCount 10000 -> search_count=10000 bulk_created=10000 bulk_elapsed_ms=59966 fts_elapsed_ms=49 session_https=True tls12=True tls13=True user_session_https=True domain_created=True accounts_created=True mailbox_read=True email_created=True quota_enforced=True fts_ptbr=True isolation_cross_account=True restore_user_session_and_fts=True imap_tls_login_select=True managesieve_tls_auth_list=True; exit 0 e fixture removida no finally.`

`EVIDENCE: $env:DZ23_STALWART_BOOTSTRAP_PASSWORD='<efêmero>'; $env:DZ23_STALWART_USER_PASSWORD='<efêmero>'; .\docker\mail-own\probe-stalwart-provision.ps1 -SearchCount 10000 -> search_count=10000 bulk_created=10000 bulk_elapsed_ms=320784 fts_elapsed_ms=254.84 fts_p95_ms=364.34 fts_samples=20 fts_unaccent=False fts_stemming=False session_https=True tls12=True tls13=True user_session_https=True domain_created=True accounts_created=True mailbox_read=True email_created=True quota_enforced=True fts_ptbr=True isolation_cross_account=True restore_user_session_and_fts=True imap_tls_login_select=True managesieve_tls_auth_list=True; PowerShell parse PASS, exit 0 e fixture removida no finally. A busca literal foi aprovada; normalização sem acento e stemming não foram aprovados. F0-S10 permanece PARTIAL e exige fallback/normalização local ou configuração de idioma comprovada.`

`EVIDENCE: fixture Stalwart v1.2.4 efêmera + x:NetworkListener/set(protocol=lmtp, bind=0.0.0.0:24) + x:MtaStageAuth/set(require com exceção protocol=lmtp) + restart -> objeto de listener e atualização de AUTH aceitos, mas a conexão TCP em 24 não entregou greeting LMTP nem resposta após o restart; o ensaio foi descartado e F0-S3/F0-S4 permanecem PARTIAL/NOT_TESTED para Postfix→LMTP.`

`EVIDENCE: 2026-12-19, probe-stalwart-provision.ps1 -SearchCount 1 ->
lmtp_listener_created=True, lmtp_auth_configured=True, lmtp_greeting=True,
session_https=True, tls12=True, tls13=True, user_session_https=True,
domain_created=True, accounts_created=True, mailbox_read=True,
email_created=True, quota_enforced=True, fts_ptbr=True,
isolation_cross_account=True, restart_recovered=True,
restore_user_session_and_fts=True, imap_tls_login_select=True,
managesieve_tls_auth_list=True; exit 0 e fixture/volumes removidos.
O probe agora comprova o listener LMTP interno persistido após restart e a
exceção de AUTH recomendada, mas ainda não executa uma transação completa
Postfix→LMTP nem promove F0-S3/F0-S4 a PASS.`

`EVIDENCE: 2026-12-19, ensaio LMTP manual contra a mesma fixture efêmera ->
greeting 220; LHLO respondeu 250; MAIL FROM respondeu 250 2.1.0; RCPT TO
respondeu 250 2.1.5; DATA respondeu 354; após o terminador CRLF.CRLF a
conexão foi encerrada antes de qualquer resposta final 250/5xx. O fechamento
foi reproduzido após restart e impede declarar entrega ponta a ponta. Não houve
promoção de F0-S3/F0-S4 e não foi alterado o transporte Postfix.`

`EVIDENCE: 2026-12-19, variações adicionais na mesma fixture -> o fechamento
após DATA foi reproduzido com MAIL FROM vazio e não vazio, com MIME mínimo e
com a extensão CHUNKING/BDAT. O ensaio não encontrou diferença atribuível ao
envelope sender ou ao uso de DATA versus BDAT. Recursos efêmeros foram
removidos e nenhum código experimental foi mantido.`

Referências técnicas: [bootstrap mode](https://www.stalwart.email/docs/configuration/bootstrap-mode/), [Bootstrap JMAP object](https://www.stalwart.email/docs/ref/object/bootstrap/), [management overview](https://www.stalwart.email/docs/management/).

## Correção do ensaio LMTP — 2026-12-19

Os ensaios históricos acima registram corretamente que o diálogo chegava a
`DATA` e encerrava antes da resposta final. A causa foi identificada na
telemetria da fixture: como a sessão LMTP é interna e não autenticada, o
`MtaStageData` executava o filtro antispam padrão, incluindo consultas DNSBL
de aproximadamente seis segundos cada. O cliente limitado abandonava a
transação antes da resposta final; não era uma falha do listener, do envelope
ou do terminador `DATA`.

Correção aplicada somente ao caminho LMTP no probe:

```text
x:MtaStageData/set
  singleton.enableSpamFilter = @{ else = "protocol != 'lmtp'" }
```

Assim, o filtro antispam continua ativo nos listeners SMTP públicos. A
alteração não desabilita autenticação, autorização, validação de domínio ou
qualquer política do transporte público.

`EVIDENCE: 2026-12-19, PowerShell parse PASS; probe-stalwart-provision.ps1
-SearchCount 1 -> lmtp_listener_created=True, lmtp_auth_configured=True,
lmtp_data_configured=True, lmtp_greeting=True, lmtp_delivery=True,
lmtp_mailbox=True, restart_recovered=True, restore_user_session_and_fts=True,
imap_tls_login_select=True, managesieve_tls_auth_list=True; exit 0. A probe
abriu LMTP, executou LHLO/MAIL/RCPT/DATA, recebeu resposta final 250 e
consultou a caixa Bob via JMAP encontrando exatamente uma mensagem com o
assunto do probe. Fixture, volumes e credenciais efêmeras foram removidos no
finally.`

Esta prova aceita o **LMTP interno Stalwart→caixa** em `linux/amd64`. Ela não
promove sozinha F0-S3/F0-S4: ainda faltam o encadeamento Postfix→LMTP na
composição operacional, ARM64, edição/licença, tenants Enterprise, carga,
egress/Oracle e DR/RTO/RPO de produção.

## Reexecução do probe — 2026-12-19

`docker/mail-own/probe-stalwart-provision.ps1 -SearchCount 1` terminou com
exit code 0 em fixture efêmera. Resultado sanitizado:

```text
search_count=1 bulk_created=1 bulk_elapsed_ms=0 fts_elapsed_ms=136.16
fts_p95_ms=190.53 fts_unaccent=False fts_stemming=False
session_https=True tls12=True tls13=True user_session_https=True
domain_created=True accounts_created=True mailbox_read=True email_created=True
quota_enforced=True fts_ptbr=True isolation_cross_account=True
runtime_read_only=true restart_recovered=True restore_read_only=True
restore_user_session_and_fts=True imap_tls_login_select=True
managesieve_tls_auth_list=True cross_account_error=accountNotFound
quota_error=overQuota
```

Houve retries transitórios de handshake durante o bootstrap, mas a execução
final foi aprovada e os recursos descartáveis foram removidos pelo `finally`.
Esta reexecução confirma o runtime local atual; não substitui ARM64, licença,
LMTP, Oracle, carga concorrente ou RTO/RPO de produção. C07 permanece `PARTIAL`.

## Verificação de plataforma e licença — 2026-12-20

O índice OCI da imagem escolhida foi consultado diretamente:

```text
docker buildx imagetools inspect stalwartlabs/stalwart:v1.2.4
index digest: sha256:df7bab393cf4cf35c66358cec777d8329049b523ec0a3846f79741f9136b4518
linux/amd64: sha256:fb44003729eb3ad02dec53daff67b33aecb5c9b808d8595a8880ec66a0b8bb5d
linux/arm64: sha256:2185d83096615a431036360675de9a6fe509976d6ca3d685d3842975d39d7a6c
```

Isso confirma que a tag contém um manifesto `linux/arm64`; ainda não equivale
à execução do spike completo em ARM64 nem à medição de recursos nessa
arquitetura.

A página oficial da Community Edition declara a edição Community sob
`AGPL-3.0` e descreve a existência separada da Enterprise Edition. Fonte:
<https://www.stalwart.email/open-source/>. A classificação jurídica do
produto DZ23, a análise de agregação/derivação e o mecanismo de Corresponding
Source continuam sob o gate C10; não são inferidos apenas pela página do
fornecedor.

## Confirmação oficial da edição Community — 2026-12-23

Consulta à página oficial da Community Edition confirmou que a edição
Community é disponibilizada sob `AGPL-3.0` e que a Enterprise Edition é uma
edição distinta. O repositório upstream também declara o modelo dual
`AGPL-3.0`/`SELv3`. Isso confirma a classificação da edição escolhida para o
inventário, mas não substitui a verificação do conteúdo exato da imagem
`v1.2.4`, a análise jurídica do uso pelo DZ23 ou a decisão C10 sobre
Corresponding Source.

```text
EVIDENCE: https://www.stalwart.email/open-source/ -> Community Edition:
AGPL-3.0; Enterprise Edition separada; consulta realizada em 2026-12-23.
EVIDENCE: https://github.com/stalwartlabs/stalwart -> upstream declara
AGPL-3.0 e Stalwart Enterprise License 3.0; não foi usado como prova de
execução do binário local.
```

O estado de C07/F0-S4 permanece `PARTIAL`: a prova de plataforma ainda é
manifesto ARM64, não execução completa do spike em ARM64; também faltam
revisão independente, decisão C10 e homologação operacional.

O workflow agora executa adicionalmente o binário Community no runner Linux
com `--platform linux/arm64`, usando o digest específico da variante ARM64:

```text
EVIDENCE: GitHub Actions step "Execute Stalwart Community binary on ARM64
smoke" -> docker run --rm --platform linux/arm64
stalwartlabs/stalwart@sha256:2185d83096615a431036360675de9a6fe509976d6ca3d685d3842975d39d7a6c
--version; execução QEMU do binário ARM64, sem configurar ou declarar o spike
completo.
```

Esse smoke é evidência de execução do binário ARM64, não de JMAP/IMAP/LMTP,
FTS, isolamento, restore ou recursos sob carga nessa arquitetura; C07 segue
`PARTIAL` até esses checks serem executados em ARM64.

O harness `probe-stalwart-provision.ps1` também aceita `-Platform linux/arm64`
para uma execução futura em runner ARM64 nativo. A tentativa no runner x64 com
QEMU foi registrada no Web Tests `51334853042`: o binário iniciou, mas o
`x:Bootstrap/get` apresentou respostas vazias/interrompidas antes de o JMAP
ficar utilizável e o passo terminou por timeout. A reprodução local teve o
mesmo comportamento sob QEMU. Por isso o probe completo ARM64 não é gate no
runner x64; o workflow mantém o smoke `--version` do binário ARM64 e C07 segue
`PARTIAL` até existir execução nativa dos checks de JMAP/IMAP/LMTP, FTS,
isolamento e restore.
