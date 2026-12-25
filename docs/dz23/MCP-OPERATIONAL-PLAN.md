# Plano MCP operacional DZ23 — V8.3

Data: 2026-12-19 (revisão V8.3)
Escopo: MCP tenant-scoped para agentes de IA configurarem Send, Forward e Mailbox
Fonte: `docs/dz23/OWNER-DECISIONS.md` e `ADR-007-mcp-operational-control-plane.md`

### Empacotamento operacional — imagem e compose — 2026-12-20

`docker/Dockerfile.mcp` produz uma imagem multi-stage dedicada ao servidor
MCP. O runtime usa a imagem Node Alpine fixada por digest, copia somente o
artefato `deploy --prod` do pacote MCP, executa como processo Node e expõe o
healthcheck de liveness em `/health`. A imagem não contém o workspace inteiro
nem exige ferramentas de desenvolvimento no runtime.

O compose de produção declara o serviço `mcp` com `no-new-privileges`, todas
as capabilities removidas, segredo `DZ23_MCP_INTERNAL_SECRET` obrigatório e
bind do host em `127.0.0.1:${MCP_HOST_PORT:-8787}`. O processo dentro do
contêiner escuta em `0.0.0.0` apenas para permitir o mapeamento interno; a
exposição pública deve ser feita deliberadamente por proxy/infraestrutura.
O deployment também exige `DZ23_MCP_IMAGE` e recusa fallback local: o operador
deve fornecer uma referência de registry com digest imutável para a imagem
MCP. O workflow constrói uma imagem de CI separada e não publica tag mutável.
`DZ23_API_URL` aponta para o serviço web interno por padrão e não substitui a
autorização tenant-scoped do API público.

Evidência local: build da imagem terminou com exit code 0; contêiner efêmero
`dz23-mcp-local` respondeu `HTTP 200` e `{"service":"dz23-mcp","status":"ok"}`
em `/health` e foi removido após o teste; `docker compose config --quiet`,
`pnpm supply-chain:verify` e `pnpm change-control:verify` passaram. O build
remoto também passou no GitHub Actions Web Tests `50611050367` (SHA
`e13380cb`, `6m56s`), incluindo o novo build da imagem. O runtime integrado
com API/Postgres, readiness real e homologação operacional ainda precisam ser
verificados.

### Operação do processo MCP — liveness e bind configurável — 2026-12-20

O processo expõe `GET /health` sem autenticação para liveness. A resposta não
contém tenant, chave, configuração da API nem conteúdo de mensagens: retorna
somente `service=dz23-mcp` e `status=ok|disabled`; quando o kill switch global
está desligado, o endpoint retorna HTTP `503`. O listener usa
`MCP_BIND_HOST` (padrão seguro `127.0.0.1`) e `MCP_PORT` (padrão `8787`), o que
permite publicação atrás de um reverse proxy ou dentro de um container sem
forçar exposição pública no processo.

Evidência local: `server.unit.test.ts` cobre liveness habilitado e desligado;
build e typecheck do pacote devem ser executados no bloco. Isso é um health
check de processo, não prova readiness da API, DNS/MX, Stalwart ou produção.

### Hardening do boundary HTTP — kill switch independente por módulo — 2026-12-20

O servidor MCP usa os mesmos nomes de kill switch globais da API pública:
`DZ23_MODULE_SEND_ENABLED`, `DZ23_MODULE_FORWARD_ENABLED` e
`DZ23_MODULE_MAILBOX_ENABLED`. Quando um deles está em `false`, o módulo é
removido da resposta de `get_capabilities` e qualquer chamada `tools/call`
correspondente é rejeitada com `503` antes de consultar o upstream. O bloqueio
é fail-closed e não altera as rotas normais de Send, Forward ou Mailbox.

Evidência local: `apps/mcp-server/src/server.unit.test.ts` cobre descoberta
com módulo desativado e rejeição antes do upstream; a suíte MCP executou 4
arquivos / 24 testes, além de build `tsup`, typecheck e `git diff --check`.
O GitHub Actions Web Tests `50603227143`, no SHA
`04d0b601c1c12267329f42aa40e6978f3f9cce4a`, terminou `completed/success` em
6m43s, incluindo MCP, build, unitários, API e integração. Revisão independente,
consumidor externo e homologação operacional ainda são necessários para
promoção do gate M4.

A regressão local também cobre o mapeamento dos três switches para ferramentas
representativas: `send_email`, `create_forwarding_alias` e
`create_mailbox_draft`. Isso evita que um novo módulo seja desligado sem que a
allowlist correspondente falhe fechada.

### Evidência MCP atualizada — 2026-12-20

Na revisão deste bloco, a suíte do servidor MCP executou **4 arquivos / 22
testes**, com resultado PASS. O build `tsup` também terminou com exit code 0.
No boundary público web, os testes direcionados de capabilities, assinatura e
API executaram **3 arquivos / 13 testes**, com resultado PASS. Essa evidência
confirma o contrato local e o isolamento tenant-scoped coberto pelas fixtures;
não substitui consumidor externo, homologação pública, métricas operacionais,
kill switch independente verificado e revisão independente. M4 e o release do
produto permanecem `PARTIAL`/`NÃO PRONTO` até esses gates.

### Limites operacionais do boundary HTTP — 2026-12-19

O boundary HTTP do MCP aplica agora rate-limit por chave bearer com janela
configurável e padrão de 120 requisições por 60 segundos. A chave usada no
bucket é um hash SHA-256, a resposta de excesso é `429` com `Retry-After`, e o
mapa local é limitado a 10.000 chaves com limpeza de janelas expiradas. O
limite de payload permanece em 1 MiB e o timeout do upstream permanece em 10 s.

Evidência local: suíte MCP `4` arquivos / `17` testes, build `tsup`, typecheck
filtrado, Prettier e `git diff --check` aprovados. O rate-limit é por processo;
não é apresentado como proteção distribuída de produção. CI está pendente e M4
permanece `PARTIAL` até prova com consumidor externo, métricas de produção,
kill switch independente com shutdown verificado e revisão independente.

### Reconciliação da autoridade de rate-limit — estado atual

Existem duas camadas deliberadas e diferentes: o boundary MCP mantém um guard
local por processo, limitado a 10.000 chaves, para rejeitar abuso antes de
abrir uma sessão upstream; a autoridade tenant-scoped entre réplicas é o
rate-limit Redis aplicado pelo API público em `hono.ts`, inclusive para
requisições com `MCP_READ` e `MCP_WRITE`. O contador local não substitui nem
altera a quota Redis e não deve ser apresentado como proteção distribuída.

Essa distinção é importante para operação: a quota Redis é a evidência de
isolamento entre réplicas; o guard local é apenas defesa de perímetro. Falha do
Redis no API público continua fail-closed com `503`; não há fallback local que
libere a requisição.

### Descoberta de capacidades para agentes — 2026-12-19

O servidor MCP agora oferece `get_capabilities` como consulta somente leitura.
Ele declara, em formato estruturado, os módulos Send, Forward e Mailbox, as
tools de leitura e escrita disponíveis e as regras de segurança operacionais.
Isso permite que um agente descubra como configurar o tenant sem inferir
permissões a partir de nomes de rota.

A resposta não consulta nem retorna segredos, credenciais ou conteúdo de
mensagens. Toda escrita continua exigindo chave `MCP_WRITE`, confirmação
explícita, chave de idempotência e autorização tenant-scoped no servidor.

Evidência local: `apps/mcp-server/src/server.ts`,
`apps/mcp-server/src/mcp.integration.test.ts`, 2 arquivos / 7 testes MCP
aprovados, build `tsup` aprovado e `git diff --check` aprovado. O lint raiz
não executou tarefa para o pacote MCP (`NOT_RUN`); não é apresentado como
aprovação de lint.

### DSN autenticado e anti-backscatter — 2026-12-19

O reconciliador Postfix agora aciona `dsn-service.ts` somente quando uma linha
terminal efetivamente muda um `DeliveryRecipient` para `BOUNCED`. O serviço
exige que a mensagem original tenha `Email.apiId` não nulo, valida o remetente
como uma única mailbox e envia um `multipart/report` com `MAIL FROM:<>`,
`Auto-Submitted: auto-generated`, `Reporting-MTA`, `Final-Recipient`,
`Action: failed` e `Status: 5.0.0`.

Mensagens não autenticadas, auto-geradas, de lista/bulk, com remetente inválido
ou fora do tenant são suprimidas. Tanto emissão quanto supressão são
persistidas em `DsnEmission`, com claim `PENDING`, chave única por
`DeliveryRecipient` e recuperação de claim expirado; replay de logs não gera
DSNs duplicados e o corpo original não é consultado.

Evidência: 11 testes unitários locais, ESLint, typecheck e diff check; o CI Web
Tests `50500053580` no SHA `ddbd40e3` concluiu `completed/success`, incluindo
migration, produção, unit, tRPC, API e integração. A integração local dedicada
foi adicionada, mas não executada por conflito de portas da infraestrutura
descartável nesta estação; o CI executou a suíte de integração. C12 continua
`PARTIAL` porque a prova ainda não cobre homologação externa/produção nem todos
os requisitos de VERP/SRS e entregabilidade.

