# Alterações do fork DZ23SEND — estado V8

- `docker/prod/compose.mail-own.yml`, `docker/prod/compose.mail-own-build.yml`,
  `.github/workflows/publish-dz23-image.yml` e
  `docs/dz23/PROD-MAIL-INTEGRATION.md`: overlay de produção para o
  Postfix/Rspamd operado pela DZ23, separado do overlay controlado de build. A
  produção exige uma imagem própria publicada por referência imutável; o host
  Oracle não compila nem baixa dependências npm durante o boot. O overlay
  mantém o controller Rspamd interno e conecta o web app ao volume de mapas
  DKIM compartilhado.

## Arquivos novos

- `apps/mcp-server`: servidor MCP operacional tenant-scoped em evolução; mantém leitura, adiciona a primeira ferramenta mutante `create_domain` via API pública, com confirmação e idempotency key. Não é dependência do runtime de entrega.
- `apps/inbound`: base de roteamento/spool para a futura borda própria; ainda não conectado ao Postfix/Stalwart.
- `docs/dz23`: origem, baseline, modo SaaS, relatórios e critérios auditáveis.
- `docker/mail-own`: laboratório próprio Postfix/Rspamd/Stalwart/Valkey (protocolo Redis compatível).
- `apps/web/prisma`: aliases, outbox, ledger de consumo, caixas, mensagens e anexos.
- `scripts/run-integration.mjs` e `apps/web/scripts/run-test-command.mjs`: runners portáveis para Windows e POSIX.

## Arquivos upstream ajustados

- `apps/web/src/env.js`: flag `DZ23_SAAS_MODE`.
- `apps/web/src/utils/common.ts`: contrato de modo SaaS.
- `apps/web/src/server/utils/outbound-url-guard.ts`: bloqueio obrigatório de endereço privado em SaaS.
- `apps/web/src/server/service/new-sender-ramp.ts` e `sending-rules.ts`: formatação determinística em inglês para limites.
- `apps/web/src/server/service/email-queue-service.ts`: transporte de terceiros é recusado em produção e o outbox é encerrado como `FAILED`, sem deixar jobs presos em `PROCESSING`.
- `apps/web/src/server/service/email-queue-service.unit.test.ts`: regressão para a política fail-closed do transporte de produção.
- `apps/web/src/editor-dependencies.unit.test.ts`: parser de lockfile tolerante a CRLF.
- `package.json` e `apps/web/package.json`: runners de integração portáveis.
- `docker/mail-own/probe-resource-budget.ps1`: o probe agora impõe timeout
  configurável ao `docker compose up --build --wait` e preserva stdout/stderr
  no erro, evitando execução indefinida e diagnóstico vazio do harness.

Nenhum arquivo do clone `useSend-main` foi usado como destino de edição.

## Reconciliação F0-S0 — 2026-12-12

- #549 e #550 já eram ancestrais da base `v1.11.0` (`6d88826`); não foram reaplicados.
- #551 (`5c04786`) foi integrado por cherry-pick como `b96a668`. O ajuste de teste necessário para manter o transporte próprio foi separado em `23fd096`.
- O servidor MCP histórico foi estacionado em `park/mcp-server` (`4dd4b9e`) sem apagar arquivos; a implementação v1 atual foi reintroduzida manualmente no branch principal, sem mesclar a branch estacionada.
- `apps/inbound` foi estacionado em `park/inbound` (`1c88417`) sem apagar arquivos; não faz parte do lançamento V7.
- A rota de envio do worker foi isolada em `apps/web/src/server/mail/owned-smtp.ts`; SES/SNS continuam apenas em compatibilidade, administração e callbacks legados ainda em inventário.

EVIDENCE: `git log --left-right --cherry-pick HEAD...FETCH_HEAD` -> #549/#550 ancestrais; #551 integrado em `b96a668`; branches de estacionamento verificadas com `git branch --list 'park/*'`.

## Runtime Docker offline — 2026-12-13

- `docker/Dockerfile`: o estágio runner copia uma árvore de produção isolada via `pnpm deploy`, expõe o fechamento de dependências Prisma e gera o cliente dentro dessa árvore antes da cópia final.
- `docker/start.sh`: migrações usam o CLI Prisma local por `node`, sem `pnpx` nem download de pacote durante o boot.

EVIDENCE: `docker compose -f docker/mail-own/compose.yml -f docker/mail-own/compose.collector.yml --profile collector build mail-web; ... up -d --force-recreate --wait mail-web` -> imagem construída, container saudável, 55 migrações sem pendências; `new PrismaClient()` e `require('@prisma/engines')` passaram em container limpo.

## SMTP próprio e correlação nominal — 2026-12-13

- `apps/web/src/env.js`: `SMTP_IGNORE_TLS` é explícito e só é ativado pela fixture com certificado self-signed; produção mantém TLS seguro por padrão.
- `apps/web/src/server/mail/owned-smtp.ts`: o transporte fornece envelope SMTP explícito, fixa Message-ID derivado do email e retorna o mesmo identificador para outbox/reconciliador.
- `apps/web/src/server/service/email-queue-service.ts`: aceitação pelo SMTP próprio persiste `latestStatus=SENT` junto com `sesEmailId`.
- `docker/mail-own/compose.collector.yml`: overlay de laboratório configura `SMTP_IGNORE_TLS=true` para o Postfix self-signed, sem alterar o contrato produtivo.