### Seleção explícita de tenant no dashboard — 2026-12-19

O contexto web não escolhe mais arbitrariamente o primeiro tenant de um usuário
multi-tenant. `teamProcedure` exige uma seleção assinada quando há mais de uma
associação, valida a associação no servidor e rejeita a ausência de seleção com
`TEAM_SELECTION_REQUIRED`. A rota autenticada `/api/team/active` define ou
remove o cookie HttpOnly; o `TeamPicker` orienta a escolha sem expor dados de
outros tenants.

Evidência: suíte de API local com 57 testes aprovados e 12 skips existentes,
testes direcionados de seleção/cookie 8/8, e CI Web Tests
`50496712252` no SHA `1688379f`, `completed/success`, com todos os gates de
typecheck, lint, segurança, build, MCP, unit, tRPC, API e integração aprovados.
Esta correção fortalece o isolamento do dashboard, mas não altera o percentual
oficial nem promove C12: DSN/backscatter autenticado e homologação externa /
produção continuam pendentes.

### Alertas persistentes das roles operacionais — 2026-12-19

O worker `mail-role-monitoring-job.ts` verifica periodicamente as caixas
`postmaster@`, `abuse@` e `tlsrpt@` de cada domínio e persiste alertas
`TeamAction.ALERT` no tenant correto quando uma caixa está ausente ou
desativada. A janela de deduplicação é de 24 horas e o alerta contém apenas
metadados operacionais sanitizados. O serviço e seus 2 testes unitários passam
localmente; o CI `50493616532` concluiu `success` no SHA `cb57911b`.

Isso fecha a persistência básica dos alertas, mas não comprova ainda limiar de
atraso de recebimento, entrega de notificação externa, operação Oracle ou
homologação de produção. C12 permanece `PARTIAL`.

### Monitoramento das roles operacionais — 2026-12-19

Além dos relatórios persistidos, o painel consulta as caixas
`postmaster@`, `abuse@` e `tlsrpt@` por domínio do tenant autenticado. A
resposta informa existência, habilitação e último recebimento; não retorna
caixas de outra equipe nem aceita um `teamId` fornecido pelo cliente. A
consulta e os estados de loading/erro/vazio estão cobertos localmente; alertas
persistentes e homologação externa continuam pendentes, portanto C12 fica
`PARTIAL`.

### Consulta tenant-scoped e painel de reputação — 2026-12-19

O dashboard agora consulta `MailAuthReport` somente por `teamProcedure`, sem
receber `teamId` do cliente. A operação limita a consulta a 100 registros,
permite filtros de domínio/tipo/período e retorna apenas os campos já
sanitizados. A rota `/mail-auth-reports` apresenta loading, vazio, erro com
retry e dados tabulares. A inspeção visual autenticada permanece pendente;
C12 continua `PARTIAL` por DSN/backscatter, monitoramento operacional e
homologação externa.

### Persistência de relatórios de autenticação — 2026-12-19

O caminho de Send agora possui um serviço reutilizável para ingerir DMARC
Aggregate e TLS-RPT depois que a caixa/role autenticada entregar o documento.
O serviço exige `teamId` + `domainId` autorizados, rejeita DMARC cujo domínio
publicado não corresponde ao domínio tenant-scoped e usa upsert por tipo e
`reportId` para reentregas. XML/JSON bruto, IPs de origem e credenciais não
ficam persistidos; somente totais e resumo sanitizado vão para
`MailAuthReport`. Esta fatia ainda não conecta automaticamente a caixa
`postmaster@`/`tlsrpt@` nem expõe dashboard, portanto C12 permanece `PARTIAL`.

### Ingestão MIME pelas caixas de role — 2026-12-19

O endpoint interno de entrega ao Mailbox agora identifica anexos DMARC XML/
gzip em `postmaster@` e TLS-RPT JSON/gzip em `tlsrpt@`, sempre depois de
validar que a caixa pertence ao tenant e que o domínio existe nessa equipe.
O import para o store continua idempotente; a ingestão usa o mesmo `reportId`
deduplicado e não grava o RFC822 bruto. A fixture Postfix inclui a role
`tlsrpt@example.test`. Dashboard, monitoramento operacional e homologação
externa continuam pendentes, então a fatia permanece `PARTIAL`.

> **Reconciliação de estado — 2026-12-19:** este plano substitui o trecho
> histórico que dizia que o MCP era somente leitura. O MCP operacional já tem
> fatias verificadas de Send, Forward e Mailbox; o status continua por fatia e
> não é promovido automaticamente a `RELEASE_READY`.

> **Regra de precedência documental:** `ADR-005-mcp-readonly.md` é apenas o
> registro histórico da v1. Para implementação, revisão e aceite, prevalecem
> `ADR-007-mcp-operational-control-plane.md` e este plano. `MCP_READ` continua
> disponível como credencial de leitura; o produto não é read-only como um
> todo. `MCP_WRITE` é uma allowlist nomeada e não concede acesso genérico.

## Estado consolidado deste SHA

**SHA:** `ddbd40e3f30c4911a01c9e5910db2a0921570ccb`
**Branch:** `dz23/main`
**CI:** GitHub Actions Web Tests `50500053580` — `completed/success`

O CI verde deste SHA verificou typecheck, lint, manifesto de evidências,
governança, segurança/supply-chain, build de produção, testes MCP, unitários,
tRPC, API e integração. Isso fecha o gate de integração contínua do MCP; não
é homologação de DNS/MX público, S3/R2, Stalwart ou Oracle.

### Revalidação local do boundary MCP — 2026-12-21

Na revalidação deste bloco, a suíte `@dz23/mcp-server` executou **4 arquivos / 31
testes**, todos `PASS`. O build `tsup` terminou com `exit 0` e o typecheck do
pacote terminou com `exit 0`. O verificador `verify-mcp-boundary.mjs` encontrou
`0` violações para Prisma, Redis/Valkey, filesystem, execução de processos,
clientes SMTP/IMAP e infraestrutura de e-mail. A política de supply chain
também terminou `PASS`, com imagens runtime pinadas.

Esta revalidação confirma o contrato tenant-scoped, permissões MCP_READ /
MCP_WRITE, confirmação, idempotência, sanitização de segredos e isolamento
coberto pela suíte local. Continua sem substituir consumidor externo,
revisão independente, métricas operacionais ou homologação de produção; o
MCP permanece `IMPLEMENTED/PARTIAL` e não altera o percentual oficial da
matriz principal.

### Segurança de escopo de webhooks — 2026-12-19

O serviço de webhooks agora recebe o `domainId` efetivo da chave de API e
rejeita qualquer leitura ou mutação fora do domínio autorizado. Chaves
restritas também não podem criar webhook global ou multi-domínio. A regressão
unitária cobre criação no domínio próprio, criação global proibida e atualização
de outro domínio proibida. A verificação local passou typecheck, Prettier,
`git diff --check` e 26 testes do serviço; o workflow `50464779051` confirmou
typecheck, lint, build, testes MCP, unitários, API e integração no mesmo SHA.

Isso fecha somente a correção de autorização de webhook. Auditoria de headers
MCP em rotas não-MCP, mensagens de erro genéricas e entrega/rotação real de
webhook continuam em revisão; não promove o produto a `RELEASE_READY`.

### Eventos SMTP próprio e `email.sent` — 2026-12-19

O caminho SMTP próprio agora grava um `EmailEvent` `SENT` com transporte e
identificador de transporte e emite `email.sent` com `domainId` para manter o
filtro de domínio dos webhooks. A emissão é carregada de forma lazy e falhas
do dispatcher são registradas sem reclassificar uma entrega SMTP já aceita.

`EVIDENCE`: commits `bee5efaa`, `352269c6`, `21374b6d` e `8e8c22e5`;
worker local `39 testes`, API local `14 arquivos/119 testes`,
typecheck/lint/diff-check PASS; GitHub Actions Web Tests `50476652901`
e `50477625193` completed/success, incluindo produção, unitários, tRPC, API e
integração. O caminho de reconciliação Postfix reutiliza o mesmo helper e só é
executado após a transição condicional do outbox, evitando duplicação em replay.

### Auditoria de metadados MCP — 2026-12-19

As rotas de auditoria de webhooks, templates, suppressions e API keys agora
ignoram `x-dz23-mcp-tool`, confirmação, decisão e correlação quando a chave
autenticada não é `MCP_WRITE`. Headers fornecidos por um cliente comum não
podem se apresentar como uma operação MCP. A autorização do gateway continua
sendo a fonte de verdade; esta correção protege também a integridade do
registro de auditoria.

`EVIDENCE`: commit `861a30c88e9171dd02f7232214a8616543f1e63b`; Prettier,
TypeScript, lint completo e `git diff --check` passaram localmente; GitHub
Actions Web Tests `50467615109` terminou `completed/success`, incluindo
typecheck, lint, manifesto, segurança/supply-chain, MCP, build, unitários,
tRPC, API e integração. SEC-03 e a cobertura dos demais handlers de auditoria
continuam na revisão; o produto não é promovido a `RELEASE_READY`.

### Estado por camada

| Camada                                              | Estado atual                              | Evidência                                      | O que ainda impede promoção                                 |
| --------------------------------------------------- | ----------------------------------------- | ---------------------------------------------- | ----------------------------------------------------------- |
| Transporte, HMAC, nonce, confirmação e idempotência | VERIFICADO                                | testes MCP, integração real e CI `50440125339` | revisão independente de segurança                           |
| Tenant scope e deny-by-default                      | VERIFICADO para as ferramentas publicadas | integração com tenants A/B e testes negativos  | cobertura de qualquer nova ferramenta                       |
| Send, templates, domínios, suppressions e webhooks  | IMPLEMENTADO / LOCAL_VERIFIED; CI verde   | API/MCP + workflow atual                       | entrega/rotação real de webhook e DNS externo               |
| Forward, aliases, MX e rollback                     | PARCIAL                                   | API/MCP e integração descartável               | DNS/MX externo, reconciliação e rollback homologado         |
| Mailbox, filtros, anexos, rascunhos e respostas     | PARCIAL                                   | API/MCP e CI verde                             | storage real e Stalwart real                                |
| Kill switches, payload e timeout                    | LOCAL_VERIFIED                            | testes de boundary e CI verde                  | medição de quota, consumidor externo e revisão independente |
| Release do produto MCP                              | NÃO PRONTO                                | gates anteriores parciais                      | M4 e M5 completos, revisão independente e aceite            |

Regra de status: CI verde comprova o SHA e os testes que o workflow executou;
não converte dependência externa em `PASS` e não altera automaticamente a
matriz oficial do projeto.

### Rate-limit MCP — evidência fechada no SHA atual

O boundary público reutiliza o rate-limit Redis tenant-scoped da API para
chaves `MCP_READ` e `MCP_WRITE`; não há um contador em memória separado que
divergiria entre réplicas. O teste unitário verifica limite, cabeçalhos e
resposta `429`; o teste de integração verifica duas chamadas `MCP_READ` com o
mesmo tenant contra Postgres/Redis descartáveis.

EVIDENCE: `hono.api.test.ts` — 12/12 testes PASS localmente; workflow
`50443255849` no SHA `f1a8e0265c64a497a29a372871fbe9d37e84fd5c` — `success`,
incluindo API e integração. Quota de produto, consumidor MCP externo e revisão
independente continuam pendentes.

### MCP — consumidor externo verifica catálogo anunciado — 2026-12-23

`IMPLEMENTATION/EVIDENCE`: o consumidor nativo agora achata os nomes de
ferramentas retornados por `get_capabilities` e exige que todos estejam
presentes no `tools/list` da mesma sessão autenticada. A verificação é feita
para `MCP_READ` e `MCP_WRITE`; ela detecta divergência entre descoberta e
execução sem realizar mutações.

`STATUS`: contrato de descoberta e exposição do catálogo verificado localmente
em `5` arquivos / `35` testes MCP, exit `0`. A evidência continua limitada a
fixture local/CI: não promove homologação de produção, carga, Oracle/MX,
chave real ou revisão independente.

O teste de isolamento confirma que `DZ23_MODULE_SEND_ENABLED=false` retorna
`503` somente para uma chave MCP e deixa a mesma rota disponível para uma chave
API `FULL`. Assim, o kill switch do plano de controle não interrompe o caminho
normal de Send; o mesmo padrão deve ser homologado para Forward e Mailbox.

### Cliente MCP — protocolo Streamable HTTP verificado

`apps/mcp-server/src/mcp.integration.test.ts` usa o cliente oficial do SDK
(`Client` + `StreamableHTTPClientTransport`) contra o servidor HTTP MCP real e
exercita `initialize`, `tools/list` e `tools/call`, incluindo leituras,
mutações, erros de autorização, replay e isolamento entre tenants. Portanto,
o protocolo MCP real está verificado no CI; permanece pendente somente a
compatibilidade/homologação com um consumidor externo específico e a operação
em ambiente real.

## Objetivo e limites

O MCP é um plano de controle sobre a API pública DZ23. Ele nunca acessa banco,
Redis, Stalwart, Postfix ou containers diretamente. A identidade do tenant vem
da chave Bearer e é recalculada no servidor; `tenantId` recebido pelo modelo não
é autoridade. Os módulos de e-mail continuam operando sem o processo MCP.

Cada mutação entra somente com ferramenta nomeada, confirmação, idempotência,
auditoria, teste negativo de isolamento e integração real. `MCP_WRITE` não é
uma chave genérica para todas as rotas POST/PUT/PATCH/DELETE.

## Matriz de capacidades (deny-by-default)

Esta matriz é a allowlist executável do plano. A existência de uma rota pública
não a torna disponível ao MCP. Cada ferramenta publicada deve apontar para uma
linha desta tabela, declarar `readOnlyHint`/`destructiveHint` e ter teste de
autorização negativa. O status abaixo descreve evidência existente; não é uma
declaração de prontidão comercial.

| Módulo                      | Operação MCP                                   | Método/rota pública                                          | Permissão                 | Confirmação                          | Estado                                                             |
| --------------------------- | ---------------------------------------------- | ------------------------------------------------------------ | ------------------------- | ------------------------------------ | ------------------------------------------------------------------ |
| Todos                       | leitura tenant-scoped                          | GET enumerado em `isMcpReadPath`                             | `MCP_READ` ou `MCP_WRITE` | não                                  | VERIFICADO para ferramentas existentes                             |
| Send                        | `send_email`                                   | `POST /api/v1/emails`                                        | `MCP_WRITE`               | sim                                  | VERIFICADO local + integração real                                 |
| Send                        | `create_domain`                                | `POST /api/v1/domains`                                       | `MCP_WRITE`               | sim                                  | VERIFICADO local + integração real                                 |
| Send                        | listar templates                               | `GET /api/v1/templates`                                      | `MCP_READ` ou `MCP_WRITE` | não                                  | VERIFICADO local + CI `50440125339`                                |
| Send                        | criar, atualizar e excluir templates           | `POST/PATCH/DELETE /api/v1/templates...`                     | `MCP_WRITE`               | sim; exclusão é destrutiva           | VERIFICADO local + CI `50440125339`                                |
| Forward                     | listar destinos tenant-scoped                  | `GET /api/v1/forwarding/destinations`                        | `MCP_READ` ou `MCP_WRITE` | não                                  | VERIFICADO local + integração real                                 |
| Forward                     | criar destino                                  | `POST /api/v1/forwarding/destinations`                       | `MCP_WRITE`               | sim                                  | VERIFICADO local + integração real                                 |
| Forward                     | listar aliases tenant-scoped                   | `GET /api/v1/forwarding/aliases`                             | `MCP_READ` ou `MCP_WRITE` | não                                  | VERIFICADO local + integração real                                 |
| Forward                     | criar alias                                    | `POST /api/v1/forwarding/aliases`                            | `MCP_WRITE`               | sim                                  | VERIFICADO local + integração real                                 |
| Forward                     | revogar destino                                | `DELETE /api/v1/forwarding/destinations/{id}`                | `MCP_WRITE`               | sim                                  | VERIFICADO local + integração real                                 |
| Forward                     | listar planos MX tenant-scoped                 | `GET /api/v1/forwarding/mx-cutover-plans`                    | `MCP_READ` ou `MCP_WRITE` | não                                  | VERIFICADO local                                                   |
| Forward                     | inspecionar plano MX e DNS                     | `GET /api/v1/forwarding/mx-cutover-plans/{id}`               | `MCP_READ` ou `MCP_WRITE` | não                                  | VERIFICADO local                                                   |
| Forward                     | criar plano MX                                 | `POST /api/v1/forwarding/mx-cutover-plans`                   | `MCP_WRITE`               | sim                                  | VERIFICADO local                                                   |
| Forward                     | verificar DNS do plano                         | `POST .../{id}/verify`                                       | `MCP_WRITE`               | sim                                  | VERIFICADO local; DNS externo pendente                             |
| Forward                     | iniciar paralelo                               | `POST .../{id}/parallel`                                     | `MCP_WRITE`               | sim                                  | VERIFICADO local                                                   |
| Forward                     | ativar após DNS candidato                      | `POST .../{id}/activate`                                     | `MCP_WRITE`               | sim                                  | VERIFICADO local; MX externo pendente                              |
| Forward                     | rollback do plano                              | `POST .../{id}/rollback`                                     | `MCP_WRITE`               | sim                                  | VERIFICADO local; rollback externo pendente                        |
| Mailbox                     | listar caixas, labels e mensagens              | `GET /api/v1/mailboxes/...`                                  | `MCP_READ` ou `MCP_WRITE` | não                                  | VERIFICADO local + integração real                                 |
| Mailbox                     | criar label                                    | `POST /api/v1/mailboxes/{id}/labels`                         | `MCP_WRITE`               | sim                                  | VERIFICADO local + integração real                                 |
| Mailbox                     | criar, atualizar e excluir rascunho            | `POST/PATCH/DELETE /api/v1/mailboxes/{id}/drafts...`         | `MCP_WRITE`               | sim; exclusão é destrutiva           | VERIFICADO local + integração real                                 |
| Mailbox                     | enviar rascunho                                | `POST /api/v1/mailboxes/{id}/drafts/{messageId}/send`        | `MCP_WRITE`               | sim; efeito de envio                 | VERIFICADO local + integração CI real                              |
| Mailbox                     | responder mensagem                             | `POST /api/v1/mailboxes/{id}/messages/{messageId}/reply`     | `MCP_WRITE`               | sim; efeito de envio                 | VERIFICADO local + integração CI real                              |
| Mailbox                     | responder a todos                              | `POST /api/v1/mailboxes/{id}/messages/{messageId}/reply-all` | `MCP_WRITE`               | sim; efeito de envio                 | VERIFICADO local + integração CI real                              |
| Mailbox                     | encaminhar mensagem                            | `POST /api/v1/mailboxes/{id}/messages/{messageId}/forward`   | `MCP_WRITE`               | sim; efeito de envio                 | VERIFICADO local + integração CI real                              |
| Mailbox                     | provisionar caixas, filtros, rascunhos e envio | rotas próprias nomeadas                                      | `MCP_WRITE`               | sim para credencial/envio            | VERIFICADO local + integração CI real; store real externo pendente |
| Send/credenciais/API keys   | listar metadados tenant-scoped                 | `GET /api/v1/api-keys`                                       | `MCP_READ` ou `MCP_WRITE` | não                                  | VERIFICADO local + CI `50440125339`; token/hash nunca retornados   |
| Send/credenciais/API keys   | criar chave `MCP_READ`/`MCP_WRITE`             | `POST /api/v1/api-keys`                                      | `MCP_WRITE`               | sim; segredo retornado uma única vez | VERIFICADO local + CI `50440125339`                                |
| Send/credenciais/API keys   | revogar chave                                  | `DELETE /api/v1/api-keys/{id}`                               | `MCP_WRITE`               | sim; destrutivo                      | VERIFICADO local + CI `50440125339`                                |
| Billing/SMTP/master secrets | qualquer mutação                               | nenhuma rota liberada nesta fase                             | N/A                       | contrato específico                  | BLOQUEADO; ADR-008                                                 |