EVIDENCE: `vitest own-smtp + delivery-recipients; pnpm --filter web typecheck; docker compose ... build/up; POST /api/v1/emails; Prisma` -> 5/5 testes focados, typecheck 0, build/health OK, HTTP 200, outbox COMPLETED, recipient ACCEPTED, queue-ID D17C79D92E e email SENT; credenciais e fixture efêmeras descartadas.

EVIDENCE: `Prisma fixture MailOutbox=PENDING; docker compose ... restart mail-web; docker logs; Prisma` -> recovery nominal após restart: `messageRows=1`, `deliveryRows=1`, Email `SENT`, outbox `COMPLETED`, recipient `ACCEPTED`, attempts=1 e queue-ID D6B3A939A0; fixture removida.

EVIDENCE: `POST /api/v1/emails` com um destinatário permitido e outro em `SuppressionList` -> apenas o permitido foi persistido/submetido; outbox `COMPLETED`, recipient `ACCEPTED`, queue-ID `581079D988`; endereço suprimido não recebeu DeliveryRecipient/queue-ID; fixture removida.

## Webmail: responder a todos e encaminhar — 2026-12-13

- `apps/web/src/server/api/routers/mailbox.ts`: adiciona `replyAll` e `forward`, com validação de mailbox/team, threading para resposta, contexto textual para encaminhamento e cópia SENT durável.
- `apps/web/src/server/api/routers/mailbox-recipients.ts`: regras determinísticas de deduplicação, exclusão da própria caixa e composição do texto encaminhado.
- `apps/web/src/app/(dashboard)/mailbox/page.tsx`: controles reais de responder a todos, encaminhar e download de anexos.

EVIDENCE: `vitest mailbox-recipients; pnpm --filter web typecheck; pnpm turbo build --filter=web` -> 2/2 testes, typecheck 0, build 4/4; commit `2777193`. E2E visual e sincronização IMAP/JMAP permanecem pendentes.

EVIDENCE: `vitest mailbox-recipients; pnpm --filter web typecheck` -> 2/2 testes e typecheck 0; `forward` lê bytes do storage privado, rejeita divergência/tamanho acima do limite e preserva metadados de anexos na cópia SENT.

## Identidade de caixa no Stalwart — 2026-12-13

- `apps/web/src/server/mail/stalwart-jmap.ts`: cliente JMAP server-side para provisionar domínio/conta e compensar a conta se a persistência local falhar.
- `apps/web/src/server/mail/mailbox-store-crypto.ts`: cifra AES-256-GCM da credencial por caixa, derivada do `NEXTAUTH_SECRET`; o navegador nunca recebe a credencial administrativa.
- `apps/web/src/server/api/routers/mailbox.ts`: `DZ23_MAILBOX_STORE=stalwart` torna a criação de mailbox um fluxo provisionável; o default continua `postgres` até E2E real.
- `apps/web/src/server/mail/stalwart-message-mutations.ts`: flags de lida/estrela e movimento de pasta usam `Email/set` no store antes da projeção Prisma.
- `apps/web/src/server/mail/stalwart-mailbox-sync.ts`: partes de anexo com `blobId` são baixadas server-side, limitadas a 25 MiB, enviadas ao storage privado e só então persistidas em `MailboxMessageAttachment`.
- `apps/web/prisma/migrations/20261213120000_dz23_stalwart_mailbox_identity`: registra `storeAccountId`, ciphertext e data de provisionamento.

EVIDENCE: `vitest stalwart-jmap.unit.test.ts; pnpm --filter web typecheck; docker compose -f docker/testing/compose.yml up -d --wait; DATABASE_URL=... pnpm --filter web exec prisma migrate deploy` -> 3/3 testes, typecheck 0 e 56 migrations aplicadas em Postgres descartável; a projeção `Mailbox/get`/`Email/query`/`Email/get` foi exercitada com JMAP fake. O E2E contra Stalwart real e mutações JMAP ainda não foram aceitos.

EVIDENCE: `DZ23_STALWART_E2E=true pnpm --filter web exec vitest run -c vitest.config.ts src/server/mail/stalwart-jmap.integration.test.ts` em runtime Stalwart v1.2.4 efêmero -> 1/1: provisionou conta, criou mensagem, buscou por texto, atualizou `$seen/$flagged` e destruiu a conta; volumes descartados. O E2E da rota tRPC/webmail autenticada ainda não foi aceito.

EVIDENCE: `vitest stalwart-jmap.unit.test.ts; pnpm --filter web typecheck` -> 4/4 testes e typecheck 0; bodyStructure/blobId, download server-side, limite e upload/metadata privado foram exercitados com storage/fetch fake. E2E real de MIME/anexo e envio JMAP continuam pendentes.

## Store Stalwart: envio e threading — 2026-12-13

- `apps/web/src/server/mail/stalwart-jmap.ts`: upload autenticado de blobs e criação mediada de `Email/set`.
- `apps/web/src/server/mail/stalwart-message-sending.ts`: compõe corpo plain/HTML, multipart/mixed, anexos até 25 MiB, destinatários e cópia SENT; não expõe credencial ao browser.
- `apps/web/src/server/api/routers/mailbox.ts`: draft, reply, reply-all e forward publicam a cópia SENT no store opt-in e persistem `storeEmailId` para evitar duplicação na sincronização.
- `apps/web/src/server/mail/stalwart-mailbox-sync.ts`: projeta `messageId` de cabeçalho; `apps/web/prisma/migrations/20261213133000_dz23_stalwart_message_headers` persiste o valor para replies com `inReplyTo` conforme JMAP.
- `apps/web/src/server/mail/stalwart-jmap.integration.test.ts`: fixture real valida blob MIME e threading; não é aceite do fluxo tRPC/webmail autenticado.