Implementação da barreira: `apps/web/src/server/public-api/mcp-capabilities.ts`.
Uma rota mutante nova deve ser adicionada explicitamente à tabela e receber uma
ferramenta MCP correspondente antes de aceitar `MCP_WRITE`.

### MCP Send — credenciais/API keys — 2026-12-19

O MCP agora lista metadados de chaves tenant-scoped e permite criar/revogar
somente `MCP_READ` e `MCP_WRITE`. A criação exige confirmação, idempotency key,
HMAC, nonce anti-replay e auditoria sanitizada. O token é devolvido somente na
resposta da criação; não é persistido no replay durável, não aparece em
listagens/auditoria e uma repetição da mesma chave retorna `NOT_UNIQUE`.

A própria rota rejeita chaves não-MCP, além da allowlist do middleware. FULL,
SENDING, SMTP, master secrets e billing permanecem bloqueados. O contrato
detalhado está em `ADR-008-mcp-credential-boundary.md`.

O contexto mutante também exige assinatura HMAC interna com timestamp, nonce,
hash do corpo, ferramenta, confirmação, correlação e idempotency key. O nonce é
reservado em Redis com `NX` para rejeitar replay; ausência do segredo, assinatura
inválida ou Redis indisponível falha fechado. Leituras não carregam esse contexto
mutante e continuam limitadas às rotas enumeradas.

### Correção de contrato — cabeçalho de idempotência único (V8.1)

`requestDz23ApiJson` é a única camada autorizada a materializar o cabeçalho
`Idempotency-Key` a partir da opção `idempotencyKey`. As ferramentas MCP não
devem repetir esse cabeçalho em `headers`; a duplicação fazia o runtime HTTP
concatenar os valores e invalidava a assinatura HMAC no gateway. Toda mutação
deve passar simultaneamente `idempotencyKey`, `x-dz23-mcp-tool`,
`x-dz23-mcp-confirmed` e `x-dz23-correlation-id` para o cliente assinar o mesmo
valor que a API valida. Essa regra é coberta pela integração real de API keys,
com Postgres/Redis descartáveis, replay e isolamento tenant-scoped.

## Contrato obrigatório de ferramenta mutante

1. Input validado por schema, com limites de tamanho e sem autoridade de tenant.
2. `confirm: true` para envio, DNS/MX, destruição, revogação, credencial e billing.
3. `idempotencyKey` obrigatório, namespace por operação e tenant, com replay do
   mesmo resultado e sem duplicação.
4. Auditoria sanitizada com tenant, ator `mcp`, ferramenta, recurso, decisão,
   confirmação, resultado, correlation ID e identificador não secreto quando aplicável.
5. Autorização server-side antes de qualquer efeito; decisão de segurança falha
   fechado se o auxiliar necessário estiver indisponível.
6. Testes positivo, tenant cruzado, chave read-only, confirmação ausente, bypass
   direto da API e replay.
7. Desligar MCP não interrompe API, SMTP, Forward ou Mailbox.

## Contrato de leitura

- A identidade do tenant, organização, papel, módulos e limites vem da chave
  autenticada; `tenantId`, `organizationId` e equivalentes no JSON são rejeitados
  ou ignorados, nunca usados como autoridade.
- Toda leitura tem paginação e limite de tamanho. Conteúdo de mensagem, logs e
  instruções DNS são dados não confiáveis e passam por redaction; nunca podem
  instruir automaticamente uma segunda chamada de ferramenta.
- `MCP_READ` não pode alcançar POST, PUT, PATCH ou DELETE, mesmo quando a rota
  pública aceitar a mesma chave por outro caminho. O gateway mantém a allowlist
  de paths e métodos e falha fechado em caso de dúvida.
- Diagnóstico não retorna segredo, token de verificação, hash de credencial,
  corpo integral de webhook ou credencial do store. Exportações e anexos usam
  limites, expiração e autorização do recurso.

## Fatias e gates

| Fatia | Conteúdo                                        | Aceite mínimo                                                                       | Estado                                                                                                                                                         |
| ----- | ----------------------------------------------- | ----------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M0    | transporte, auth, leitura e limites             | dois tenants, chave revogada/read-only, build/typecheck                             | VERIFICADO parcialmente                                                                                                                                        |
| M1    | matriz central + `create_domain` + `send_email` | deny-by-default, confirmação, idempotência, audit e Postgres/Redis real descartável | VERIFICADO local                                                                                                                                               |
| M2    | Forward                                         | aliases/destinos/MX/reconciliação, DNS explícito e rollback                         | PARCIAL: API/MCP MX local verificado; DNS externo, reconciliação e homologação pendentes                                                                       |
| M3    | Mailbox                                         | caixas/labels/filtros/rascunhos/configuração sem segredo exposto                    | PARCIAL: leitura, labels, rascunhos, envio, resposta, encaminhamento, filtros e provisionamento via MCP verificados; storage real e store real ainda pendentes |
| M4    | hardening operacional                           | rate/quotas, limites completos, timeouts, kill switch e revisão independente        | PENDENTE                                                                                                                                                       |
| M5    | homologação                                     | CI verde, E2E, Oracle autorizada, rollback e aceite do dono                         | PENDENTE                                                                                                                                                       |

Uma fatia só avança para `RELEASE_READY` quando todos os seus gates passam no
mesmo SHA: isolamento tenant-scoped, autorização, idempotência, confirmação,
auditoria, limites/timeout e integração. Falha de CI, teste coletado como
`SKIPPED`, store real ausente ou dependência externa não verificada mantém a
fatia em `PARTIAL`/`NOT_TESTED`.

## Evidência atual

- `pnpm --filter web exec vitest run -c vitest.config.ts src/server/public-api/hono.api.test.ts src/server/public-api/mcp-signature.unit.test.ts`
  → 11/11 testes, incluindo deny-by-default de `MCP_WRITE` e assinatura HMAC.
- `pnpm --filter web typecheck` → exit 0.
- `pnpm --filter @dz23/mcp-server test` → 4 arquivos/12 testes; build e
  typecheck do servidor MCP → exit 0.
- A integração real `mcp.integration.test.ts` comprovou 1/1 contra
  Postgres/Redis descartáveis, incluindo `create_domain`, `send_email`,
  isolamento entre tenants e rejeição de replay/bypass do contexto MCP.
- A mesma integração agora comprova `create_forwarding_destination` e
  `create_forwarding_alias`, com replay sem duplicação, auditoria persistida,
  isolamento tenant-scoped e listagem por MCP; o fixture usa `FROM_EMAIL` vazio
  para não abrir SMTP externo, sem substituir Postgres/Redis por mock.