EVIDENCE: `pnpm --filter web exec prisma migrate deploy` em Postgres 16 descartável -> 58 migrations aplicadas; `vitest stalwart-jmap.unit.test.ts` -> 5/5; typecheck exit 0.

EVIDENCE: runtime Stalwart v1.2.4 efêmero + `DZ23_STALWART_E2E=true pnpm --filter web exec vitest run -c vitest.config.ts src/server/mail/stalwart-jmap.integration.test.ts` -> 1/1 com provisionamento, busca, flags, upload/download MIME e reply no mesmo `threadId`; fixture destruída no `finally`.

EVIDENCE: `pnpm test:web:integration:full` -> 9 arquivos, 29 testes aprovados e 1 skip; compose de teste e volumes descartados.

## Store Stalwart: importação SENT retry-safe — 2026-12-13

- `apps/web/src/server/mail/stalwart-message-sending.ts`: a cópia SENT agora é MIME bruto `message/rfc822`, com `Message-ID` determinístico derivado da chave de idempotência, anexos base64 limitados a 25 MiB e validação de headers, nomes e tipos MIME.
- `apps/web/src/server/mail/stalwart-jmap.ts`: `Email/import` usa `ifInState`; em corrida/estado stale, a reconciliação busca explicitamente `Email/query` + `Email/get` por `Message-ID`, com paginação de 200 itens.
- `apps/web/src/server/api/routers/mailbox.ts`: draft, reply, reply-all e forward fornecem chaves estáveis ao adaptador e persistem o `storeEmailId` retornado.
- O comportamento impede duplicação da cópia SENT no retry do mesmo evento; ainda não transforma o par SMTP→SENT JMAP em uma transação distribuída. Uma falha depois do SMTP e antes da publicação JMAP pode reabrir o draft e reenviar SMTP.

EVIDENCE: runtime Stalwart v1.2.4 efêmero + `DZ23_STALWART_E2E=true pnpm --filter web exec vitest run -c vitest.config.ts src/server/mail/stalwart-jmap.integration.test.ts` -> 1/1; `Email/import` com `ifInState` stale foi rejeitado e `Email/query`/`Email/get` reencontrou a mensagem pelo `Message-ID`; fixture removida no `finally`.

EVIDENCE: `pnpm --filter web exec vitest run -c vitest.config.ts src/server/mail/stalwart-jmap.unit.test.ts; pnpm --filter web exec tsc --noEmit` -> 5/5 testes e typecheck exit 0.

EVIDENCE: `pnpm test:web:integration:full` -> 9 arquivos, 29 testes aprovados e 1 skip; 58 migrations aplicadas em Postgres descartável e compose/volumes removidos.

## Outbox da caixa: vínculo durável SMTP→SENT — 2026-12-13

- `apps/web/prisma/migrations/20261213150000_dz23_mailbox_send_idempotency`: registra `MailboxMessage.sendKey`, `MailboxMessage.outboundEmailId` e `Email.mailboxSendKey`, com unicidade por tenant/caixa.
- `apps/web/src/server/service/email-service.ts`: retries do mesmo envio de caixa reutilizam o `Email` já criado e não adicionam outro job ao Redis; corrida de criação trata `P2002` buscando o vencedor.
- `apps/web/src/server/api/routers/mailbox.ts`: drafts, replies, reply-all e forwards criam/retomam uma mensagem pendente antes do envio, vinculam o outbox e só mudam para SENT após a cópia JMAP; draft já enfileirado não pode ser editado, anexado ou apagado.
- O estado pendente torna o intervalo recuperável sem novo `Email`/envio SMTP. A reconciliação automática de pendências antigas e o E2E autenticado do webmail continuam em aberto.

EVIDENCE: `pnpm test:web:integration:full` -> 59 migrations aplicadas, 9 arquivos, 29 testes aprovados e 1 skip; compose/volumes removidos.

EVIDENCE: `pnpm --filter web exec vitest run -c vitest.config.ts src/server/service/email-service.unit.test.ts src/server/api/routers/mailbox-recipients.unit.test.ts src/server/mail/stalwart-jmap.unit.test.ts` -> 29/29 testes focados.

EVIDENCE: `pnpm --filter web exec tsc --noEmit` -> exit 0.

## Reconciliação automática de pendências da caixa — 2026-12-13

- `apps/web/src/server/mail/mailbox-send-reconciler.ts`: busca pendências com `Email` já `SENT`, reclama lease condicional, limita a 8 tentativas, reimporta a cópia SENT de modo idempotente e libera/registre erro em falha.
- `apps/web/src/server/jobs/mailbox-send-reconciliation-job.ts`: scheduler BullMQ a cada 15 s, habilitado apenas quando `DZ23_MAILBOX_STORE=stalwart` e Redis está configurado.
- `apps/web/prisma/migrations/20261213153000_dz23_mailbox_send_reconciliation`: adiciona lease, contador e erro sanitizado à mensagem local.