- A integração também comprova `revoke_forwarding_destination`: remoção
  tenant-scoped, replay do mesmo resultado e auditoria sanitizada; a rota
  recusa cross-tenant em vez de responder sucesso silencioso.
- A integração real de API keys comprovou `create_api_key`: token `us_`
  retornado somente na criação, replay rejeitado com `NOT_UNIQUE`, uma única
  linha persistida, listagem sem token e isolamento entre tenants. O ensaio
  usou somente chaves sintéticas da fixture para `DZ23_MCP_INTERNAL_SECRET` e
  `DZ23_DKIM_MASTER_KEY`; não é evidência de segredo de produção.
- CI verde remoto é requisito para publicar o próximo commit; evidência local
  não equivale a homologação Oracle ou produção.

## Estado verificado e próximo gate

### Revalidação de autorização por chamada

O servidor MCP não mantém cache processual de `MCP_READ`/`MCP_WRITE`. Cada
requisição consulta novamente `/api/v1/mcp/capabilities` com a chave Bearer e
reconstrói o catálogo a partir do estado atual do tenant. Isso evita que uma
revogação ou rebaixamento de permissão fique válido durante um TTL local.
O teste `server.unit.test.ts` cobre a transição `MCP_WRITE → MCP_READ` entre
duas consultas consecutivas. O custo adicional de uma consulta é intencional:
revogação imediata prevalece sobre a otimização de latência.

O servidor não é mais somente leitura. Há evidência de integração e CI para
`create_domain`, `send_email`, `verify_domain` e `delete_domain` no Send;
destinos, aliases e revogação no Forward; e caixas, labels, filtros, rascunhos,
anexos, envio, resposta, resposta a todos, encaminhamento e provisionamento no
Mailbox. Essas ferramentas usam a API pública, capability nomeada, tenant
derivado da credencial, confirmação quando aplicável, idempotência,
assinatura HMAC/replay guard e auditoria.

M2/M3 continuam `PARTIAL`: DNS/MX externo, storage/store real e homologação
Oracle ainda não foram comprovados. M4/M5 continuam pendentes. O hardening de
payload, timeout e kill switch já está implementado e coberto localmente; o
rate-limit tenant-scoped agora também tem evidência de integração, e o
isolamento do kill switch Send foi verificado. O que falta no M4 é medir quota,
exercitar Forward/Mailbox com tráfego real e obter revisão independente. O CI
`50443255849` do SHA atual está verde,
mas não substitui esses gates MCP.

O gateway MCP agora aplica `MAX_MCP_BODY_BYTES = 1 MiB`, aceita o kill switch
`DZ23_MCP_ENABLED=false` com resposta 503 fail-closed, aplica os switches
`DZ23_MODULE_SEND_ENABLED`, `DZ23_MODULE_FORWARD_ENABLED` e
`DZ23_MODULE_MAILBOX_ENABLED` no boundary da API para chamadas `MCP_READ` e
`MCP_WRITE`, e envia cada chamada à API pública com
`AbortSignal.timeout(10s)`. Os controles têm testes unitários; isso é evidência
local de hardening, não homologação externa.

### Kill switch por módulo — contrato verificado

`getMcpModuleForPath` classifica domínios/e-mails/analytics como Send,
forwarding como Forward e mailboxes como Mailbox. Antes da capability matrix e
do handler, o middleware rejeita com `503 SERVICE_UNAVAILABLE` qualquer chamada
MCP para um módulo explicitamente desativado. Rotas fora desses três módulos
não são classificadas por esse controle; elas continuam submetidas ao
deny-by-default da capability matrix.

### MCP Send — templates — 2026-12-19

- A API pública agora expõe listagem paginada e criação, atualização e exclusão
  tenant-scoped de templates. As mutações usam idempotência, capability
  nomeada, confirmação e auditoria.
- O MCP expõe `list_templates`, `create_template`, `update_template` e
  `delete_template`. Exclusão é marcada como destrutiva; HTML/conteúdo tem
  limite de 2 MiB e não é interpretado pelo MCP.
- A integração Postgres/Redis descartável, o isolamento negativo e o CI do SHA
  atual já passaram. A fatia continua sem `RELEASE_READY` até a revisão de
  conteúdo não confiável e a homologação externa aplicável. API keys,
  webhooks e supressões já estão expostos por ferramentas nomeadas, mas cada
  superfície conserva seus próprios limites de evidência.

### M4 — consumidor externo independente — 2026-12-23

O pacote agora inclui `scripts/mcp-external-consumer.mjs`, um consumidor
independente em processo separado que usa somente `fetch` nativo e JSON-RPC
Streamable HTTP; ele não importa o servidor DZ23 nem o SDK MCP. O comando é:

```text
DZ23_MCP_URL=http://127.0.0.1:8787 DZ23_MCP_API_KEY=<chave-efêmera> \
  pnpm --filter @dz23/mcp-server probe:external
```

O consumidor executa `initialize`, `notifications/initialized`, `tools/list`,
`get_capabilities` e `list_domains`. A saída é sanitizada e contém somente
status HTTP, contagem de ferramentas/domínios, escopo/permissão e latências e
bytes por operação; não imprime token, domínio, corpo de e-mail ou segredo.
O teste de integração inicia esse processo separado contra uma fixture MCP
real e verifica `authenticated-tenant`, `MCP_READ`, quatro respostas HTTP 200,
isolamento da contagem e métricas numéricas. A mesma suíte mantém os testes de
kill switch global, kill switch por módulo, limite de 1 MiB, timeout de leitura,
rate-limit e isolamento A/B.

EVIDENCE: `pnpm --filter @dz23/mcp-server test` -> 5 arquivos/33 testes
aprovados; `pnpm --filter @dz23/mcp-server build` -> `tsup` concluído; `node
--check apps/mcp-server/scripts/mcp-external-consumer.mjs` -> exit 0. Esta
prova fecha o consumidor externo de protocolo em fixture, mas não homologa
DNS/MX, Stalwart/storage real, Oracle ou produção.

M4 fica `LOCAL_VERIFIED/PARTIAL`: falta executar o consumidor contra uma
instância DZ23 implantada em ambiente externo autorizado e anexar revisão
independente antes de qualquer promoção de matriz.

## Próximas fatias, em ordem de execução

1. **M4 — hardening mensurável:** executar um consumidor MCP externo além do
   cliente oficial já usado na integração; medir payload, timeout, quota e
   rate-limit; testar kill switch global e por módulo com
   tráfego de Send/Forward/Mailbox; confirmar que o desligamento do MCP não
   interrompe os módulos de e-mail.
2. **M2 — Forward externo:** validar DNS/MX candidato, reconciliação,
   ativação e rollback em ambiente autorizado, preservando evidência de cada
   transição e falha.
3. **M3 — Mailbox externo:** executar storage S3/R2 e store Stalwart reais,
   incluindo anexos, provisionamento, filtros e operações de mensagem, sem
   expor credenciais.
4. **M5 — homologação e release:** E2E desktop/tablet/mobile, revisão
   independente de segurança/autorização, Oracle autorizada, rollback e
   aceite do proprietário.

Nenhuma dessas fatias será promovida por inferência. Cada uma precisa de
evidência no mesmo SHA, CI verde e atualização da matriz oficial. As fatias de
rascunhos, envio, resposta, encaminhamento, filtros, anexos e provisionamento
já têm contrato API/MCP e CI verde, mas continuam `PARTIAL` até a evidência
externa exigida.

## MCP Mailbox — anexos de rascunho — 2026-12-18

- O fluxo é dividido em duas etapas: `create_mailbox_attachment_upload` gera
  URL assinada e chave de storage tenant-scoped; depois do upload,
  `add_mailbox_attachment` valida chave, tamanho, MIME, ZIP/GZIP e registra o
  objeto no rascunho.
- O registro exige confirmação, idempotency key, HMAC, correlação e auditoria.
  O MCP não transporta o binário no JSON e o limite de 25 MiB é aplicado no
  servidor; a URL assinada expira em 3600 segundos.
- Evidência local: API 7/7, MCP 4 arquivos/12 testes, typecheck Web/MCP,
  lint direcionado, build MCP e `git diff --check` passaram.
- Evidência remota: commit `59cc7a3`, run `50378779183` terminou success após
  rerun; typecheck, lint, manifesto, governança, supply-chain, ARM64, MCP,
  produção, migrations, unitários, tRPC, API e integração passaram.
- Limite explícito: ainda não há evidência de upload/registro contra storage
  S3/R2 real nem de provisionamento Mailbox/Stalwart no fluxo MCP.

## MCP Mailbox — provisionamento — 2026-12-18

- A API pública `POST /api/v1/mailboxes` e a ferramenta `create_mailbox`
  reutilizam a saga de provisionamento existente. O endereço é normalizado,
  a operação é tenant-scoped, idempotente e auditada, e a resposta nunca
  contém a credencial Stalwart.
- Quando Stalwart está configurado, a saga cria o account externo antes do
  registro autoritativo no Postgres e compensa o account se a persistência
  falhar. Duplicidade e store não configurado falham de forma explícita.