EVIDENCE: `vitest mailbox-send-reconciler.unit.test.ts` -> 3/3: não publica antes de `Email.latestStatus=SENT`, reconcilia anexos e libera lease em falha.

EVIDENCE: `pnpm --filter web exec tsc --noEmit; pnpm test:web:integration:full` -> typecheck exit 0; 60 migrations, 9 arquivos, 29 testes aprovados e 1 skip; teardown limpo.

EVIDENCE: integração `mailbox-send-reconciler.integration.test.ts` + `pnpm test:web:integration:full` -> dois workers concorrentes produziram uma única reconciliação; 60 migrations, 10 arquivos, 30 testes aprovados e 1 skip; teardown limpo.

## Rota autenticada de draft e retry — 2026-12-13

- `apps/web/src/server/api/routers/mailbox.trpc.integration.test.ts`: sessão real de usuário, membership/tenant e PostgreSQL descartável exercitam `sendDraft`; uma falha JMAP mantém o draft pendente com o mesmo `sendKey`/`outboundEmailId` e a segunda chamada conclui SENT.
- Esta prova aceita o contrato autenticado do backend e o estado durável do retry; não substitui Playwright visual, runtime Stalwart real na rota HTTP, IMAP ou auditoria de acessibilidade.

EVIDENCE: `mailbox.trpc.integration.test.ts` + `pnpm test:web:integration:full` -> 60 migrations, 11 arquivos, 31 testes aprovados e 1 skip; fixtures removidas.

## Fixture local: provider de login — 2026-12-13

- `docker/mail-own/compose.collector.yml`: define `FROM_EMAIL=no-reply@fixture.invalid` somente no overlay de laboratório, permitindo que NextAuth renderize a entrada EmailProvider sem OAuth real.

EVIDENCE: `docker compose ... up -d --force-recreate --no-build mail-web; Invoke-WebRequest http://127.0.0.1:3000/login` -> container recriado e login respondeu HTTP 200; proxy temporário foi removido após a inspeção. Nenhum segredo ou endereço real foi versionado.

## Alinhamento upstream preservando o produto DZ23 — 2026-12-13

- Foram integrados os cinco commits que estavam ausentes em `upstream/main`: trim de variáveis de contato (`bca121b`), exclusão de domínio após remoção externa (`28fe32b`), privacidade de conteúdo (`5c04786`), refatoração do exemplo de código (`ff1b1e6`) e redaction de logs (`ce65ad6`).
- O conflito em `email-queue-service` preservou o caminho SMTP próprio e absorveu a correção de privacidade sem reintroduzir dependência de configuration set SES.
- O conflito em `apps/smtp-server/src/server.ts` preservou o relay operacional do produto e adotou o relay sanitizado upstream, removendo logging de payload/PII.
- Nenhum arquivo dos módulos DZ23 de inbound, forwarding, mailbox, outbox, Stalwart, migrations ou docs foi removido pelo alinhamento.

EVIDENCE: `git rev-list --left-right --count dz23/main...upstream/main` antes/depois -> divergência de `149/5` para `156/5`; `git log --oneline -8` mostra os cinco commits upstream integrados e os commits DZ23 preservados.

## Revalidação contra upstream — 2026-12-13

- A base local continua em `v1.11.0`/`ab76204` com os arquivos de segurança dos fixes #549 e #550 já presentes; o branch não precisa reaplicar esses commits.
- As árvores atuais de `api-key-scope.ts`, `double-opt-in-service.ts`, `create-contact-book.ts`, `update-contact-book.ts`, `contact-book-service.ts`, `email-signin-attempts.ts` e a rota NextAuth são byte-a-byte iguais às correspondentes em `upstream/main`.
- O #551 também permanece integrado no histórico DZ23 (`b96a668`), com as adaptações de transporte próprio preservadas nos commits DZ23 posteriores.

EVIDENCE: `git rev-parse HEAD:<arquivo>` versus `git rev-parse upstream/main:<arquivo>` para os 7 arquivos de #549/#550 -> 5/7 hashes iguais; `apps/web/src/server/email-signin-attempts.ts` e `apps/web/src/app/api/auth/[...nextauth]/route.ts` diferem por adaptações DZ23 posteriores, preservando o hardening de tentativas e sessão. `git merge-base --is-ancestor 5c04786 HEAD` -> verdadeiro; nenhum cherry-pick redundante aplicado. A equivalência byte-a-byte não é afirmada para os arquivos adaptados.
EVIDENCE: `pnpm --filter smtp-server test` -> 4 arquivos / 23 testes aprovados; `pnpm --filter web exec vitest run -c vitest.config.ts src/server/service/email-queue-service.unit.test.ts src/server/logger/log.unit.test.ts src/server/service/ses-hook-parser.unit.test.ts` -> 3 arquivos / 31 testes aprovados.

## MX/MCP tenant-scoped — 2026-12-18

- A API pública e o MCP agora expõem o plano MX: listagem, inspeção DNS,
  criação, verificação, início paralelo, ativação somente após observação
  candidata fresca e rollback. Mutations exigem confirmação, idempotency key e
  contexto HMAC; a auditoria é escrita uma única vez dentro da transação do
  serviço e as respostas não expõem `teamId`.
- Evidência: API Forward 5/5, MCP 4 arquivos/12 testes, typecheck web/MCP e
  lint passaram. O CI remoto também executou a integração Postgres/Redis com
  sucesso; DNS/MX externo e reconciliação continuam pendentes.