- A mutação MCP exige confirmação, idempotency key, HMAC e correlação. O
  procedimento administrativo tRPC continua disponível e compartilha o
  contrato de provisionamento sem duplicar a regra de negócio.
- Evidência local: API 8/8, saga + API 11/11, MCP 4 arquivos/12 testes,
  typecheck Web/MCP, lint direcionado, build MCP e `git diff --check` passaram.
- Evidência remota: commit `234defa`, GitHub Actions Web Tests run
  `50384629751` terminou success; todos os gates do workflow passaram.
- Limite explícito: a integração remota confirma o contrato e a infraestrutura
  descartável, mas ainda não é homologação com Stalwart/Oracle de produção.

## MCP Mailbox — filtros Sieve — 2026-12-18

- A API pública adiciona `GET/POST /api/v1/mailboxes/{mailboxId}/filters`.
  A leitura e a gravação resolvem a caixa pelo tenant autenticado e recusam
  caixa inexistente, cross-tenant ou não provisionada no store.
- O filtro aceito é deliberadamente limitado a `subject`/`from`, operadores
  `contains`/`is` e ações `archive`/`trash`/`keep`. A compilação reutiliza o
  caminho Sieve existente e não permite include, redirect, vacation, notify ou
  comandos arbitrários.
- O MCP expõe `list_mailbox_filters` e `save_mailbox_filter`. A mutação exige
  confirmação, idempotency key, HMAC, correlação e auditoria sanitizada.
- Evidência local: API 6/6, MCP 4 arquivos/12 testes, typecheck Web/MCP,
  lint Web, build MCP e `git diff --check` passaram.
- Evidência remota: commit `89308d6`, GitHub Actions Web Tests run
  `50374301900` terminou success; o job passou typecheck, lint, manifesto,
  governança, supply-chain, ARM64, MCP, produção, migrations, unitários,
  tRPC, API e integração.
- Limite explícito: a suíte atual não promove integração real de filtro no
  Stalwart porque os fixtures públicos de MCP não possuem credencial/store
  provisionado. Isso permanece pendência, não é tratado como PASS.

## MCP Mailbox — resposta e encaminhamento — 2026-12-18

- A API pública adiciona `reply`, `reply-all` e `forward` tenant-scoped para
  mensagens existentes. Cada operação valida a caixa e a mensagem no servidor,
  usa chave de envio estável, `sendEmail`, append SENT no Stalwart quando
  configurado, promoção transacional para `SENT` e auditoria sanitizada.
- As ferramentas MCP nomeadas são `reply_mailbox_message`,
  `reply_all_mailbox_message` e `forward_mailbox_message`; todas exigem
  confirmação, idempotency key, assinatura HMAC, correlação e autorização
  `MCP_WRITE`. Forward preserva anexos persistidos e rejeita falhas de
  attachment fechado.
- A integração real comprovou as três operações, o envelope MCP, a pasta
  `SENT` e as três ações de auditoria no tenant correto. Uma falha intermediária
  foi corrigida no header de correlação do forward e o CI final passou.

EVIDENCE/CI: commit `372bed1`, GitHub Actions `50369823461`, todos os gates
completed/success: typecheck, lint, manifesto, governança, supply-chain, ARM64,
MCP, build de produção, migrations, unitários, tRPC, API e integração. Filtros,
provisionamento e anexos enviados diretamente via MCP continuam pendentes.

## MCP Forward — API e ferramentas básicas — 2026-12-18

- API pública tenant-scoped: listar/criar destinos, listar/criar aliases e
  revogar destino; respostas não expõem `teamId`, hash ou token de verificação.
- Ferramentas MCP: `list_forwarding_destinations`,
  `create_forwarding_destination`, `list_forwarding_aliases` e
  `create_forwarding_alias` e `revoke_forwarding_destination`. Criações e
  revogação exigem confirmação, idempotency key, assinatura HMAC do contexto e
  auditoria sanitizada; a revogação é marcada como destrutiva no contrato MCP.
- O caminho de criação usa o `alias-service` existente e preserva a separação
  entre o processo MCP e o runtime de entrega Forward.

EVIDENCE: suíte MCP 4 arquivos/12 testes; API Forward 4/4; typecheck web,
build/typecheck do MCP, lint direcionado e `git diff --check` passaram. A
integração real contra Postgres/Redis descartáveis passou 1/1, cobrindo
criação, revogação, replay, auditoria e isolamento entre dois tenants. O workflow remoto
`50329493448` passou no SHA `4f7327c` com typecheck, lint, segurança,
produção, MCP, migrations, unitários, API e integração. MX público,
reconciliação, revogação via MCP, DNS, Oracle e homologação externa continuam
pendentes.

## MCP Mailbox — isolamento de provisionamento — 2026-12-18

- A integração Postgres/Redis agora cria uma caixa por `create_mailbox` via
  MCP, repete a mesma operação com a mesma idempotency key e confirma que
  somente uma linha é persistida no tenant A.
- O teste também lista as caixas do tenant B e confirma que o endereço criado
  no tenant A não é visível. A auditoria exige ator MCP, operação/tool,
  confirmação e o marcador booleano de provisionamento no store.
- No ambiente local, o teste foi coletado como `SKIPPED` porque o harness
  descartável de Postgres/Redis não estava ativo; isso não é tratado como
  PASS. A execução autoritativa no CI completou o cenário com integração real.

EVIDENCE: commit remoto `4b03a727d086baa125a20c767e8e3815843eb603` -> GitHub
Actions Web Tests run `50387991971` terminou `completed/success` em 7m. Todos
os gates do workflow passaram, incluindo typecheck, lint, manifesto, segurança,
SBOM/Trivy, ARM64, MCP, produção, migrations, unitários, tRPC, API e
integração. M3 continua PARTIAL: S3/R2 real e homologação Stalwart/Oracle
externa ainda não foram verificados. O percentual oficial da matriz permanece
10,83%.

## MCP Send — verificação e remoção de domínio — 2026-12-18

- O MCP agora expõe `verify_domain` para iniciar a verificação DNS do domínio
  autenticado e `delete_domain` para remoção explícita. A remoção é marcada
  como destrutiva no contrato MCP.
- As duas mutações são tenant-scoped e exigem confirmação, idempotency key,
  HMAC, correlação e capability nomeada no gateway público. O endpoint público
  grava auditoria sanitizada e recupera o resultado idempotente antes de repetir
  uma exclusão.
- A suíte de protocolo validou confirmação obrigatória, headers de ferramenta,
  payload, isolamento e replay. A suíte web validou a matriz de capability e
  o comportamento fail-closed de uma chave `MCP_READ`.

EVIDENCE: `pnpm --filter mcp-server exec vitest run src/mcp.integration.test.ts`
-> 1 arquivo/2 testes PASS; `pnpm --filter web exec vitest run
src/server/public-api/hono.api.test.ts` -> 1 arquivo/10 testes PASS;
typecheck Web/MCP, lint direcionado e `git diff --check` PASS. A integração
Postgres/Redis web foi coletada como SKIPPED localmente por ausência do harness;
no CI remoto o arquivo `mcp.integration.test.ts` passou dentro da suíte de
integração.

EVIDENCE/CI: commit remoto `c8f46455312b5f5646c70de74d395ef9cc83c1f3` ->
GitHub Actions Web Tests run `50393977662` terminou `completed/success` em 7m.
O workflow passou todos os gates, incluindo MCP, API e integração; a suíte de
integração reportou 35 arquivos PASS e 3 skips esperados.

### MCP Send — suppressions — 2026-12-19

`CURRENT STATE UPDATE: a API pública tenant-scoped adicionou GET/POST/DELETE
/api/v1/suppressions, reutilizando SuppressionService para preservar a política
de entregabilidade e a remoção best-effort no SES. O MCP adicionou
list_suppressions, create_suppression e delete_suppression; as mutações exigem
confirmação explícita, idempotency key, assinatura HMAC, correlação e auditoria
sanitizada. A listagem é somente leitura e não expõe teamId. Evidência local:
Web typecheck/lint, MCP 4 arquivos/14 testes, MCP typecheck/build e
git diff --check PASS. CI remoto, testes de rota da API com banco real e
integração SES ainda pendentes; portanto a fatia permanece IMPLEMENTED /
LOCAL_VERIFIED, não RELEASE_READY. EVIDENCE/CI: commit `30ecf244`e workflow`50429755546`terminaram`completed/success`; os gates de typecheck, lint,
manifesto, segurança/supply-chain, ARM64, MCP, produção, migrations, unitários,
tRPC, API e integração passaram. A anotação restante é somente a depreciação
do Node 20 nas actions.`

### MCP Send — webhooks — 2026-12-19

`CURRENT STATE UPDATE: a API pública tenant-scoped adicionou GET/POST/PATCH/
DELETE /api/v1/webhooks e POST /api/v1/webhooks/{id}/status. Listagem e leitura
removem o signing secret; criação retorna o segredo uma única vez e rotação
somente devolve o novo segredo na resposta da rotação. O MCP adicionou
list_webhooks, get_webhook, create_webhook, update_webhook, set_webhook_status e
delete_webhook. Mutações exigem confirmação explícita, idempotency key, HMAC,
correlação e auditoria; a exclusão é destrutiva e URLs continuam validadas pelo
Outbound URL Guard. Evidência local: Web typecheck/lint, MCP 4 arquivos/14
testes, MCP typecheck/build e git diff --check PASS. Teste de rota com banco
real, entrega real assinada, rotação/replay observado e CI deste SHA ainda
pendentes; portanto permanece IMPLEMENTED / LOCAL_VERIFIED. EVIDENCE/CI:
commit `a529dec9`e workflow`50432211501`terminaram`completed/success`;
typecheck, lint, manifesto, governança, segurança/supply-chain, ARM64, MCP,
produção, migrations, unitários, tRPC, API e integração passaram. A anotação
restante é somente a depreciação do Node 20 nas actions.`

### MCP — quota diária do produto no envio assíncrono — 2026-12-19

`IMPLEMENTATION/EVIDENCE`: o fluxo `send_email` do MCP usa o mesmo boundary
público e o mesmo worker de envio do produto. A aceitação HTTP/MCP é
assíncrona: a chamada retorna `emailId`, e a decisão final de quota ocorre no
worker antes do transporte. O teste integrado semeia uma unidade de uso
diário, chama `send_email` com uma chave `MCP_WRITE` tenant-scoped e confirma
`latestStatus=FAILED` junto de um `emailEvent` com
`EMAIL_DAILY_LIMIT_REACHED`. A asserção não transforma a rejeição posterior em
erro síncrono inexistente.

`EVIDENCE`: `apps/web/src/server/public-api/mcp.integration.test.ts`; GitHub
Actions Web Tests `50448017920`, SHA
`9790ddd45debe628a0016c756510e3a0cd82e8a2` — `completed/success`; typecheck,
lint, manifesto, governança, segurança/supply-chain, MCP, build, unitários,
tRPC, API e integração passaram.

`STATUS`: quota diária do produto aplicada ao `send_email` MCP
`VERIFICADA` no boundary assíncrono. Isso não prova quota de Forward/Mailbox,
limites de produção Oracle/MX, carga concorrente, consumidor externo
específico ou revisão independente; M4 permanece `PARTIAL`.

### MCP — quota diária no rascunho de Mailbox — 2026-12-19

`IMPLEMENTATION/EVIDENCE`: o fluxo `send_mailbox_draft` também compartilha o
boundary público e o worker de envio do produto. O teste integrado cria um
rascunho por MCP_WRITE, com tenant e domínio verificado, semeia a cota diária
já consumida e confirma a aceitação assíncrona por `emailId`; depois aguarda o
worker marcar o envio como `FAILED` e emitir `EMAIL_DAILY_LIMIT_REACHED`.
Assim, a cota é aplicada ao envio de Mailbox sem inventar uma rejeição HTTP
síncrona para um contrato assíncrono.

`EVIDENCE`: `apps/web/src/server/public-api/mcp.integration.test.ts`; GitHub
Actions Web Tests `50449864134`, SHA
`16a31cdc44d655750702026d320bd052c4d30c96` — `completed/success`; typecheck,
lint, manifesto, governança, segurança/supply-chain, ARM64, MCP, produção,
migrations, unitários, tRPC, API e integração passaram. A única anotação é a
depreciação futura do Node 20 nas actions.

`STATUS`: quota diária de Send e Mailbox `VERIFICADA` no boundary assíncrono.
Forward, limites de produção Oracle/MX, carga concorrente, consumidor MCP
externo específico e revisão independente continuam pendentes; M4 permanece
`PARTIAL`.

### MCP — quota diária no encaminhamento de Mailbox — 2026-12-19

`IMPLEMENTATION/EVIDENCE`: `forward_mailbox_message` compartilha o mesmo
serviço público e o mesmo worker de envio. O teste integrado cria uma mensagem
de entrada, encaminha por uma chave tenant-scoped `MCP_WRITE` com a cota diária
já consumida, confirma aceitação assíncrona e aguarda o worker emitir
`EMAIL_DAILY_LIMIT_REACHED` no estado terminal `FAILED`.

`EVIDENCE`: `apps/web/src/server/public-api/mcp.integration.test.ts`; GitHub
Actions Web Tests `50451485729`, SHA
`c657da7892a42bfd00c584aec8d6ee67de3cff5c` — `completed/success`; typecheck,
lint, manifesto, governança, segurança/supply-chain, ARM64, MCP, produção,
migrations, unitários, tRPC, API e integração passaram. A única anotação é a
depreciação futura do Node 20 nas actions.

`STATUS`: quota diária de Send, Mailbox draft e Forward `VERIFICADA` no
boundary MCP assíncrono. Forward/Mailbox ainda não provam carga concorrente,
limites de produção Oracle/MX, consumidor MCP externo específico ou revisão
independente; M4 permanece `PARTIAL`.

### MCP — quota diária concorrente no boundary MCP — 2026-12-19

`IMPLEMENTATION/EVIDENCE`: o teste integrado dispara duas chamadas
`send_email` simultâneas pelo HTTP MCP real, usando a mesma chave tenant-scoped
`MCP_WRITE` e uma cota diária já esgotada. O teste aceita tanto a aceitação
assíncrona quanto a rejeição síncrona legítima de uma chamada, mas exige que
nenhum envio ultrapasse `sent=1`; os emails materializados terminam `FAILED`
com `EMAIL_DAILY_LIMIT_REACHED`.

`EVIDENCE`: `apps/web/src/server/public-api/mcp.integration.test.ts`; GitHub
Actions Web Tests `50460447587`, SHA
`18f795c050ecc06074389111b41b913baedb8671` — `completed/success` em 8m29s;
typecheck, lint, manifesto, governança, segurança/supply-chain, ARM64, MCP,
produção, migrations, unitários, tRPC, API e integração passaram. A única
anotação é a depreciação futura do Node 20 nas actions.

`STATUS`: concorrência da quota no boundary MCP `VERIFICADA` para o cenário de
cota esgotada. Isso não é teste de carga de produção nem prova limites Oracle,
MX, consumidor MCP externo específico ou revisão independente; M4 permanece
`PARTIAL`.

### MCP — consumidor oficial contra a API pública real — 2026-12-19

`IMPLEMENTATION/EVIDENCE`: o teste usa `@modelcontextprotocol/sdk` como
consumidor separado da implementação do servidor. O cliente oficial conecta
por `StreamableHTTPClientTransport` ao endpoint público HTTP real, lista as
tools e chama `list_domains` com uma chave `MCP_READ` tenant-scoped. A resposta
contém o domínio do tenant autorizado e não expõe `teamId`, comprovando o
contrato de transporte, autenticação, autorização e escopo no boundary público.

`EVIDENCE`: `apps/web/src/server/public-api/mcp.integration.test.ts`,
`apps/web/package.json` e `pnpm-lock.yaml`; GitHub Actions Web Tests
`50462147918`, SHA `688d6efc70f51c31c7a272cc63191f594b460e33` —
`completed/success` em 6m51s. Typecheck, lint, manifesto, governança,
segurança/supply-chain, SBOM, Trivy, ARM64, MCP, produção, migrations,
unitários, tRPC, API e integração passaram. A única anotação é a depreciação
futura do Node 20 nas actions.

`STATUS`: consumidor oficial Streamable HTTP `VERIFICADO` contra a API pública
real. Isso reduz o risco de incompatibilidade protocolar, mas não fecha M4:
continuam pendentes tráfego operacional externo de Forward/Mailbox, carga e
limites de produção Oracle/MX, revisão independente e homologação operacional.
O percentual oficial da matriz permanece `10,83%`.

### MCP — consumidor fetch-only Streamable HTTP — 2026-12-19

`IMPLEMENTATION/EVIDENCE`: `apps/mcp-server/src/mcp.integration.test.ts` agora
exercita um consumidor independente sem o SDK MCP: usa somente `fetch`,
JSON-RPC e o envelope SSE/JSON do transporte Streamable HTTP. A sequência
executa `initialize`, `notifications/initialized`, `tools/list` e
`tools/call(list_domains)`, usando a API fixture real do servidor MCP. A
resposta confirma o domínio do tenant A e não contém o domínio do tenant B.

`EVIDENCE/LOCAL`: `pnpm --filter @dz23/mcp-server test` -> `4` arquivos / `15`
testes aprovados; `pnpm --filter @dz23/mcp-server exec tsc --noEmit`, build do
MCP, `pnpm lint` (6/6 tarefas) e `git diff --check` terminaram com exit `0`.

`EVIDENCE/CI`: commit `4344dc4d97a9a13209d9696bb68509005821e1e0` -> GitHub
Actions Web Tests `50472008287` terminou `completed/success`, incluindo
typecheck, lint, manifesto, governança, egress, autoridade, topologia,
segurança/supply-chain, SBOM, Trivy, ARM64, MCP, produção, migrations,
unitários, tRPC, API, integração e cleanup.