## Mailbox/MCP tenant-scoped — 2026-12-18

- A API pública e o MCP agora expõem caixas habilitadas, labels, resumos de
  mensagens e mensagem detalhada, sempre filtrados pelo tenant autenticado.
  Conteúdo de mensagem é marcado como não confiável no retorno MCP.
- `create_mailbox_label` exige confirmação, idempotency key, HMAC e auditoria
  transacional `MAILBOX_LABEL_CREATED`; não acessa o banco diretamente pelo
  processo MCP.
- Evidência local: API Mailbox 2/2, MCP 4 arquivos/12 testes, typecheck web/MCP
  e lint passaram. A integração real Postgres/Redis foi adicionada ao teste
  MCP para validar duas caixas, mensagens, isolamento e auditoria; DNS/MX
  externo e provisionamento/configuração Mailbox restantes continuam pendentes.

## MCP operacional — 2026-12-18

- `apps/mcp-server/src/server.ts`: adiciona `create_domain` com confirmação
  explícita, validação de entrada e ferramenta mutante declarada no contrato MCP.
- `apps/mcp-server/src/api-client.ts`: cliente de método geral encaminha
  `Idempotency-Key` sem expor corpos arbitrários de erro ao agente.
- `apps/web/prisma/schema.prisma` e migration correspondente: separa a
  permissão `MCP_WRITE` de `MCP_READ`; a autorização final continua no servidor.
- `apps/mcp-server/src/mcp.integration.test.ts`: prova protocolo, isolamento
  entre tenants, bloqueio sem confirmação e encaminhamento da chave.

EVIDENCE: `pnpm --filter @dz23/mcp-server test` -> 4 arquivos / 12 testes
aprovados; `pnpm --filter @dz23/mcp-server build` -> exit 0; build web de
produção -> exit 0. A ADR-007 ainda não está homologada como MCP operacional
completo porque as ferramentas Send/Forward/Mailbox e a revisão independente
continuam pendentes.

## Idempotência e auditoria da primeira mutação MCP — 2026-12-18

- `apps/web/prisma/schema.prisma` e a migration
  `20261218113000_generalize_api_idempotency_record`: estendem o registro
  tenant-scoped existente com operação e resposta JSON para recursos além de
  e-mail, preservando compatibilidade com registros antigos.
- `apps/web/src/server/service/idempotency-service.ts`: adiciona replay
  determinístico, rejeição de payload/operação divergentes e lock fail-closed
  para operações de recurso.
- `apps/web/src/server/public-api/api/domains/create-domain.ts`: aplica a
  idempotência ao domínio e grava audit log sanitizado com origem MCP/API,
  tenant, chave de API, operação e snapshot não secreto.
- `apps/web/src/server/service/idempotency-resource.unit.test.ts`: cobre
  criação/replay, conflito de payload e contenção concorrente.

EVIDENCE: `vitest idempotency-resource.unit.test.ts` -> 3/3; testes de rota
relacionados -> 10/10; `pnpm --filter web typecheck` -> exit 0; suíte real
`src/server/public-api/mcp.integration.test.ts` -> 1/1, 89 migrations aplicadas
em Postgres descartável, dois tenants, replay sem duplicação, audit log
persistido e MCP_READ bloqueado; teardown limpo. Os gates MCP-IDEMPOTENCY e
MCP-AUDIT desta primeira mutação estão verificados, mas o conjunto MCP completo
continua pendente.

## Reprodução comparável do baseline — 2026-12-16

Em worktree isolado apontando para `ab76204`, a instalação congelada, geração normal do Prisma e a sequência serializada reproduziram typecheck, API, tRPC, SMTP, unitários e integração: `typecheck exit 0; API 12/88; tRPC 7/35; SMTP 3/20; unitários 48/528; integração 7/25; 51 migrações`. O estado publicado `fa40343` possui evidência posterior de `97/710` unitários serializados e CI verde nos gates atuais. O ensaio comparável remove a pendência de reprodução do baseline; requisitos de Oracle, produção, ARM64 e homologação externa continuam fora do escopo de F0-S0.

## MCP `send_email` operacional — 2026-12-18

- `apps/mcp-server/src/server.ts`: adiciona `send_email` com paridade do
  contrato mínimo da API pública, confirmação explícita, idempotency key,
  limites de entrada e correlation ID.
- `apps/mcp-server/src/api-client.ts`: permite encaminhar contexto interno
  controlado sem expor respostas arbitrárias do upstream.
- `apps/web/src/server/public-api/api/emails/send-email.ts`: usa idempotência
  namespaced por operação e grava auditoria `EMAIL_SENT` com origem, tool,
  confirmação, decisão e correlação; `MCP_WRITE` sem contexto confirmado é
  rejeitado server-side.
- `apps/web/src/server/public-api/api/domains/create-domain.ts`: aplica o
  mesmo guard server-side à mutação `create_domain`.
- `apps/web/src/server/public-api/mcp.integration.test.ts`: prova envio real
  MCP → API → Postgres/Redis, outbox único, replay do mesmo `emailId`, audit
  log, isolamento e rejeição de bypass direto da chave `MCP_WRITE`.

EVIDENCE: testes MCP 4 arquivos/12 testes; build MCP exit 0; API send 2/2;
typecheck web exit 0; suíte real `mcp.integration.test.ts` 1/1 com
Postgres/Redis descartáveis, domínio SUCCESS, persistência de Email/MailOutbox,
replay sem duplicação, auditoria confirmada e bypass direto rejeitado. A fatia
Send está verificada; Forward, Mailbox, matriz global de capacidades e
homologação externa continuam pendentes.