`STATUS`: compatibilidade de consumidor externo fetch-only e isolamento
tenant-scoped `VERIFICADOS` para esta fatia. M4 ainda permanece `PARTIAL` por
revisão independente, medição de carga/limites de produção, Oracle/MX e
homologação operacional; o percentual oficial da matriz permanece `10,83%`.

### MCP — kill-switch por módulo — 2026-12-19

`IMPLEMENTATION/EVIDENCE`: `hono.api.test.ts` agora cobre os três switches de
módulo. Com `DZ23_MODULE_SEND_ENABLED=false`,
`DZ23_MODULE_FORWARD_ENABLED=false` ou `DZ23_MODULE_MAILBOX_ENABLED=false`,
uma chave `MCP_READ` recebe `503` antes de alcançar o handler. A mesma rota
continua respondendo `200` para uma chave `FULL`, comprovando que o controle
desliga somente o plano MCP e não o módulo normal de e-mail.

`EVIDENCE/LOCAL`: `pnpm --filter web exec vitest run -c vitest.api.config.ts
src/server/public-api/hono.api.test.ts` -> `1` arquivo / `13` testes; typecheck,
ESLint direcionado e `git diff --check` terminaram com exit `0`.

`EVIDENCE/CI`: commit `7f12fcd65b83a7077d7b97ebf7560643d9c1f10d` -> GitHub
Actions Web Tests `50473209110` terminou `completed/success`, incluindo
typecheck, lint, manifesto, governança, egress, autoridade, topologia,
disclosure, secrets, supply-chain, SBOM, Trivy, ARM64, MCP, build de produção,
migrations, unitários, tRPC, API, integração e cleanup.

`STATUS`: kill-switch global por módulo `VERIFICADO` para SEND, FORWARD e
MAILBOX. Isso não substitui carga, quotas de produção, observabilidade,
revisão independente ou homologação Oracle/MX; M4 permanece `PARTIAL` e o
percentual oficial da matriz permanece `10,83%`.

### MCP — regressão completa da fronteira MCP_READ/MCP_WRITE — 2026-12-19

`IMPLEMENTATION/EVIDENCE`: foi adicionada uma regressão unitária para todos os
itens da allowlist `mcpWriteOperations`. Cada operação mutante registrada é
negada para `MCP_READ`, enquanto `MCP_WRITE` exige simultaneamente o nome exato
da ferramenta e confirmação explícita. O teste também falha se uma nova
operação mutante for adicionada sem um caminho representativo de cobertura.

`EVIDENCE/LOCAL`: `apps/web/src/server/public-api/mcp-capabilities.unit.test.ts`
-> `1` arquivo / `2` testes aprovados; `pnpm --filter web exec eslint ...`,
`pnpm --filter web typecheck` e `git diff --check` terminaram com exit `0`.
`pnpm --filter @dz23/mcp-server test` -> `4` arquivos / `15` testes aprovados.

`STATUS`: a separação de capacidades MCP_READ/MCP_WRITE permanece
`VERIFICADA` localmente e ganha cobertura contra expansão acidental da
allowlist. Isso não promove M4 nem substitui homologação externa, carga,
revisão independente ou Oracle/MX; o percentual oficial permanece `10,83%`.

### MCP — catálogo `tools/list` filtrado por permissão — 2026-12-20

`IMPLEMENTATION/EVIDENCE`: a permissão autenticada agora é passada ao
construtor da sessão MCP. Para `MCP_READ`, mutações ficam desabilitadas e não
são publicadas no catálogo `tools/list`; `get_capabilities` e as ferramentas
de leitura tenant-scoped permanecem disponíveis. `MCP_WRITE` mantém o catálogo
operacional e suas exigências de confirmação/idempotência.

`EVIDENCE/LOCAL`: `pnpm --filter mcp-server exec tsc --noEmit --pretty false`,
`pnpm --filter mcp-server test` -> `4` arquivos / `29` testes aprovados, e
testes públicos MCP -> `2` arquivos / `11` testes aprovados; todos terminaram
com exit `0`. Detalhes sanitizados em
`docs/dz23/MCP-READ-CATALOG-2026-12-20.md`.

`STATUS`: catálogo read-only `VERIFICADO` localmente. A prova não cobre
Oracle, DNS/MX externo, cliente de IA externo, produção ou revisão
independente; o percentual oficial permanece `10,83%`.

### MCP — leitura de logs de entrega de webhooks — 2026-12-25

`IMPLEMENTATION`: o módulo SEND agora expõe `GET /v1/webhook-calls` e
`GET /v1/webhook-calls/{callId}`. O MCP publica as ferramentas read-only
`list_webhook_calls` e `get_webhook_call`. O serviço aplica `teamId` e, quando
presente, a restrição de `domainId` da chave; a resposta não inclui payload nem
corpo de resposta do webhook.

`EVIDENCE/LOCAL`: `pnpm --filter @dz23/mcp-server test` -> `5` arquivos / `42`
testes aprovados; `mcp-capabilities.unit.test.ts` -> `13` testes aprovados;
`pnpm --filter @dz23/mcp-server exec tsc --noEmit --pretty false` e
`git diff --check` terminaram com exit `0`.

`LIMIT`: a consulta foi verificada no contrato e no isolamento de ferramentas,
mas a entrega real depende de webhook, DNS, Oracle e provedor externo; não há
homologação de produção nem revisão independente neste checkpoint. O percentual
oficial permanece `16,67%`.

### MCP — configuração operacional para consumidores externos — 2026-12-23

`IMPLEMENTATION/EVIDENCE`: foi adicionada a referência operacional
`docs/dz23/MCP-CLIENT-CONFIG.md`. Ela documenta somente o contrato público
Streamable HTTP: variáveis seguras, `Authorization: Bearer`, inicialização,
descoberta por `tools/list`, separação `MCP_READ`/`MCP_WRITE`, confirmação,
idempotência, tratamento de `429`/`503`/timeouts e limites da evidência. O
documento não cria acesso direto a componentes internos nem apresenta
homologação externa como concluída.

`STATUS`: documentação de integração `IMPLEMENTED` e revisada estaticamente.
O consumidor externo nativo continua verificado localmente; produção,
Oracle/MX, carga, Forward/Mailbox externo e revisão independente permanecem
pendentes. O percentual oficial da matriz não muda por documentação.

### MCP — consumidor externo cobrindo Mailbox — 2026-12-23

`IMPLEMENTATION/EVIDENCE`: o consumidor nativo agora executa também
`tools/call(list_mailboxes)` após inicialização, `tools/list`, capacidades e
`list_domains`. O fixture valida a rota pública tenant-scoped e a saída do
processo registra apenas `mailboxCount`, latência, bytes e status HTTP; nenhum
endereço, corpo ou segredo é emitido como evidência.

`STATUS`: a compatibilidade protocolar de leitura para os módulos de domínio e
Mailbox está verificada no fixture independente. Isso não substitui a
homologação de uma caixa real, IMAP/JMAP real, Forward externo, carga ou revisão
independente; M4 continua `PARTIAL`.

### MCP — consumidor externo confirma catálogo read-only — 2026-12-23

`IMPLEMENTATION/EVIDENCE`: além de chamar `list_mailboxes`, o consumidor
independente inspeciona o catálogo retornado para uma chave `MCP_READ` usando a
anotação MCP `readOnlyHint`, em vez de uma lista manual de nomes. A asserção
exige `writeToolsExposed: 0`; uma nova ferramenta sem anotação read-only não
passa silenciosamente, e nenhuma mutação é executada.

`STATUS`: separação de catálogo `MCP_READ`/mutações comprovada no consumidor
externo fixture. Isso não valida uma chave de produção, carga ou revisão
independente; permanece evidência local/CI do contrato público.

### MCP — consumidor externo prova confirmação de escrita — 2026-12-23

`IMPLEMENTATION/EVIDENCE`: o probe opcional `DZ23_MCP_PROBE_WRITE_CONFIRMATION`
usa uma chave `MCP_WRITE` e chama `create_domain` com `confirm: false`. O
consumidor exige `confirmationRequired: true`, verifica que a ferramenta é
publicada para `MCP_WRITE` e o fixture falha se o `POST` mutante chegar ao
upstream. Nenhuma alteração de domínio é realizada.

`STATUS`: o contrato de confirmação explícita para escrita está verificado
localmente no consumidor externo (`34` testes MCP). Isso não substitui
homologação em produção, idempotência sob carga, Oracle/MX ou revisão
independente; M4 continua `PARTIAL`.

### Runtime Stalwart — novo ensaio descartável — 2026-12-23

O probe real `docker/mail-own/probe-stalwart-provision.ps1 -SearchCount 1`
terminou com exit `0` e confirmou JMAP/IMAP/Sieve, LMTP, provisionamento,
quota, isolamento e restore em fixture efêmera. A evidência está em
`docs/dz23/STALWART-E2E-2026-12-23.md`. O ensaio não promove C07/F0-S4:
acentos/stemming nativos, ARM64, carga, Oracle/MX, RPO/RTO, licença e revisão
independente continuam pendentes.