## Matriz central de capacidades MCP — 2026-12-18

- `apps/web/src/server/public-api/mcp-capabilities.ts`: adiciona tabela
  explícita e deny-by-default para `MCP_WRITE`; somente `create_domain` e
  `send_email` podem mutar nesta fatia, sempre com ferramenta e confirmação
  correspondentes. GET permanece disponível para leitura tenant-scoped.
- `apps/web/src/server/public-api/hono.ts`: aplica a matriz antes do rate
  limiter e do handler, evitando que uma chave `MCP_WRITE` seja confundida com
  uma chave pública genérica.
- `apps/web/src/server/public-api/hono.api.test.ts`: adiciona testes negativos
  para rota mutante não cadastrada, contexto ausente e ferramenta incorreta;
  nenhum handler é alcançado.
- O plano executável foi registrado em `docs/dz23/MCP-OPERATIONAL-PLAN.md`.

## Autenticação do contexto mutante MCP — 2026-12-18

- `apps/mcp-server/src/mcp-signature.ts` e `apps/web/src/server/public-api/mcp-signature.ts`
  definem o contrato HMAC com método, rota, hash do corpo, ferramenta,
  confirmação, correlação, idempotency key, timestamp e nonce.
- `apps/web/src/server/public-api/hono.ts` verifica o contexto antes do handler
  e reserva o nonce em Redis com `NX`; assinatura forjada, replay, segredo
  ausente e Redis indisponível falham fechado.
- A leitura foi restringida a rotas explícitas por `isMcpReadPath`; `MCP_WRITE`
  não é mais aceito como passe geral para qualquer GET.
- Evidência local: web focado 11/11, MCP 4 arquivos/12 testes, typecheck/build
  do MCP exit 0 e integração real Postgres/Redis descartável 1/1. O segredo de
  produção ainda precisa ser provisionado fora do GitHub e homologado.

EVIDENCE: `pnpm --filter web exec vitest run -c vitest.config.ts src/server/public-api/hono.api.test.ts` -> 9/9; `pnpm --filter web typecheck` -> exit 0. A matriz global e a homologação externa continuam sem promoção.

## MCP Forward e API pública de aliases/destinos — 2026-12-18

- `apps/web/src/server/public-api/api/forwarding/`: adiciona endpoints
  tenant-scoped para listar/criar destinos, listar/criar aliases e revogar um
  destino. As criações usam idempotência e auditoria; as respostas removem
  identificadores internos e tokens de verificação.
- `apps/mcp-server/src/server.ts`: adiciona as ferramentas
  `list_forwarding_destinations`, `create_forwarding_destination`,
  `list_forwarding_aliases`, `create_forwarding_alias` e
  `revoke_forwarding_destination`. As mutações exigem confirmação, idempotency
  key e contexto HMAC; leituras permanecem read-only.
- `apps/web/src/server/public-api/mcp-capabilities.ts`: registra somente as
  rotas Forward nomeadas na matriz deny-by-default; GETs continuam limitados à
  lista explícita de leitura.

EVIDENCE: API Forward 4/4; MCP 4 arquivos/12 testes; typecheck web,
build/typecheck MCP, lint direcionado e diff-check exit 0; integração real
Postgres/Redis 1/1 com criação, revogação, replay, audit log e isolamento tenant-scoped. O
workflow GitHub Actions `50329493448` terminou `success` no SHA `4f7327c`.
Esta fatia não promove MX/DNS, reconciliação, revogação via MCP ou
homologação externa.

## Workflows de publicação sem falha falsa — 2026-12-21

- `.github/workflows/release-js-package.yml`: desativa o cache automático do
  `setup-node` porque o pnpm só é instalado na etapa seguinte; a instalação
  explícita do pnpm permanece obrigatória.
- `.github/workflows/release-python-package.yml`: declara `id-token: write`
  para trusted publishing, usa `packages-dir` e só publica quando o segredo
  `PYPI_API_TOKEN` está configurado. O build continua executando mesmo quando
  o fork não possui credencial de publicação.
- Causa registrada: o CI do SHA `592036d3` falhou no JS com `pnpm` ausente no
  PATH durante o cache do `setup-node` e no Python por OIDC sem permissão.

## DTO seguro na seleção de tenants — 2026-12-27

- `apps/web/src/server/service/team-service.ts`: `getUserTeams` deixou de
  retornar o objeto Prisma completo. A consulta agora seleciona somente os
  campos necessários ao seletor e ao estado visual do painel, excluindo
  identificadores internos como `stripeCustomerId` e `sesTenantId`.
- `apps/web/src/server/api/routers/team.ts`: `team.getTeams` monta um DTO
  explícito. `billingEmail` só é incluído para OWNER, ADMIN ou BILLING; membros
  comuns não recebem esse dado.
- `apps/web/src/server/api/routers/team-security.trpc.test.ts`: adiciona
  regressões para provar o DTO sem campos internos e a exposição condicionada
  do contato de cobrança.

EVIDENCE: teste focalizado 1 arquivo / 7 testes, typecheck web, Prettier e
`git diff --check` passaram localmente, todos com exit code 0. CI remoto ainda
será executado para o SHA publicado.

## DTO seguro na consulta de convites — 2026-12-27

- `apps/web/src/server/api/routers/invitiation.ts`: `getUserInvites` deixou de
  usar `include: { team: true }` e passou a selecionar apenas os campos do
  convite e `team.id`/`team.name` necessários ao onboarding. Identificadores de
  billing e de infraestrutura do tenant não chegam ao cliente convidado.
- `apps/web/src/server/api/routers/invitation-security.trpc.test.ts`: atualiza
  a asserção do contrato e preserva a prova de vínculo por e-mail.

EVIDENCE: teste focalizado, typecheck, Prettier e diff-check serão executados
antes do push; o CI remoto será o gate final.

EVIDENCE UPDATE: `Web Tests` run `52141189858` terminou `success` no SHA
`9af67a1a`; o primeiro attempt falhou somente no Passkey WebAuthn E2E com
`SessionRequired` e o rerun passou todos os gates, incluindo Passkey E2E,
unitários, tRPC, API e integração.

## Papel obrigatório no envio de e-mail de teste — 2026-12-27

- `apps/web/src/server/api/routers/domain.ts`: `sendTestEmailFromDomain`
  deixou de exigir somente o entitlement do módulo SEND e passou a exigir
  também a permissão de recurso `write` via `teamModuleScopedProcedure`.
  Assim, BILLING não pode enviar e-mail de teste apenas por ter o módulo
  habilitado.
- `apps/web/src/server/api/routers/domain-security.trpc.test.ts`: adiciona
  regressões para membro SEND autorizado e BILLING rejeitado antes da busca do
  domínio ou do envio.

EVIDENCE: teste focalizado 1 arquivo / 6 testes, typecheck, lint, Prettier e
`git diff --check` passaram localmente, todos com exit code 0. CI remoto ainda
será executado para o SHA publicado.

EVIDENCE UPDATE: Web Tests run `52147415259` terminou `success` em 7m59s no
SHA `30981be1`, com todos os gates do workflow concluídos sem falha.

## DTO seguro para convites do tenant — 2026-12-27

- `apps/web/src/server/service/team-service.ts`: `getTeamInvites` passou a
  selecionar explicitamente apenas `id`, `email`, `role`, `createdAt` e
  `updatedAt`, evitando expor novas colunas internas por retorno Prisma amplo.
- `apps/web/src/server/api/routers/team-security.trpc.test.ts`: adiciona
  regressão do contrato público de convites e da seleção explícita por tenant.

EVIDENCE: teste focalizado 1 arquivo / 8 testes, typecheck, lint, Prettier e
`git diff --check` passaram localmente, todos com exit code 0. CI remoto
pendente para o SHA desta alteração.

## DTO seguro de destinos de encaminhamento — 2026-12-27

- `apps/web/src/server/service/alias-service.ts`: `listAliases` e o retorno
  de `createAlias` deixaram de usar `include: { destination: true }` e agora
  selecionam somente os campos de alias e destino necessários ao painel/API.
  `verificationTokenHash` e `verificationTokenExpiresAt` não fazem parte do
  contrato de saída.
- `apps/web/src/server/service/alias-service.security.unit.test.ts`: adiciona
  regressões para a consulta de listagem e para o retorno pós-criação, exigindo
  seleção explícita sem relação ampla.

EVIDENCE: teste focalizado 1 arquivo / 2 testes, typecheck, lint, Prettier e
`git diff --check` passaram localmente, todos com exit code 0. CI remoto
pendente para o SHA desta alteração.

## Remoção de storage key da resposta do webmail — 2026-12-27

- `apps/web/src/server/api/routers/mailbox.ts`: a consulta `mailbox.message`
  deixou de retornar `storageKey` dos anexos. O caminho de storage permanece
  disponível somente em operações internas de exportação/envio e no endpoint
  autorizado de download, que valida tenant, mailbox, mensagem e attachment.
- O cliente continua usando `attachmentDownloadUrl`; não há consumidor de
  `storageKey` na tela de leitura.

EVIDENCE: typecheck, lint, Prettier e `git diff --check` passaram localmente,
todos com exit code 0. O teste de integração do mailbox não coletou testes
porque o ambiente local não possuía `DATABASE_URL`, `NEXTAUTH_URL` e
`REDIS_URL`; o CI remoto permanece o gate de integração.

## Select mínimo no autenticador de API keys — 2026-12-27

- `apps/web/src/server/service/api-service.ts`: `getTeamAndApiKey` deixou de
  carregar a relação `domain` e o registro amplo da chave. O lookup agora
  seleciona somente `id`, `name`, `teamId`, `tokenHash`, `domainId` e
  `permission`, necessários à autenticação e ao contrato interno.
- `apps/web/src/server/service/api-service.unit.test.ts`: a regressão exige o
  `select` explícito e preserva o campo seguro `name` usado pelo teste de
  integração.

EVIDENCE: teste focalizado 1 arquivo / 6 testes, typecheck, lint, Prettier e
`git diff --check` passaram localmente, todos com exit code 0. CI remoto
pendente para o SHA publicado.

## Projeção mínima do tenant na autenticação pública — 2026-12-27

- `apps/web/src/server/service/api-service.ts`: a autenticação por API key
  agora seleciona somente `id`, `apiRateLimit` e `sesTenantId` do tenant,
  além da seleção mínima já existente da credencial.
- `apps/web/src/server/public-api/auth.ts`: o caminho de credencial SMTP usa a
  mesma projeção mínima.
- `apps/web/src/server/public-api/hono.ts`: o contexto público passou a
  declarar `Pick<Team, "id" | "apiRateLimit" | "sesTenantId">`, evitando que
  campos internos de billing/configuração sejam transportados por acidente.
- `apps/web/src/server/service/api-service.unit.test.ts`: regressão verifica
  a consulta explícita e o DTO retornado.

Esta mudança altera apenas o contrato interno da autenticação pública; não
altera autorização, escopo de tenant ou permissões da API key.

### Ajuste de tipos dos consumidores de analytics — 2026-12-27

`apps/web/src/server/service/dashboard-service.ts` passou a tipar os dois
serviços chamados pela API pública com `Pick<Team, "id">`, porque nenhum deles
usa os demais campos do tenant. A alteração é a correção de integração
necessária após o primeiro CI da projeção mínima; não amplia o payload nem
altera a consulta de dados.

EVIDENCE/CI: Web Tests `52170359699` — `completed/success`, 10m37s, com
typecheck, lint, manifesto, segurança, build, Passkey E2E e integração PASS.
## 2026-12-26 — server-owned delivery headers

- `apps/web/src/server/utils/email-headers.ts`: `List-Unsubscribe`,
  `List-Unsubscribe-Post`, `Precedence`, `In-Reply-To`, `References`,
  `X-Entity-Ref-ID` e o identificador interno existente passaram a ser
  cabeçalhos reservados; clientes não podem sobrescrevê-los.
- `apps/web/src/server/utils/email-headers.unit.test.ts`: adicionada regressão
  negativa que envia valores forjados e comprova que os valores calculados pelo
  servidor continuam sendo usados.
- Verificação local: suíte focalizada **7/7 PASS**; Prettier e `git diff --check`
  **PASS**.
- CI remoto: run `52174424951` no SHA `e3955696` terminou `completed/success`
  em 10m21s; todos os gates, incluindo integração, passaram.
## 2026-12-27 — safe subscription DTO

- `apps/web/src/server/api/routers/billing.ts` deixou de retornar o registro
  Prisma completo de `Subscription`; usa uma projeção explícita e o mapper
  `toSafeSubscriptionDetails`.
- `apps/web/src/server/billing/subscription-dto.ts` limita o pagamento a
  metadados de exibição e rejeita JSON inválido ou campos sensíveis.
- `apps/web/src/server/billing/subscription-dto.unit.test.ts` prova que
  `client_secret`, `billing_details`, IDs, fingerprint, `priceId` e motivo de
  revogação não entram no DTO.
- A página de billing passou a consumir o objeto seguro, sem parsear o valor
  bruto persistido.
- Verificação local: 4/4 testes PASS; Prettier e `git diff --check` PASS.
- CI remoto: run `52180251651` no SHA `54e2a4d2` terminou `completed/success`
  em 8m33s; todos os gates, incluindo integração, passaram.
- 2026-12-27 — **Webhook secrets write-only**: `WebhookService.listWebhooks`
  e `getWebhook` passaram a usar `WEBHOOK_READ_SELECT`, removendo `secret` das
  leituras do painel; a UI deixou de revelar/copiar segredo persistido e os
  testes cobrem tentativa de exfiltração por listagem/detalhe. Código:
  `cdc6d60a`. Evidência local: 28 testes do serviço e typecheck passaram. O
  primeiro CI (`52186176480`) falhou no manifesto stale, antes dos testes de
  produto; manifesto foi regenerado e o CI final `52186845521` no SHA
  documental `7cf9def3` terminou `completed/success` em 8m20s, com todos os
  gates do workflow aprovados.
- 2026-12-28 — **SMTP source-wide rate limit**: além do bucket por identidade,
  o endpoint SMTP AUTH passou a limitar a origem/IP anonimizada, impedindo
  bypass por rotação de usernames. Código: `56d58bd2`; declaração de env no
  Turbo: `d7d8e56c`. Teste unitário 4/4 PASS; integração focal local SKIPPED
  sem infraestrutura. Os runs `52191257112` (lint) e `52192162649` (manifesto
  stale) falharam antes dos testes de produto; a evidência foi regenerada no
  commit documental `00f04e74` e o CI final `52192683024` terminou
  `completed/success`, com todos os gates do workflow aprovados.
- 2026-12-28 — **one-time rotated webhook secret**: a rotação agora entrega o
  segredo somente na resposta imediata da mutation, permitindo cópia na tela
  sem reintroduzir o segredo em listagem/detalhe. Código: `05fec9fc`.
  Typecheck e diff local passaram; o CI `52197502312` parou no manifesto stale
  antes dos testes. Manifesto foi regenerado em `606f43de` e o CI final
  `52197870237` terminou `completed/success`, com todos os gates aprovados.
- 2026-12-28 — **persisted webhook secret write-only on update**:
  `WebhookService.updateWebhook` deixou de devolver o segredo persistido em
  atualizações sem rotação; apenas o segredo recém-gerado por rotação pode ser
  retornado uma vez. A regressão negativa está em
  `webhook-service.unit.test.ts` (29/29 PASS local). Os runs `52203288559` e
  `52203841186` falharam antes da validação final: o primeiro por consumidores
  sem narrowing de tipos e o segundo por manifesto stale; ambos foram
  reproduzidos e corrigidos, sem mascarar falhas.
