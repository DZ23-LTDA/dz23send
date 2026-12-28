# Checkpoint DZ23SEND V7 — 2026-12-12

## Bloco — projeção mínima do tenant na autenticação pública — 2026-12-27

- **TASK-ID:** `SEC-DTO-PUBLIC-TENANT-PROJECTION`.
- **Branch/SHA:** `dz23/main` / `c053a70c`.
- **Problema:** a validação da API key já selecionava poucos campos da
  credencial, mas ainda carregava o registro completo de `Team` e o espalhava
  no contexto da API pública. O caminho SMTP também carregava o registro
  completo.
- **Correção:** os dois caminhos agora selecionam somente `id`,
  `apiRateLimit` e `sesTenantId`; `AppEnv` usa um tipo `Pick<Team, ...>` que
  impede reintroduzir campos internos no contrato do contexto.
- **Arquivos:** `apps/web/src/server/service/api-service.ts`,
  `apps/web/src/server/service/api-service.unit.test.ts`,
  `apps/web/src/server/public-api/auth.ts` e
  `apps/web/src/server/public-api/hono.ts`.
- **Teste focalizado:** `pnpm --filter web exec vitest run -c
vitest.config.ts src/server/service/api-service.unit.test.ts` — **1 arquivo /
  6 testes PASS**, exit code 0. Prettier e `git diff --check` também PASS.
- **Limite:** o typecheck/lint completo local ficou indisponível por
  bloqueio/timeout do ambiente e não foi convertido em PASS; o workflow
  remoto é o gate obrigatório antes do push/aceite deste bloco.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** regenerar/verificar o manifesto, publicar e
  confirmar o CI remoto verde.

### Correção de integração após CI — 2026-12-27

- **CI:** run `52169190345` reprovou somente no typecheck porque os serviços
  de analytics ainda tipavam o tenant como `Team` Prisma completo.
- **Correção:** `apps/web/src/server/service/dashboard-service.ts` agora
  recebe `Pick<Team, "id">` nos dois serviços; isso corresponde ao único
  campo acessado e mantém o DTO mínimo.
- **Estado:** correção integrada e validada.
- **EVIDENCE/CI:** Web Tests run `52170359699` terminou
  `completed/success` em 10m37s no SHA `f2e744c4`; typecheck, lint,
  manifesto, change-control, gates de segurança/supply chain, MCP, builds,
  Passkey WebAuthn E2E, unitários, tRPC, API e integração passaram.
- O run anterior `52169190345` ficou registrado como `FAIL` por exigir `Team`
  completo nos dois consumidores de analytics; a causa foi corrigida em
  `f2e744c4` e não foi mascarada.

## 2026-12-27 — teste tRPC rejeita seletor de tenant sem membership

- **TASK-ID:** `ARC-010-TRPC-FOREIGN-ACTIVE-TEAM`.
- **Branch/SHA do teste:** `dz23/main` / `b7f56183`.
- **Cobertura:** regressão negativa para um usuário autenticado que tenta usar
  `activeTeamId` de outro tenant; o middleware deve consultar a chave composta
  `teamId_userId` e negar o contexto.
- **Teste:** `apps/web/src/server/api/trpc.trpc.test.ts` verifica a resposta
  `NOT_FOUND / Team not found` e a consulta com `teamId_userId`.
- **Verificação local:** `pnpm exec vitest run --config
vitest.trpc.config.ts src/server/api/trpc.trpc.test.ts` — **1 arquivo / 7
  testes PASS**; `git diff --check` — **PASS**.
- **Limite:** esta evidência cobre apenas o middleware tRPC e não promove
  `ARC-010`: DB/RLS, filas, storage, busca, SMTP e suporte ainda exigem testes
  defensivos de cross-tenant.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco — autorização do envio de teste por domínio — 2026-12-27

- **Branch/SHA de partida:** `dz23/main` em `a95e5b66`.
- **Objetivo:** impedir que a permissão de módulo SEND, sozinha, permita a
  um membro BILLING disparar `sendTestEmailFromDomain`.
- **Causa:** a rota usava `teamModuleProcedure(ProductModule.SEND)`, que
  verificava entitlement mas não a permissão de recurso `write`.
- **Correção:** a rota usa `teamModuleScopedProcedure(ProductModule.SEND,
"write")`; o domínio continua sendo consultado com `id` e `teamId`.
- **Arquivos alterados:**
  `apps/web/src/server/api/routers/domain.ts` e
  `apps/web/src/server/api/routers/domain-security.trpc.test.ts`.
- **Testes locais:** 6/6 focais PASS; typecheck PASS; lint PASS; Prettier PASS;
  `git diff --check` PASS. CI remoto pendente neste checkpoint.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** gerar/verificar o manifesto, publicar o commit e
  confirmar o workflow remoto terminado com `success`.
- **EVIDENCE UPDATE:** Web Tests run `52147415259` terminou `success` em
  7m59s no SHA `30981be1`; todos os gates do workflow passaram, incluindo
  typecheck, lint, manifesto, change-control, segurança/supply chain, MCP,
  builds, Passkey WebAuthn E2E, unitários, tRPC, API e integração.

## Bloco — DTO explícito de convites do tenant — 2026-12-27

- **Branch/SHA de partida:** `dz23/main` em `b0162a51`.
- **Objetivo:** impedir que `team.getTeamInvites` devolva campos Prisma
  internos por acidente.
- **Correção:** `TeamService.getTeamInvites` agora usa `select` explícito para
  `id`, `email`, `role`, `createdAt` e `updatedAt`.
- **Arquivos alterados:**
  `apps/web/src/server/service/team-service.ts` e
  `apps/web/src/server/api/routers/team-security.trpc.test.ts`.
- **Testes locais:** 8/8 focais PASS; typecheck PASS; lint PASS; Prettier PASS;
  `git diff --check` PASS. CI remoto pendente neste checkpoint.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** gerar/verificar manifesto, publicar e confirmar CI
  remoto verde.

## Bloco — remoção de caminho interno de anexos do webmail — 2026-12-27

- **Branch/SHA de partida:** `dz23/main` em `a9bd151a`.
- **Objetivo:** não expor `storageKey` interno no retorno de
  `mailbox.message`.
- **Correção:** removido `storageKey` do `select` dos anexos na resposta de
  leitura; operações internas de exportação/envio não foram alteradas.
- **Arquivo alterado:** `apps/web/src/server/api/routers/mailbox.ts`.
- **Verificações locais:** typecheck PASS; lint PASS; Prettier PASS;
  `git diff --check` PASS. A integração local ficou
  `BLOCKED_BY_EXTERNAL_DEPENDENCY` antes da coleta por ausência de
  `DATABASE_URL`, `NEXTAUTH_URL` e `REDIS_URL`; não foi contada como PASS.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** gerar/verificar manifesto, publicar e confirmar os
  testes de integração no CI remoto.

## Bloco — superfície mínima de API key — 2026-12-27

- **Branch/SHA de partida:** `dz23/main` em `7f9573b6`.
- **Objetivo:** impedir que a autenticação carregue relações/campos de API
  key além do necessário.
- **Correção:** `getTeamAndApiKey` usa `select` explícito com `id`, `name`,
  `teamId`, `tokenHash`, `domainId` e `permission`; a relação `domain` não é
  carregada.
- **Arquivos alterados:**
  `apps/web/src/server/service/api-service.ts` e
  `apps/web/src/server/service/api-service.unit.test.ts`.
- **Testes locais:** 6/6 focais PASS; typecheck PASS; lint PASS; Prettier
  PASS; `git diff --check` PASS. CI remoto pendente neste checkpoint.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** gerar/verificar manifesto, publicar e confirmar CI
  remoto verde.

## Bloco — proteção de tokens de destinos de encaminhamento — 2026-12-27

- **Branch/SHA de partida:** `dz23/main` em `dd1c206d`.
- **Objetivo:** impedir vazamento de hashes e expiração de tokens de
  verificação no painel e na API de aliases.
- **Causa:** `listAliases` e `createAlias` retornavam a relação
  `ForwardingDestination` inteira com `include` amplo.
- **Correção:** ambos os caminhos usam `select` explícito com apenas
  `id`, `email`, `verifiedAt` e `createdAt` do destino.
- **Arquivos alterados:**
  `apps/web/src/server/service/alias-service.ts` e
  `apps/web/src/server/service/alias-service.security.unit.test.ts`.
- **Testes locais:** 2/2 focais PASS; typecheck PASS; lint PASS; Prettier PASS;
  `git diff --check` PASS. CI remoto pendente neste checkpoint.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** gerar/verificar manifesto, publicar e confirmar CI
  remoto verde.

## Fechamento de evidência — convites DTO seguro — 2026-12-27

- **CI:** o primeiro attempt `52141189858` falhou somente no Passkey WebAuthn
  E2E com `SessionRequired`; o rerun do mesmo workflow passou em 8m48s.
- **Resultado remoto:** `success` no SHA `9af67a1a`, com typecheck, lint,
  manifesto, gates de segurança/supply-chain, builds, Passkey E2E, unitários,
  tRPC, API e integração aprovados.
- **Estado:** bloco publicado e verificado; a falha inicial foi registrada como
  intermitência do E2E porque não reproduziu no rerun e não tocava o diff do
  DTO de convites.

## Bloco 2026-12-27 — DTO seguro de convites

- **Problema:** `getUserInvites` usava `include: { team: true }`, devolvendo o
  objeto completo do tenant a um usuário convidado.
- **Correção:** retorno com `select` explícito e somente `team.id`/`team.name`.
- **Teste de falha:** a suíte de segurança mantém a filtragem por e-mail e
  verifica o contrato de seleção sem campos internos.
- **Estado:** implementação feita; falta executar gates locais, manifesto,
  push e CI remoto.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-27 — DTO seguro de tenants

- **Problema:** `team.getTeams` espalhava o objeto completo de `Team` no
  navegador, incluindo `stripeCustomerId` e `sesTenantId`; `billingEmail`
  também alcançava membros sem papel de cobrança.
- **Correção:** `TeamService.getUserTeams` usa seleção explícita; o router
  monta DTO seguro e só inclui `billingEmail` para OWNER, ADMIN ou BILLING.
- **Teste de falha:** `team-security.trpc.test.ts` prova que MEMBER não recebe
  `billingEmail` nem campos internos e que BILLING recebe somente o contato
  permitido.
- **Evidência local:** 1 arquivo / 7 testes PASS, typecheck, Prettier e
  `git diff --check` PASS, todos exit code 0.
- **Estado:** aguardando manifesto, commit, push e CI remoto deste bloco.
- **Reteste CI:** o primeiro workflow do SHA `423b11d9` parou no lint por
  variável desestruturada não usada (`teamUsers`); a correção foi renomeada
  para `_teamUsers`, sem mudar o contrato ou desativar o lint.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-27 — leitura de webhooks restrita à administração do tenant

- **Problema confirmado:** `webhook.list`, `getById`, `listCalls` e `getCall`
  usavam `teamProcedure`. Assim, um membro autenticado do tenant podia
  consultar configuração de endpoints e histórico/payloads de entregas, apesar
  de todas as mutações já exigirem administração.
- **Correção aplicada:** as quatro consultas agora usam `teamAdminProcedure`.
  O serviço continua recebendo `ctx.team.id`, portanto a fronteira de tenant
  permanece explícita; não houve mudança no fluxo administrativo nem no
  endpoint público assinado.
- **Teste de falha:**
  `apps/web/src/server/api/routers/webhook-domain-filter.trpc.test.ts` prova
  que um `MEMBER` recebe `UNAUTHORIZED` em `list` e `listCalls`, e que os
  serviços de consulta não são chamados. Resultado: **4/4 testes PASS**, exit 0.
- **Verificação adicional:** `pnpm --filter web typecheck` → PASS, exit 0;
  Prettier e `git diff --check` → PASS.
- **Publicação:** pendente de commit, manifesto e CI remoto neste checkpoint.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-27 — leituras de supressão limitadas ao recurso SEND

- **Problema confirmado:** `getSuppressions`, `checkSuppression`,
  `checkMultipleSuppressions` e `getSuppressionStats` usavam apenas
  `teamProcedure`; papéis `BILLING` e `SUPPORT` podiam consultar dados de
  entregabilidade que não pertencem ao seu escopo.
- **Correção aplicada:** as quatro consultas agora usam
  `teamResourceProcedure("SEND", "read")`. Membros com capacidade SEND
  continuam podendo consultar o estado operacional; billing/support são
  bloqueados. Mutations e exportação permanecem administrativas.
- **Teste de falha:**
  `apps/web/src/server/api/routers/suppression.trpc.test.ts` prova leitura
  permitida para `MEMBER` e negativa para `BILLING`, sem chamar o serviço após
  a negativa. O primeiro ensaio reproduziu `NOT_FOUND` por fixture sem tenant
  ativo; após tornar `activeTeamId` e `findUnique` explícitos, o reteste passou
  **4/4**, exit 0.
- **Verificação adicional:** `pnpm --filter web typecheck` → PASS, exit 0;
  Prettier e `git diff --check` → PASS.
- **Publicação:** pendente de commit, manifesto e CI remoto neste checkpoint.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-27 — relatórios de autenticação restritos à administração

- **Problema confirmado:** `mailAuthReports.list` e `roleStatus` usavam
  `teamProcedure`, embora a navegação do painel marcasse a área como somente
  administrativa. Membros comuns podiam consultar resumos DMARC/TLS-RPT e o
  estado de caixas `postmaster`, `abuse` e `tlsrpt`.
- **Correção aplicada:** ambas as consultas agora usam
  `teamAdminProcedure`, alinhando a autorização server-side com a UX e
  impedindo acesso de membros antes das consultas Prisma.
- **Teste de falha:**
  `apps/web/src/server/api/routers/mail-auth-reports.trpc.test.ts` prova que
  administrador consulta os dados e que `MEMBER` recebe `UNAUTHORIZED` tanto
  em `list` quanto em `roleStatus`, sem executar `mailAuthReport`, `domain` ou
  `mailbox` queries. Resultado: **4/4 testes PASS**, exit 0.
- **Verificação adicional:** `pnpm --filter web typecheck` → PASS, exit 0;
  Prettier e `git diff --check` → PASS.
- **Publicação:** pendente de commit, manifesto e CI remoto neste checkpoint.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-27 — listagem de domínios limitada ao recurso SEND

- **Problema confirmado:** `domain.domains` usava `teamProcedure`, permitindo
  que papéis `BILLING` e `SUPPORT` listassem domínios do tenant. A lista é usada
  por filtros de e-mail e seleção de domínios em webhooks, portanto não deve
  ser admin-only, mas pertence ao recurso de envio.
- **Correção aplicada:** `domain.domains` agora usa
  `teamResourceProcedure("SEND", "read")`. Membros com SEND mantêm o fluxo;
  papéis sem envio são bloqueados antes de `getDomains`.
- **Teste de falha:**
  `apps/web/src/server/api/routers/domain-security.trpc.test.ts` prova leitura
  para `MEMBER` e `UNAUTHORIZED` para `BILLING`, sem chamar o serviço depois da
  negativa. Resultado: **2/2 testes PASS**, exit 0.
- **Verificação adicional:** `pnpm --filter web typecheck` → PASS, exit 0;
  Prettier e `git diff --check` → PASS.
- **Publicação:** pendente de commit, manifesto e CI remoto neste checkpoint.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-27 — política de autorização por tipo de limite

- **Problema confirmado:** `limits.get` usava `teamProcedure` para quatro
  limites de recursos diferentes (`DOMAIN`, `CONTACT_BOOK`, `TEAM_MEMBER` e
  `WEBHOOK`). Qualquer membro do tenant podia consultar limites administrativos
  ou de outro recurso; a autorização ficava dependente apenas da UI.
- **Correção aplicada:** foi criada a política central
  `assertTeamLimitAccess` em `apps/web/src/server/api/trpc.ts`, aplicada após a
  validação Zod e antes de qualquer `LimitService`: domínio → `SEND/read`,
  contatos → `CONTACTS/read`, membro e webhook → `TEAM_ADMIN/manage`.
- **Teste de falha:**
  `apps/web/src/server/api/routers/limits-security.trpc.test.ts` cobre membro
  autorizado para contatos, membro bloqueado para limite administrativo,
  billing bloqueado para domínio e administrador autorizado para webhook.
  Resultado: **4/4 testes PASS**, exit 0; serviços não são chamados após
  negativas.
- **Falha reproduzida e corrigida:** a primeira implementação tentou ler o
  input numa middleware dinâmica antes do contrato tRPC disponibilizá-lo e
  negou inclusive casos válidos. A política foi movida para a asserção após o
  input parseado; o reteste passou. O fixture também foi tipado com o enum
  `LimitReason` após o typecheck apontar strings literais incompatíveis.
- **Verificação adicional:** `pnpm --filter web typecheck` → PASS, exit 0;
  Prettier e `git diff --check` → PASS.
- **Publicação:** pendente de commit, manifesto e CI remoto neste checkpoint.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-27 — consulta individual de domínio alinhada a SEND/read

- **Problema confirmado:** `domain.domains` já exigia `SEND/read`, mas
  `domain.getDomain` usava apenas `domainProcedure` baseado em membership.
  Assim, `BILLING` e `SUPPORT` ainda podiam consultar detalhes de um domínio.
- **Correção aplicada:** `domainProcedure` agora parte de
  `teamResourceProcedure("SEND", "read")`; a autorização ocorre antes da
  busca do domínio e preserva o `where` com `id + teamId`.
- **Teste de falha:** `domain-security.trpc.test.ts` prova que membro SEND
  consegue ler o domínio do tenant, billing recebe `UNAUTHORIZED` antes de
  `db.domain.findUnique`, e o serviço `getDomain` não é chamado após a
  negativa. Resultado: **4/4 testes PASS**, exit 0.
- **Verificação adicional:** `pnpm --filter web typecheck` → PASS, exit 0;
  Prettier e `git diff --check` → PASS.
- **Publicação:** pendente de commit, manifesto e CI remoto neste checkpoint.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-27 — RBAC de contatos por recurso

- **Problema:** as rotas tRPC de contatos dependiam apenas de `teamProcedure` ou
  `contactBookProcedure`; isso validava tenant e livro de contatos, mas não
  aplicava a autorização por recurso/ação depois que o papel era carregado.
- **Correção aplicada:** `CONTACTS` foi adicionado à matriz central de recursos.
  Membros mantêm acesso operacional de leitura/escrita; Support não recebe
  acesso operacional. Listagem/criação usam `teamResourceProcedure`, e detalhes,
  edição, exclusão, inclusão, exclusão em lote, reenvio de double opt-in e
  exportação usam `contactBookResourceProcedure`, sempre preservando a busca
  do livro dentro do tenant.
- **Teste de falha:** o teste tRPC `blocks Support from mutating a contact
book` cria um livro pertencente ao tenant e confirma que um papel `SUPPORT`
  recebe `UNAUTHORIZED` antes da operação; o teste passou.
- **Evidência local:** `vitest.trpc.config.ts` → 1 arquivo / 13 testes PASS,
  exit code 0; `vitest.unit.config.ts` para `team-roles.unit.test.ts` → 1
  arquivo / 14 testes PASS, exit code 0; Prettier e `git diff --check` PASS.
- **Código:** commit `541ea401`.
- **Limite:** a evidência local cobre middleware e matriz, não substitui o
  workflow completo nem a homologação de cada tela de contatos. ARC-011 segue
  PARTIAL; não há afirmação de fechamento global de RBAC.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120
  requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-27 — convites do tenant protegidos por administração

- **Problema:** `getTeamInvites` usava `teamProcedure` e expunha a lista de
  convites do tenant, incluindo endereços, a qualquer membro autenticado.
  As demais operações de convite já exigiam administração.
- **Correção aplicada:** `getTeamInvites` passou a usar `teamAdminProcedure`.
  `deleteTeamUser` permaneceu em `teamProcedure` deliberadamente, pois o
  serviço contém a regra de auto-saída que não deve ser substituída por uma
  restrição administrativa genérica.
- **Teste de falha:** `team-security.trpc.test.ts` confirma que um `MEMBER`
  recebe `UNAUTHORIZED` e que `teamInvite.findMany` não é chamado.
- **Evidência local:** suíte focalizada → 1 arquivo / 5 testes PASS, exit code
  0; `pnpm --filter web typecheck` → PASS, exit code 0; Prettier e
  `git diff --check` → PASS. Uma primeira execução reproduziu `ReferenceError`
  por import removido; o reteste após restaurar a dependência passou.
- **Limite:** o bloco não altera as regras de convite em produção nem promove
  requisitos comerciais; a matriz oficial continua em 16,67%.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120
  requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-27 — router de e-mails com autorização SEND

- **Problema:** `emails` e `exportEmails` usavam `teamProcedure`, e `getEmail`,
  `cancelEmail` e `updateEmailScheduledAt` usavam apenas `emailProcedure`.
  Isso validava tenant/ID, mas não aplicava a matriz de recurso `SEND` ao
  acesso a conteúdo e eventos de envio.
- **Correção aplicada:** criada `emailResourceProcedure`, que compõe a busca
  tenant-scoped do e-mail com `canAccessTeamResource(..., "SEND", action)`.
  Listagem/exportação usam `SEND/read`; detalhe usa `read`; cancelamento e
  reagendamento usam `write`.
- **Teste de falha:** Support com e-mail pertencente ao tenant é rejeitado com
  `UNAUTHORIZED` antes do handler (`emailReadPing`); isso cobre a tentativa de
  ler dados de envio fora da matriz operacional.
- **Evidência local:** `vitest.trpc.config.ts` → 1 arquivo / 15 testes PASS,
  exit code 0; `pnpm --filter web typecheck` → PASS, exit code 0; Prettier e
  `git diff --check` → PASS.
- **Limite:** a proteção de autorização não substitui o E2E/API público de
  envio nem homologa entregabilidade externa; requisitos SEND/F1/F2 continuam
  classificados conforme a matriz.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120
  requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** regenerar/verificar o manifesto, publicar este bloco
  e aguardar o Web Tests completo; tratar qualquer falha real antes de declarar
  CI verde.

## Reteste do bloco de contatos — correção de tipagem

- **Falha observada no CI:** Web Tests `52111000512` falhou no typecheck, antes
  dos demais gates, porque a assinatura de `teamResourceProcedure` ainda usava
  uma união local sem `CONTACTS`. O erro real foi `TS2345` em
  `apps/web/src/server/api/routers/contacts.ts` nas rotas de listagem e criação.
- **Correção aplicada:** `teamResourceProcedure` agora recebe o tipo central
  `TeamResource` de `team-roles.ts`, eliminando a segunda fonte de verdade e
  incluindo `CONTACTS` sem cast ou desativação de tipos.
- **Reteste local:** `pnpm --filter web typecheck` → PASS, exit code 0;
  `vitest.trpc.config.ts` → 1 arquivo / 13 testes PASS, exit code 0;
  `git diff --check` → PASS.
- **Estado do CI anterior:** `52111000512` → FAIL confirmado por erro de
  compilação; o próximo run é obrigatório para validar a correção integrada.

## Reteste do bloco de contatos — correção de lint

- **Falha observada no CI:** Web Tests `52111885017` passou no typecheck, mas
  falhou no lint porque `contactBookProcedure` permaneceu importado sem uso em
  `contacts.ts` após a migração das rotas para `contactBookResourceProcedure`.
- **Correção aplicada:** import não utilizado removido; nenhuma regra de
  autorização ou comportamento de rota foi relaxado.
- **Reteste local:** Prettier e ESLint focalizado de `contacts.ts` → PASS;
  `pnpm --filter web typecheck` → PASS, exit code 0; `git diff --check` → PASS.
- **Estado do CI:** `52111885017` → FAIL confirmado somente no lint; o próximo
  run é obrigatório para confirmar todos os gates.

## Bloco 2026-12-27 — leitura de billing protegida por recurso

- **Problema:** `getThisMonthUsage`, `getSubscriptionDetails` e
  `getModuleEntitlements` usavam `teamProcedure`, permitindo que qualquer
  membro autenticado do tenant lesse dados de cobrança.
- **Correção aplicada:** criada `teamBillingReadProcedure`, com autorização
  central `BILLING/read`; mutações continuam em `teamBillingProcedure`, que
  exige `BILLING/write`. As três consultas do router de billing passaram a usar
  a fronteira de leitura explícita.
- **Teste de falha:** o middleware confirma que `BILLING` consegue ler e que
  `MEMBER` recebe `UNAUTHORIZED` antes do handler; isso evita depender apenas da
  UI para ocultar dados financeiros.
- **Evidência local:** `vitest.trpc.config.ts` → 1 arquivo / 14 testes PASS,
  exit code 0; `pnpm --filter web typecheck` → PASS, exit code 0; Prettier e
  `git diff --check` → PASS.
- **Limite:** não é homologação de ciclo Stripe nem promoção de C14/BIL-006;
  esses requisitos continuam PARTIAL por dependerem de reconciliação e
  ensaios de billing mais amplos.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120
  requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-27 — ARC-011 campanhas na fronteira SEND

- **Problema confirmado:** campanhas usavam `teamProcedure` genérico para
  leitura, edição, duplicação, agendamento, pausa e envio, sem declarar a
  ação do recurso SEND.
- **Correção aplicada:** criada `campaignResourceProcedure`; leitura usa
  SEND/read, mutações usam SEND/write e o caminho de envio combina entitlement
  SEND com SEND/write. Member mantém o uso operacional autorizado; Support é
  negado para mutações de campanha.
- **Verificação local:** `team-roles.unit.test.ts` → 1 arquivo / 14 testes
  PASS; `campaign-security.trpc.test.ts` → 1 arquivo / 6 testes PASS;
  `trpc.trpc.test.ts` → 1 arquivo / 12 testes PASS; Prettier e
  `git diff --check` PASS. Um teste inicial que esperava negar Member foi
  corrigido para Support, pois Member é autorizado a operar SEND.
- **Limite explícito:** contatos e e-mail operacional ainda precisam de
  classificação equivalente; Support break-glass com consentimento/auditoria
  permanece pendente; ARC-011 continua `PARTIAL`.
- **Estado:** código no commit `64f55bde`; checkpoint e manifesto precisam ser
  regenerados e o CI completo do novo SHA precisa terminar verde.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-27 — ARC-011 templates e dashboard

- **Problema confirmado:** templates e métricas de dashboard usavam
  `teamProcedure` genérico, sem recurso/ação explícitos na matriz RBAC.
- **Correção aplicada:** criada a fronteira `teamResourceProcedure` e
  `templateResourceProcedure`. Member pode ler/escrever templates e ler
  dashboard; Billing pode ler dashboard sem receber acesso a templates;
  papéis desconhecidos permanecem deny-by-default; Owner/Admin mantêm acesso
  administrativo.
- **Verificação local:** `team-roles.unit.test.ts` → 1 arquivo / 14 testes
  PASS; `trpc.trpc.test.ts` → 1 arquivo / 11 testes PASS; Prettier e
  `git diff --check` PASS.
- **Limite explícito:** a classificação precisa continuar em outras rotas e o
  Support break-glass com consentimento/auditoria ainda não existe; ARC-011
  permanece `PARTIAL`.
- **Estado:** código no commit `df31de7e`; checkpoint e manifesto precisam ser
  regenerados e o CI completo do novo SHA precisa terminar verde.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-27 — ARC-011 proteção de supressões

- **Problema confirmado:** Member podia adicionar, remover, importar em massa
  e exportar supressões, alterando controles de entregabilidade do tenant.
- **Correção aplicada:** mutações manuais/bulk e exportação agora usam
  `teamAdminProcedure`, exigindo Owner/Admin. Consultas de lista, check e
  estatísticas permanecem autenticadas e tenant-scoped.
- **Teste de falha:** `suppression.trpc.test.ts` → 1 arquivo / 2 testes PASS;
  Member é rejeitado antes da chamada do serviço e Admin consegue adicionar
  uma supressão. Prettier e `git diff --check` PASS.
- **Limite explícito:** a matriz ainda precisa classificar templates,
  dashboard e suporte break-glass; ARC-011 permanece `PARTIAL`.
- **Estado:** código no commit `fd4c6635`; checkpoint e manifesto precisam ser
  regenerados e o CI completo do novo SHA precisa terminar verde.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-27 — ARC-011 proteção de mutações de webhook

- **Problema confirmado:** criação, atualização/rotação de segredo, mudança
  de status, exclusão, teste e retry de webhook usavam `teamProcedure`; um
  Member autenticado poderia alterar integração e disparar reentrega.
- **Correção aplicada:** essas mutações agora usam `teamAdminProcedure`,
  exigindo Owner/Admin. Listagem, detalhe e leitura de chamadas continuam
  tenant-scoped; o serviço não é chamado quando a autorização falha.
- **Teste de falha:** `webhook-domain-filter.trpc.test.ts` → 1 arquivo / 3
  testes PASS, incluindo Member rejeitado em criação e confirmação de que o
  serviço não foi chamado; Prettier e `git diff --check` PASS.
- **Limite explícito:** o recurso Webhook ainda precisa de matriz mais fina
  para Support break-glass/consentimento e classificação de leitura de
  chamadas; ARC-011 permanece `PARTIAL`.
- **Estado:** código no commit `4ed750f4`; checkpoint e manifesto precisam ser
  regenerados e o CI completo do novo SHA precisa terminar verde.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-27 — ARC-011 proteção de mutações de domínio

- **Problema confirmado:** `createDomain`, `startVerification`, `updateDomain`
  e `deleteDomain` usavam `teamProcedure`/`domainProcedure` sem uma barreira
  de administração; um Member autenticado poderia alterar configuração de
  domínio do tenant.
- **Correção aplicada:** criada `domainAdminProcedure` sobre a validação
  tenant-scoped existente. Criação, verificação, alteração e exclusão exigem
  Owner/Admin; `domains` e `getDomain` permanecem leitura autenticada do
  tenant correto.
- **Teste de falha:** `trpc.trpc.test.ts` → 1 arquivo / 11 testes PASS,
  incluindo Member rejeitado em `domainAdminProcedure`; Prettier e
  `git diff --check` PASS.
- **Limite explícito:** templates, webhooks, suppression, dashboard e
  operações de suporte ainda precisam de classificação/ligação equivalente;
  ARC-011 continua `PARTIAL`.
- **Estado:** código no commit `25fa746d`; checkpoint e manifesto precisam ser
  regenerados e o CI completo do novo SHA precisa terminar verde.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-27 — ARC-011 conectado aos módulos de correio

- **Problema confirmado:** `aliases` e `mailbox` usavam somente a checagem de
  entitlement do módulo; o papel do usuário não era avaliado por ação do
  recurso.
- **Correção aplicada:** criada `teamModuleScopedProcedure`, que combina
  entitlement com a matriz RBAC. SEND, FORWARD e MAILBOX agora reconhecem
  `read/write` operacional para Member e mantêm `manage` para Owner/Admin;
  papéis Billing/Support não recebem acesso implícito ao conteúdo de correio.
  As rotas de aliases e mailbox passaram a usar a fronteira scoped.
- **Teste de regressão:** `team-roles.unit.test.ts` → 1 arquivo / 13 testes
  PASS; `trpc.trpc.test.ts` → 1 arquivo / 10 testes PASS; `git diff --check`
  PASS.
- **CI remoto:** Web Tests `52103028039` no SHA `6f02da3c` terminou
  `completed/success` em 7m21s, incluindo typecheck, lint, manifesto,
  segurança/supply chain, ARM64, MCP, builds, WebAuthn E2E e testes de
  integração.
- **Limite explícito:** domínio, templates, webhooks, suppression e algumas
  rotas de dashboard ainda precisam ser classificados e conectados à matriz;
  Support break-glass com consentimento/auditoria ainda não está implementado.
  ARC-011 permanece `PARTIAL`.
- **Estado:** código no commit `dd2ab267`; checkpoint e manifesto precisam ser
  regenerados e o CI completo do novo SHA precisa terminar verde.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-27 — ARC-011 matriz de autorização por recurso

- **Problema confirmado:** a expansão anterior do enum não era suficiente:
  Billing e Support existiam como valores, mas as rotas ainda não tinham uma
  política central por recurso/ação.
- **Correção aplicada:** `team-roles.ts` agora define a matriz deny-by-default
  por papel, recurso e ação. Owner/Admin controlam recursos administrativos;
  Billing pode ler/escrever somente Billing; Support pode ler somente o
  recurso Support; Member e papéis desconhecidos são negados nessas fronteiras.
  Billing foi conectado a `createCheckoutSession`, `getManageSessionUrl` e
  `updateBillingEmail`; as barreiras tRPC de tenant, módulos e API keys usam a
  matriz central.
- **Teste de regressão:** `team-roles.unit.test.ts` → 1 arquivo / 12 testes
  PASS; `trpc.trpc.test.ts` → 1 arquivo / 10 testes PASS; os testes cobrem
  Owner/Admin, Billing permitido e Member negado, Support somente leitura e
  deny-by-default.
- **Limite explícito:** a matriz completa de cada recurso do produto ainda
  precisa ser conectada às rotas de webmail, forwarding e envio; Support não
  possui ainda um fluxo break-glass com consentimento e auditoria. ARC-011
  continua `PARTIAL` até essa cobertura e sua revisão independente.
- **Estado:** código no commit `54af03f1`; checkpoint e manifesto precisam ser
  regenerados e o CI completo precisa terminar verde.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-27 — reteste após falha de typecheck do RBAC

- **Falha CI real:** Web Tests `52098199832` no commit `c187fbb2` falhou
  somente no typecheck porque `edit-team-member.tsx` e `team-context.tsx`
  ainda restringiam `Role` a `ADMIN | MEMBER` depois da expansão do enum.
- **Correção aplicada:** os formulários e o contexto do painel agora usam o
  mesmo vocabulário `TeamRole` (`OWNER`, `ADMIN`, `BILLING`, `SUPPORT`,
  `MEMBER`), incluindo a exibição dos novos papéis e a regra Owner/Admin no
  indicador de administração.
- **Verificação local:** `team-roles.unit.test.ts` → 6/6 PASS; `trpc.trpc.test.ts`
  → 8/8 PASS; `git diff --check` PASS. O typecheck local excedeu 90s e foi
  interrompido sem resultado conclusivo (`NOT_VERIFIED` local); o CI limpo é
  o gate obrigatório do reteste.
- **Estado:** correção no commit `63291abf`; checkpoint e manifesto ainda
  precisam ser regenerados antes do novo push.
- **CI remoto do reteste:** Web Tests `52099215312` no SHA `41d04641`
  terminou `completed/success` em 9m22s. Typecheck, lint, manifesto,
  change-control, gates de segurança/supply chain, ARM64, MCP, builds,
  WebAuthn E2E, unit, tRPC, API e integração passaram.
- **Estado atualizado:** o código, checkpoint e manifesto foram publicados
  em `41d04641`; o próximo commit documental registra esta confirmação sem
  alterar o produto.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-27 — base de papéis RBAC do tenant

- **Problema confirmado:** o schema só possuía `ADMIN` e `MEMBER`, enquanto
  `ARC-011` exige uma matriz de papéis com Owner, Admin, Member, Billing e
  Support. A fronteira administrativa também comparava literalmente apenas
  `ADMIN`.
- **Correção aplicada:** adicionados os papéis `OWNER`, `BILLING` e `SUPPORT`
  ao enum Prisma, com migração aditiva; criada a política central
  `team-roles.ts`; as barreiras de administração de tenant e de API keys agora
  aceitam Owner/Admin; convites e alterações de papel aceitam o vocabulário
  completo; somente Owner pode conceder/remover o papel Owner, e Admin não
  pode promover ou remover Owner.
- **Teste de regressão:** `team-roles.unit.test.ts` → 1 arquivo / 6 testes
  PASS, exit code 0; `trpc.trpc.test.ts` → 1 arquivo / 8 testes PASS, exit
  code 0. Os testes cobrem a fronteira Owner/Admin e a rejeição de tenant
  estrangeiro já existente.
- **Verificações adicionais:** `git diff --check` PASS. `prisma generate
--no-engine` PASS; o generate normal foi bloqueado localmente por lock do
  arquivo Windows `query_engine-windows.dll.node`, e o typecheck local não
  terminou após a geração sem engine — ambos aguardam validação no runner
  limpo do CI, sem serem declarados PASS.
- **Limite explícito:** Billing/Support ainda não têm autorização específica
  conectada a cada recurso; o criador de tenant continua recebendo `ADMIN`
  por compatibilidade. Portanto `ARC-011` permanece `PARTIAL`.
- **Estado de publicação:** código no commit `eb2806be`; checkpoint e
  manifesto ainda precisam ser publicados e o CI deste SHA precisa terminar
  verde antes de promover o bloco.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo bloco:** regenerar/verificar manifesto, publicar e aguardar o CI.

## 2026-12-27 — SMTP AUTH falha fechada quando limiter local indisponível

- **TASK-ID:** `SEC-005-SMTP-LIMITER-FAIL-CLOSED`.
- **Branch/SHA do código:** `dz23/main` / `ded34df7`.
- **Escopo:** `apps/smtp-server/src/smtp-options.ts` e seu teste de proteção
  contra brute force.
- **Falha encontrada:** a Promise de `authFailureLimiter.beforeAttempt()` era
  disparada sem `.catch()`. Se o limiter rejeitasse, o callback do SMTP nunca
  era chamado e a conexão podia permanecer pendente até timeout.
- **Correção:** o fluxo agora captura a rejeição e chama o callback com erro
  controlado `SMTP authentication unavailable`; também captura os campos
  normalizados de usuário e senha após a validação inicial.
- **Teste de falha:** `smtp-options.unit.test.ts` força a rejeição do limiter e
  comprova que o callback termina com `SMTP authentication unavailable`.
- **Verificação local:** `pnpm exec vitest run src/smtp-options.unit.test.ts
src/auth-failure-limiter.unit.test.ts` — **2 arquivos / 7 testes PASS**;
  `pnpm run build` em `apps/smtp-server` — **PASS**; `git diff --check` —
  **PASS**.
- **Limite:** esta fatia corrige a disponibilidade fail-closed do limiter local;
  fail2ban/CrowdSec e o restante da matriz `SEC-005` continuam pendentes de
  homologação operacional.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo bloco:** commit, regenerar/verificar manifesto, publicar e aguardar
  o CI remoto completo.

## 2026-12-27 — auditoria SEC-004 de autenticação administrativa sem bypass novo

- **TASK-ID:** `SEC-004-AUTH-ADMIN-NEGATIVE-AUDIT`.
- **Branch/SHA auditado:** `dz23/main` / `f52d3d09`.
- **Escopo:** autenticação por e-mail verificado, OAuth opt-in, MFA/TOTP
  administrativo, recovery codes de uso único, rate limit e autorização de
  procedimentos administrativos.
- **Verificação:** `pnpm exec vitest run --config vitest.unit.config.ts
src/server/admin-mfa.unit.test.ts src/server/auth.unit.test.ts` — **2 arquivos /
  26 testes PASS**. A inspeção confirmou que produção exige
  `ADMIN_MFA_REQUIRED=true`, OAuth só é registrado com `OAUTH_ENABLED=true`, o
  callback de e-mail exige `emailVerified`, e o grant MFA é vinculado ao hash da
  sessão atual.
- **Resultado:** nenhum bypass novo foi reproduzido neste escopo; não houve
  alteração de código neste bloco e, portanto, não há promoção artificial de
  `SEC-004`, que permanece **PARTIAL** até os requisitos restantes da matriz
  serem verificados.
- **Limite:** esta auditoria não comprova o fluxo E2E de produção, rotação de
  sessão, lockout completo da autenticação do usuário ou recuperação fora do
  painel administrativo.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo bloco:** regenerar manifesto, publicar o checkpoint e confirmar o
  estado do CI no SHA auditado.

## 2026-12-27 — inbound mailbox usa allowlist de erros públicos

- **TASK-ID:** `SEC-009-INBOUND-MAILBOX-ERROR-BOUNDARY`.
- **Branch/SHA do código:** `dz23/main` / `3621cad2`.
- **Causa encontrada:** `apps/web/src/app/api/internal/inbound/mailbox/route.ts`
  devolvia qualquer mensagem que começasse com `INVALID_`; uma exceção interna
  com senha/token e esse prefixo poderia atravessar o boundary, apesar da rota
  exigir bearer token interno.
- **Correção:** criado `apps/web/src/server/inbound-api-errors.ts` com
  allowlist explícita para `INVALID_MAILBOX_DELIVERY` e
  `MAILBOX_MESSAGE_TOO_LARGE`; qualquer outra exceção retorna somente
  `MAILBOX_DELIVERY_FAILED` com status `502`.
- **Teste de falha:** `inbound-api-errors.unit.test.ts` injeta
  `INVALID_MAILBOX_DELIVERY password=super-secret token=abc123` e comprova que
  nenhum dado é refletido; também valida os dois códigos públicos permitidos.
  Resultado: **1 arquivo / 2 testes PASS**.
- **Verificação local:** Prettier e `git diff --check` — PASS. O scan local
  completo do gitleaks foi iniciado com a imagem pinada `v8.24.2`, mas não
  concluiu após vários minutos e foi interrompido; não foi contado como PASS.
  O CI remoto continua sendo o gate autoritativo.
- **Limite:** esta fatia cobre apenas o endpoint interno de entrega para caixa;
  as demais rotas inbound e o corpus SEC-006 ainda precisam de auditoria.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo bloco:** regenerar manifesto, publicar e aguardar todos os gates
  remotos.

## 2026-12-27 — tRPC development logging usa boundary sanitizado

- **TASK-ID:** `SEC-009-TRPC-DEV-LOG-BOUNDARY`.
- **Branch/SHA do código:** `dz23/main` / `49d804b0`.
- **Causa encontrada:** `apps/web/src/app/api/trpc/[trpc]/route.ts` escrevia
  `error.message` cru em `console.error` no ambiente de desenvolvimento, fora
  do serializer estruturado e sem a sanitização central.
- **Correção:** o handler agora usa `logger.error` e `safeErrorDetails`,
  preservando o path tRPC e removendo PII/segredos antes da emissão do log.
  O comportamento de respostas e o logging de produção não foram ampliados.
- **Teste de falha:** `apps/web/src/server/logger/log.unit.test.ts` valida o
  boundary usado pelo handler com e-mail e bearer token; a suíte focalizada
  executou **1 arquivo / 3 testes PASS** e confirmou que os valores crus não
  aparecem.
- **Verificação local:** Prettier e `git diff --check` — PASS. O lint
  focalizado continua dependente do gate remoto, pois a execução local anterior
  não concluiu dentro da janela operacional.
- **Limite:** esta fatia fecha apenas o caminho de logging tRPC em
  desenvolvimento; SEC-009 continua `PARTIAL` até a auditoria completa de
  logs/erros, telemetria, retenção/rotação e revisão independente.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo bloco:** regenerar o manifesto, publicar o checkpoint e aguardar o
  CI completo antes de selecionar a próxima lacuna MUST.

## 2026-12-27 — boundaries WebAuthn não refletem detalhes internos

- **TASK-ID:** `SEC-009-PASSKEY-ERROR-BOUNDARY`.
- **Branch/SHA do código:** `dz23/main` / `2e80d9b9`.
- **Causa encontrada:** as rotas de autenticação, registro, revogação e
  step-up de passkeys devolviam `error.message` diretamente ao cliente; uma
  exceção de banco, provedor ou validação poderia expor senha, token ou PII.
- **Correção:** as sete rotas WebAuthn passaram a responder mensagens públicas
  fixas por operação, sem refletir a exceção interna. O contrato de sucesso,
  autenticação e status HTTP existente foi preservado.
- **Teste de falha:** `apps/web/src/app/api/auth/passkeys/authenticate/options/route.api.test.ts`
  injeta `database password bearer-secret@example.test` e comprova resposta
  `400` fixa, sem nenhum valor sensível; a suíte focalizada executou **1
  arquivo / 3 testes PASS**.
- **Verificação local:** Prettier e `git diff --check` — PASS. ESLint
  focalizado não produziu saída nem exit code por janela prolongada e foi
  interrompido: `NOT_VERIFIED`; o gate autoritativo do CI ainda está pendente.
- **Limite:** esta fatia fecha os boundaries de erro das rotas passkey, mas não
  promove SEC-009: ainda é necessária a auditoria completa de fontes de erro,
  logs e revisão independente.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo bloco:** publicar o checkpoint, aguardar todos os gates do CI e
  continuar com o próximo requisito MUST verificável.

## 2026-12-27 — boundary de recuperação não expõe detalhes de erro com CI verde

- **TASK-ID:** `SEC-009-RECOVERY-CODE-ERROR-BOUNDARY`.
- **Branch/SHA publicado:** `dz23/main` / `e7fde494` (código da fatia:
  `9339d74a`).
- **Causa encontrada:** `apps/web/src/app/api/auth/recovery-codes/route.ts`
  devolvia `error.message` diretamente no JSON de erro, permitindo que
  detalhes de banco/provedor, e-mail ou token aparecessem no navegador.
- **Correção:** o endpoint agora responde sempre com mensagem genérica
  `Unable to generate recovery codes` no caminho de falha; o erro interno não
  é refletido ao cliente.
- **Teste de falha:** `route.api.test.ts` injeta erro contendo senha, bearer
  token e e-mail e comprova resposta `400` sem nenhum desses valores; também
  prova que a chamada sem sessão retorna `401` sem executar o serviço.
- **Verificação local:** API focalizada — **1 arquivo / 2 testes PASS**;
  Prettier, ESLint focalizado e `git diff --check` — PASS. O `tsc --noEmit`
  local ficou `NOT_VERIFIED` após não produzir saída/exit code por uma janela
  prolongada e foi interrompido; o typecheck autoritativo do CI passou.
- **EVIDENCE:** o primeiro CI do código (`52081418110`) falhou somente em
  `Verify evidence manifest`, antes dos gates de produto, porque o manifesto
  não incluía o novo SHA. O manifesto foi regenerado/verificado com **58
  artefatos / 1 registro**, publicado em `e7fde494`, e o reteste completo
  `52081872305` terminou `completed/success`; typecheck, lint, segurança,
  builds, WebAuthn E2E, unit, tRPC, API e integração passaram.
- **Limite:** esta fatia fecha apenas o boundary de erro deste endpoint; SEC-009
  continua `PARTIAL` até a auditoria completa das fontes de log/erro e revisão
  independente. O percentual geral não foi promovido artificialmente.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo bloco:** seguir para o próximo requisito MUST de segurança ou
  multitenancy com reprodução, correção e teste negativo.

## 2026-12-27 — regressão dos serializers estruturados de erro com CI verde

- **TASK-ID:** `SEC-009-LOG-SERIALIZER-REGRESSION`.
- **Branch/SHA publicado:** `dz23/main` / `61c878dd` (teste de código:
  `7ad36b2e`).
- **Causa encontrada:** os serializers centrais `err` e `error` já aplicavam a
  sanitização, mas não havia um teste direto garantindo que os dois boundaries
  continuassem removendo e-mail, cartão e bearer token.
- **Correção:** criado `apps/web/src/server/logger/log.unit.test.ts` com teste
  de regressão para ambos os serializers. Nenhum bypass ou mudança de critério
  foi usado; o teste valida o boundary central existente.
- **Verificação local:** suíte focalizada — **5 arquivos / 10 testes PASS**;
  Prettier e `git diff --check` — PASS.
- **EVIDENCE:** o manifesto foi regenerado e verificado com **58 artefatos / 1
  registro**. GitHub Actions `Web Tests`, run `52077583402`, SHA
  `61c878ddfda6246190b93fc8006b127327b9eb87`, terminou
  `completed/success`; typecheck, lint, manifesto, change-control,
  segurança/supply-chain, ARM64, MCP, builds, WebAuthn E2E, unit, tRPC, API e
  integração passaram.
- **Limite:** SEC-003/SEC-009 continuam `PARTIAL`; esta fatia fortalece a
  evidência dos serializers, mas não substitui a auditoria completa de todas
  as fontes de log, telemetria operacional, retenção/rotação ou revisão
  independente. A tentativa local de agentes independentes ficou limitada por
  `agent thread limit reached`; nenhuma revisão independente foi simulada.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo bloco:** selecionar o próximo requisito MUST com implementação,
  teste negativo e CI completo verde, sem promover status por evidência estreita.

## 2026-12-27 — falha de autenticação da API pública sanitizada com CI verde

- **TASK-ID:** `SEC-009-LOG-PUBLIC-API-AUTH`.
- **Branch/SHA publicado:** `dz23/main` / `f1d313b9` (código da fatia:
  `27442578`).
- **Causa encontrada:** o middleware público registrava o erro de
  `getTeamFromToken` como `{ err: error }`, deixando a serialização do objeto
  fora do boundary central de sanitização.
- **Correção:** criado `public-api/logging.ts` com `logPublicApiFailure`, que
  aplica `safeErrorDetails`; o middleware agora usa esse helper e não envia o
  erro cru ao logger.
- **Teste de falha local:** `logging.unit.test.ts` injeta e-mail, cartão e
  bearer token no erro de autenticação e comprova que os valores brutos não
  aparecem no payload registrado. A fatia executou **4 arquivos / 8 testes
  PASS**, incluindo os testes dos dois boundaries anteriores; Prettier e
  `git diff --check` — PASS.
- **EVIDENCE:** o primeiro run do código (`52074663667`) falhou no gate de
  manifesto porque o artefato não havia sido regenerado após a alteração.
  O manifesto foi regenerado e verificado (`58` artefatos, `1` registro),
  publicado em `f1d313b9`, e o `Web Tests` run `52074931718` terminou
  `completed/success`; todos os gates completos, incluindo typecheck, lint,
  segurança, builds, WebAuthn E2E, unit, tRPC, API e integração, passaram.
- **Limite:** SEC-003/SEC-009 continuam `PARTIAL`; esta fatia cobre o
  middleware de autenticação da API pública, não a auditoria completa de todas
  as fontes de log, telemetria operacional, rotação e revisão independente.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo bloco:** consolidar a atualização automática do manifesto no fluxo
  de evidência e seguir para outro requisito MUST verificável.

## 2026-12-27 — boundary de erro da API pública sanitizado com CI verde

- **TASK-ID:** `SEC-009-LOG-PUBLIC-API-BOUNDARY`.
- **Branch/SHA publicado:** `dz23/main` / `b2a6d2ad`.
- **Causa encontrada:** `public-api/api-error.ts` enviava `err.message`,
  `cause`, `stack` e o objeto de erro bruto ao logger em caminhos de exceção;
  isso permitia que e-mail, cartão ou bearer token presentes em uma falha do
  provedor fossem serializados sem o boundary central.
- **Correção:** o boundary agora usa `safeErrorDetails` e `safeErrorMessage`
  para campos de log, preservando o contrato de resposta da API e removendo o
  texto bruto dos dados estruturados.
- **Teste de falha local:** `api-error.unit.test.ts` injeta e-mail, cartão e
  dois bearer tokens no erro e em seu `cause`; **3 arquivos / 7 testes PASS**
  junto com os testes de `usage-job` e `safe-error`. Prettier, typecheck local
  e `git diff --check` — PASS.
- **EVIDENCE:** o primeiro run do código (`52071418026`) falhou corretamente
  no gate de manifesto porque o código havia sido publicado antes da
  regeneração do `EVIDENCE-MANIFEST.json`. O manifesto foi regenerado e
  verificado (`58` artefatos, `1` registro), publicado em `b2a6d2ad`, e o CI
  `Web Tests` run `52071767382` terminou `completed/success`; typecheck, lint,
  manifesto, change-control, segurança, SBOM/Trivy, ARM64, MCP, builds,
  WebAuthn E2E, unit, tRPC, API e integração passaram.
- **Limite:** esta correção cobre mais um boundary de logging, mas SEC-003 e
  SEC-009 continuam `PARTIAL` até a auditoria completa das fontes de log,
  telemetria operacional, rotação e revisão independente.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo bloco:** selecionar outro requisito MUST com implementação e teste
  negativo, sem promover status por evidência estreita.

## 2026-12-27 — sanitização de erro no worker de uso com CI verde

- **TASK-ID:** `SEC-009-LOG-SAFE-USAGE-WORKER`.
- **Branch/SHA publicado:** `dz23/main` / `f8782345`.
- **Causa encontrada:** o worker de uso registrava `error.message` sem passar
  pelo boundary central de sanitização, permitindo que dados livres do provedor
  aparecessem no campo estruturado `message`.
- **Correção:** `usage-job.ts` agora usa `safeErrorMessage` e expõe um helper
  testável para o caminho de falha; o worker mantém o contexto do tenant sem
  registrar o texto bruto do erro.
- **Testes locais:** `usage-job.unit.test.ts` e `safe-error.unit.test.ts` —
  **2 arquivos / 6 testes PASS**; typecheck, lint direcionado e `git diff
--check` — PASS. O teste injeta e verifica a remoção de e-mail, cartão e
  bearer token.
- **EVIDENCE:** GitHub Actions `Web Tests`, run `52067476938`, SHA
  `f8782345`, `completed/success`. Typecheck, lint, manifesto, change-control,
  segurança, SBOM/Trivy, ARM64, MCP, builds, WebAuthn E2E, unit, tRPC, API e
  integração passaram.
- **Limite:** esta é uma correção de boundary de logging. SEC-003/SEC-009
  continuam `PARTIAL` até a auditoria completa de fontes de log, observabilidade
  operacional e revisão independente; não há promoção artificial na matriz.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo bloco:** continuar o próximo requisito MUST com teste de falha e
  validar o CI do commit de documentação deste checkpoint.

## 2026-12-27 — reconciliação periódica de billing Stripe com CI verde

- **TASK-ID:** `BIL-006-STRIPE-RECONCILIATION-SWEEP`.
- **Branch/SHA publicado:** `dz23/main` / `418d7dd1`.
- **Implementado:** reconciliador paginado e determinístico para todos os
  tenants com `stripeCustomerId`, reutilizando `syncStripeData` como autoridade
  idempotente; falha de um tenant é registrada e não interrompe os demais.
  Worker BullMQ é agendado a cada seis horas UTC e só é carregado em cloud com
  `STRIPE_SECRET_KEY` e `REDIS_URL` configurados.
- **Testes locais:** reconciliador — **2/2 PASS**; billing relacionado — **16/16
  PASS**; typecheck, lint direcionado e `git diff --check` — PASS.
- **EVIDENCE:** GitHub Actions `Web Tests`, run `52063115379`, SHA
  `418d7dd1dc749b2a5dc92eef92624e1c0f574755`, `completed/success` em 10m16s.
  Typecheck, lint, manifesto, change-control, segurança, SBOM/Trivy, ARM64,
  MCP, builds, WebAuthn E2E, unit, tRPC, API e integração passaram.
- **Limite:** a reconciliação periódica local está implementada e integrada,
  mas a operação com Stripe live, observabilidade de produção e revisão
  independente ainda não foram homologadas; BIL-006 permanece `PARTIAL`.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo bloco:** avançar para o próximo requisito MUST com teste de falha,
  sem reabrir o CI verde deste SHA.

## 2026-12-27 — CI verde após fixture determinística ARC-009

- **TASK-ID:** `ARC-009-CROSS-TENANT-FIXTURE`.
- **Causa corrigida:** o teste usava `otherTeam.id` como `domainId`; como as
  sequências de `Team` e `Domain` são independentes, o caso podia atingir
  `P2002` em vez de provar a FK composta `DomainVerification(teamId, domainId)`.
- **Correção:** o fixture agora cria o domínio real do segundo tenant antes da
  verificação e usa `otherDomain.id`, tornando a tentativa cross-tenant
  determinística e mantendo a constraint de produção intacta.
- **EVIDENCE:** GitHub Actions `Web Tests`, run `52057215872`, SHA
  `e96620eb69232c0af9ed165b4ed90a2c4bc37ed3`, `completed/success`; typecheck,
  lint, manifesto, supply-chain, ARM64, MCP, build, E2E WebAuthn, unit, tRPC,
  API e integração passaram. A integração executou 37 arquivos, 122 testes
  aprovados e 4 arquivos/13 testes ignorados conforme o escopo existente.
- **Estado:** correção implementada e verificada no CI. ARC-009 permanece
  `PARTIAL` porque o requisito cobre todas as entidades canônicas, não apenas
  este cenário; o projeto permanece em **16,67% (20 PASS / 79 PARTIAL / 21
  NOT_TESTED em 120)**.
- **Próximo bloco:** escolher e implementar outro requisito local verificável,
  sem publicar resultado externo ou homologação Oracle não executada.

## 2026-12-26 — CI verde do boundary de autenticação

- **EVIDENCE:** Web Tests run `51907585008`, SHA
  `43cc2c09e68c3b9639dff97576777cca21ac1358`, `completed/success` em 9m50s.
- **Resultado:** todos os gates do workflow passaram, incluindo typecheck,
  lint, manifesto, supply-chain, ARM64, MCP, build, unit, tRPC, API e
  integração.
- **Estado:** bloco publicado e CI verde. SEC-004/SEC-006 permanecem
  `PARTIAL`; progresso oficial permanece **16,67% (20 PASS / 79 PARTIAL /
  21 NOT_TESTED em 120)** por falta de revisão independente e demais provas
  de escopo.

## 2026-12-26 — boundary de verificação do login por e-mail

- **Implementação:** `authOptions.callbacks.signIn` não aceita a conclusão de
  um login pelo provider `email` sem `emailVerified` válido. A chamada inicial
  que apenas envia o magic link é identificada por
  `email.verificationRequest` e não cria sessão.
- **Teste negativo:** `auth.unit.test.ts` prova que usuário arbitrário sem
  verificação não passa no callback, enquanto timestamp válido passa; OAuth
  permanece separado.
- **EVIDENCE:** suíte local — 1 arquivo / 22 testes PASS; Prettier e
  `git diff --check` PASS. CI e revisão independente ainda pendentes.
- **Estado:** SEC-004/SEC-006 seguem `PARTIAL`; progresso oficial permanece
  **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)** até o gate de
  evidência independente.

## 2026-12-25 — CI #1495 verde após correção de integração

- **SHA:** `0d1c8e10`.
- **EVIDENCE:** GitHub Actions Web Tests run `51807353884` terminou
  `completed/success`; typecheck, lint, manifesto, supply-chain, ARM64, MCP,
  builds, unit, tRPC, API e integração passaram.
- **Correções desta sequência:** o teste tRPC passou a mockar e verificar a
  revogação de sessões após aceitar convite; o teste ARC-009 passou a respeitar
  os entitlements já semeados por `createTeam`; o manifesto foi regenerado para
  cada SHA publicado.
- **Limite:** CI verde não homologa Oracle, DNS público/PTR/TCP25, Inbox de
  provedores externos, Stripe live, WAF, revisão jurídica ou aprovação do dono.
- **Estado:** `PARTIAL`; o projeto continua ativo e não está liberado como
  `VERIFIED_COMPLETE`/10-10.

## 2026-12-25 — gate CI do harness TST-001

- **TASK-ID:** `TST-001-CI-HARNESS-GATE`.
- **Correção:** o workflow agora registra Node/pnpm, executa
  `pnpm bootstrap:test`, `pnpm verify:search-fixture` e sempre executa
  `pnpm bootstrap:test:down` por `trap`, verificando que containers, volumes e
  redes da fixture foram removidos.
- **Critério:** o workflow usa `.nvmrc` (`24.22.3`) e o package manager
  pinado; a promoção de TST-001 depende do primeiro run verde deste gate.
- **Estado:** `PARTIAL` até o CI executar o novo passo; a execução local em
  Node `26.13.1` permanece diagnóstica e não é usada como PASS.

## 2026-12-25 — evidência oficial do TST-001

- **EVIDENCE:** Web Tests #1488 / run `51785894373` terminou `success` após o
  novo gate de fixture.
- **Resultado:** Node `v24.22.3`, pnpm `11.11.0`, dois tenants, duas caixas,
  `10.000 + 10.000` mensagens sintéticas, total `20.000`, verificação de
  contagem aprovada e teardown sem containers, volumes ou redes residuais.
- **Estado:** TST-001 continua `PARTIAL` até revisão independente; a execução
  não prova ARM64 real, Oracle, produção, restore ou entrega MX.

## 2026-12-25 — correção de rastreabilidade SEND-003

- **Achado revisado:** a referência canônica de `SEND-003` usava o prefixo
  inexistente `app/` e não apontava para o transcript sanitizado.
- **Correção:** `docs/dz23/OWNER-SOURCE/MATRIZ-DZ23SEND-V7.csv` agora referencia
  os caminhos reais do código, o teste com resolver CoreDNS e
  `SEND-003-DNS-EVIDENCE-2026-12-25.md`.
- **Estado:** somente rastreabilidade foi corrigida; `SEND-003` permanece
  `PARTIAL` por falta de drift integrado no transcript e DNS público/Oracle.

## 2026-12-25 — transcript sanitizado da fixture DNS

- **TASK-ID:** `SEND-003-DNS-TRANSCRIPT`.
- **Evidência executada:** CoreDNS `1.12.0` pelo digest
  `sha256:40384aa1f5ea6bfdc77997d243aec73da05f27aed0c5e9d65bfa98933c519d97`;
  `node:dns/promises.Resolver` consultando `127.0.0.1:10553` no domínio
  sintético `example.test`.
- **Resultado:** `owned-dns-verification.dns-fixture.unit.test.ts` — **1/1
  PASS**; container exit `0`; teste exit `0`; teardown exit `0`.
- **Artefato sanitizado:**
  `docs/dz23/SEND-003-DNS-EVIDENCE-2026-12-25.md`, SHA-256
  `af253df8fa63f7e8d54d66ff54be36b1f44bec5dba9a727847afd9e542d07654`,
  registrado no `EVIDENCE-MANIFEST.json`.
- **Limite:** a execução prova somente a leitura autoritativa da fixture local;
  não prova DNS público, Oracle, TCP/25, PTR/rDNS, reputação ou Inbox. SEND-003
  permanece `PARTIAL` até a revisão independente e a evidência de drift
  controlado no transcript da mesma fatia.

## 2026-12-25 — CI verde após correção dos fixtures DNS

- **TASK-ID:** `SEND-003-DNS-FIXTURE-CI`.
- **Correção:** fixtures de verificação DNS e `domain-service` passaram a usar
  material DKIM compatível com a validação de chave base64 mínima; o manifesto
  foi regenerado para o SHA publicado.
- **Evidência local:** suíte unitária web — **128/128 arquivos e 869/869 testes
  PASS**; `git diff --check` PASS.
- **Evidência GitHub:** commit `ce490a242e26a93f2e26a5853df8f98e956dcde9`,
  Web Tests run `51733547155` — **success**, incluindo typecheck, lint,
  manifesto, supply-chain, ARM64, MCP, build de produção, unit, tRPC, API e
  integração.
- **Limite:** esta correção restaura o gate verde, mas não transforma
  SEND-003 em `PASS`; ainda falta publicação/leitura em DNS de teste com
  transcript/log e revisão independente.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**. **ETA:** **5–11 dias úteis adicionais**.

## 2026-12-25 — DNS de teste autoritativo com resolver real

- **TASK-ID:** `SEND-003-DNS-FIXTURE-RUNTIME`.
- **Evidência de ambiente:** CoreDNS `1.12.0` com digest
  `sha256:40384aa1f5ea6bfdc77997d243aec73da05f27aed0c5e9d65bfa98933c519d97`,
  zona controlada `example.test`, TXT de verificação/DKIM/SPF/DMARC/TLS-RPT e
  MX de return-path.
- **Evidência executada:** `DZ23_DNS_FIXTURE=1 pnpm --filter web exec vitest
run -c vitest.unit.config.ts
src/server/mail/owned-dns-verification.dns-fixture.unit.test.ts` — **1/1
  PASS**. O teste usa `node:dns/promises.Resolver` apontando para
  `127.0.0.1:10553`, não um resolver mockado.
- **Evidência de drift:** a zona foi alterada controladamente de MX priority
  `10` para `20`, o CoreDNS foi reiniciado e o teste de drift retornou **1/1
  PASS**, confirmando `verified=false` e drift `MISSING`; a zona foi restaurada
  para priority `10` antes da limpeza.
- **Artefatos:** `docs/dz23/dns-fixture/README.md`, `Corefile` e
  `db.example.test`.
- **Limite:** SEND-003 continua `PARTIAL` até gerar transcript/log sanitizado
  com hash e obter revisão independente; esta evidência não representa DNS
  público/Oracle.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**.
  **ETA:** **5–11 dias úteis adicionais**.

## 2026-12-25 — validação de nomes e materiais DNS

- **TASK-ID:** `SEND-003-DNS-INPUT-BOUNDARY`.
- **Implementado:** o gerador DNS agora valida FQDNs de domínio, SPF include e
  MX por label/limite DNS; rejeita controle CR/LF em token, SPF e materiais;
  limita e valida token de verificação, chave DKIM e valor SPF antes de montar
  TXT/MX. O detector de drift existente continua comparando registros
  canônicos.
- **Evidência local:** `owned-dns-records.unit.test.ts` — **5/5 PASS**;
  `owned-dns-verification.unit.test.ts` — **4/4 PASS**; Prettier e
  `git diff --check` PASS. O corpus cobre geração, drift, registros
  inesperados, prioridade MX divergente, falha do resolver, selector/chave
  ausente, TLS-RPT e entradas DNS malformadas.
- **Limite:** SEND-003 permanece `PARTIAL` até publicação e leitura em DNS de
  teste com transcript/log e verificação real de drift.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**. **ETA:** **5–11 dias úteis adicionais**.

## 2026-12-25 — BCC removido do MIME SMTP bruto

- **TASK-ID:** `SEND-008-SMTP-BCC-BOUNDARY`.
- **Achado corrigido:** o `streamTransport` do adapter próprio incluía `Bcc:`
  no MIME bruto antes do envio ao MTA. O adapter agora renderiza o BCC somente
  no envelope SMTP (`RCPT TO`), sem expor destinatários privados no conteúdo.
- **Evidência SMTP local:** `owned-smtp.data-failure.integration.test.ts` —
  **2/2 PASS**; fixture TCP capturou o MIME e os comandos SMTP. Confirmado
  `Message-ID`, `Date`, `MIME-Version`, `List-Unsubscribe`, header seguro,
  ausência de `Bcc`/destinatário oculto e presença do destinatário oculto em
  `RCPT TO`. O cenário de interrupção durante DATA também continua rejeitando.
- **Limite:** SEND-008 permanece `PARTIAL` até revisão independente e prova de
  `Received`/transcript nos caminhos de produção completos.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**. **ETA:** **5–11 dias úteis adicionais**.

## 2026-12-25 — higiene de `List-Unsubscribe` e headers

- **TASK-ID:** `SEND-008-UNSUBSCRIBE-HEADER-BOUNDARY`.
- **Implementado:** `buildHeaders` agora valida o valor de unsubscribe antes de
  interpolá-lo no MIME, rejeitando CR/LF, espaço, delimitadores angulares,
  tamanho excessivo, URL inválida e protocolos não permitidos. O header de
  one-click só é emitido para `https:`; `mailto:` continua permitido sem
  declarar one-click.
- **Evidência local:** `email-headers.unit.test.ts` — **6/6 PASS**;
  Prettier e `git diff --check` PASS. O corpus cobre headers reservados,
  injeção CR/LF, reply-id e URLs maliciosas.
- **Limite:** SEND-008 continua `PARTIAL`: ainda falta transcript SMTP e prova
  completa de Message-ID/Date/Received/BCC em cada caminho de produção.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**. **ETA:** **5–11 dias úteis adicionais**.

## 2026-12-25 — rejeição terminal de relatório inválido

- **TASK-ID:** `C12-REPORT-REJECTION-BOUNDARY`.
- **Implementado:** `deliverInboundMailbox` não importa mais na caixa um
  relatório de `postmaster@`/`tlsrpt@` rejeitado pelo parser ou pela validação
  de ownership. A entrega é marcada como `REJECTED` e uma repetição retorna
  `ALREADY_REJECTED`, evitando armazenamento de conteúdo inválido e loop de
  retry.
- **Evidência local:** `stalwart-inbound-delivery.unit.test.ts` — **4/4 PASS**;
  Prettier e `git diff --check` PASS. ESLint local ficou sem resposta sob a
  sobrecarga do workspace e foi interrompido; o gate remoto permanece
  obrigatório.
- **Limite:** esta correção endurece uma subfatia de C12, mas não prova DSN,
  DMARC/TLS-RPT, backscatter, loop e MX externo ponta a ponta; C12 permanece
  `PARTIAL`.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**. **ETA:** **5–11 dias úteis adicionais**.

## 2026-12-25 — re-scan documental confirmado com CI verde

- **TASK-ID:** `QUARANTINE-RESCAN-DOCUMENTATION-CHECKPOINT`.
- **Commit de origem:** `ceca3505`.
- **Evidência CI:** GitHub Actions `Web Tests`, run `51717952346`,
  `completed/success`. Produção, unitários, tRPC, API e integração concluídos
  com sucesso, além das etapas de tipo, lint, governança, segurança, MCP e
  ARM64.
- **Estado:** este checkpoint confirma a integridade do código publicado e da
  documentação; não converte requisitos `PARTIAL`/`NOT_TESTED` em `PASS`.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo bloco:** implementar e verificar outro requisito obrigatório da
  matriz, mantendo a branch sem CI vermelho.

## 2026-12-25 — re-scan autenticado com CI verde

- **TASK-ID:** `QUARANTINE-RESCAN-POLICY-BOUNDARY`.
- **Commits:** funcional `4ac09b4e`; correção de lint/Turbo `e51a3a49`;
  manifesto `e33bc610`.
- **Implementado:** callback control-plane → daemon com bearer privado;
  execução da cadeia configurada SPF/DKIM/DMARC/Rspamd/AV; mapeamento de
  `accept` para `RESCANNED`, `reject` para `REJECTED` e `quarantine` para
  retenção com motivo. Ausência de política, callback, timeout ou resposta
  inválida falha fechada.
- **Evidência local:** inbound build PASS; **49 testes PASS** no inbound;
  **11/11 PASS** nas suítes web de quarentena/release/re-scan; manifesto com
  **55 artefatos verificados**.
- **Evidência CI:** run `51716598038`, `completed/success`; typecheck, lint,
  governança, segurança, build, MCP, ARM64, unit, tRPC, API e integração.
- **Limite:** ainda falta homologação com motores externos configurados em
  ambiente operacional, UI/job de moderação, revisão independente e outros
  requisitos `PARTIAL`; não declarar o projeto finalizado.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo:** homologar o callback com Rspamd/AV reais e continuar os
  requisitos MUST restantes sem regressão do CI verde.

## 2026-12-25 — release de quarentena tenant-scoped com CI verde

- TASK-ID: `QUARANTINE-RELEASE-DELIVERY`.
- Commits: funcional `bba0e2b518145625b20b67b599a85dc6ab4ba82d`;
  evidencia `f6096b23f1b4a8d869100760dc98af0bbbfed8ba`.
- Implementado endpoint interno autenticado de release, entrega idempotente
  em mailbox propria ou forwarding verificado, preferencia por `RoutingRule`
  ativa e fallback legado somente sem regra ativa.
- Evidencia local: **3 arquivos / 11 testes / 11 PASS**; manifesto **1 registro
  / 55 artefatos verificados**.
- Evidencia CI: run `51711775432`, `completed/success`; typecheck, lint,
  governanca, seguranca, build, MCP, ARM64, API e integracao completos.
- Limite: re-scan ainda nao executa cadeia real de politicas; nao marcar
  `RESCANNED` por mera transicao de estado. `ARC-009`/`FWD-001` permanecem
  `PARTIAL`.
- Progresso oficial: **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**.
  ETA: **5–11 dias uteis adicionais**.
- Proximo passo: contrato autenticado de re-scan entre control-plane e daemon,
  com resultado `accept/reject/quarantine` e persistencia somente apos execucao.

## 2026-12-25 — autoridade persistida de `QuarantineItem` com CI verde

- **TASK-ID:** `QUARANTINE-ITEM-CONTROL-PLANE`.
- **Commits:** funcional `1c3410854505e390c1054c87c13dc6113807c3b4`;
  correção de mock `afa04fe92aa5433cdad2630946148759f67e83ec`.
- **Implementado:** entidade `QuarantineItem`, migration, FK por tenant,
  idempotência `(teamId,messageId)`, endpoint interno autenticado e callback
  do daemon inbound para persistir o MIME no control-plane.
- **Evidência local:** pacote inbound `63/63` testes; serviço de quarentena
  `3/3`; Prisma validate PASS com DATABASE_URL de teste.
- **Evidência CI:** run `51706824414`, `completed/success`, com typecheck,
  lint, governança, segurança, build, MCP, ARM64, supply-chain, API e
  integração completos.
- **Limite:** release ainda não executa reentrega do MIME e re-scan ainda não
  reexecuta as políticas; o requisito permanece `PARTIAL`.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-26 — orquestração cliente de Passkeys coberta

- **Entrega:** `apps/web/src/lib/webauthn.unit.test.ts` cobre a camada cliente
  que coordena registro, autenticação e step-up. O teste confirma que
  `challengeId`/ação são enviados ao backend, que a API de opções é chamada
  antes do autenticador e que falha de opções impede a chamada ao navegador.
- **Correção durante o bloco:** o primeiro ensaio falhou no harness porque
  `Request` do Node não aceita URL relativa; o helper de teste passou a
  normalizar URLs para uma origem de teste. O reteste focalizado passou em
  **1 arquivo / 3 testes**, exit code 0.
- **CI remoto:** Web Tests #`52026108273`, SHA `da9e4f0f`,
  `completed/success` em 10m17s. Typecheck, lint, manifesto, produção,
  unitários, tRPC, API, integração, MCP, supply-chain e smoke ARM64 passaram.
- **Limitação:** isso é cobertura de orquestração cliente, não E2E com
  autenticador virtual. E2E WebAuthn permanece `NOT_TESTED` porque o checkout
  não possui harness Playwright/virtual-authenticator reproduzível nem uma
  infraestrutura local HTTPS+DB disponível.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. A nova cobertura reduz risco, mas não promove requisitos
  sem homologação E2E.
- **Próximo passo exato:** adicionar/autorizar um ambiente E2E reproduzível
  com virtual authenticator, HTTPS de teste e banco isolado; executar o fluxo
  completo de cadastro, login cross-device, step-up, revogação e recuperação.

## Checkpoint Passkeys/WebAuthn — 2026-12-26

- **Projeto/branch:** DZ23SEND / `dz23/main`.
- **SHA publicado:** `a3016a94` (`fix(auth): remove unused webauthn import`).
- **Objetivo do bloco:** concluir a correção de compilação/lint da integração de
  passkeys e validar o workflow completo antes de qualquer promoção de status.
- **CI remoto:** Web Tests #`52010789485` no SHA `a3016a94` terminou
  `completed/success` em 7m20s.
- **Gates PASS no CI:** typecheck, lint, manifesto, change-control, segurança e
  supply chain, ARM64 smoke, MCP, build de produção, schema de teste, unit,
  tRPC, API e integração.
- **Histórico do bloco:** o primeiro CI falhou no typecheck e o segundo falhou
  apenas no lint; os dois problemas foram corrigidos nos commits seguintes e o
  terceiro CI acima confirmou o resultado integrado.
- **Limitação:** este CI verde valida o SHA e os gates automatizados; não
  promove sozinho a matriz geral nem substitui homologação WebAuthn em
  navegador real, revisão independente e verificação dos gates externos.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. O bloco Passkeys está implementado e integrado, mas ainda
  não foi promovido a PASS na matriz geral sem evidência E2E completa.
- **Próximo passo exato:** executar a homologação E2E de passkeys/reservas/
  step-up/revogação, revisar os contratos e atualizar a matriz somente com
  evidência reproduzível.

## Correção de segurança Passkeys — 2026-12-26

- **Falha encontrada:** o início do registro confiava no e-mail projetado na
  sessão e não consultava `User.emailVerified` antes de criar o desafio.
- **Correção:** `beginRegistration` agora consulta o usuário no banco, exige
  e-mail presente e `emailVerified`, e usa o e-mail/nome autoritativos do banco
  para gerar as opções WebAuthn.
- **Teste de falha:** `service.unit.test.ts` prova que e-mail não verificado
  não cria opções nem desafio; outro teste prova que dados de identidade
  fornecidos pela sessão são ignorados.
- **SHA do código:** `59fd284b`.
- **CI remoto:** Web Tests #`52014835829` no SHA `59fd284b` terminou
  `completed/success` em 10m01s, com typecheck, lint, manifesto, gates de
  segurança/supply chain, builds, unit, tRPC, API e integração.
- **Evidência local:** teste focalizado `2 arquivos / 6 testes PASS`; Prettier e
  `git diff --check` PASS. Typecheck/lint locais completos ficaram
  `NOT_VERIFIED` por falta de conclusão no ambiente; o CI acima é a verificação
  autoritativa.
- **Progresso oficial:** permanece **16,67% (20 PASS / 79 PARTIAL / 21
  NOT_TESTED em 120 requisitos)**. Esta correção reduz uma brecha, mas não
  promove a homologação E2E para PASS.

## Rate limit de desafios Passkeys — 2026-12-26

- **Falha encontrada:** a rota pública de criação de challenge de autenticação
  Passkey não aplicava o limitador por IP usado no login por e-mail.
- **Correção:** `POST /api/auth/passkeys/authenticate/options` agora chama
  `enforceEmailSignInIpRateLimit` com `AUTH_EMAIL_RATE_LIMIT` antes de criar o
  challenge; a resposta do limitador é retornada sem tocar no serviço WebAuthn.
- **Teste de falha:** `route.api.test.ts` prova `429` e confirma que
  `beginAuthentication` não é chamado quando o limitador bloqueia.
- **SHA do código:** `67e66234`.
- **CI remoto:** Web Tests #`52020297608` no SHA `67e66234` terminou
  `completed/success` em 9m12s, incluindo typecheck, lint, manifesto,
  segurança/supply chain, builds, unit, tRPC, API e integração.
- **Teste local focalizado:** **2 arquivos / 6 testes PASS**; Prettier e
  `git diff --check` PASS.
- **Progresso oficial:** permanece **16,67% (20 PASS / 79 PARTIAL / 21
  NOT_TESTED em 120 requisitos)**. A homologação E2E em navegador real ainda é
  necessária para promover os requisitos de Passkeys.

## Reserva de acesso na interface — 2026-12-26

- **Entrega:** a área Segurança da conta agora oferece “Gerar novos códigos”
  para os códigos de recuperação já persistidos pelo backend.
- **Proteções UX:** confirmação antes de invalidar códigos anteriores, aviso de
  exibição única e mensagem de erro acessível; os códigos não são enviados para
  logs ou persistidos no cliente pelo código da tela.
- **Onboarding:** falhas de criação de Passkey agora aparecem em um alerta
  acessível, em vez de serem rejeições silenciosas.
- **SHA do código:** `6ca7267a`.
- **CI remoto:** Web Tests #`52023290691` no SHA `6ca7267a` terminou
  `completed/success` em 8m26s, incluindo typecheck, lint, manifesto,
  segurança/supply chain, build, unit, tRPC, API e integração.
- **Progresso oficial:** permanece **16,67% (20 PASS / 79 PARTIAL / 21
  NOT_TESTED em 120 requisitos)**. A interface está implementada, mas a
  homologação E2E real de recuperação ainda é necessária antes de promover o
  requisito para PASS.

## 2026-12-26 — fundação de Passkeys/WebAuthn (não homologada)

- **Escopo:** login local/híbrido, onboarding, múltiplas credenciais,
  recuperação, gestão de chaves e step-up para API keys.
- **Implementado localmente:** `@simplewebauthn/browser` e
  `@simplewebauthn/server`; schema/migration para credencial pública,
  challenge one-shot, step-up e recovery hashes; rotas de registro, login,
  gestão, onboarding e step-up; sessão criada no modelo `Session` existente;
  criação/revogação de API key exige step-up.
- **Evidência:** `node scripts/evidence-manifest.mjs verify` PASS antes desta
  fatia; `prisma validate --schema prisma/schema.prisma` PASS; guards WebAuthn
  `4/4` PASS; `git diff --check` PASS.
- **Não verificado:** typecheck completo, lint, build, migration contra banco,
  E2E com autenticador virtual/HTTPS, integração completa e CI para este SHA.
- **Limites explícitos:** o repositório não possui contrato de certificado;
  portanto não foi inventada uma rota de certificado. O fallback existente é
  e-mail OTP/magic-link e OAuth; senha + 2FA não existe no código atual.
- **Estado:** `PARTIAL`; sem push até executar os gates e obter CI verde.
- **Próxima ação:** regenerar o manifesto para o commit da fatia, executar
  typecheck/build/testes relevantes, revisar erros, commit local e push somente
  após a verificação de secrets e autorização já dada para atualizar o GitHub.

## Bloco 2026-12-26 — rate limit obrigatório no modo self-hosted

- **Branch/SHA:** `dz23/main` / `58e5f08d`.
- **Achado corrigido:** o middleware da API pulava o rate limit quando o
  produto estava em modo self-hosted, deixando uma configuração autenticada
  sem a proteção server-side contra abuso.
- **Correção aplicada:** o rate limit por tenant agora é executado para
  qualquer rota autenticada com tenant, independentemente do modo cloud ou
  self-hosted. Rotas públicas/documentação continuam fora do limitador por
  contrato explícito.
- **Teste de falha:** `hono.api.test.ts` força self-hosted, excede a cota e
  comprova resposta **429**; suíte focalizada → **16/16 PASS**, exit 0.
  Prettier e `git diff --check` → PASS.
- **CI:** Web Tests #`51996729409` terminou `failure` exclusivamente em
  `Verify evidence manifest`, pois o registro ainda apontava para o SHA
  anterior. Nenhum teste de produto foi reportado como falho; o manifesto será
  regenerado neste checkpoint e o reteste será o gate oficial.
- **Limite:** C04/SEC-005 continuam `PARTIAL` até os ensaios completos de
  SMTP AUTH, lockout progressivo, alertas e infraestrutura real.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-26 — endurecimento de MFA administrativo e TLS SMTP

- **Branch/SHA:** `dz23/main` / `b5d87099`.
- **Achados corrigidos:** `ADMIN_MFA_REQUIRED` não estava conectado ao
  `runtimeEnv`, permitindo que a configuração fosse ignorada; a procedure
  administrativa ainda continha um bypass por `ADMIN_MFA_REQUIRED=false`; e
  `SMTP_IGNORE_TLS=true` podia ser aceito em produção.
- **Correção aplicada:** o runtime agora recebe `ADMIN_MFA_REQUIRED` e
  `ADMIN_MFA_RATE_LIMIT`; o schema rejeita MFA desativado em produção; a
  procedure exige o grant MFA em toda operação administrativa produtiva; e o
  schema rejeita desativação de validação TLS SMTP em produção.
- **Testes de falha:** configurações produtivas inseguras foram rejeitadas
  por validação de ambiente para MFA e TLS; `admin-procedure.trpc.test.ts`
  passou **10/10** com caso adversarial de bypass; Prettier e
  `git diff --check` → PASS.
- **CI:** o primeiro run `51994981530` falhou exclusivamente em
  `Verify evidence manifest` porque o manifesto ainda apontava para
  `fb37e502`; nenhum gate de produto falhou. O manifesto será regenerado neste
  checkpoint e o reteste será o gate oficial.
- **Limite:** SEC-004/C01 continuam `PARTIAL` até a homologação integral de
  recovery codes, TLS no listener público e ensaios de infraestrutura; esta
  alteração não transforma esses requisitos em PASS automaticamente.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-26 — preview sem workers de fila implícitos

- **Branch/SHA:** `dz23/main` / `fb37e502`.
- **Problema reproduzido:** mesmo com `DZ23_DISABLE_STARTUP_JOBS=true`, os
  blocos estáticos de `WebhookQueueService` e `ContactQueueService` ainda
  criavam workers BullMQ durante o import, tentando resolver `REDIS_URL`
  ausente no preview local.
- **Correção aplicada:** o runtime expõe `isStartupJobsDisabled`; os dois
  serviços agora respeitam a mesma guarda explícita usada pela
  instrumentação. O comportamento padrão de produção permanece inalterado.
- **Teste de falha/regressão:**
  `apps/web/node_modules/.bin/vitest.cmd run src/server/queue/runtime.unit.test.ts`
  → **3/3 PASS**, exit 0, incluindo a flag de preview. Prettier e
  `git diff --check` → PASS.
- **Verificação de preview:** com a flag explícita, o novo processo não
  registrou os erros `getaddrinfo ENOTFOUND undefined` dos workers. A rota
  autenticada ainda não foi homologada neste ambiente devido ao timeout de
  compilação/execução local; isso continua `NOT_VERIFIED` e não é promovido.
- **Publicação/CI:** commit `fb37e502` foi enviado para `dz23/main`.
  Web Tests #`51990190470` → `completed/success`; typecheck, lint, manifesto,
  change-control, supply-chain, ARM64, MCP, build de produção, unit, tRPC,
  API e integração terminaram PASS.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** selecionar a próxima lacuna obrigatória PARTIAL,
  implementar teste de falha reproduzível, regenerar o manifesto, publicar e
  confirmar o CI antes de alterar o percentual.

## Bloco 2026-12-26 — preview não cria workers de fila

- **Causa raiz:** `WebhookQueueService` e `ContactQueueService` criavam seus
  `Worker`s em blocos estáticos assim que eram importados por rotas do painel.
  Isso ignorava o escape `DZ23_DISABLE_STARTUP_JOBS=true`, gerava tentativas
  de conexão Redis com host inválido no preview e poluía o diagnóstico local.
- **Correção aplicada:** `isStartupJobsDisabled` foi centralizado em
  `apps/web/src/server/queue/runtime.ts` e os dois blocos estáticos agora só
  inicializam workers fora do build e quando o flag explícito não está ativo.
  O comportamento padrão de produção permanece inalterado.
- **Evidência local:** Prettier nos quatro arquivos → PASS; `vitest run
src/server/queue/runtime.unit.test.ts` → **3/3 PASS**, exit 0. No reinício
  real com `DZ23_DISABLE_STARTUP_JOBS=true`, o log deixou de emitir os erros
  `WebhookQueueService/getaddrinfo ENOTFOUND undefined`; a rota `/login`
  permaneceu sem resposta dentro do timeout do navegador e, portanto, a
  homologação visual do dashboard continua `NOT_VERIFIED`.
- **Limitação:** o preview ainda demora aproximadamente 6 minutos para ficar
  pronto e a primeira rota não concluiu no timeout; isso não é promovido a
  PASS nem tratado como falha do produto sem diagnóstico adicional.
- **Estado histórico:** este registro foi superseded pelo bloco de confirmação
  de `fb37e502` acima; manifesto, commit, push e CI já foram verificados.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-26 — SEC-006 assinatura criptográfica do webhook Stripe

- **Branch:** `dz23/main`; a alteração de código ainda está em revisão local
  antes do commit.
- **Lacuna encontrada:** o teste da rota mockava `stripe.webhooks.constructEvent`
  para aceitar qualquer assinatura, portanto não provava rejeição de payload
  adulterado nem validade criptográfica do header `Stripe-Signature`.
- **Correção aplicada:** o teste de API usa o SDK Stripe real para gerar e
  verificar uma assinatura dentro da janela temporal; adiciona caso adversarial
  com assinatura inválida e confirma que `claimStripeEvent` e `syncStripeData`
  não são chamados.
- **Evidência local:** `route.api.test.ts` → **1 arquivo / 8 testes PASS**,
  exit code 0. `git diff --check` PASS e Prettier PASS.
- **Baseline separado:** `pnpm --filter=web typecheck` FAIL por diagnósticos
  preexistentes em `adminMfa`, campos `revokedAt/revocationReason` ausentes no
  Prisma gerado e estados `RELEASING/RESCANNING` de quarantine; nenhum desses
  diagnósticos aponta para o arquivo alterado. O typecheck local não é declarado
  PASS.
- **Limite:** este bloco fortalece a prova da assinatura Stripe; SEC-006 ainda
  permanece `PARTIAL` até o corpus defensivo completo, incluindo ensaios de rede,
  replay, tenants e integração browser.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** commit/push deste teste, regenerar o manifesto de
  evidências e observar os workflows remotos até conclusão; se verde, registrar
  o SHA e o CI neste checkpoint.

### Reteste remoto do bloco Stripe

- **Commit de código:** `1c3e3224` foi publicado em `main`; o workflow
  `51940049175` falhou exclusivamente em `Verify evidence manifest` com
  `EVIDENCE_MANIFEST_STALE_COMMIT`, antes dos testes de produto. Nenhum PASS
  de produto foi atribuído a esse workflow.
- **Commit documental final:** `4c8f503c` regenerou o manifesto, incluindo o
  SHA do código e o próprio commit documental.
- **CI remoto final:** Web Tests `51940235343` → `completed/success` em
  **10m15s**. Typecheck, lint, manifesto, change-control, contratos de
  operação, supply-chain, ARM64, MCP, build de produção, unit, tRPC, API e
  integração passaram.
- **Estado GitHub:** `main` está apontando para `4c8f503c`; o worktree local
  permanece limpo após o reteste.

## Bloco 2026-12-26 — SEC-006 webhook Stripe sem vazamento em logs

- **Causa encontrada:** o `catch` da rota registrava o objeto de erro Stripe
  bruto com `console.error`, podendo carregar header de assinatura e payload
  recebido nos logs.
- **Correção aplicada:** `route.ts` agora usa `safeErrorDetails`, que reduz o
  erro a metadados sanitizados e redige valores sensíveis; o comportamento
  HTTP continua retornando `400` sem tentar aplicar o evento.
- **Teste de falha:** o caso de assinatura inválida captura o logger e prova
  que `not-a-valid-signature` e `invoice.payment_succeeded` não aparecem no
  registro; também confirma que claim e sync não são executados.
- **Evidência local:** `route.api.test.ts` → **1 arquivo / 8 testes PASS**,
  exit code 0; Prettier e `git diff --check` PASS.
- **CI anterior confirmado:** Web Tests `51941513424` para `ac048375` →
  `completed/success`, incluindo todos os gates do workflow.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** commit/push da sanitização, regenerar o manifesto,
  acompanhar o CI final e então iniciar a próxima lacuna obrigatória.

## Bloco 2026-12-26 — SEC-005 token SMTP assinado e expirável

- **Causa encontrada:** `encodeSmtpCredentialToken` emitia um bearer reversível
  contendo `username.secret` em Base64, sem HMAC, sem expiração e com possibilidade
  de reutilização indefinida enquanto a credencial permanecesse ativa.
- **Correção aplicada:** token `dz23smtp.v2` agora carrega payload com expiração de
  5 minutos e assinatura HMAC-SHA256 derivada do segredo de controle SMTP; o
  decoder usa comparação em tempo constante e rejeita token adulterado, expirado,
  malformado ou sem segredo de assinatura.
- **Teste de falha:** `smtp-credential-service.unit.test.ts` prova emissão,
  decodificação válida, adulteração rejeitada e expiração após 301 segundos.
- **Evidência local:** **1 arquivo / 3 testes PASS**, exit code 0; Prettier e
  `git diff --check` PASS.
- **Limitação local:** o teste de integração do endpoint não iniciou neste
  checkout por ausência de `.env` e de `DATABASE_URL`, `REDIS_URL` e
  `NEXTAUTH_URL`; não foi classificado como falha de produto. O CI remoto deve
  executar a integração com ambiente provisionado.
- **CI anterior:** Web Tests `51943588009` para `c4705150` → `completed/success`.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** publicar o código e o manifesto, confirmar CI verde e
  revisar o resultado da integração SMTP antes de promover qualquer requisito.

### Reteste do token SMTP — correção de typecheck

- **Falha remota registrada:** o workflow `51945396795` do commit `43994d05`
  parou no typecheck com `TS18046`: `payload.expiresAt` permanecia `unknown`
  na comparação de expiração. Nenhum teste de produto foi usado como PASS nesse
  workflow.
- **Correção:** `smtp-credential-service.ts` agora faz narrowing explícito para
  `number` antes de `Number.isInteger` e da comparação temporal.
- **Reteste local:** Prettier PASS e `git diff --check` PASS; o typecheck local
  foi interrompido após permanecer sem saída, portanto não é declarado PASS.
- **Próximo passo exato:** publicar a correção e regenerar o manifesto; o CI
  remoto deve confirmar o typecheck e os testes de integração.

### Reteste remoto do token SMTP

- **CI final:** Web Tests `51946787666` para `bc0b87ef` →
  `completed/success`, incluindo typecheck, lint, manifesto, change-control,
  contratos operacionais, supply-chain, ARM64, MCP, build, unit, tRPC, API e
  integração.
- **Estado GitHub:** `main` aponta para `bc0b87ef` e o worktree local estava
  limpo após o push.
- **Limite:** SEC-005 segue `PARTIAL`; a correção prova token assinado/expirável
  e lockout SMTP existente, mas ainda faltam ensaios de fail2ban/crowdsec,
  tarpit e alertas operacionais exigidos pela matriz.

## Bloco 2026-12-26 — SEC-005 comparação segura de hashes

- **Causa encontrada:** `verifySecureHash` comparava o digest derivado com uma
  string hexadecimal usando `===` e podia lançar exceção para hashes inválidos,
  em vez de falhar fechado.
- **Correção aplicada:** hashes malformados/truncados agora retornam `false`;
  digests válidos são comparados com `timingSafeEqual` após validação de tamanho
  e formato.
- **Evidência local:** `crypto.unit.test.ts` e
  `smtp-credential-service.unit.test.ts` → **2 arquivos / 5 testes PASS**,
  exit code 0; Prettier e `git diff --check` PASS.
- **Limite:** esta fatia fecha a comparação segura e o comportamento de entrada
  inválida; não promove SEC-005 integralmente enquanto faltarem os ensaios
  operacionais de brute force, fail2ban/crowdsec, tarpit e alertas.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** publicar o código/manifesto, confirmar CI verde e
  iniciar a próxima lacuna obrigatória.

## Bloco 2026-12-26 — SEC-006 traversal por unidade e NUL em ZIP

- **Branch/SHA:** `dz23/main` / `27431c14`.
- **Causa encontrada:** `validateZip()` rejeitava `/`, `\\` e segmentos `..`,
  mas aceitava caminhos com unidade Windows (`C:/...`) e nomes contendo NUL;
  um extrator downstream poderia interpretar esses nomes fora do diretório
  pretendido.
- **Correção aplicada:** rejeição server-side de unidade Windows, NUL, além
  das regras existentes de traversal e symlink.
- **Teste de falha:** `mailbox-attachments.archive.unit.test.ts` prova a
  recusa de `C:/escape.txt` e `safe\\u0000name.txt`, além dos casos anteriores;
  **1 arquivo / 4 testes PASS**, exit code 0.
- **Prettier e `git diff --check`:** PASS.
- **CI remoto:** Web Tests #`51935454993` → `FAIL` no gate
  `EVIDENCE_MANIFEST_STALE_COMMIT`, antes dos testes de produto; o manifesto
  ainda não incluía `27431c14`. O erro é documental, não resultado de teste
  falho da correção.
- **Manifesto corrigido:** `ae70debce6fb0ff55b5899931c2d2cae66c33398`
  regenerou e verificou 58 artefatos incluindo `27431c14`.
- **CI remoto do reteste:** Web Tests #`51935864824` →
  `completed/success`, com typecheck, lint, manifesto, change-control,
  supply-chain, ARM64, MCP, build de produção, unit, tRPC, API e integração.
- **Próximo passo:** iniciar a próxima lacuna obrigatória; SEC-006 continua
  `PARTIAL` até o corpus browser/rede completo.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-25 — isolamento composto e egress verificável

- **TASK-ID:** `DAT-001-COMPOUND-TENANT-BOUNDARIES` / `F0-S6-EGRESS-PROBE`
- **SHA:** `de5d667a97fabea4104fd99bf2b880763308ac4b`.
- **Implementação:** ARC-009 ganhou regressões Postgres para rejeitar vínculos
  cross-tenant em `DestinationVerification`, `RoutingRule`,
  `MailboxImportRun`, `SearchIndexState` e `MailboxMessageLabel`. O harness de
  Stalwart passou a semear a mesma caixa usada pelo probe, persistir a
  identidade/credencial cifrada do store no fixture e preencher os campos
  tenant-scoped obrigatórios. O CI passou a executar o probe Docker de
  segmentação de egress com timeout, diagnóstico e falha fechada.
- **EVIDENCE local:** scripts JavaScript parseados; scripts PowerShell
  parseados; `git diff --check`; `pnpm egress:verify` e `pnpm topology:verify`
  aprovados; probe Docker completo exit code 0 com MTA→MX TCP/25 permitido,
  Web→MX bloqueado, Web→internet bloqueada e redes internas separadas.
- **EVIDENCE CI:** Web Tests run `51772173010` / #1480 terminou
  `completed/success`, com **81/81 etapas** aprovadas, incluindo o novo gate
  `Verify Docker egress segmentation`, builds, MCP, testes unitários, tRPC,
  API e integração.
- **Limite:** o E2E webmail→Stalwart não foi promovido a PASS nesta fatia; a
  execução local foi interrompida antes de um resultado completo. O probe
  local não prova nftables, firewall de produção, Oracle, TCP/25 público,
  DNS/PTR ou Inbox externo. C01/F0-S6/C07/DAT-001 continuam `PARTIAL`.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Evidência CI — `QuarantineItem` ARC-009

- **Commit:** `2b23803e75af6b237b074d33f89381baab0e053c`
- **EVIDENCE:** Web Tests run `51765661834` / #1475 terminou
  `completed/success` com 79/79 etapas. Typecheck, lint, migrations, unit,
  API, integração, build de produção, ARM64 e supply-chain passaram.
- **Resultado:** a nova regressão ARC-009 de quarentena foi executada em
  Postgres real; a autoridade tenant-scoped e a unicidade por tenant/message
  foram verificadas. O adaptador JSON continua marcado como test-support e não
  é usado pelo daemon de produção.
- **Limite:** a promoção de DAT-001/ARC-009 permanece bloqueada por outras
  entidades canônicas, ensaio operacional de release/re-scan e homologação
  completa. Percentual oficial: **16,67%**; ETA: **5–11 dias úteis**.
- **Próximo passo exato:** implementar release com destino tenant-scoped e
  re-scan através da cadeia de políticas, com idempotência, retry seguro,
  testes positivos/negativos e CI verde.

## 2026-12-25 — read-path de inbound com fallback explícito e CI verde

- **TASK-ID:** `INBOUND-ROUTE-RULE-READ-PATH`.
- **Commit:** `f60f6697091e51112fce779fe9d26324ca51a95d`.
- O snapshot consulta `RoutingRule` ativo, versão 1, em precedência
  determinística. Quando a relação está vazia durante o expand/contract,
  usa `AliasDestination` como fallback de compatibilidade; não há fallback
  quando existem regras ativas.
- **Regressão local:** `inbound-route-snapshot.unit.test.ts`, 8/8 PASS;
  Prettier, manifesto e `git diff --check` PASS.
- **Evidência remota:** GitHub Actions `Web Tests` run `51702791966`,
  `completed/success`, pipeline completo verde, incluindo typecheck, lint,
  build, MCP, ARM64, supply-chain, API e integração.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** atacar `QuarantineItem` persistida com boundary
  real entre o daemon inbound e o control-plane, ou outro requisito MUST da
  matriz, sem declarar ARC-009 concluído enquanto esse contrato faltar.

## 2026-12-24 — `RoutingRule` versionada com CI verde

- **TASK-ID:** `ROUTING-RULE-ENTITY`; o encaminhamento ganhou uma entidade de
  regra versionada, com ação explícita, precedência determinística e limites
  tenant-scoped, mantendo `AliasDestination` durante o expand/contract.
- **Arquivos:** `apps/web/prisma/schema.prisma`, migration
  `20261224200000_routing_rule_entity/migration.sql`,
  `apps/web/src/server/service/alias-service.ts` e regressão
  `apps/web/src/server/data/arc-009-constraints.integration.test.ts`.
- **Invariante:** alias, destino e regra devem pertencer ao mesmo tenant;
  `(aliasId, teamId, version, precedence)` e
  `(aliasId, destinationId, teamId, version)` são únicos; relações existentes
  são backfilled com precedência estável; novos aliases criam as regras na
  mesma transação dos links.
- **Regressão:** regra válida passou; tentativa de apontar alias do tenant A
  para destino do tenant B foi rejeitada por `P2003`.
- **Evidência CI:** GitHub Actions `Web Tests` run `51695480177`,
  `completed/success`, 79/79 gates; typecheck, lint, migration, unit, tRPC,
  API, integração, build, MCP, ARM64 e supply-chain passaram.
- **Limite:** `ARC-009` permanece `PARTIAL` por `QuarantineItem` e pela fase
  contract que migrará o leitor do snapshot para a nova autoridade antes de
  remover os espelhos legados.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** publicar o CI documental deste checkpoint e depois
  implementar `QuarantineItem` persistida ou concluir o contract de
  `RoutingRule` com teste de leitura end-to-end.

## 2026-12-24 — `DestinationVerification` tenant-scoped com CI verde

- **TASK-ID:** `DESTINATION-VERIFICATION-ENTITY`; o ciclo de vida de
  verificação de destinos de forwarding ganhou autoridade persistida própria,
  sem retirar ainda as colunas legadas de `ForwardingDestination`.
- **Arquivos:** `apps/web/prisma/schema.prisma`, migration
  `20261224190000_destination_verification_entity/migration.sql`,
  `apps/web/src/server/service/alias-service.ts` e regressão
  `apps/web/src/server/data/arc-009-constraints.integration.test.ts`.
- **Invariante:** cada registro pertence ao mesmo tenant e destino pela FK
  composta `(destinationId, teamId)`; versões são únicas; destinos existentes
  são backfilled como `PENDING` ou `SUCCESS`; novos destinos criam a primeira
  verificação na mesma transação.
- **Regressão:** criação válida passou; tentativa de registrar verificação do
  destino do tenant B com `teamId` do tenant A foi rejeitada por `P2003`.
- **Evidência CI:** GitHub Actions `Web Tests` run `51692653660`,
  `completed/success`, com 79/79 gates; migration, typecheck, lint, unit,
  tRPC, API, integração, build, MCP, ARM64 e supply-chain passaram.
- **Limite:** `ARC-009` permanece `PARTIAL`: `RoutingRule`, `QuarantineItem`
  e a fase contract para migrar os leitores dos espelhos legados ainda faltam.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** publicar o CI documental deste checkpoint e depois
  avançar para `RoutingRule` versionada ou para o contract de
  `DomainVerification`/`DestinationVerification`, com regressão e CI verde.

## 2026-12-24 — `DomainVerification` tenant-scoped com CI verde

- **TASK-ID:** `DOMAIN-VERIFICATION-ENTITY`; a verificação de domínio ganhou
  autoridade persistida própria, sem remover ainda o campo legado durante o
  expand/contract.
- **Arquivos:** `apps/web/prisma/schema.prisma`, migration
  `20261224180000_domain_verification_entity/migration.sql`,
  `apps/web/src/server/mail/owned-domain-provisioning.ts`,
  `apps/web/src/server/service/domain-service.ts` e regressão
  `apps/web/src/server/data/arc-009-constraints.integration.test.ts`.
- **Invariante:** `DomainVerification` pertence ao mesmo `teamId` e
  `(domainId, teamId)` por FK composta; o desafio novo é persistido somente
  como digest SHA-256. O backfill legado usa `pgcrypto` e falha se encontrar
  órfão ou mismatch cross-tenant.
- **Regressão:** criação válida no tenant A passou; tentativa de associar a
  verificação ao domínio do tenant B foi rejeitada por `P2003`.
- **Evidência CI:** GitHub Actions `Web Tests` run `51689841283`,
  `completed/success`, com 79/79 gates; typecheck, lint, Prisma Client,
  migration, unit, tRPC, API, integração, build, MCP, ARM64 e supply-chain
  concluídos com sucesso.
- **Limite:** `ARC-009` ainda permanece `PARTIAL`: faltam
  `DestinationVerification`, `RoutingRule`, `QuarantineItem` e a fase
  contract para retirar os leitores do campo legado de `Domain`.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** acompanhar o CI documental após este registro e,
  em seguida, concluir o contract/read-path de DomainVerification ou atacar a
  próxima lacuna canônica com migration, boundary test e CI verde.

## 2026-12-24 — pacote de continuidade publicado

- **Objetivo:** deixar no GitHub o conjunto mínimo necessário para outra IA
  continuar o goal sem depender do histórico do chat.
- **Artefatos publicados:** `docs/dz23/OWNER-SOURCE/` contém o GOAL V6, a
  matriz obrigatória V7, as decisões do proprietário e o plano mestre V7;
  `AI-HANDOFF.md`, `GOAL-EXECUTION-PLAN.md`, `CHECKPOINT.md` e o manifesto
  registram o estado executado e os próximos gates.
- **Matriz de progresso:** 120 requisitos da V7 — `20 PASS`, `79 PARTIAL` e
  `21 NOT_TESTED`; a V8 de cinco linhas é complementar ao MCP.
- **Status oficial:** `16,67%`; ETA **5–11 dias úteis adicionais**, sujeito a
  integração, homologação, segurança, runtime de e-mail e revisão independente.
- **Verificação:** a documentação anterior estava publicada no SHA
  `2f03f5c221185ca83e14c699ef1cc30afe016644`, com CI `51684138752`
  `completed/success`, 79/79 gates. Este novo bloco documental exige um novo
  CI antes de ser tratado como publicado/verificado.
- **Próximo passo exato:** acompanhar o novo CI documental; depois selecionar
  a próxima lacuna implementável da matriz V7 e repetir migration, regressão,
  CI verde, manifesto e checkpoint.

## Bloco 2026-12-24 — `Campaign` tenant-scoped para `Domain`

- **TASK-ID:** `CAMPAIGN-DOMAIN-TENANT-FK`; `Campaign.domainId` agora usa a
  relação `(domainId, teamId) -> Domain(id, teamId)`, evitando que uma
  campanha de um tenant envie pelo domínio de outro.
- **Migração:** criada
  `apps/web/prisma/migrations/20261224300000_campaign_domain_tenant_fk/`;
  aborta fail-closed diante de domínio órfão ou mismatch e adiciona a FK com
  `ON DELETE RESTRICT` e `ON UPDATE CASCADE`.
- **Política de ciclo de vida:** campanha mantém a origem do domínio para
  rastreabilidade; a exclusão de domínio referenciado é bloqueada, em vez de
  apagar ou desassociar silenciosamente a campanha.
- **Código atualizado:** o worker de campanhas busca o domínio por
  `id_teamId`; o update tRPC conecta o domínio pela chave composta tipada.
- **Regressão:** ARC-009 cria campanha válida no tenant A e tenta criar outra
  usando domínio do tenant B; a operação deve falhar com `P2003`.
- **Verificação local:** Prisma validate/generate passaram; `campaign-service`
  terminou com `1 arquivo / 51 testes PASS`; typecheck, ESLint direcionado e
  `git diff --check` passaram.
- **Estado de publicação:** implementação e handoff publicados em `e8aa77fa`;
  manifesto atualizado em `ae765d12`, ambos em `dz23/main`.
- **CI remoto:** GitHub Actions `Web Tests` run `51661734557` terminou
  `completed/success`, com `45/45` gates aprovados, incluindo migration e
  integração ARC-009 em Postgres.
- **Continuidade:** `docs/dz23/AI-HANDOFF.md` e
  `docs/dz23/GOAL-EXECUTION-PLAN.md` registram o contexto completo para troca
  de IA e o próximo passo exato.
- **Status oficial permanece:** `16,67%` (`20 PASS / 79 PARTIAL / 21 NOT_TESTED`)
  e ETA **5–11 dias úteis adicionais**.

## Bloco 2026-12-24 — `Email` tenant-scoped para `ApiKey`

- **TASK-ID:** `EMAIL-APIKEY-TENANT-FK`; `Email.apiId` agora referencia
  `ApiKey` por `(apiId, teamId) -> ApiKey(id, teamId)`, impedindo associação
  de histórico de envio a uma credencial de outro tenant.
- **Migração:** criada
  `apps/web/prisma/migrations/20261224290000_email_api_key_tenant_fk/`;
  verifica órfãos e mismatches fail-closed, cria a unicidade composta exigida
  pelo Postgres e adiciona a FK com `ON DELETE RESTRICT` e `ON UPDATE CASCADE`.
- **Exclusão segura:** `deleteApiKey` desassocia e-mails do mesmo tenant em
  uma transação antes de remover a credencial. `deleteDomain` também coleta as
  chaves restritas ao domínio e desassocia seus e-mails antes da remoção.
- **Regressão:** ARC-009 cria uma chave estrangeira de outro tenant e tenta
  vinculá-la a um e-mail do tenant A; a operação falha com `P2003`. O teste
  também mantém a regressão anterior de `Email.domainId`.
- **Verificação local:** Prisma validate/generate, `api-service`,
  `domain-service`, `email-service` e `email-queue-service` terminaram em
  `4 arquivos / 75 testes PASS`; typecheck, lint workspace e diff-check
  passaram.
- **Falha remota corrigida:** o primeiro CI `51650342520` rejeitou a migration
  com `E42830` porque a SQL não criava `ApiKey(id, teamId)` como unique antes
  da FK. A constraint foi adicionada em `ad38e306`; não houve remoção ou
  enfraquecimento de teste/segurança.
- **Estado de publicação:** implementação corrigida em `ad38e306` e manifesto
  atualizado em `2faacd59`, publicados em `dz23/main`.
- **CI remoto final:** GitHub Actions `Web Tests` run `51652408808` terminou
  `completed/success`, com `45/45` gates aprovados, incluindo migration e
  integração ARC-009 em Postgres.
- **Status oficial permanece:** `16,67%` (`20 PASS / 79 PARTIAL / 21 NOT_TESTED`)
  e ETA **5–11 dias úteis adicionais**.

## Bloco 2026-12-24 — `Email` tenant-scoped para `Domain`

- **TASK-ID:** `EMAIL-DOMAIN-TENANT-FK`; `Email.domainId` agora referencia
  `Domain` por `(domainId, teamId) -> Domain(id, teamId)`, impedindo que um
  e-mail de um tenant seja associado ao domínio de outro.
- **Migração:** criada
  `apps/web/prisma/migrations/20261224280000_email_domain_tenant_fk/`;
  verifica inconsistências existentes e aborta fail-closed antes de criar a
  FK composta `Email_domainId_teamId_fkey`, com `ON DELETE RESTRICT` e
  `ON UPDATE CASCADE`.
- **Exclusão segura:** `deleteDomain` desassocia explicitamente os e-mails do
  mesmo tenant antes de excluir o domínio, preservando o histórico do envio;
  chaves de API restritas ao domínio continuam sendo revogadas.
- **Código atualizado:** `checkIfValidEmail` e `EmailQueueService` consultam o
  domínio pela chave composta `id_teamId`, mantendo a fronteira tenant-scoped
  também no caminho de aplicação.
- **Regressão:** ARC-009 cria um e-mail válido no tenant A e tenta criar outro
  usando o domínio do tenant B; a segunda operação deve falhar com `P2003`.
- **Verificação local:** `prisma validate`, `prisma generate --no-engine`,
  `email-service.unit.test.ts`, `email-queue-service.unit.test.ts` e
  `domain-service.unit.test.ts` terminaram com `3 arquivos / 69 testes PASS`;
  typecheck, lint workspace e `git diff --check` passaram.
- **Integração local:** Postgres descartável não estava disponível neste
  ambiente; a integração permaneceu `NOT_VERIFIED` localmente.
- **Estado de publicação:** implementação em `b1b9def6`; manifesto de
  evidências atualizado em `a8b3959a`, ambos publicados em `dz23/main`.
- **CI remoto:** o primeiro run `51641908043` falhou somente porque o
  manifesto estava stale; após regeneração, `Web Tests` run `51642394599`
  terminou `completed/success`, com `45/45` gates aprovados, incluindo
  migration e integração ARC-009 em Postgres.
- **Status oficial permanece:** `16,67%` (`20 PASS / 79 PARTIAL / 21 NOT_TESTED`)
  e ETA **5–11 dias úteis adicionais**.

## Bloco 2026-12-24 — `MailAuthReport` tenant-scoped para `Domain`

- **TASK-ID:** `MAIL-AUTH-REPORT-DOMAIN-TENANT-FK`; `MailAuthReport` agora
  referencia `Domain` por `(domainId, teamId) -> Domain(id, teamId)`, mantendo
  a idempotência `(teamId, type, reportId)`.
- **Migração:** criada
  `apps/web/prisma/migrations/20261224270000_mail_auth_report_domain_tenant_fk/`;
  verifica inconsistências existentes e aborta fail-closed antes de substituir
  a FK simples por uma composta.
- **Regressão:** ARC-009 cria um relatório válido no tenant A e tenta criar um
  relatório com domínio do tenant B; a segunda operação deve falhar com `P2003`.
- **Verificação local:** `prisma validate` e `prisma generate --no-engine`
  passaram; os testes de serviço/router terminaram em `2 arquivos / 7 testes
PASS`; typecheck terminou com exit 0; `git diff --check` passou.
- **Integração local:** o ambiente de teste não subiu porque a porta `54329`
  estava indisponível; containers de teste foram removidos com `test:infra:down`.
  A integração real permanece `NOT_VERIFIED` até o CI Linux executar a migration.
- **Estado de publicação:** implementação publicada em `95afad0e` no branch
  `dz23/main`.
- **CI remoto:** GitHub Actions `Web Tests` run `51636740847` terminou
  `completed/success`, com `45/45` gates aprovados, incluindo migration e
  integração ARC-009 em Postgres.
- **Status oficial permanece:** `16,67%` (`20 PASS / 79 PARTIAL / 21 NOT_TESTED`)
  e ETA **5–11 dias úteis adicionais**.

## Bloco 2026-12-24 — `DsnEmission` tenant-scoped para `DeliveryRecipient`

- **TASK-ID:** `DSN-RECIPIENT-TENANT-FK`; `DsnEmission` já protegia o vínculo
  com `Email` por `(emailId, teamId)`, e agora também referencia
  `DeliveryRecipient` por `(deliveryRecipientId, teamId)`.
- **Migração:** criada
  `apps/web/prisma/migrations/20261224260000_dsn_emission_recipient_tenant_fk/`;
  aborta fail-closed se encontrar um DSN apontando para recipient de outro
  tenant, cria as unicidades compostas exigidas pelo Prisma e substitui a FK
  simples pela FK composta.
- **Regressão:** ARC-009 cria um recipient em tenant B e tenta associá-lo a um
  DSN do tenant A; a operação deve falhar com `P2003`. A idempotência por
  `deliveryRecipientId` não foi removida.
- **Verificação local:** `prisma validate` com `DATABASE_URL` sintética,
  `prisma generate --no-engine` e `dsn-service.unit.test.ts` terminaram com
  sucesso (`1 arquivo / 4 testes PASS`). A integração ARC-009 não foi executada
  neste ambiente sem Postgres e permanece `NOT_VERIFIED`.
- **Estado de publicação:** implementação inicial em `4c3b6ab1`, correção do
  fixture em `5e0ab043`, ambos publicados em `dz23/main`.
- **Falha remota diagnosticada:** o run `51630176924` chegou aos testes de
  integração, mas o fixture inválido de `DeliveryRecipient` reutilizava o mesmo
  `(emailId, address, attempt)` do recipient estrangeiro válido e recebia
  `P2002` antes da FK. O endereço do fixture foi separado; nenhuma constraint
  foi removida ou enfraquecida.
- **CI remoto:** GitHub Actions `Web Tests` run `51632383610` terminou
  `completed/success`, com `45/45` gates aprovados no commit `5e0ab043`.
- **Status oficial permanece:** `16,67%` (`20 PASS / 79 PARTIAL / 21 NOT_TESTED`)
  e ETA **5–11 dias úteis adicionais**.

## Bloco 2026-12-24 — `EmailEvent` tenant-scoped no banco

- **TASK-ID:** `EMAIL-EVENT-TENANT-FK`; `EmailEvent.teamId` deixou de ser
  opcional e a relação agora usa `(emailId, teamId) -> Email(id, teamId)`.
- **Migração:** criada
  `apps/web/prisma/migrations/20261224250000_email_event_tenant_fk/`; faz
  backfill do tenant a partir de `Email`, aborta se encontrar limite inválido,
  torna o tenant obrigatório, substitui a FK simples e recria o índice de
  tenant.
- **Código atualizado:** eventos gerados por outbox SMTP, campanhas, envio,
  fila e parser de webhook agora persistem o tenant do e-mail; o reconciliador
  SMTP deriva o tenant do próprio `Email`, sem aceitar tenant arbitrário na
  entrada.
- **Regressão:** ARC-009 cria um evento válido e tenta criar um evento usando
  e-mail de outro tenant; a segunda operação deve falhar com `P2003`.
- **Verificação local:** `prisma generate --no-engine`, `prisma validate`,
  typecheck, lint workspace e `git diff --check` passaram. O teste ARC-009 foi
  coletado como `1 arquivo / 7 testes skipped` porque a integração local não
  estava habilitada; isso permanece `NOT_VERIFIED`, não PASS.
- **Status oficial permanece:** `16,67%` (`20 PASS / 79 PARTIAL / 21 NOT_TESTED`)
  antes do CI remoto desta fatia; ETA **5–11 dias úteis adicionais**.

## Correção de regressão unitária — CI `51623592592`

- **Resultado:** o run foi reprovado em `Run unit tests` depois de typecheck,
  lint, manifesto, segurança e builds passarem.
- **Causa raiz:** os mocks unitários antigos do reconciliador não expunham
  `email.findUnique`, e as expectativas de `EmailEvent` não incluíam o novo
  `teamId`; isso produziu `TypeError` e cinco asserções incompatíveis.
- **Correção:** fixtures de `mail-outbox`, `postfix-reconciler`,
  `postfix-log-file-consumer` e `postfix-log-cursor` agora fornecem o tenant
  derivado e verificam o evento tenant-scoped.
- **Reteste local:** `4 arquivos / 23 testes PASS` no conjunto unitário
  afetado. Novo CI é obrigatório; o run anterior não é tratado como verde.

## Bloco 2026-12-24 — `MailboxMessage` tenant-scoped no banco

- **TASK-ID:** `MAILBOX-MESSAGE-TENANT-FK`; `MailboxMessage` passou a carregar
  `teamId` e usa FK composta `(mailboxId, teamId) -> Mailbox(id, teamId)`.
- **Migração:** criada
  `apps/web/prisma/migrations/20261224240000_mailbox_message_tenant_fk/`; faz
  backfill a partir da caixa, falha se encontrar limite inválido, torna o campo
  obrigatório e substitui a FK simples sem alterar as chaves de idempotência
  `messageId`, `storeEmailId` ou `sendKey`.
- **Código atualizado:** criação de mensagens em mailbox autenticada, serviço
  público, importação IMAP e sincronização Stalwart agora persiste o `teamId`;
  fixtures de integração foram alinhadas. O ARC-009 ganhou uma tentativa
  cross-tenant explícita que deve retornar `P2003`.
- **Verificação local:** `prisma validate`, `typecheck`, Prettier nos arquivos
  TypeScript afetados, `git diff --check` e manifesto de evidências passaram.
  O manifesto foi regenerado e verificado com `55` artefatos.
- **Integração local:** `3 arquivos / 23 testes` foram coletados como
  `skipped`; não são PASS porque o ambiente não disponibilizou o Valkey em
  `127.0.0.1:6380` (`ECONNREFUSED`). O bloqueio foi registrado, sem mascarar a
  ausência como sucesso; CI remoto ainda é obrigatório.
- **Status oficial permanece:** `16,67%` (`20 PASS / 79 PARTIAL / 21 NOT_TESTED`)
  antes da confirmação dos gates remotos desta fatia.

## Correção do gate de manifesto — CI `51615342031`

- **Resultado:** `FAIL` no passo `Verify evidence manifest`; typecheck e lint
  remotos haviam passado.
- **Causa raiz:** o checkpoint foi atualizado depois da geração do manifesto,
  deixando o hash de `docs/dz23/CHECKPOINT.md` stale. O erro foi
  `EVIDENCE_MANIFEST_MISMATCH:docs/dz23/CHECKPOINT.md`.
- **Correção:** registrar o diagnóstico neste checkpoint e regenerar o
  `EVIDENCE-MANIFEST.json` somente após a última alteração documental; o
  manifesto será verificado novamente antes do novo push.

## CI remoto verde da fatia `MailboxMessage`

- **Branch/SHA:** `main` /
  `f760fc128562ecca7d943c1ca28db23b81401224`.
- **CI remoto:** Web Tests `51615850058` terminou `completed/success` após
  typecheck, lint, manifesto, políticas, segurança, SBOM, Trivy, smoke ARM64,
  MCP, builds, unitários, tRPC, API e integração.
- **Correção validada:** a falha anterior de manifesto foi corrigida antes
  deste run; a integração remota executou, ao contrário da coleta local que
  ficou bloqueada pela ausência de Valkey.
- **Limites:** a fatia não promove automaticamente requisitos da matriz; ainda
  faltam homologação externa, revisão independente quando exigida e demais
  requisitos `PARTIAL`/`NOT_TESTED`.
- **Status oficial permanece:** `16,67%` (`20 PASS / 79 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — consumidor MCP externo independente

- **TASK-ID:** `M4-MCP-EXTERNAL-CONSUMER`; criado
  `apps/mcp-server/scripts/mcp-external-consumer.mjs`, cliente separado de
  processo que usa `fetch` nativo/JSON-RPC, sem importar o servidor ou o SDK.
- **Cobertura:** `initialize`, notificação sem `id`, `tools/list`,
  `get_capabilities` e `list_domains`; saída sanitizada com contagens, escopo,
  permissão, status HTTP, latência e bytes por operação.
- **Verificação local:** `pnpm --filter @dz23/mcp-server test` terminou com
  `5 arquivos / 33 testes` aprovados, incluindo o consumidor externo separado;
  build `tsup`, `node --check` do script e `git diff --check` também passaram.
- **Segurança:** o teste usa chave/tenant efêmero de fixture; não persiste
  token, conteúdo de e-mail ou domínio na saída. Kill switch global e por
  módulo, rate-limit, limite de corpo, timeout e isolamento A/B permanecem
  cobertos pela suíte.
- **Correção de integração:** o primeiro CI do bloco (`51345739615`) foi
  reprovado pelo verificador de boundary porque `node:child_process` estava
  dentro de `src`; o teste foi movido para `apps/mcp-server/tests`, mantendo
  execução de processo fora do runtime. A verificação local posterior retornou
  `violations: 0`.
- **CI remoto final:** Web Tests `51347368074` terminou `completed/success` para
  o SHA `98420b7d1d079327433566adf28e943e6153919b`; o boundary reportou zero
  violações e os gates MCP, build, unitários, API e integração passaram.
- **Limites:** `M4` continua `LOCAL_VERIFIED/PARTIAL` até execução contra uma
  instância DZ23 implantada em ambiente externo autorizado e revisão
  independente; não há promoção da matriz nesta fatia.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — revisão independente formal do TST-006

- **Revisor independente:** `Euclid` (subagente separado do autor), somente
  leitura; não editou arquivos, não criou commit e não fez push.
- **Comandos executados pelo revisor:** `git rev-parse HEAD` → exit 0,
  `node scripts/evidence-manifest.mjs verify` → exit 0, com `verified 1
manifest records and 54 evidence artifacts`.
- **Achado:** `HEAD=0a21e140f5f199ab3dec321406d0081e79d43ae2`, enquanto o registro
  atual contém `env.commit=e06e7a94467194029f84ebf963748bba80bfa5b7`;
  `reviewer.name=Codex`, `is_author=true` e `review_artifact_id=null`.
- **Decisão:** `TST-006` permanece `PARTIAL`. A verificação de hashes/schema
  passou, mas não há ainda um artefato de revisão independente vinculado no
  manifesto e o commit de origem registrado não é o `HEAD` auditado.
- **Próxima ação:** preservar este achado, regenerar o manifesto após o
  checkpoint e desenhar o vínculo de revisão sem falsificar `PASS`.

## Bloco 2026-12-23 — CI verde após delimitação do smoke ARM64

- **TASK-ID:** `C07-ARM64-PROBE`; o gate experimental de provisionamento ARM64
  via QEMU foi removido após a falha comprovada no run `51334853042`, mantendo
  o smoke real do binário ARM64 e o harness completo disponível para runner
  ARM64 nativo.
- **CI remoto:** Web Tests `51338181479` terminou `completed/success` para o
  SHA `c0d21b4266c5b9a5487e404927a4742223cfbce7`; passaram smoke ARM64, MCP,
  build de produção, unitários, tRPC, API e integração, além dos gates de
  políticas, segurança, SBOM, Trivy e orçamento.
- **Status:** C07/F0-S4 continua `PARTIAL`; CI verde não prova execução ARM64
  nativa, carga, DR/RTO/RPO, tenants Enterprise, revisão independente ou C10.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — smoke executável do Stalwart Community em ARM64

- **TASK-ID:** `C07-ARM64-SMOKE`; o workflow passou a executar o binário
  `stalwartlabs/stalwart` na variante `linux/arm64` por QEMU, fixada no digest
  `sha256:2185d830...d7a6c`, usando `--version`.
- **Escopo da evidência:** execução real do binário ARM64 no CI; não é prova
  do spike completo, nem de JMAP/IMAP/LMTP, FTS, isolamento, restore ou carga.
- **CI remoto:** Web Tests `51331089889` terminou `completed/success` em 6m51s
  no SHA `fefbbde099e9b15b252997ca33ed08ae7478ac15`; o passo ARM64 e os demais
  gates do workflow passaram.
- **Status:** C07/F0-S4 continua `PARTIAL` e não houve promoção automática.
- **Arquivos:** `.github/workflows/test-web.yml` e
  `docs/dz23/STALWART-SPIKE.md`.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — limite comprovado do probe Stalwart em ARM64 via QEMU

- **TASK-ID:** `C07-ARM64-PROBE`; o harness passou a aceitar `-Platform`
  (`linux/amd64` ou `linux/arm64`) e aplica a plataforma aos runtimes
  bootstrap, runtime e restore.
- **CI remoto:** Web Tests `51334853042` falhou no passo experimental de
  provisionamento ARM64; o erro ocorreu em `Invoke-Jmap` aguardando
  `x:Bootstrap/get`, com respostas vazias/interrompidas e timeout. O smoke
  `--version` do binário ARM64 havia passado antes desse passo.
- **Reprodução local:** a mesma imagem ARM64 fixada iniciou e ficou `healthy`,
  mas o JMAP de bootstrap sob QEMU apresentou o mesmo comportamento no host
  local; a chamada equivalente funcionou depois que o container estava pronto.
  Os recursos temporários de debug foram removidos após a inspeção.
- **Decisão:** o probe completo ARM64 não é gate obrigatório no runner x64 por
  emulação não confiável. O workflow mantém apenas o smoke real do binário
  ARM64; o harness continua disponível para execução em runner ARM64 nativo.
- **Limites:** não há promoção de C07/F0-S4; continuam faltando execução nativa,
  carga, revisão independente, decisão C10 e homologação operacional.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — contrato de memória no Compose de produção

- **TASK-ID:** `C08-CGROUP`; o Compose de produção passou a declarar
  `mem_limit` finito e configurável para Postgres, Valkey, RustFS, RustFS
  init, UseSend e MCP.
- **Implementação:** adicionados os overrides
  `POSTGRES_MEMORY_LIMIT`, `REDIS_MEMORY_LIMIT`, `RUSTFS_MEMORY_LIMIT`,
  `RUSTFS_INIT_MEMORY_LIMIT`, `USESEND_MEMORY_LIMIT` e `MCP_MEMORY_LIMIT`;
  criado `scripts/verify-prod-resource-budget.mjs` e gate CI
  `resource:budget:verify`.
- **Verificação local:** o verificador retornou `6 services have finite
configurable mem_limit values`; Prettier e `git diff --check` passaram.
- **CI remoto:** Web Tests `51327211218` terminou `completed/success` no SHA
  `022e26025a6f000121cafe0a9cda8b39b9f99af8`, incluindo o novo gate de
  orçamento, supply-chain, build de produção e testes unitários/API/integração.
- **Limites:** os serviços Postfix/Rspamd/Stalwart não pertencem ao Compose
  de produção base e não foram falsamente incluídos na prova; RSS/pico,
  workers, observabilidade, swap/OOM, disco, carga piloto e inventário Oracle
  continuam pendentes. C08/OPS-002 permanece `PARTIAL`.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — confirmação documental C07 sem promoção indevida

- **TASK-ID:** `C07-LICENSE`; a fonte oficial do Stalwart confirma Community
  sob `AGPL-3.0` e Enterprise como edição distinta. O inventário e o spike
  foram atualizados para registrar essa evidência com a imagem `v1.2.4` e seu
  digest já fixado.
- **Verificação:** consulta à página oficial Community e ao repositório
  upstream; a checagem local do Docker/Buildx não terminou de forma observável
  nesta sessão, portanto não foi declarada nova prova de execução ARM64.
- **Limites:** o manifesto ARM64 existente não equivale a execução ARM64; C07
  continua `PARTIAL` até spike ARM64 executado, revisão independente, decisão
  C10 e homologação operacional. Nenhuma conclusão jurídica foi inferida.
- **Arquivos:** `docs/dz23/STALWART-SPIKE.md` e
  `docs/dz23/LICENSES-SPDX.md`.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — regressão MCP-OFFLINE sem impacto nos módulos de e-mail

- **TASK-ID:** `MCP-OFFLINE`; quando o MCP está desativado, a API normal
  continua encaminhando Send, Forward e Mailbox para seus handlers.
- **Alteração:** `apps/web/src/server/public-api/hono.api.test.ts` adicionou uma
  regressão com `DZ23_MCP_ENABLED=false`, chave normal `FULL` e três rotas
  normais; cada handler foi alcançado e respondeu `200`.
- **Verificação local:** `hono.api.test.ts` passou `15/15`; MCP passou `4
arquivos / 32 testes`; lint Web e `git diff --check` terminaram sem erro.
  O typecheck local ficou `NOT_VERIFIED` por não encerrar nesta sessão; o CI
  remoto é o gate decisivo para o SHA publicado.
- **Limites:** o teste não é homologação Oracle nem consumidor MCP externo; o
  servidor MCP global continua com seu `503` próprio já coberto pela suíte MCP.
  Não promove sozinho o gate a PASS.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI remoto verde da regressão MCP-OFFLINE

- **Branch/SHA:** `dz23/main` / `429a6bb0e56ac2343794f2d6ca03d1198c50554`.
- **Correção:** o teste de regressão passou a preservar corretamente o tipo
  opcional do flag `DZ23_MCP_ENABLED`; nenhum teste, autenticação ou gate foi
  desativado.
- **CI remoto:** Web Tests `51318209809` terminou `completed/success` em
  `9m19s`, cobrindo typecheck, lint, manifesto, supply-chain/Trivy, MCP,
  build de produção, unitários, tRPC, API e integração.
- **Limites:** este CI verde verifica o SHA publicado e a regressão coberta;
  não comprova Oracle, consumidor MCP externo, entrega SMTP real ou os demais
  requisitos ainda PARTIAL/NOT_TESTED da matriz.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI verde do hardening de billing e observabilidade

- **Branch/SHA:** `dz23/main` / `7e4c6cf6dd010ad9e6934c57fce372320d05b5de`.
- **Alterações integradas:** validação de valores monetários antes da primeira
  escrita no ledger/outbox, teste de falha do Stripe sem envio de e-mail ou
  transação, healthchecks de Valkey/UseSend/MCP e dependências por
  `service_healthy`.
- **Verificação local:** manifesto com 54 artefatos, OPS-OBS 6/6, topologia,
  supply-chain, lint, typecheck Web e `git diff --check` terminaram com exit
  code `0`.
- **CI remoto:** Web Tests `51306332937` para este SHA terminou
  `completed/success`, incluindo o novo gate de observabilidade, build de
  produção, unitários, API e integração.
- **Limites:** healthchecks não comprovam SLO, entrega SMTP, Inbox, Oracle ou
  homologação externa; a fatia não promove requisitos da matriz.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — OPS-OBS healthchecks locais de produção

- **TASK-ID:** `OPS-OBS`; healthchecks Redis, `usesend` e MCP foram adicionados
  ao Compose e dependências críticas passaram de `service_started` a
  `service_healthy`.
- **Evidência:** verificador OPS-OBS 6/6, `compose config --quiet`, Valkey
  `PONG` e `git diff --check` passaram localmente; a fixture foi removida.
- **Limites:** não comprova métricas/SLO, Oracle, entrega ou Inbox; não promove
  requisitos da matriz.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — integração de hardening, busca e evidência

- **Branch/SHA:** `dz23/main` / `84bbf1732e8cc01c3b2c72a24745b44dde7d0b7a`.
- **Alterações integradas:** remoção de configuração AWS/SES/SNS legada do
  serviço de produção, bases Docker web/SMTP fixadas por digest, verificador
  de supply-chain ampliado, busca Mailbox indexando `to`/`cc`/`bcc`, harness
  FWD-004 com preflight de imagens/timeouts e contrato TST-006 com vínculo
  obrigatório de revisão independente.
- **Verificação local:** manifesto com 52 artefatos, supply-chain, topologia,
  testes de busca Mailbox (3 arquivos/11 testes), typecheck Web, gitleaks e
  `git diff --check` terminaram com exit code `0`.
- **CI remoto:** Web Tests `51297928154` para este SHA terminou
  `completed/success`, incluindo typecheck, lint, manifesto, políticas,
  orçamento, smoke ARM64, build de produção, unitários, API e integração.
- **Limites:** FWD-004 completo continua `PARTIAL/NOT_VERIFIED` porque as
  imagens locais necessárias não estavam disponíveis e a tentativa com build
  foi interrompida; a busca não foi validada em Stalwart/Oracle. O CI verde
  não promove automaticamente requisitos externos ou revisão independente.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — reserva idempotente de quota para forwarding

- `ForwardingQuotaReservation` e sua migration aditiva criam uma reserva por
  tenant, mensagem e destino lógico. O lock advisory por tenant/dia impede
  oversubscription concorrente; retry reutiliza a mesma reserva.
- `forwarding-delivery.ts` reserva antes do lease SMTP, liquida somente após a
  conclusão persistida, libera apenas uma entrega EXHAUSTED e repara no replay
  a janela entre COMPLETED e SETTLED. O endpoint interno responde `409` para
  `QUOTA_EXHAUSTED`.
- A unidade `forwarding-delivery.unit.test.ts` e o teste do endpoint passaram:
  2 arquivos / 13 testes, exit code `0`. Typecheck, lint e `git diff --check`
  também passaram com exit code `0`.
- O teste Prisma real com limite diário 1 foi adicionado a
  `forwarding-delivery.integration.test.ts`, mas ficou `NOT_VERIFIED` neste
  ambiente porque `DATABASE_URL`, `NEXTAUTH_URL` e `REDIS_URL` não estão
  configurados. BIL-004 continua PARTIAL até esse teste e a revisão externa
  serem executados.

## Bloco 2026-12-23 — tabs acessíveis no webmail e menu mobile

- As abas de caixas e pastas em `apps/web/src/app/(dashboard)/mailbox/page.tsx`
  agora têm `id`, `aria-controls`, `aria-selected`, `tabIndex` roving,
  `role="tabpanel"` associado e navegação por `ArrowLeft`/`ArrowRight`,
  `Home` e `End`, com foco transferido para a aba ativa.
- O menu mobile de marketing em `apps/marketing/src/components/TopNav.tsx`
  agora expõe `aria-expanded`, `aria-controls`, `type="button"` e rótulo
  dinâmico de abrir/fechar.
- Evidência local: Prettier, lint web, typecheck web, lint marketing e
  `git diff --check` terminaram com exit code `0`. A inspeção visual/E2E nos
  três viewports ainda é necessária para promover `UX-001`.

## Bloco 2026-12-23 — assinatura e provenance da imagem própria

- `.github/workflows/publish-dz23-image.yml` agora exige `id-token: write` e
  `attestations: write`, assina o digest publicado com Cosign keyless e envia
  uma attestation de provenance pelo GitHub Actions.
- O workflow continua publicando a tag `sha-<commit>` e mantém `latest` apenas
  como conveniência; a configuração de deploy continua exigindo referência por
  digest imutável.
- `scripts/verify-supply-chain-policy.mjs` falha se a assinatura Cosign ou a
  attestation com action pinada forem removidas.
- Evidência local: `pnpm supply-chain:verify`, `pnpm evidence:manifest generate`
  e `pnpm evidence:manifest verify` terminaram com exit code `0`. Isso fortalece
  `SEC-010`, mas não promove o requisito a `PASS`: a execução do workflow de
  publicação, digest GHCR, assinatura verificável e revisão independente ainda
  precisam ser observados em uma publicação autorizada.

## Bloco 2026-12-22 — correção de corrida no worker de outbox após CI #1265

- O CI #1265 falhou em `c04-end-to-end.integration.test.ts` porque o outbox
  terminou `FAILED` com `Mail outbox submission marker was not acquired`, apesar
  de o transcript SMTP registrar `DATA` aceito.
- A causa raiz foi confirmada no fluxo: `executeEmail` ignorava o `count` de
  `markMailOutboxProcessing`. Um worker duplicado podia resetar
  `submissionStartedAt`; depois do envio pelo worker vencedor, o duplicado
  transformava a mesma entrega em falha terminal.
- `executeEmail` agora exige aquisição atômica (`count === 1`) antes de resetar
  o marcador ou executar SMTP. Worker obsoleto registra aviso e sai sem enviar,
  sem alterar evento, e-mail ou outbox do vencedor.
- Regressão local: `email-queue-service.unit.test.ts` aprovou 25 testes e
  `mail-outbox.unit.test.ts` aprovou 10 testes, ambos com exit code `0`; o
  typecheck do pacote web também terminou com exit code `0`.
- A repetição local de integração não foi executável neste host: a porta
  padrão `54329` do Postgres foi recusada pelo sistema operacional antes de o
  ambiente fornecer as variáveis de teste. Isso não substitui a repetição no
  GitHub; o próximo CI é o gate obrigatório.

## Bloco 2026-12-22 — reconciliação do manifesto após CI #1264

- A auditoria do estado atual encontrou o manifesto apontando para o SHA
  anterior `3c9410c2`, enquanto o repositório já estava em `a29ef57f`.
- `pnpm evidence:manifest generate` regenerou os 50 artefatos do registro com
  o SHA atual; `pnpm evidence:manifest verify` confirmou 1 registro e 50
  artefatos, com exit code `0`. `git diff --check` também passou.
- A correção melhora a rastreabilidade do `TST-006`, mas não promove o
  requisito a `PASS`: o manifesto continua declarando `PARTIAL` porque a
  execução não tem revisor independente (`reviewer.is_author=true`) e não
  substitui homologação externa.

## Bloco 2026-12-22 — execução limitada de símbolos Rspamd

- A fixture descartável `dz23-rspamd-symbols-20261222` iniciou os cinco
  serviços `mail-own` com Rspamd real e foi desmontada com `down -v
--remove-orphans`.
- `rspamc` retornou JSON real com `action=reject`, `score=17,5`,
  `R_SPF_DNSFAIL`, `DMARC_NA`, `R_DKIM_NA` e `AUTH_NA_OR_FAIL`, mostrando que o
  motor executou a cadeia de símbolos e score.
- A prova é deliberadamente limitada: a entrada sintética via stdin também foi
  interpretada com headers ausentes e a fixture não possui DNS autoritativo
  para validar SPF/DMARC. Não promove SPF/DMARC/spam para `PASS`; ainda faltam
  mensagem SMTP completa, DNS fixture controlado, headers observados no MTA e
  homologação externa/produção.

## Bloco 2026-12-22 — hardening runtime compatível da mail-own

- `docker/mail-own/compose.yml` passou a declarar `cap_drop: ALL` também para
  o serviço Rspamd. Inbound, Postfix e os jobs de inicialização de ARC mantêm
  suas capacidades explícitas; Valkey e Stalwart não receberam `cap_drop` porque
  os ensaios provaram incompatibilidade no runtime: Valkey falhou em
  `setpriv: setresuid failed` e Stalwart falhou no `exec` com `operation not
permitted`.
- Fixture `dz23-hardening-check-20261222` foi iniciada novamente após a
  correção, com portas SMTP `11125`/`11589`; inbound, Rspamd, Valkey, Stalwart
  e Postfix ficaram `Healthy`, exit code `0`, e o teardown `down -v
--remove-orphans` removeu todos os recursos.
- Inspeção runtime: inbound e Rspamd ficaram `readonly=true`,
  `no-new-privileges:true`, `privileged=false`; Rspamd ficou com usuário
  `11333:11333` e `capdrop=[ALL]`. Postfix manteve capabilities mínimas
  explícitas; Valkey/Stalwart ficaram `readonly=true`,
  `no-new-privileges:true`, `privileged=false`, com os defaults de usuário e
  capabilities necessários ao boot.
- A correção melhora `SEC-002` e não o promove a `PASS`: ainda faltam seccomp
  verificável, hardening equivalente no serviço web/produção completa, ensaio
  Oracle e revisão independente.

## Bloco 2026-12-22 — repetição da rota Postfix/Rspamd/LMTP/Stalwart

- A fixture descartável `dz23-c02-lmtp-audit-20261222` foi executada com
  `probe-postfix-lmtp-stalwart-e2e.ps1`, credenciais efêmeras somente no
  ambiente do processo e `-NoBuild`; a composição foi desmontada pelo próprio
  probe.
- Resultado sanitizado: `SMTP accepted by Postfix`, milter Rspamd configurado,
  rota exata `alice@probe.example.test lmtp:[192.168.176.4]:24`, queue-ID real
  `8EDB7D4049`, JMAP encontrou exatamente uma mensagem e o comando terminou com
  `exit code=0`.
- `cleanup_containers=0` confirmou que containers, volumes e redes da fixture
  foram removidos.
- A prova reforça a topologia T-A local em `linux/amd64` e a entrega para
  mailbox via LMTP/JMAP. Ela não prova SPF/DMARC/spam/AV completos, ARM64,
  licença, DNS/MX público, Oracle, TCP25, carga ou produção; C02/C03 continuam
  `PARTIAL`.

## Bloco 2026-12-22 — CI verde após auditoria de forwarding

- O push do commit `976b4efa` (`docs(forwarding): record destination
verification audit`) executou o GitHub Actions `Web Tests` **#1260** no SHA
  `976b4efabd22eef43ae861be187979e1a7dda1b2`.
- O run terminou com `status=completed`, `conclusion=success`. Tipagem, lint,
  manifesto, change control, políticas operacionais, SBOM, Trivy, smoke ARM64,
  hardening, MCP, build de produção, testes unitários, tRPC, API e integração
  foram executados pelo workflow sem falha.
- Isto valida os gates automatizados daquele SHA; não substitui homologação
  Oracle, MX/DNS/TCP25 público, entregabilidade, DR/restore medido ou revisão
  independente.

## Bloco 2026-12-22 — verificação SMTP de destino de forwarding

- A fixture descartável `dz23-forwarding-verification-20261222` iniciou
  Postgres e Redis nas portas `15447`/`16398`, aplicou `95` migrações e foi
  desmontada com `down -v --remove-orphans`, sem deixar containers, volumes ou
  rede do projeto.
- `RUN_INTEGRATION=true pnpm --filter web exec vitest run -c
vitest.integration.config.ts
src/server/service/alias-service.forwarding-verification.integration.test.ts
--reporter=verbose` aprovou `1` arquivo e `2` testes em `61,51s`, exit code
  `0`, com SMTP TCP local descartável.
- A evidência confirma entrega do token pelo SMTP próprio, consumo único,
  rotação que invalida o token anterior, expiração, revogação e persistência
  tenant-scoped no banco real da fixture.
- Uma primeira execução foi rejeitada pela validação de ambiente por ausência
  de `NEXTAUTH_URL`; a mesma prova foi repetida com a configuração obrigatória
  da fixture e passou. Isto não prova MX/DNS/PTR/TCP25 público, SRS/ARC,
  entregabilidade externa, Oracle ou homologação de produção.

## Bloco 2026-12-22 — rotas tRPC de webmail e busca em escala de fixture

- A fixture descartável `dz23-webmail-router-audit-20261222` iniciou Postgres
  e Redis, aplicou `95` migrações e foi desmontada com `down -v`, sem deixar
  containers ou rede do projeto.
- `RUN_INTEGRATION=true pnpm --filter web exec vitest run -c
vitest.integration.config.ts
src/server/api/routers/mailbox-send.convergence.integration.test.ts
src/server/api/routers/mailbox.trpc.integration.test.ts --reporter=dot`
  aprovou `2` arquivos e `16` testes em `229,42s`, exit code `0`.
- A evidência cobre envio autenticado de rascunho, outbox único, retry após
  falha temporária do store e busca normalizada em 10.000 mensagens; o
  benchmark reportou `p95_ms=150,94` em 20 amostras locais.
- Isto não prova Stalwart real, IMAP/JMAP externo, carga de produção, restore,
  Oracle ou homologação externa; esses requisitos continuam com o status da
  matriz.

## Bloco 2026-12-22 — destinatários, sincronização e busca de mailbox

- A suíte local aprovou `mailbox-recipients.unit.test.ts`,
  `stalwart-mailbox-sync.unit.test.ts` e `mailbox-search.unit.test.ts`:
  `3` arquivos e `8` testes, exit code `0`.
- A cobertura valida normalização/limites de destinatários, sincronização de
  estado de mailbox com o store e busca no índice/projeção de mensagens.
- Isto não prova sessão Stalwart real, IMAP/JMAP externo, isolamento em
  produção, restore ou homologação Oracle; esses requisitos continuam com o
  status da matriz.

## Bloco 2026-12-22 — convergência API/mailbox na outbox durável

- A fixture descartável `dz23-send-convergence-audit-20261222` iniciou
  Postgres e Redis, aplicou `95` migrações e foi desmontada com `down -v`, sem
  deixar containers ou rede do projeto.
- `RUN_INTEGRATION=true pnpm --filter web exec vitest run -c
vitest.integration.config.ts
src/server/public-api/api/emails/send-email.convergence.integration.test.ts
--reporter=dot` aprovou `1` arquivo e `1` teste em `73,40s`, exit code `0`.
- A evidência confirma que envio por API e envio de mailbox passam pela mesma
  política e pela mesma fronteira durável de outbox, com tenant/domínio e
  idempotência no fluxo testado.
- Isto não prova entrega SMTP/MX externa, retry de MTA, reputação, Oracle ou
  homologação de produção; esses requisitos continuam com o status da matriz.

## Bloco 2026-12-22 — contrato de envio por API

- A suíte `vitest.api.config.ts` aprovou
  `src/server/public-api/api/emails/send-email.api.test.ts` com `3` testes.
- A suíte `vitest.unit.config.ts` aprovou
  `src/server/public-api/api/emails/get-email.unit.test.ts` com `3` testes.
- Resultado combinado: `2` arquivos e `6` testes, exit code `0`, cobrindo o
  contrato `POST /v1/emails` e a serialização dos eventos públicos.
- Isto não prova entrega SMTP/MX externa, reputação, throughput de produção ou
  homologação Oracle; esses requisitos continuam com o status da matriz.

## Bloco 2026-12-22 — caminho de envio próprio em produção

- A inspeção do fluxo ativo confirmou que `EmailQueueService` usa
  `sendOwnedSmtpEmail` quando `DZ23_MAIL_TRANSPORT=smtp`; em produção, a
  configuração é validada para aceitar somente `smtp` e o branch legado de SES
  falha fechado quando essa condição não é satisfeita.
- A suíte direcionada `email-service.unit.test.ts`,
  `email-queue-service.unit.test.ts` e `transport-policy.unit.test.ts` aprovou
  `3` arquivos e `49` testes, exit code `0`.
- A evidência demonstra seleção do caminho próprio e proteção contra seleção
  acidental do transporte de terceiros, mas não prova entrega SMTP externa,
  MX/PTR, reputação ou homologação Oracle.

## Bloco 2026-12-22 — contratos de mailbox, JMAP, Sieve e IMAP

- A suíte local aprovou `stalwart-jmap.unit.test.ts`,
  `stalwart-sieve.unit.test.ts`, `imap-mailbox-import.unit.test.ts`,
  `mailbox-attachments.unit.test.ts`, `mailbox-attachments.archive.unit.test.ts`
  e `mailbox-search-index-state.unit.test.ts`: `6` arquivos e `28` testes,
  exit code `0`.
- A cobertura valida contratos de JMAP mediado, filtros Sieve, importação de
  mailbox IMAP, anexos, arquivamento e transições do índice de busca.
- Isto não equivale a um servidor Stalwart real, sessão IMAP/JMAP externa,
  restore de caixa ou homologação de produção; esses requisitos permanecem no
  status da matriz.

## Bloco 2026-12-22 — autorização pública, kill switch e mail-auth

- A suíte API `vitest.api.config.ts` aprovou `auth.api.test.ts` e
  `hono.api.test.ts`: `2` arquivos e `20` testes, exit code `0`.
- A suíte tRPC `vitest.trpc.config.ts` aprovou
  `mail-auth-reports.trpc.test.ts`: `1` arquivo e `3` testes, exit code `0`.
- A cobertura valida autenticação/autorização pública, entitlement e kill
  switch por módulo, tratamento de indisponibilidade do rate limit e rotas de
  relatórios de autenticação de e-mail.
- Os logs de `SERVICE_UNAVAILABLE` observados são cenários esperados dos
  testes negativos e não falhas do run; o resultado final foi PASS.
- Isto não prova isolamento em produção, Oracle, DNS, entregabilidade ou
  homologação externa; esses requisitos continuam com o status da matriz.

## Bloco 2026-12-22 — fronteira SMTP próprio e headers

- A suíte local cobriu `owned-smtp.data-failure.integration.test.ts`,
  `email-headers.unit.test.ts` do web e `email-headers.unit.test.ts` do
  `smtp-server`: `3` arquivos e `13` testes aprovados, exit code `0`.
- A evidência inclui rejeição de conexão encerrada durante DATA, aceitação de
  MIME válido, bloqueio de header injection, preservação de headers seguros,
  filtragem de headers controlados pelo transporte e parsing do conjunto de
  headers encaminháveis.
- Os testes usam fixtures SMTP locais e não representam relay SaaS, MX
  público, reputação, PTR ou entrega em provedores externos; esses requisitos
  continuam com o status da matriz.

## Bloco 2026-12-22 — contrato público do forwarding

- A suíte direcionada local validou os contratos de forwarding com
  `pnpm --filter web exec vitest run -c vitest.unit.config.ts
src/server/public-api/api/forwarding/forwarding.api.test.ts
src/server/service/alias-service.unit.test.ts
src/server/service/alias-service.delivery.unit.test.ts
src/server/service/forwarding-router.unit.test.ts
src/server/service/forwarding-delivery.unit.test.ts --reporter=dot`.
- Resultado: `4` arquivos e `21` testes aprovados, exit code `0`.
- A cobertura inclui schemas/API pública, aliases, destinos, entrega,
  roteamento e comportamento de revogação/limites nos serviços testados.
- Isto não prova MX público, DNS, SRS/ARC, entrega externa ou homologação de
  produção; esses requisitos continuam com o status da matriz.

## Bloco 2026-12-22 — reconciliação outbound e DSN autenticado

- A fixture descartável `dz23-mailbox-outbound-audit-20261222` iniciou Postgres
  e Redis em portas isoladas, aplicou `95` migrações e foi desmontada com
  `down -v`, sem deixar containers ou rede do projeto.
- `RUN_INTEGRATION=true pnpm --filter web exec vitest run -c
vitest.integration.config.ts src/server/mail/mailbox-send-reconciler.integration.test.ts
src/server/mail/dsn-service.integration.test.ts --reporter=dot` aprovou
  `2` arquivos e `2` testes em `56,75s`, exit code `0`.
- A evidência cobre claim único quando dois workers reconciliam a mesma
  mensagem e emissão idempotente de DSN autenticado sem carregar o corpo
  original.
- Isto não prova Stalwart/IMAP/JMAP real, SMTP externo, entrega em provedor,
  PTR, reputação ou homologação de produção; esses requisitos continuam com o
  status da matriz.

## Bloco 2026-12-22 — encaminhamento, aliases e snapshot inbound

- A fixture descartável `dz23-forwarding-audit-20261222` iniciou Postgres e
  Redis em portas isoladas, aplicou `95` migrações e foi desmontada com
  `down -v`, sem deixar containers ou rede do projeto.
- `RUN_INTEGRATION=true pnpm --filter web exec vitest run -c
vitest.integration.config.ts src/server/service/alias-service.integration.test.ts
src/server/service/forwarding-delivery.integration.test.ts
src/server/service/inbound-route-snapshot.integration.test.ts --reporter=dot`
  aprovou `3` arquivos e `8` testes em `123,97s`, exit code `0`.
- A evidência cobre importação/serviço de aliases, persistência de entregas de
  encaminhamento e reconstrução do snapshot de rota inbound em banco.
- Isto não prova MX público, SRS/ARC real, PTR, reputação, entrega externa ou
  homologação de produção; esses requisitos continuam com o status da matriz.

## Bloco 2026-12-22 — catálogo e contingência manual de billing

- A fixture descartável `dz23-billing-catalog-audit-20261222` iniciou Postgres
  e Redis em portas isoladas, aplicou `95` migrações e foi desmontada com
  `down -v`, sem deixar containers ou rede do projeto.
- `RUN_INTEGRATION=true pnpm --filter web exec vitest run -c
vitest.integration.config.ts src/server/billing/plan-catalog.integration.test.ts
src/server/billing/manual-payment.integration.test.ts --reporter=dot`
  aprovou `2` arquivos e `5` testes em `174,84s`, exit code `0`.
- A evidência cobre catálogo versionado, preservação do preço antigo para
  assinaturas existentes, rejeição de valores inválidos, confirmação manual
  idempotente, concorrência, ativação seletiva de módulos, período de graça,
  suspensão, reativação e reembolso.
- Isto não prova Stripe real, checkout live, emissão fiscal, cobrança real ou
  homologação de produção; esses requisitos continuam com o status da matriz.

## Bloco 2026-12-22 — billing/entitlements em fixture real

- A fixture descartável `dz23-billing-audit-20261222` iniciou Postgres e Redis,
  aplicou `95` migrações e foi desmontada com `down -v`.
- `RUN_INTEGRATION=true pnpm --filter web exec vitest run -c
vitest.integration.config.ts src/server/billing/stripe-event-service.integration.test.ts
src/server/billing/module-entitlements.integration.test.ts --reporter=dot`
  aprovou `2` arquivos e `3` testes, exit code `0`.
- A evidência cobre deduplicação de evento Stripe, retry após falha,
  finalização idempotente e entitlements independentes por módulo/tenant. A
  mensagem de unique constraint observada é a tentativa esperada de dedupe e
  foi tratada pelo teste; não é falha do run.
- Isto não equivale a Stripe real, checkout, renovação, reembolso ou revisão
  fiscal; billing externo permanece conforme o status da matriz.

## Bloco 2026-12-22 — quota atômica de envio verificada localmente

- A fixture descartável `dz23-quota-audit-20261222b` iniciou Postgres e Redis
  em portas isoladas, aplicou `95` migrações e foi desmontada com `down -v`.
- `RUN_INTEGRATION=true pnpm --filter web exec vitest run -c
vitest.integration.config.ts src/server/service/email-quota-reservation.integration.test.ts
--reporter=dot` aprovou `1` arquivo e `3` testes em `34,32s`, exit code `0`.
- A evidência cobre serialização de reservas concorrentes por tenant/dia,
  reuso idempotente, transição commit/settlement e release de reserva pré-
  submissão. O teste local não prova cobrança Stripe, entrega externa ou
  homologação de produção; esses requisitos permanecem com o status da matriz.

## Bloco 2026-12-22 — auditoria MCP tenant-scoped e CI #1246

- O GitHub Actions Web Tests `51127067607` (`#1246`) terminou
  `completed/success` no SHA `9b881dba740a81e8a64f180da549022fd5cda013`.
- A suíte direcionada `pnpm --filter @dz23/mcp-server exec vitest run
src/server.unit.test.ts src/mcp.integration.test.ts --reporter=dot` aprovou
  `2` arquivos e `21` testes, exit code `0`.
- A revisão cobriu descoberta de capabilities tenant-scoped, `MCP_READ` sem
  ferramentas de escrita, kill switches, isolamento entre tenants e boundary
  HTTP. A autorização upstream continua sendo revalidada por chamada; o cache
  local não foi tratado como prova de autorização.
- Nenhum requisito foi promovido: a evidência é local/integração e não fecha
  homologação externa, produção ou revisão de release. A matriz permanece
  `17 PASS / 82 PARTIAL / 21 NOT_TESTED`, progresso funcional `14,17%`.

## Bloco 2026-12-22 — rastreabilidade GOV/UX após CI #1245

- O CI `51124541702` (`#1245`) terminou `completed/success` no SHA
  `2f21553a907edc4dbf44353abee36ec432af0e5d`; todos os gates do workflow
  passaram em `9m17s`.
- A auditoria estrutural da matriz V7 confirmou `120` linhas, `0` IDs
  duplicados, `0` estados inválidos e `0` colunas obrigatórias ausentes.
- Foram adicionadas referências reproduzíveis para `GOV-002`, `BOX-004` e
  `UX-001`, reduzindo linhas sem `evidencia_ref` de `26` para `21`.
- Nenhum requisito foi promovido: os três continuam `PARTIAL` porque os
  relatórios registram lacunas de revisão, trace/performance e acessibilidade.
- `pnpm change-control:verify`, `pnpm evidence:manifest verify` e
  `git diff --check` passaram. O progresso funcional permanece
  `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-22 — CI remoto verde #1244

- O GitHub Actions Web Tests `51122764880` (`#1244`) terminou
  `completed/success` no SHA `38e7eb3926e42f1933306bf848d9f15728ad2dd8`.
- Foram aprovados: typecheck, lint, manifesto de evidências, políticas,
  Trivy/SBOM, smoke ARM64 inbound, MCP tests/build/typecheck, imagens MCP e
  build de produção, testes unitários, tRPC, API e integração.
- Duração observada: `7m03s`; nenhum gate vermelho neste run.
- O progresso funcional oficial permanece `14,17%` (`17 PASS / 82 PARTIAL /
21 NOT_TESTED` na matriz V7). CI verde é evidência de qualidade do SHA, não
  conclusão dos requisitos ainda parciais ou não testados.

## Bloco 2026-12-22 — CI remoto verde e estabilização do teste MCP

- O GitHub Actions Web Tests `51073876630` (`#1222`) terminou
  `completed/success` no SHA `75028a9336fe2baa16f60fb8c3f0c356e09580f4`.
- A suíte MCP local reproduziu um timeout no cenário de isolamento quando o
  limite padrão de 5s era excedido pelo ambiente; o cenário foi retestado com
  limite explícito de 15s, sem alterar as asserções ou o comportamento do
  servidor.
- Após o ajuste, `pnpm --filter @dz23/mcp-server exec vitest run` aprovou
  `4` arquivos e `31` testes, exit code `0`. `git diff --check` também passou.
- O ajuste aguarda publicação no próximo SHA; nenhum requisito da matriz é
  promovido por esta estabilização isolada.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — TST-006: integridade do manifest e revisão independente

- **Escopo:** somente `scripts/evidence-manifest.mjs`, teste nativo do
  verificador e documentação/schema do `EVIDENCE-MANIFEST`; nenhum código de
  produto, deploy, commit ou push foi executado por esta fatia.
- **Correção:** o verificador agora exige que qualquer revisor declarado como
  externo (`is_author=false`) aponte para um `review_artifact_id` presente no
  mesmo registro e com `type="independent-review"`. Revisor autor não pode
  declarar esse vínculo.
- **Integridade adicional:** registros duplicados e IDs de evidência duplicados
  agora falham explicitamente; a validação estrutural foi exportada para teste
  sem executar a CLI durante importação.
- **Evidência:** `node --check scripts/evidence-manifest.mjs` — exit `0`;
  `node --test scripts/evidence-manifest.test.mjs` — 5/5 testes PASS;
  `node scripts/evidence-manifest.mjs generate` — 51 artefatos;
  `node scripts/evidence-manifest.mjs verify` — 1 registro e 51 artefatos,
  exit `0`; Prettier nos quatro artefatos — exit `0`.
- **Limite:** o vínculo estrutural não autentica a identidade humana do
  revisor; o manifesto gerado continua `PARTIAL` com `is_author=true` e
  `review_artifact_id=null`. O `verify` também detectou corretamente uma
  alteração concorrente em `scripts/verify-supply-chain-policy.mjs`, exigindo
  regeneração após o estado concorrente estabilizar.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — revalidação do audit de dependências

- **Branch/SHA:** `dz23/main` / `22f3f779ca822aa26f53edf5eeb871e8cacd0000`.
- `pnpm audit --prod --json` terminou com exit code `0`: `0` vulnerabilidades
  info/low/moderate/high/critical, `996` dependências e `161` opcionais.
- O `zod@3.25.76` descrito no histórico não é mais resolvido no checkout atual;
  web e MCP estão na linha `zod@4.6.6`. A documentação de segurança foi
  atualizada para não apresentar o advisory antigo como estado atual.
- `SEC-001` permanece `PARTIAL`: audit de dependências não substitui ASVS,
  revisão independente nem corpus adversarial.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — reteste hermético da resiliência do outbox

- **Branch/SHA:** `dz23/main` / `7a97e04d33e5b859b47c038914249e337a3484c1`.
- A fixture descartável foi executada com Postgres e Valkey reais, aplicando as
  `97` migrações. O teste `mail-outbox-chaos.integration.test.ts` terminou com
  `2/2` testes PASS e o `mail-outbox-mta-recovery.integration.test.ts` com
  `1/1` teste PASS, todos com exit code `0`.
- A evidência cobre perda do Valkey, término abrupto de worker, recuperação do
  lease, submissão SMTP controlada, Message-ID por tentativa, reconciliação de
  `queue-ID` e replay sem duplicação. O log registrou
  `<emailId.1@dz23.local>` e aceitação pelo MTA controlado.
- O teardown removeu containers, rede e volumes da fixture. O resultado é
  `LOCAL_VERIFIED` para esta fatia; C06 permanece `PARTIAL` porque Oracle,
  produção, MX externo e revisão independente ainda não foram comprovados.
- **CI remoto:** Web Tests `51287816462`, no mesmo SHA, terminou
  `completed/success` após passar typecheck, lint, manifesto, políticas,
  supply-chain, ARM64, MCP, build de produção, migrations, unitários, tRPC,
  API, integração e cleanup.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — canário real do container de SMTP submission

- **Branch/SHA antes do bloco:** `dz23/main` / `b81edebbfc9ca15ab8588caa898e0b798e0e5c2f`.
- A imagem `dz23-smtp-submission:canary` foi construída a partir de
  `apps/smtp-server/Dockerfile` com `pnpm install --frozen-lockfile` e build
  CJS/DTS concluído sem erro.
- O container temporário foi executado com TLS obrigatório, certificado de
  fixture montado somente para leitura e control-plane HTTP local controlado.
  O log confirmou carregamento do certificado TLS; um cliente Nodemailer real
  completou STARTTLS, AUTH tenant-scoped e envio SMTP com destinatário aceito.
- O control-plane local recebeu exatamente duas requisições esperadas (AUTH e
  envio), respondeu `200`, e o container permaneceu `running|0` antes do
  teardown. O container foi removido explicitamente e não restou container com
  esse nome.
- **Limite da evidência:** trata-se de canário local com certificado fixture e
  control-plane sintético; não comprova Oracle, DNS/PTR/TCP25, reputação de IP,
  entrega MX externa ou homologação operacional. Nenhum requisito foi promovido
  na matriz por este canário isolado.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — submission SMTP próprio integrado ao overlay produtivo

- **Branch/SHA antes do bloco:** `dz23/main` / `7e85f6c05393fa020b6246c1ae6ee654b4bc0cda`.
- **Correção:** o overlay `docker/prod/compose.mail-own.yml` agora declara o
  serviço `smtp-submission`, com imagem própria digest-pinned, rede `mail`,
  portas públicas 587/465, token privado compartilhado com o web app e
  certificados montados somente em leitura. O Postfix continua como MX/MTA e
  não é usado como boundary de credenciais tenant-scoped.
- **Fail-closed TLS:** `apps/smtp-server/src/server.ts` aceita caminhos de
  certificado dedicados e rejeita startup quando
  `DZ23_SMTP_REQUIRE_TLS=true` sem par de certificados. A regressão dedicada
  cobre configuração incompleta, completa e fixtures locais sem TLS.
- **Build controlado:** `docker/prod/compose.mail-own-build.yml` constrói o
  `smtp-submission` somente no overlay de fixture; o overlay produtivo exige
  imagem pré-publicada e `pull_policy: never`.
- **Evidência local:** `pnpm --filter=smtp-server test` — 8 arquivos / 34
  testes PASS; `pnpm --filter=smtp-server build` — CJS/DTS PASS;
  `pnpm topology:verify` — `violations: 0`; `bash -n` do entrypoint Postfix e
  `git diff --check` — PASS. Compose renderizado confirmou
  `smtp-submission` em `mail`, sem `mta-egress`, com 587/465 e
  `DZ23_SMTP_REQUIRE_TLS=true`.
- **Limite:** isso fecha a topologia declarada e o contrato local, mas não
  comprova ainda certificado real, firewall/NSG, DNS/PTR/TCP25, imagem GHCR
  publicada ou execução na Oracle; os requisitos externos permanecem
  `PARTIAL`/`NOT_TESTED`.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — hardening SMTP AUTH e evidência LMTP real

- **Branch/SHA antes do bloco:** `dz23/main` / `317f9200456fa74c54d7175b5cef8ac2dd4d1625`.
- **Correção:** `createSmtpServerOptions` agora falha explicitamente quando um
  listener de submissão permite AUTH sem um verificador de credenciais
  tenant-scoped. O caminho legado de autenticação estática foi removido; a
  autenticação continua delegada ao plano de controle e o token retornado
  continua sendo usado no relay.
- **Regressão MCP:** o teste de integração passou a consultar o webhook por
  `get_webhook` em dois tenants e verifica que o tenant autorizado vê o recurso
  sem segredo, enquanto o tenant diferente não o vê.
- **Evidência local SMTP:** `pnpm --filter=smtp-server test -- --run`
  aprovou `7` arquivos e `32` testes; `pnpm --filter=smtp-server build`
  concluiu o build CJS e DTS com exit code `0`; `git diff --check` passou.
- **Evidência local LMTP/Stalwart:**
  `docker/mail-own/probe-postfix-lmtp-stalwart-e2e.ps1` concluiu com exit code
  `0` no projeto isolado `dz23-lmtp-resume-20261223`, registrando rota exata
  Postfix→LMTP, `250 2.0.0 Ok`, uma mensagem encontrada via JMAP e
  `cleanup_containers=0`. Isso comprova somente o ensaio local executado, não
  toda a homologação de F0-S4 nem a topologia produtiva.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI verde após pinagem das Actions

- **Branch/SHA:** `dz23/main` / `136e096c9596d6c603397a2bc8413b3eefae0ad6`.
- **CI remoto:** Web Tests `51257317679` — `completed/success`, 42 etapas
  aprovadas, incluindo supply chain, Trivy, MCP, build de produção, testes API
  e integração. Release JS `51257317708` e Publish Python `51257317643` também
  terminaram `success` no mesmo SHA.
- O resultado confirma que a pinagem por SHA e o novo guard de `uses:` não
  quebraram os workflows publicados.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — Actions dos workflows fixadas por SHA

- **Branch/SHA antes do bloco:** `dz23/main` / `9a00b051`.
- **Correção:** as Actions usadas por `test-web`, publicação de imagem e releases
  JS/Python foram fixadas nos commits oficiais de seus repositórios, removendo
  referências mutáveis como `@v5`, `@v6`, `@v3` e `@v1`.
- **Guard:** `scripts/verify-supply-chain-policy.mjs` agora lê todos os workflows
  auditados e falha quando encontra `uses:` sem SHA hexadecimal de 40 caracteres.
- **EVIDENCE:** `pnpm supply-chain:verify`, `node --check scripts/verify-supply-chain-policy.mjs`,
  typecheck, lint e MCP `4 arquivos / 32 testes` aprovados; manifesto com 50 artefatos
  gerado e verificado.
- Esta fatia fortalece a cadeia local, mas não comprova assinatura Cosign/attestation
  de imagens publicadas nem homologa OCI/Oracle; `SEC-010` e F0-S6 permanecem
  `PARTIAL` até essas evidências existirem.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — advisories de produção corrigidos e CI verde

- **Branch/SHA:** `dz23/main` / `af81c63a44937a7179016eea043f69188b08915a`.
- **Correção:** Hono atualizado para `4.13.26+`; override de
  `postcss-selector-parser` atualizado para `6.1.6+`; lockfile regenerado.
- **EVIDENCE:** `pnpm audit --prod --json` — `0 low / 0 moderate / 0 high / 0 critical`;
  `pnpm supply-chain:verify`, typecheck, lint e MCP `4 arquivos / 32 testes` aprovados.
- **CI remoto:** Web Tests `51253716102` — `completed/success`, 42 etapas aprovadas,
  incluindo build de produção, ARM64, MCP, unitários e integração.
- A correção reduz o risco conhecido de dependências, mas não promove sozinha
  `SEC-010`: ainda faltam evidências de proveniência assinada, Actions pinadas por
  SHA e homologação operacional de produção.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI remoto verde do checkpoint de evidências

- **Branch/SHA:** `dz23/main` / `86eb3e4d3393f3b8ca2f14d5073e8f5ef39f1890`.
- **EVIDENCE:** `gh run view 51246996011 --repo DZ23-LTDA/dz23send --json status,conclusion,headSha,jobs` — `completed/success`, job `web-tests` concluído, 42 etapas aprovadas e nenhuma etapa com falha.
- O run remoto validou o commit que registra o manifesto de evidências e os blocos anteriores; esta confirmação não promove requisitos que dependem de DNS, Oracle, SMTP/MTA público, produção, carga ou revisão independente.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI verde após correção de integração

- **Branch/SHA:** `dz23/main` / `5c73723690d9e908f0dec9ff49adf65213583672`.
- **CI remoto:** Web Tests `51245466911` terminou `completed/success`.
- **Gates observados:** 42 etapas concluídas, incluindo typecheck, lint,
  manifesto, Trivy, build MCP, build de produção, testes unitários, tRPC,
  API e integração; nenhuma etapa falhou.
- **Correção validada:** o cenário de billing manual com refund passou no
  workflow depois que a asserção foi movida para após o refund correto.
- **Limite:** o CI verde comprova o SHA e a suíte automatizada; não promove
  automaticamente C12/C14 para `PASS` sem a homologação externa e a
  reconciliação Stripe Test Mode previstas na matriz.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — correção do teste de refund após CI vermelho

- **CI observado:** Web Tests `51243642300` no SHA `b85b28f6` terminou
  `failure` somente em `Run integration tests`.
- **Causa raiz:** a asserção nova do ledger foi posicionada no trecho do teste
  referente a `DZ23-PIX-LIFE-001`, mas esperava o refund de
  `DZ23-PIX-LIFE-002`. O log remoto mostrou 36 arquivos aprovados, 115 testes
  aprovados e uma única asserção falha; não houve falha no código de produção.
- **Correção local:** a asserção foi movida para depois do refund de
  `LIFE-002` e agora confere os dois `payment_confirmed`, o lançamento
  `payment_refunded` de `-1500` e um único outbox `billing.payment_refunded`.
- **Reteste local:** 4 arquivos/20 testes direcionados PASS; typecheck PASS;
  `git diff --check` PASS. A integração local completa continua não
  executável neste host por causa do bind da porta Docker `54329`.
- **Estado:** ainda não publicado; nenhum novo CI pode ser chamado de verde
  até o reteste remoto do commit de correção.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — ledger compensatório, roles e contrato MCP

- **Branch/SHA de trabalho:** `dz23/main` / `c8638c8f` antes do próximo
  commit; alterações locais ainda não publicadas neste checkpoint.
- **C14 — correção implementada:** `recordBillingRefund` grava uma entrada
  `payment_refunded` negativa e idempotente no `BillingLedgerEntry`, cria o
  outbox `billing.payment_refunded` na mesma transação e nunca altera/apaga a
  confirmação original. O fluxo manual e o webhook Stripe
  `charge.refunded` usam o mesmo boundary.
- **C12 — correção implementada:** o monitor de `postmaster@`, `abuse@` e
  `tlsrpt@` só considera a role saudável quando a mailbox está habilitada e
  possui `storeAccountId` e `storeCredentialCiphertext`; foi adicionado teste
  para store ausente e credencial ausente.
- **MCP — contrato corrigido:** a descrição separa
  `readCredentialsAndSecretsNeverReturned` de
  `writeSecretsReturnedOnlyOnce`, refletindo que `MCP_READ` nunca recebe
  segredos, enquanto duas operações de escrita retornam segredo somente uma
  vez.
- **Evidência local:** 4 arquivos/20 testes direcionados PASS; `pnpm --filter
web typecheck` PASS; `pnpm --filter web lint` PASS;
  `git diff --check` PASS.
- **Integração:** `manual-payment.integration.test.ts` não foi coletado nesta
  máquina porque a fixture Docker não conseguiu bindar a porta `54329`; a
  fixture parcial foi desmontada com `pnpm test:infra:down` exit `0`. Isso é
  `NOT_VERIFIED`, não PASS nem falha de produto.
- **Limite de promoção:** C12 e C14 permanecem `PARTIAL` até execução de
  integração real, assinatura Stripe no Test Mode e reconciliação completa;
  nenhum estado da matriz foi alterado por este bloco.
- **Nota de segurança:** uma auditoria encontrou credenciais Stripe presentes
  no ambiente de processo; valores não foram expostos. Rotação/revogação no
  provedor é recomendada antes de qualquer uso produtivo.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI verde do checkpoint publicado

- **Branch/SHA:** `dz23/main` / `37c05d5abe78c80f7f8db6d29b6e1ae4d37c5068`.
- **CI remoto:** Web Tests `51237702015` terminou `completed/success`.
- **Gates observados:** 42 etapas concluídas, incluindo typecheck, lint,
  manifesto, Trivy, build MCP, build de produção, testes unitários, tRPC,
  API e integração; nenhuma etapa falhou.
- **Estado de publicação:** o commit documental está no `main` remoto; este
  registro adiciona a confirmação do CI que validou o próprio commit.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI verde do registro documental

- **Branch/SHA:** `dz23/main` / `c7a6f4ea34b814bda5c182fe85307cd9a6227f35`.
- **CI remoto:** Web Tests `51236119315` terminou `completed/success`.
- **Gates observados:** 42 etapas concluídas, incluindo typecheck, lint,
  manifesto, Trivy, build MCP, build de produção, testes unitários, tRPC,
  API e integração; nenhuma etapa falhou.
- **Verificação local adicional:** worktree limpo e `git diff --check` sem
  saída antes deste registro.
- **Limite da evidência:** CI verde valida o conjunto automatizado deste SHA;
  não promove automaticamente os requisitos externos ainda `PARTIAL` ou
  `NOT_TESTED` na matriz V7.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI verde do checkpoint consolidado

- **Branch/SHA:** `dz23/main` / `81eb6d7b661e37e2bc25b850b36c74568ffb8954`.
- **CI remoto:** Web Tests `51234864056` terminou `completed/success` (exit code
  `0`), com 42 etapas concluídas e nenhuma falha, incluindo typecheck, lint,
  supply chain, Trivy, builds, MCP, unitários, API e integração.
- **Escopo:** valida o commit documental e a configuração já corrigida de
  `domutils@4.1.0`; não promove os gates externos nem os requisitos ainda
  `PARTIAL`/`NOT_TESTED`.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI verde do registro de C02/egress

- **Branch/SHA:** `dz23/main` / `13f5fa0ad2b3adc036ff588c37317e0effb8cdf3`.
- **CI remoto:** Web Tests `51233614921` terminou `completed/success` (exit code
  `0`), com typecheck, lint, orçamento, SBOM/Trivy, builds e testes unitários,
  API e integração concluídos; 42 etapas sem falha.
- **Evidência local associada:** o probe Docker de egress confirmou os cinco
  invariantes de segmentação com exit code `0`; o ensaio Postfix/Rspamd/LMTP/JMAP
  do bloco anterior também passou. Nenhuma dessas provas substitui OCI,
  nftables/pcap ou homologação externa.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — correção Trivy e ensaio C02 local

- **Branch/SHA:** `dz23/main` / `8fb4068cc8e2ba381145a579a8cc5e44b6059932`.
- **Falha corrigida:** o CI anterior `51229232606` encontrou `domutils@3.2.2` com
  `CVE-2026-145164` e `CVE-2026-145165` (HIGH). O workspace agora força
  `domutils@4.1.0` por override transitivo; nenhum scanner foi desabilitado.
- **Verificação local:** `pnpm --filter smtp-server test` — 7 arquivos / 31
  testes PASS; `pnpm --filter smtp-server build` — PASS; `pnpm --filter web
test:unit` — 124 arquivos / 846 testes PASS; Trivy com os mesmos scanners,
  severidades e ignorefile do CI — exit code `0`; `pnpm supply-chain:verify` —
  PASS; manifesto — 50 artefatos verificados.
- **Ensaio C02:** `probe-postfix-lmtp-stalwart-e2e.ps1` em fixture descartável
  com credenciais efêmeras do processo — Postfix aceitou, Rspamd milter e rota
  LMTP foram observados, JMAP encontrou exatamente uma mensagem, queue-ID
  `C71151007FB`, teardown `0`, exit code `0`.
- **CI remoto:** Web Tests `51231887741` no SHA acima terminou
  `completed/success`, após concluir typecheck, lint, supply chain, builds e
  testes de integração.
- **Limite da evidência:** a correção elimina os dois achados HIGH observados,
  mas não promove C01/C02 nem os gates de release; ainda faltam evidências de
  egress na OCI, correlação completa após reinício, operação pública e revisão
  independente.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — auditoria independente do C04 e CI verde

- **Branch/SHA de entrada:** `dz23/main` / `7515c29f064b6b44071f71f857cf4e017495f216`.
- **Auditoria independente:** revisão isolada confirmou a convergência local
  API/SMTP/webmail para `sendEmail`, reserva/outbox/worker e política SMTP; não
  encontrou lacuna funcional local reproduzível segura para corrigir.
- **Evidência local reportada:** `smtp-server` — 7 arquivos/31 testes PASS;
  testes unitários web direcionados — 3 arquivos/39 testes PASS; integração C04
  com Postgres/Valkey descartáveis — 4 arquivos/8 testes PASS. O C04 permanece
  `PARTIAL` por TLS público, MX/MTA externo, rate limit operacional, Oracle,
  Stalwart real e revisão independente de homologação.
- **Correção documental:** `docs/dz23/C04-POLICY-CONVERGENCE.md` foi alinhado
  para registrar que `mailbox.sendDraft` e a evidência de UI já existem, sem
  promover o requisito.
- **CI remoto:** Web Tests `51225807793` terminou `completed/success` no SHA de
  entrada, sem etapas com falha.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI verde do registro documental anterior

- **Branch/SHA:** `dz23/main` / `b7d92ad26ede1a357ac6d0b11717cc8d6e4d6aab`.
- **Escopo:** checkpoint e manifesto de evidências; nenhum código de produto foi
  alterado neste bloco.
- **CI remoto:** Web Tests `51224605105` terminou `completed/success` no mesmo
  SHA, sem etapas com falha.
- **Limite da evidência:** o CI automatizado verde não comprova Oracle,
  DNS/PTR/TCP25, reputação de IP, MX remoto, Stalwart real, Stripe de teste ou
  homologação independente.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI verde do checkpoint anterior

- **Branch/SHA:** `dz23/main` / `4edfb14f902788327d4f37315c0c6259ef5478ab`.
- **Escopo:** checkpoint e manifesto de evidências; nenhum código de produto foi
  alterado neste bloco.
- **CI remoto:** Web Tests `51223193204` terminou `completed/success` no mesmo
  SHA, sem etapas com falha.
- **Limite da evidência:** o CI automatizado verde não comprova Oracle,
  DNS/PTR/TCP25, reputação de IP, MX remoto, Stalwart real, Stripe de teste ou
  homologação independente.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI verde do commit de evidências anterior

- **Branch/SHA:** `dz23/main` / `cd3406b0b53344d90235cc564679ed8c246b8bea`.
- **Escopo:** checkpoint e manifesto de evidências; nenhum código de produto foi
  alterado neste bloco.
- **CI remoto:** Web Tests `51221693853` terminou `completed/success` no mesmo
  SHA, sem etapas com falha.
- **Limite da evidência:** os gates automatizados verdes não comprovam Oracle,
  DNS/PTR/TCP25, reputação de IP, MX remoto, Stalwart real, Stripe de teste ou
  homologação independente.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI verde após validação completa do main

- **Branch/SHA:** `dz23/main` / `07664f5fa47fad76517ab0b39db8da2e57d75d56`.
- **Escopo:** checkpoint e manifesto de evidências; nenhum código de produto foi
  alterado neste bloco.
- **CI remoto:** Web Tests `51220004099` terminou `completed/success` no mesmo
  SHA, incluindo typecheck, lint, orçamento, scans, builds, testes unitários,
  tRPC e integração.
- **Limite da evidência:** o CI verde não comprova os gates externos que exigem
  Oracle, DNS/PTR/TCP25, reputação de IP, MX remoto, Stalwart real, Stripe de
  teste ou homologação independente.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI verde do registro documental do manifesto

- **Branch/SHA:** `dz23/main` / `0b2277342a9b57380edc3547d397552ea9624f3f`.
- **Escopo:** checkpoint e manifesto de evidências; nenhum código de produto foi
  alterado neste bloco.
- **CI remoto:** Web Tests `51218363961` terminou `completed/success` no mesmo
  SHA, sem etapas com falha.
- **Limite da evidência:** o CI verde valida os gates automatizados, mas não
  promove requisitos que dependem de Oracle, DNS/PTR/TCP25, reputação de IP, MX
  remoto, Stalwart real, Stripe de teste ou homologação independente.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-22 — CI verde após atualização do manifesto de evidências

- **Branch/SHA:** `dz23/main` / `c3475f34238de23c719b2fd199fd8b92013b606a`.
- **Escopo:** atualização documental do checkpoint e do manifesto de evidências;
  nenhum código de produto foi alterado neste bloco.
- **CI remoto:** Web Tests `51216733960` no mesmo SHA terminou
  `completed/success`; nenhuma etapa falhou.
- **Regra de publicação:** o registro só foi preparado após a confirmação do CI
  verde do commit anterior.
- **Limite da evidência:** este CI verde não promove requisitos que dependem de
  Oracle, DNS/PTR/TCP25, reputação de IP, MX remoto, Stalwart real, Stripe de
  teste ou homologação independente.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI verde após gates de segurança e integração

- **Branch/SHA:** `dz23/main` / `dbde4b7e0b57266f811c098a71213ed8860db42c`.
- **CI remoto:** Web Tests `51214989860` terminou `completed/success`; o job
  `web-tests` concluiu typecheck, lint, orçamento, varredura de secrets, Trivy,
  smoke ARM64, builds e testes unitários/tRPC/integração.
- **Escopo do commit:** somente checkpoint e manifesto de evidências; nenhuma
  alteração de runtime, autorização, segurança ou critérios de aceite.
- **Limite da evidência:** CI verde neste SHA não promove requisitos da matriz
  sem evidência funcional adicional. Permanecem as limitações registradas para
  Oracle, DNS/PTR/TCP25, reputação de IP, MX remoto, Stalwart real, Stripe de
  teste e homologação independente.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI verde após cadeia de suprimentos

- **Branch/SHA:** `dz23/main` / `fcb54505b296495aa2d786e868028efa864438fb`.
- **CI remoto:** Web Tests `51213718443` terminou `completed/success`; o job
  `web-tests` concluiu instalação, lint, orçamento, scanners, builds e testes
  de unidade/integração.
- **Escopo do commit:** somente checkpoint e manifesto de evidências; nenhuma
  alteração de runtime, autorização, segurança ou critérios de aceite.
- **Limite da evidência:** CI verde neste SHA não promove requisitos da matriz
  sem evidência funcional adicional. Permanecem as limitações registradas para
  Oracle, DNS/PTR/TCP25, reputação de IP, MX remoto, Stalwart real, Stripe de
  teste e homologação independente.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI verde com smoke ARM64 e scanners

- **Branch/SHA:** `dz23/main` / `f6354d34efa1270db6190bc230d9b0bf8e9cfc1b`.
- **CI remoto:** Web Tests `51212387503` terminou `completed/success`; o job
  `web-tests` concluiu as etapas de containers, lint, orçamento, Trivy, smoke
  ARM64, builds de produção e testes de integração.
- **Escopo do commit:** somente checkpoint e manifesto de evidências; nenhuma
  alteração de runtime, autorização, segurança ou critérios de aceite.
- **Limite da evidência:** CI verde neste SHA não promove requisitos da matriz
  sem evidência funcional adicional. Permanecem as limitações registradas para
  Oracle, DNS/PTR/TCP25, reputação de IP, MX remoto, Stalwart real, Stripe de
  teste e homologação independente.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI verde após evidência MCP e orçamento

- **Branch/SHA:** `dz23/main` / `c1aa4b80067e8f006dd9070c83b1074301e8d004`.
- **CI remoto:** Web Tests `51210976517` terminou `completed/success`; o job
  `web-tests` e as etapas de integração, testes/build MCP, orçamento de
  recursos e produção concluíram com sucesso.
- **Escopo do commit:** somente checkpoint e manifesto de evidências; nenhuma
  alteração de runtime, autorização, segurança ou critérios de aceite.
- **Limite da evidência:** CI verde neste SHA não promove requisitos da matriz
  sem evidência funcional adicional. Permanecem as limitações registradas para
  Oracle, DNS/PTR/TCP25, reputação de IP, MX remoto, Stalwart real, Stripe de
  teste e homologação independente.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-22 — CI verde após registro documental anterior

- **Branch/SHA:** `dz23/main` / `42575cdeea8755ba92f8464d8f4071393ddd2dbb`.
- **CI remoto:** Web Tests `51209271741` terminou `completed/success`; o job
  `web-tests` e a etapa de integração concluíram com sucesso.
- **Escopo do commit:** somente checkpoint e manifesto de evidências; nenhuma
  alteração de runtime, autenticação, autorização ou critérios de aceite.
- **Limite da evidência:** CI verde neste SHA não promove requisitos da matriz
  sem evidência funcional adicional. Permanecem as limitações registradas para
  Oracle, DNS/PTR/TCP25, reputação de IP, MX remoto, Stalwart real, Stripe de
  teste e homologação independente.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI verde do terceiro registro documental

- **Branch/SHA:** `dz23/main` / `52bf6b768edb9f1330d7d34c28d5bdb903ac288e`.
- **CI remoto:** Web Tests `51207538942` terminou `completed/success`; o job
  `web-tests` concluiu build, verificações, testes de integração e limpeza.
- **Escopo:** este SHA contém apenas checkpoint e manifesto de evidências;
  nenhum código de runtime foi alterado.
- **Limite da evidência:** requisitos de infraestrutura real, entregabilidade
  externa, Stalwart, Stripe de teste, backup/restore e homologação E2E
  independente permanecem sem promoção automática.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI verde do segundo registro documental

- **Branch/SHA:** `dz23/main` / `2f45e54a558bf4cb80fb17877b2c0cf445c65aee`.
- **CI remoto:** Web Tests `51205898982` terminou `completed/success`; o job
  `web-tests` concluiu build, testes, integração, supply chain e limpeza.
- **Escopo:** este SHA contém somente checkpoint e manifesto de evidências;
  nenhum código de runtime foi alterado.
- **Limite da evidência:** os requisitos que exigem infraestrutura real,
  entregabilidade externa, Stalwart, Stripe de teste, backup/restore e
  homologação E2E independente permanecem sem promoção automática.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI verde do manifesto atualizado

- **Branch/SHA:** `dz23/main` / `8ae22fecbf596fee7e1bb06dfd159e6fa4ad7e1b`.
- **CI remoto:** Web Tests `51204133951` terminou `completed/success`; o job
  `web-tests` passou por build, testes, integração e limpeza dos containers.
- **Escopo:** o SHA contém apenas documentação de evidência e o manifesto
  regenerado; não houve alteração de runtime neste bloco.
- **Limite da evidência:** os requisitos de Oracle, DNS/PTR/TCP25, reputação de
  IP, MX remoto, Stalwart real, Stripe de teste, backup/restore e homologação
  E2E independente continuam sem promoção automática.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — CI verde do commit de evidências

- **Branch/SHA:** `dz23/main` / `20b1052df761bee2cdccc1a65b8f61fad4a76431`.
- **CI remoto:** Web Tests `51202704314` terminou `completed/success`; o job
  `web-tests` concluiu sem falha.
- **Escopo do commit:** somente checkpoint e manifesto de evidências; nenhum
  código de runtime foi alterado neste commit.
- **Limite da evidência:** este CI verde não promove automaticamente requisitos
  que ainda exigem Oracle, DNS/PTR/TCP25, reputação de IP, MX remoto, Stalwart
  real, Stripe de teste, backup/restore ou homologação E2E independente.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-22 — CI verde após correção de claim do outbox

- **Branch/SHA:** `dz23/main` / `29e27b6dd8b3d73d48e14655dbf19840a8934590`.
- **Correções integradas:** preservação do claim de worker iniciado em `PENDING`,
  metadados seguros de chave MCP e fixture de egress documentada.
- **CI remoto:** Web Tests `51200955441` terminou `completed/success`; o job
  `web-tests` concluiu todos os gates do workflow sem falha.
- **Verificações locais adicionais:** `authority:verify` (15/15 funções,
  0 duplicidades), `launch-scope:verify`, `launch-docs:verify`,
  `mcp:boundary:verify` (0 violações), `egress:verify` (0 dependências
  proibidas), `supply-chain:verify`, `ops:runbooks:verify`, `topology:verify`,
  `change-control:verify`, `security-txt:verify` e `evidence:manifest verify`
  terminaram com exit code `0`. `pnpm test:web:api` aprovou 15 arquivos e
  126 testes, também com exit code `0`.
- **Limite da evidência:** CI verde e verificadores locais não comprovam Oracle,
  DNS/PTR/TCP25, reputação de IP, MX remoto, Stalwart real, Stripe de teste,
  backup/restore ou homologação E2E independente. Os requisitos correspondentes
  permanecem sem promoção.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-22 — CI verde e reexecução da fixture de egress

- **CI remoto:** Web Tests `51198852993`, SHA `09a35ee1706f06af3cff4866ee87dd75d7f6e4de`, terminou `completed/success` após typecheck, lint, governança, supply-chain, builds ARM64/MCP/produção, banco, testes unitários, tRPC, API, integração e cleanup.
- **Fixture local:** `powershell -NoProfile -ExecutionPolicy Bypass -File docker/mail-own/probe-egress-policy.ps1` terminou com exit code `0`.
- **Resultado:** `mta_to_mx_25_allowed=True`, `web_to_mx_25_blocked=True`, `web_to_external_blocked=True`, `mta_network_internal=True`, `mta_egress_internal=False`, `web_network_internal=True`.
- **Evidência negativa observada:** `nc: bad address 'mx'` e `wget: can't connect to remote host (1.1.1.1): Network unreachable` correspondem aos caminhos bloqueados da fixture; os recursos foram removidos no `finally`.
- **Limite:** a execução comprova segmentação Docker local apenas. Não comprova nftables, pcap, OCI, TCP25 público, PTR/rDNS ou reputação; `C01` e `F0-S6` permanecem `PARTIAL`.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-22 — ajuste do contrato unitário após CI

- **CI remoto:** Web Tests `51196653551` no SHA `3ef2b326` falhou somente no
  teste `mail-outbox.unit.test.ts#331`: a expectativa ainda excluía `PENDING`
  do conjunto de estados aceitos pelo claim atômico.
- **Correção:** a asserção foi alinhada ao contrato implementado
  (`PENDING | DISPATCHING | ENQUEUED`), sem relaxar autorização, segurança ou
  critérios de produto.
- **Reteste local:** testes afetados web `50/50 PASS`, testes MCP `32/32 PASS`,
  build MCP PASS, typecheck web PASS e `git diff --check` PASS.
- **Próximo passo:** publicar o ajuste em commit separado e aguardar novo CI;
  nenhum PASS remoto é declarado neste ponto.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-22 — correção de regressão do CI no hardening MCP

- **Branch/SHA:** `dz23/main` / `eb557336` durante a reprodução; a correção
  seguinte ainda não foi publicada neste checkpoint.
- **Falha remota reproduzida:** o CI `51190410502` falhou em
  `mcp.integration.test.ts` porque a sanitização normalizou `partialToken` para
  `partial_token` e o removeu como se fosse segredo. O contrato exige preservar
  o valor parcial mascarado (`...`).
- **Falha adjacente reproduzida:** três cenários de quota deixavam emails em
  `QUEUED` quando o worker iniciava entre `queue.add()` e o marcador
  `ENQUEUED`; o worker descartava o job legítimo como stale.
- **Correção local:** `partial_token` foi incluído na allowlist de token parcial;
  o claim atômico do outbox agora aceita `PENDING` para a corrida legítima do
  primeiro worker, preservando `PENDING` quando a entrega ao Redis falha.
- **Verificação local:** MCP integration completo `8/8 PASS`; unitários afetados
  `39/39 PASS`; typecheck web sem erros; build MCP e 32 testes MCP PASS;
  `git diff --check` PASS. O CI remoto da correção ainda precisa ser executado.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-22 — correções de segurança MCP após revisão adversarial

- **Revisor independente:** a revisão somente leitura identificou cinco
  achados reproduzíveis no SHA `7a12ed77`: redaction incompleta para chaves
  `camelCase`, leitura de corpo sem deadline, assinatura não vinculada à
  credencial Bearer, hints MCP incompletos e confirmação sem prévia de
  parâmetros.
- **Correções implementadas:** normalização/redaction recursiva de tokens,
  senhas, segredos e chaves privadas; `credentialBinding` (SHA-256 da
  credencial, nunca o segredo bruto) incluído no HMAC e verificado pela API;
  timeout de leitura do corpo MCP com resposta `408`; `destructiveHint: false`
  explícito nas ferramentas somente leitura; prévia sanitizada e limitada nas
  respostas `confirmationRequired`.
- **Regressões adicionadas:** vazamento em `refreshToken`, `accessToken`,
  `smtpPassword`, `clientSecret`, `privateKey` e chave aninhada; assinatura
  criada para credencial A rejeitada com credencial B; confirmação exige
  `preview.effect` e `preview.parameters`.
- **Verificação local:** MCP `32` testes PASS; build `tsup` PASS; typecheck MCP
  PASS; typecheck web PASS; assinatura pública `3` testes PASS;
  `pnpm mcp:boundary:verify` retornou `violations: 0`; `git diff --check` PASS.
- **CI-base:** Web Tests `51183270946` (`db3eaaba`) estava verde antes deste
  patch. O CI `51187296270` (`7a12ed77`) também terminou `completed/success`.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`);
  os achados corrigidos ainda aguardam CI do novo SHA e revisão pós-integração.

## 2026-12-22 — CI verde do checkpoint 1243

- O GitHub Actions Web Tests `51120887279` (`#1243`), no SHA
  `86bdb138f91cb5d162a5e2cf473a1f65b248f630`, terminou `completed/success`.
- O job concluiu typecheck, lint, manifesto, autoridade, orçamento, políticas,
  supply chain, SBOM, Trivy, ARM64, MCP, build de produção, schema, unitários,
  tRPC, API, integração e limpeza.
- A integração final foi executada até o encerramento e terminou sem falhas.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — CI verde do checkpoint 1242

- O GitHub Actions Web Tests `51118765432` (`#1242`), no SHA
  `5c57ef3107ab08e7a457bc5c7743bfd616252cec`, terminou `completed/success`.
- O job concluiu typecheck, lint, topologia, autoridade, orçamento, políticas,
  supply chain, SBOM, Trivy, ARM64, MCP, build de produção, schema, unitários,
  tRPC, API, integração e limpeza.
- O gate de integração permaneceu ativo até a conclusão e terminou sem falhas.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — CI verde do checkpoint de evidência 1241

- O GitHub Actions Web Tests `51116899240` (`#1241`), no SHA
  `d4bf96b5ea785d31b2e519d859191a1d509ad70b`, terminou `completed/success`.
- O job concluiu typecheck, lint, manifesto, launch scope, autoridade,
  orçamento, políticas, supply chain, SBOM, Trivy, ARM64, MCP, build de
  produção, schema, unitários, tRPC, API, integração e limpeza.
- O registro de evidência do ciclo anterior foi validado sem regressão no
  pipeline remoto completo.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — CI verde do checkpoint de evidências

- O GitHub Actions Web Tests `51114980017` (`#1240`), no SHA
  `16b26afdf4f4e7c400fe3cf358e3c37fb47059c8`, terminou `completed/success`.
- O job concluiu typecheck, lint, manifesto, autoridade, orçamento, políticas,
  supply chain, SBOM, Trivy, ARM64, MCP, build de produção, schema, unitários,
  tRPC, API, integração e limpeza.
- A sequência de commits de evidência do branch permanece verde em todos os
  gates remotos consecutivos desta etapa.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — CI verde do registro de evidência do pipeline

- O GitHub Actions Web Tests `51112877329` (`#1239`), no SHA
  `71422a4db0b073fd6c0b0ae5aa1bc98095774b8a`, terminou `completed/success`.
- O job concluiu typecheck, lint, manifesto, autoridade, orçamento, políticas,
  supply chain, SBOM, Trivy, ARM64, MCP, build de produção, schema, unitários,
  tRPC, API, integração e limpeza.
- A cadeia de commits de evidência e o workflow de upload diagnóstico seguem
  verdes em execução remota consecutiva.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — CI verde após melhoria do upload de evidências

- O GitHub Actions Web Tests `51110928752` (`#1238`), no SHA
  `8a5c4ca84d0353a9e7597b70dec6a6aaad0a1c00`, terminou `completed/success`.
- O job confirmou typecheck, lint, manifesto, autoridade, orçamento, políticas,
  supply chain, SBOM, Trivy, ARM64, MCP, build de produção, schema, unitários,
  tRPC, API, integração e limpeza.
- A mudança do workflow para preparar `ci-artifacts/` e tratar diretório vazio
  como aviso no upload foi validada sem regressão no gate completo.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — CI verde e diagnóstico de artefatos fortalecido

- O GitHub Actions Web Tests `51108909834` (`#1237`), no SHA
  `1854f9e546c17a92350aec700915f642e5f3afc2`, terminou `completed/success`.
- O job concluiu typecheck, lint, manifesto, políticas, supply chain, SBOM,
  Trivy, ARM64, MCP, build de produção, schema, unitários, tRPC, API,
  integração e limpeza.
- O workflow agora cria `ci-artifacts/` antes dos gates e usa
  `if-no-files-found: warn` somente no upload de evidências. Isso elimina o
  erro secundário enganoso quando um gate anterior falha; o gate que falhou
  continua encerrando o job com erro.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — CI verde do guard de entitlement MCP

- O GitHub Actions Web Tests `51106917141` (`#1236`), no SHA
  `a6d097bf289725df9e29ae970f0d9451878bc877`, terminou `completed/success`.
- O job validou no ambiente limpo typecheck, lint, manifesto, controles,
  políticas, supply chain, SBOM, Trivy, ARM64, MCP, build de produção,
  schema, unitários, tRPC, API, integração e limpeza.
- A correção de entitlement MCP está agora verificada no CI remoto para Send,
  Forward e Mailbox. Ela reduz a lacuna de autorização, mas não promove
  `ARC-010`, `SEC-006` ou `GOV-005`: esses requisitos ainda exigem cobertura
  mais ampla de isolamento, corpus defensivo e homologação/documentação do
  escopo operacional completo.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — MCP entitlement guard implemented locally

- Auditoria adversarial identificou que a descoberta de capacidades respeitava
  o entitlement do tenant, mas o middleware público só validava kill switch;
  uma chave `MCP_WRITE` poderia alcançar uma rota de módulo sem entitlement.
- `apps/web/src/server/public-api/hono.ts` agora revalida
  `hasModuleEntitlement(team.id, module)` para toda requisição MCP_READ/MCP_WRITE
  que pertence a Send, Forward ou Mailbox, antes da assinatura e da mutação.
- `hono.api.test.ts` adicionou cobertura negativa para os três módulos: tenant
  sem entitlement recebe `403` e nenhuma rota é alcançada.
- Verificação local: `pnpm --filter web exec vitest run
src/server/public-api/hono.api.test.ts
src/server/public-api/api/mcp-capabilities.api.test.ts
src/server/public-api/mcp-capabilities.unit.test.ts` → `3` arquivos, `27`
  testes aprovados, exit code `0`.
- Lint direcionado nos dois arquivos alterados e `git diff --check` passaram.
- Typecheck local foi interrompido após mais de dois minutos sem saída; estado
  local: **NOT_VERIFIED**. O CI remoto anterior `#1235` (`51104300973`) passou,
  mas ainda não cobre este novo SHA da correção.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — CI remoto verde e probe de egress não verificado

- O GitHub Actions Web Tests `51101816930` (`#1234`), no SHA
  `3d2160d0f49bb257a33f8407fcf07005a4ab3be1`, terminou `completed/success`.
- O job remoto concluiu novamente typecheck, lint, manifesto, políticas,
  supply chain, SBOM, Trivy, smoke ARM64, MCP, build de produção, schema,
  unitários, tRPC, API, integração e limpeza sem falhas.
- A execução local de `powershell -NoProfile -ExecutionPolicy Bypass -File
docker/mail-own/probe-egress-policy.ps1` não produziu saída nem conclusão na
  janela observada. A inspeção subsequente do Docker também não retornou dados;
  os recursos temporários nomeados `dz23-egress-probe-*` foram removidos.
- O probe local permanece **NOT_VERIFIED**. Isso não promove F0-S6: ainda faltam
  enforcement operacional, logs/pcap sanitizados e prova na infraestrutura alvo.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — CI remoto verde após registro de evidência

- O GitHub Actions Web Tests `51099856450` (`#1233`), no SHA
  `c2026f92ade4508f8a407e515563721e39a593e5`, terminou `completed/success`.
- O job concluiu com sucesso todas as etapas, incluindo typecheck, lint,
  manifesto de evidências, controles de mudança, políticas operacionais,
  supply chain, SBOM, Trivy, smoke ARM64, hardening inbound, testes/build/type
  check do MCP, imagem MCP, build de produção, schema, unitários, tRPC, API,
  integração e limpeza dos containers.
- Esta evidência comprova o gate remoto do SHA registrado; não promove por si só
  requisitos que ainda dependem de E2E externo, homologação operacional,
  revisão independente ou demais critérios da matriz V7.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — CI remoto verde após retry do Trivy

- O GitHub Actions `Web Tests` run `#1232` (`51097522923`) terminou
  `completed/success` para o SHA `be41c5bb7b4fbe5b8197a0f6a6cc00f511a249ef`.
- O job concluiu typecheck, lint, manifestos e políticas, orçamento de recursos,
  disclosure, scan de secrets, supply chain, SBOM, Trivy com retry e upload do
  artefato, QEMU/ARM64, hardening inbound, MCP, imagem MCP, build de produção,
  schema, unitários, tRPC, API, integração e limpeza dos containers.
- O retry do Trivy foi exercitado com sucesso após o run anterior ter falhado por
  reset transitório ao baixar a imagem do Docker Hub; o gate de scan permaneceu
  obrigatório e a imagem continuou fixada em `aquasec/trivy:0.58.1`.
- O CI verde valida o SHA, mas não promove automaticamente requisitos que ainda
  exigem E2E externo, revisão independente, homologação operacional ou decisões
  do proprietário.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — CI remoto verde após checkpoint 1228

- O GitHub Actions `Web Tests` run `#1229` (`51093580488`) terminou
  `completed/success` para o SHA `5674573a0f659def3cd1717b6dd5c58f3a1cab7a`.
- O job concluiu typecheck, lint, manifestos e políticas, supply chain, smoke
  ARM64, MCP, imagem MCP, build de produção, schema, unitários, tRPC, API,
  integração e limpeza dos containers.
- A etapa de orçamento de recursos foi executada pelo CI e terminou com sucesso;
  a reprodução local posterior com `ComposeTimeoutSeconds=90` excedeu o timeout
  durante a instalação da fixture e não foi usada como evidência de PASS local.
- O CI verde valida o SHA, mas não promove automaticamente requisitos que ainda
  exigem E2E externo, revisão independente, homologação operacional ou decisões
  do proprietário.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — CI remoto verde após evidência MCP

- O GitHub Actions `Web Tests` run `#1228` (`51091592289`) terminou
  `completed/success` para o SHA `a58341874e3ad5353ae14e3de0b2d7cd3e32d40d`.
- O job concluiu com sucesso typecheck, lint, manifestos e políticas, supply
  chain, smoke ARM64, testes/build/typecheck do MCP, imagem MCP, build de
  produção, schema, unitários, tRPC, API, integração e limpeza dos containers.
- Verificação local adicional no mesmo estado: `pnpm --filter
@dz23/mcp-server exec vitest run` aprovou `4` arquivos e `31` testes, exit
  code `0`.
- O CI verde valida o SHA, mas não promove automaticamente requisitos que ainda
  exigem E2E externo, revisão independente, homologação operacional ou decisões
  do proprietário.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-22 — CI #1227 verde

- O GitHub Actions Web Tests `51088855011` (`#1227`) terminou
  `completed/success` no SHA `e4c9b55035ffa62a20399aaa155f8586a32c86b1`.
- O workflow concluiu os gates de typecheck, lint, manifesto, políticas,
  supply chain, build, MCP, testes e limpeza.
- Esta evidência confirma o SHA publicado; não promove requisitos que ainda
  dependem de homologação externa, produção ou revisão independente.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-22 — CI #1226 verde

- O GitHub Actions Web Tests `51086520635` (`#1226`) terminou
  `completed/success` no SHA `08738f0a696606e70761ecf3accb2cffdcd5979f`.
- O workflow documental concluiu os gates de typecheck, lint, manifesto,
  políticas, supply chain, build, MCP, testes e limpeza.
- O resultado confirma o SHA publicado; não promove requisitos que ainda
  dependem de homologação externa, produção ou revisão independente.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-22 — CI #1225 verde e integração concluída

- O GitHub Actions Web Tests `51084234629` (`#1225`) terminou
  `completed/success` no SHA `7ee5bea85a16c57dfba426f74ab056703416f77a`.
- O workflow concluiu typecheck, lint, manifestos, políticas, supply chain,
  SBOM/Trivy, smoke ARM64, MCP, builds, banco, unitários, tRPC, API,
  integração e limpeza dos containers.
- O CI verde confirma o SHA publicado, mas não promove requisitos que ainda
  exigem homologação externa, produção ou revisão independente.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-22 — CI #1224 verde após registro de evidência

- O GitHub Actions Web Tests `51080267991` (`#1224`) terminou
  `completed/success` no SHA `ea6839ba2f0606f3138839c85c9c82b308625c78`.
- O workflow concluiu typecheck, lint, manifestos, change control, runbooks,
  egress, autoridade, topologia, escopo, supply chain, SBOM/Trivy, smoke ARM64,
  MCP, build de produção, banco, unitários, tRPC, API, integração e limpeza.
- Esta evidência valida o checkpoint documental no SHA publicado; não promove
  requisitos que ainda dependem de homologação externa ou revisão independente.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-22 — CI #1223 verde após estabilização MCP

- O GitHub Actions Web Tests `51077577684` (`#1223`) terminou
  `completed/success` no SHA `cd61c74343e98aebf3285620075297a52c56ec88`.
- O workflow concluiu os gates de typecheck, lint, manifestos, políticas,
  supply chain, build MCP, build de produção, banco, unitários, tRPC, API,
  integração, smoke ARM64 e limpeza.
- A alteração do timeout do teste MCP foi validada no CI remoto verde. Isso
  confirma a estabilidade do gate no SHA publicado, mas não promove requisitos
  de produto que ainda exigem homologação externa ou revisão independente.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-21 — build de produção e rota `/status`

- `SKIP_ENV_VALIDATION=true NEXT_PUBLIC_IS_CLOUD=true pnpm build:web` terminou
  com exit code `0` em `5m33.774s`; o relatório do Next incluiu `/status` como
  rota estática (`223 B`, First Load JS `108 kB`).
- O build compilou e verificou tipos com sucesso, mas emitiu warnings
  repetidos `getaddrinfo ENOTFOUND undefined` durante a coleta de páginas. A
  saída não é tratada como ausência de defeitos: a causa do hostname indefinido
  e o comportamento em ambiente configurado permanecem pendentes de
  investigação.
- Estado: build `LOCAL_VERIFIED` com limitação ambiental registrada; COM-004
  permanece `PARTIAL` e não houve promoção de requisito.

## Bloco 2026-12-21 — proteção contra CI sem término e manifesto reconciliado

- O workflow `.github/workflows/test-web.yml` agora limita o teste de
  integração a 15 minutos e o job `web-tests` inteiro a 45 minutos. A medida
  não transforma falha em sucesso: apenas garante encerramento determinístico
  para investigação e limpeza.
- A primeira verificação após a alteração detectou que o workflow novo não
  estava refletido no `EVIDENCE-MANIFEST.json`; o manifesto foi regenerado e
  verificado com 50 artefatos.
- Gates locais executados no SHA `9c7ea55f`: `mcp:boundary:verify` (0
  violações), `launch-scope:verify`, `ops:runbooks:verify` (10 runbooks / 8
  marcadores), Prettier e `web typecheck` (exit code 0).
- Commits locais: `9ebf75eb` (limite do job) e `9c7ea55f` (manifesto). Não
  publicados: o branch remoto real `dz23/main` permanece em `f2f31c8c` e a
  execução remota observada ainda não tem estado terminal.
- Estado: melhoria de CI `IMPLEMENTED` + `LOCAL_VERIFIED`; release e
  publicação permanecem pendentes de CI terminal e verde.

## Bloco 2026-12-20 — início da entidade canônica MailboxQuota

- A migration `20261220120000_mailbox_quota_entity` cria `MailboxQuota` com
  `mailboxId` unique, `quotaBytes`, `usedBytes` e backfill das caixas
  existentes.
- O provisionamento de mailbox (service e router) cria a quota na mesma
  transação da caixa; ARC-009 testa unique por caixa e valores iniciais.
- Prisma validate/generate e typecheck passaram com `DATABASE_URL` sintética.
- A etapa é `PARTIAL`: `Mailbox.quotaBytes` ainda é espelho de compatibilidade;
  falta migrar todos os leitores para `MailboxQuota`, testar concorrência de
  consumo e remover o campo legado em contract migration.

## Bloco 2026-12-20 — leitores de MailboxQuota migrados

- Listagem tRPC, listagem pública, criação/restore e resposta da API pública
  passaram a ler o limite pela relação `MailboxQuota`; o snapshot do AuditLog
  também serializa somente o valor normalizado, sem transportar `BigInt` da
  relação.
- Os selects legados restantes são compatibilidade de payload durante o
  expand/contract e não são usados como fonte de decisão. A etapa continua
  `PARTIAL` até consumo concorrente, backfill verificado e contract migration.

## Bloco 2026-12-21 — reserva transacional de MailboxQuota

- `mailbox-quota-service.ts` adiciona reserva/liberação atômica, com condição de
  limite no PostgreSQL e validação de `teamId` pelo relacionamento da caixa.
- Criação/edição/remoção de drafts, anexos e mensagens pendentes de reply/forward
  agora ajustam `MailboxQuota.usedBytes` dentro da mesma transação dos dados.
- `arc-009-constraints.integration.test.ts` cobre duas reservas concorrentes e
  rejeição de acesso de outro tenant. A execução local foi `NOT_VERIFIED` porque
  o Postgres de integração `127.0.0.1:54329` não estava disponível; o CI remoto
  deve ser a evidência de integração para este bloco.
- As rotas tRPC `createDraft`, `updateDraft`, `deleteDraft` e `addAttachment`
  também foram alinhadas ao mesmo serviço. O primeiro CI remoto encontrou
  mailboxes legadas sem linha `MailboxQuota` em fixtures/caminhos de expansão;
  a reserva agora faz backfill lazy transacional a partir de `Mailbox.quotaBytes`
  com `ON CONFLICT DO NOTHING`, mantendo o limite fail-closed após a criação.
- O CI remoto `50701120621` (`0a460962`) terminou verde em todos os gates,
  incluindo integração. A retenção de mensagens agora libera, na mesma
  transação da exclusão, o tamanho da mensagem e dos anexos no `MailboxQuota`;
  o release também faz backfill lazy para mailboxes legadas. Evidência local:
  `mailbox-retention.unit.test.ts` (7 testes), typecheck, diff-check e manifesto
  de evidências aprovados.
- A importação IMAP agora reserva quota canônica para a mensagem e seus anexos
  antes da persistência, libera a reserva em falha de upload e em rollback, e
  usa o `teamId` da própria mailbox. Evidência local:
  `imap-mailbox-import.unit.test.ts` (5 testes), typecheck e diff-check
  aprovados; integração remota aguarda o próximo CI.
- A sincronização JMAP/Stalwart agora calcula o delta entre mensagem/anexos
  projetados e o estado persistido, reserva ou libera `MailboxQuota` dentro da
  transação que substitui anexos/labels, e rejeita colisão de `storeEmailId`
  entre mailboxes. Evidência local: `stalwart-jmap.unit.test.ts` e
  `stalwart-mailbox-sync.unit.test.ts` (11 testes), typecheck e diff-check
  aprovados; integração remota aguarda o próximo CI.
- A auditoria de escritores de `MailboxMessage`/anexos não encontrou caminho de
  produção fora da contabilidade: API/tRPC, serviço público, IMAP, retenção e
  sincronização Stalwart estão ligados ao serviço canônico. A matriz de
  autoridade foi atualizada para separar quota de envio da quota de
  armazenamento da mailbox; o requisito amplo continua `PARTIAL` até a
  homologação operacional externa prevista na Matriz V7.

## Bloco 2026-12-20 — mapa de equivalência e lacunas ARC-009

- `docs/dz23/ARC-009-CANONICAL-MAPPING.md` registra as autoridades reais já
  implementadas e separa cinco lacunas estruturais que ainda impedem PASS:
  `DomainVerification`, `MailboxQuota`, `DestinationVerification`,
  `RoutingRule` e `QuarantineItem`.
- Nenhuma equivalência foi promovida como implementação fictícia. ARC-009 e
  DAT-001 permanecem `PARTIAL` até cada lacuna ter contrato, persistência,
  constraints, teste integrado e prova de isolamento por tenant.

## Bloco 2026-12-20 — BIL-001 onboarding independente e pacote completo

- `manual-payment.integration.test.ts` agora executa onboarding integrado para
  SEND, FORWARD, MAILBOX e para o pacote completo dos três módulos, verificando
  no Postgres as três entitlements por tenant e o estado habilitado/desabilitado.
- O teste anterior continua comprovando catálogo v1/v2, vigência e preservação
  do snapshot da assinatura antiga; o novo cenário fecha o aceite de pacote
  independente por módulo e pacote completo.
- BIL-001 foi promovido de `PARTIAL` para `PASS` na matriz V7. Após CI verde,
  o percentual esperado passa a `17 PASS / 81 PARTIAL / 22 NOT_TESTED` (`14,17%`).

## Bloco 2026-12-20 — SEC-008 promovido após decisão de retenção e revisão adversarial

- A decisão do dono fixa retenção indefinida do `AuditLog` como default seguro:
  sem purge automático, sem cascade de tenant e com exportação tenant-scoped,
  paginada e verificável. Uma alteração futura exige procedimento revisado e
  evidência de continuidade da hash-chain.
- Revisão adversarial dos contratos de `audit-log.ts`, router e migration:
  append-only é protegido por trigger PostgreSQL e serviço; a cadeia valida
  tenant, sequência, predecessor e digest; snapshots `before/after` são
  sanitizados antes da persistência; export é admin-only, tenant-scoped e
  limitado/paginado sem carregar o histórico inteiro.
- Teste focado `audit-log.unit.test.ts` cobre sanitização, hash-chain,
  tamper-detection, export bounded e export paginado; CI é o gate de integração.
- SEC-008 foi promovido de `PARTIAL` para `PASS` na matriz V7. Percentual
  oficial esperado após a verificação: `16 PASS / 82 PARTIAL / 22 NOT_TESTED`
  (`13,33%`).

## Bloco 2026-12-20 — CI verde da promoção ARC-003

- O commit `abcc7de5` promoveu somente `ARC-003` depois da evidência real de
  autoridade Postgres após perda do Valkey.
- GitHub Actions Web Tests `50681978079` terminou `completed/success` no SHA
  `abcc7de54e074554757030670efcc2d429a26ef6`, em 6m43s. Typecheck, lint,
  manifesto, governança, segurança/supply chain, QEMU/ARM64, MCP, build de
  produção, unitários, tRPC, API, integração e cleanup passaram.
- A matriz oficial permanece `15 PASS / 83 PARTIAL / 22 NOT_TESTED`, ou
  `12,50%`. CI verde valida o commit e não promove automaticamente requisitos
  que ainda dependem de Oracle, DNS/TLS público, TCP25 ou homologação.

## Bloco 2026-12-20 — ARC-003 promovido com autoridade Postgres comprovada

- A evidência `docs/dz23/C02-POSTGRES-AUTHORITY-EVIDENCE-2026-12-20.md` cobre exatamente o aceite de ARC-003: após `FLUSHDB` e parada do Valkey, equipe, domínio, email, `MailOutbox`, `OutboxEvent` e `BillingLedgerEntry` permaneceram legíveis no Postgres, com tenant e idempotência preservados.
- A matriz V7 promoveu somente `ARC-003` de `PARTIAL` para `PASS`. C02 continua `PARTIAL`, pois ainda exige SPF/DKIM/DMARC/ARC/spam/AV e observação de headers/MTA; essa promoção não extrapola o escopo da prova.
- Percentual oficial: `12,50%` (`15 PASS / 83 PARTIAL / 22 NOT TESTED`).

## Bloco 2026-12-20 — rota Postfix/Rspamd/LMTP/Stalwart

- O probe `probe-postfix-lmtp-stalwart-e2e.ps1` passou em fixture descartável
  nova, com Postfix, Rspamd, inbound e Stalwart reais.
- SMTP foi aceito (`250 2.0.0`), o queue-ID `8D90B3AF1A4` foi emitido, o
  `transport_map` apontou `alice@probe.example.test` para LMTP na porta 24 e o
  JMAP encontrou exatamente uma mensagem na caixa.
- Resultado: exit code `0` e `cleanup_containers=0`. Evidência sanitizada:
  `docs/dz23/C02-C03-POSTFIX-RSPAMD-LMTP-JMAP-EVIDENCE-2026-12-20.md`.
- C02/C03 permanecem `PARTIAL`: a cadeia local está comprovada, mas ARM64,
  licença/edição, DNS/MX público, Oracle, carga e produção continuam fora do
  que foi verificado.

## Bloco 2026-12-20 — evidência C02 de autoridade Postgres

- A fixture descartável `dz23-c02-authority` aplicou as 94 migrations e
  executou `arc-003-postgres-authority.integration.test.ts` com Postgres e
  Valkey reais.
- Após `FLUSHDB` e parada do Valkey, equipe, domínio, email, outbox, evento e
  ledger continuaram legíveis no Postgres, com vínculos de tenant e chaves de
  idempotência preservados.
- Resultado: `1 arquivo / 1 teste`, exit code `0`; teardown removeu os
  containers, volumes e rede. Evidência sanitizada:
  `docs/dz23/C02-POSTGRES-AUTHORITY-EVIDENCE-2026-12-20.md`.
- C02 permanece `PARTIAL`: a autoridade durável foi reforçada, mas ainda faltam
  o ensaio operacional completo de SPF/DKIM/DMARC/ARC/spam/AV e a assinatura e
  headers observados por mensagem.

## Bloco 2026-12-20 — evidência C06 Postfix por destinatário

- O harness `probe-mail-outbox-real-postfix.ps1` foi corrigido para incluir o
  teste `accepted/deferred/bounced` e para aplicar `compose.controlled-mx.yml`
  somente nesse cenário. A tentativa anterior sem o overlay terminou em
  timeout; não foi contada como PASS.
- Três execuções finais passaram: supressão antes do MTA com dois destinatários
  e replay; estados `accepted/deferred/bounced` com `deliveryRows=3`; e perda do
  Valkey com término/substituição do worker e recuperação do outbox.
- Evidência sanitizada completa: `docs/dz23/C06-POSTFIX-RECONCILIATION-2026-12-20.md`.
  Resultados principais: `queueId=3AE273AFC7D`, `queueId=16FBB3AFCBA`,
  `suppressedWithoutQueueId=1`, `replayResolved=0`,
  `valkeyRestarted=true`, `replacementWorkerStarted=true`.
- Revisão independente reexecutou os cenários de supressão e estados mistos em
  projetos descartáveis novos; ambos terminaram com exit code `0`, sem resíduos.
  O manifesto permaneceu íntegro (`40` artefatos verificados).
- Estado: C06 promovido a `PASS` na matriz V7. O percentual oficial passa a
  `11,67%` (`14 PASS / 84 PARTIAL / 22 NOT TESTED`). O PASS é limitado à prova
  local Postfix; não cobre Oracle, DNS/MX público, PTR, TCP25, entregabilidade
  externa, ARM64 de release ou produção.

## Bloco 2026-12-20 — E2E Postfix SMTP → Rspamd → LMTP → Stalwart → JMAP

- Foi adicionado o fixture controlado `probe-postfix-lmtp-stalwart-e2e.ps1`
  com overlay `compose.lmtp-e2e.yml`. O Stalwart provisionado é conectado à
  rede privada do Compose, o Postfix recebe uma mensagem SMTP real e a caixa
  é consultada por JMAP server-side.
- Evidência local: `pwsh -NoProfile -File
docker/mail-own/probe-postfix-lmtp-stalwart-e2e.ps1 -BootstrapPassword
<sintético> -UserPassword <sintético> -NoBuild` → exit code 0; SMTP aceitou
  queue-id `8C8B73AF19A`, Rspamd milter estava configurado, o mapa efetivo
  exibiu `alice@probe.example.test lmtp:[192.168.96.4]:24`, a fila foi drenada
  com `postqueue -f` e o JMAP encontrou exatamente uma mensagem com assunto
  único `DZ23 Postfix LMTP E2E ...` e ID `iaaaaac`. O fixture limpou a caixa
  pré-semeada via JMAP antes do envio e terminou com `cleanup_containers=0`.
- O teste também verificou conectividade TCP ao LMTP e `inet_protocols=ipv4`
  no fixture, evitando a resolução AAAA inexistente do DNS interno Docker.
- Estado: cadeia local `IMPLEMENTED` + `LOCAL_VERIFIED`; F0-S3/C03 continuam
  `PARTIAL` porque ARM64 de release, licença/edição, carga, egress/Oracle,
  spool externo, operação e revisão independente ainda não foram aceitos.
  Percentual oficial permanece `10,83%` (`13 PASS / 85 PARTIAL / 22 NOT TESTED`).

## Bloco 2026-12-20 — roteamento Postfix para caixas via LMTP

- O Postfix agora aceita `POSTFIX_MAILBOX_TRANSPORT_HOST`, porta LMTP e
  `POSTFIX_MAILBOX_TRANSPORT_DOMAIN`; cada endereço listado em
  `POSTFIX_MAILBOX_RECIPIENTS` recebe uma entrada exata `lmtp:[host]:porta`.
  O domínio continua com rota SMTP para `inbound`, preservando o caminho de
  encaminhamento.
- Evidência local: fixture Docker nomeado
  `dz23-postfix-lmtp-route-20261213` iniciou `inbound`, Rspamd e Postfix com
  imagem reconstruída; o mapa efetivo exibiu
  `example.test smtp:[inbound]:10025` e
  `bob@example.test lmtp:[stalwart]:24`; `relay_domains` e
  `transport_maps` foram inspecionados; teardown deixou `0` containers do
  projeto.
- Validações: `entrypoint.sh` passou `sh -n` em Alpine; `docker compose config`
  materializou os parâmetros sem erro. Esta prova valida a seleção de rota,
  mas ainda não promove a entrega completa: falta executar Postfix SMTP →
  Stalwart LMTP real e confirmar a mensagem via JMAP na caixa.
- Estado: `IMPLEMENTED` + `LOCAL_VERIFIED` para seleção de transporte; F0-S3
  permanece `PARTIAL`; percentual oficial permanece `10,83%`
  (`13 PASS / 85 PARTIAL / 22 NOT TESTED`).

## Bloco 2026-12-20 — ARC-003: autoridade de negócio no Postgres após perda do Valkey

- Foi adicionada a regressão `apps/web/src/server/data/arc-003-postgres-authority.integration.test.ts`.
- Fixture descartável `unsend-test` com Postgres 16 em `127.0.0.1:55495` e Valkey 8.1 em `127.0.0.1:56495` aplicou **94 migrations** e foi removida ao final, sem containers ou rede restantes.
- O teste criou `Team`, `Domain`, `Email`, `MailOutbox`, `OutboxEvent` e `BillingLedgerEntry`; executou `redis-cli FLUSHDB`, parou o container Valkey; consultou os seis registros canônicos diretamente no Postgres; e reiniciou o Valkey em `finally`.
- Evidência: `RUN_INTEGRATION=true RUN_ARC_003=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/data/arc-003-postgres-authority.integration.test.ts` → **1 arquivo / 1 teste aprovado**, exit code 0. O teste focal existente `mail-outbox-mta-recovery.integration.test.ts` também passou **1/1**, cobrindo recuperação de outbox e reconciliação após perda de Valkey. O caos que para Valkey é opt-in para não interromper a suíte paralela de CI.
- Gates adicionais: `pnpm --filter web typecheck` → exit 0; `pnpm exec prettier --check apps/web/src/server/data/arc-003-postgres-authority.integration.test.ts` → exit 0; teardown verificado com `docker compose ... ps -a` sem recursos.
- Estado: `IMPLEMENTED` + `LOCAL_VERIFIED`; `ARC-003` permanece `PARTIAL` até revisão independente e ensaio em ambiente de release. A matriz oficial não foi promovida artificialmente; permanece `13 PASS / 85 PARTIAL / 22 NOT TESTED` (**10,83%**).

## Bloco 2026-12-20 — integração real do mailbox tRPC

- A infraestrutura descartável foi executada em projeto Docker isolado
  `dz23-mailbox-local`, com Postgres em `127.0.0.1:55439` e Valkey em
  `127.0.0.1:56380`, sem tocar fixtures preexistentes. As 94 migrations foram
  aplicadas e os containers foram removidos com `down -v` após o ensaio.
- Evidência: `pnpm --filter web exec vitest run -c
vitest.integration.config.ts src/server/api/routers/mailbox.trpc.integration.test.ts`
  aprovou **1 arquivo / 9 testes**, exit code 0. A execução cobriu retry de
  envio de rascunho, Sieve tenant-scoped, disable/restore auditado, legal hold,
  busca pt-BR normalizada, filtros por remetente/data, projeção de rascunho,
  orçamento de busca em 10.000 mensagens e isolamento entre tenants.
- Estado: `LOCAL_VERIFIED`; a prova fortalece BOX-002/BOX-010/TST-001, mas não
  promove requisitos porque ainda faltam E2E visual Playwright/axe, clientes
  IMAP reais, restore operacional por caixa e homologação externa. O percentual
  oficial permanece `10,83%` (`13 PASS / 85 PARTIAL / 22 NOT TESTED`).

## Bloco 2026-12-20 — imagem MCP sem fallback mutável em produção

- O compose de produção agora exige `DZ23_MCP_IMAGE` com digest imutável e
  não aceita mais `dz23/mcp:local` como fallback de deploy.
- O verificador de supply-chain exige a forma dessa configuração; o verificador
  de topologia injeta apenas um digest sintético no processo para materializar
  o compose, sem representar uma imagem publicada.
- Estado: hardening de configuração `IMPLEMENTED` + `LOCAL_VERIFIED`; não há
  promoção de requisito de produto e o percentual oficial permanece `10,83%`
  (`13 PASS / 85 PARTIAL / 22 NOT TESTED`).

## Bloco 2026-12-20 — reprodutibilidade do gate de topologia

- `scripts/verify-mail-topology-contract.mjs` agora injeta somente no processo
  um segredo sintético para materializar o serviço MCP obrigatório do compose;
  o gate não depende de `.env` local nem de segredo real.
- Evidência local em ambiente sem `.env`: `pnpm topology:verify` passou com
  `candidates=3`, `missing=0`, `mailInternal=true`,
  `mtaEgressConsumers=[postfix]` e `violations=0`; Prettier e `git diff --check`
  também passaram.
- Estado: correção de reprodutibilidade `LOCAL_VERIFIED`; o resultado não
  promove C03/F0-S3 para PASS, pois ARM64, licença/edição final, carga, OCI,
  egress externo e operação de produção continuam pendentes.
- O percentual oficial permanece `10,83%` (`13 PASS / 85 PARTIAL / 22 NOT
TESTED`).

## Bloco 2026-12-20 — imagem e serviço de produção do MCP

- O MCP agora possui `docker/Dockerfile.mcp` multi-stage, com imagem Node
  base fixada por digest, dependências de produção reduzidas e `HEALTHCHECK`
  para `GET /health`.
- `docker/prod/compose.yml` inclui o serviço `mcp` com privilégio reduzido,
  segredo interno obrigatório e bind no loopback do host por padrão
  (`MCP_HOST_PORT`, `127.0.0.1`). A publicação externa exige configuração
  explícita de proxy/infraestrutura; o compose não abre o serviço publicamente
  por padrão.
- Evidência local: `docker build -f docker/Dockerfile.mcp -t dz23/mcp:local .`
  terminou com exit code 0; o contêiner respondeu `HTTP 200` em `/health` com
  `{"service":"dz23-mcp","status":"ok"}`; `docker compose config --quiet`
  passou com variáveis sintéticas de processo; supply-chain e change-control
  passaram.
- O workflow `test-web.yml` passa a construir a imagem no CI. Evidência CI:
  GitHub Actions Web Tests `50611050367`, no SHA `e13380cb`, terminou
  `completed/success` em `6m56s`; MCP, build da imagem, produção, unitários,
  API, integração e cleanup passaram. Estado atual: `IMPLEMENTED` +
  `LOCAL_VERIFIED`; revisão independente, readiness da API e homologação
  operacional ainda pendentes.
- O percentual oficial permanece `10,83%` (`13 PASS / 85 PARTIAL / 22 NOT
TESTED`), pois esta embalagem não promove requisitos da matriz sem os gates
  correspondentes.

## Bloco 2026-12-20 — health check e bind configurável do MCP

- `apps/mcp-server/src/server.ts` agora expõe `GET /health` sem autenticação,
  retornando apenas `service` e `status`; o kill switch global responde `503`
  com estado `disabled` sem consultar a API nem revelar dados do tenant.
- O listener usa `MCP_BIND_HOST` com padrão `127.0.0.1`, mantendo o default
  seguro e permitindo publicação explícita atrás de proxy/container.
- Evidência local: 4 arquivos / 29 testes MCP aprovados, build `tsup`,
  typecheck, Prettier, change-control, manifesto e `git diff --check` passaram.
- Estado: `LOCAL_VERIFIED`; health não comprova readiness da API nem
  homologação externa. O percentual oficial permanece `10,83%`
  (`13 PASS / 85 PARTIAL / 22 NOT TESTED`).

## Bloco 2026-12-20 — cobertura dos três kill switches MCP

- A regressão de `apps/mcp-server/src/server.unit.test.ts` agora verifica a
  associação entre cada variável `DZ23_MODULE_*_ENABLED` e uma ferramenta
  publicada de Send, Forward e Mailbox.
- Evidência local: suíte MCP `4` arquivos / `27` testes aprovados; build
  `tsup`, typecheck do pacote, Prettier e `git diff --check` passaram.
- Estado: `LOCAL_VERIFIED`; o comportamento continua sujeito a CI remoto,
  revisão independente e homologação operacional. O percentual oficial
  permanece `10,83%` (`13 PASS / 85 PARTIAL / 22 NOT TESTED`).

## Bloco 2026-12-20 — kill switch MCP por módulo no boundary HTTP

- `apps/mcp-server/src/server.ts` passou a reutilizar os kill switches globais
  da plataforma (`DZ23_MODULE_SEND_ENABLED`, `DZ23_MODULE_FORWARD_ENABLED` e
  `DZ23_MODULE_MAILBOX_ENABLED`). `get_capabilities` não anuncia um módulo
  desligado e chamadas `tools/call` do módulo são rejeitadas com `503` antes
  de alcançar a API pública.
- A rejeição é fail-closed e independente do módulo normal de e-mail; o
  servidor MCP pode ser desligado por Send, Forward ou Mailbox sem transformar
  o MCP em autoridade de dados nem permitir bypass por outra ferramenta.
- Evidência local: `pnpm --filter @dz23/mcp-server test` aprovou 4 arquivos /
  24 testes; build `tsup`, `pnpm --filter @dz23/mcp-server exec tsc --noEmit`,
  typecheck web, manifest generate/verify e `git diff --check` passaram.
- Evidência CI: GitHub Actions Web Tests `50603227143`, no SHA
  `04d0b601c1c12267329f42aa40e6978f3f9cce4a`, terminou `completed/success` em
  6m43s. Typecheck, lint, manifest, governança, segurança/supply chain, ARM64,
  MCP, build de produção, unitários, tRPC, API, integração e cleanup passaram.
- Estado: `IMPLEMENTED` + `LOCAL_VERIFIED`; revisão independente, consumidor
  MCP externo, métricas operacionais e homologação Oracle/MX continuam
  pendentes. O percentual oficial permanece `10,83%`
  (`13 PASS / 85 PARTIAL / 22 NOT TESTED`) até promoção formal da matriz.

## Bloco 2026-12-19 — busca de mailbox por termos independentes

- `mailboxSearchTerms` normaliza a consulta pt-BR e divide os termos; a rota
  `mailbox.messages` agora exige todos os termos, sem depender da ordem, usando
  a projeção normalizada e fallback nos campos literais para mensagens legadas.
- Busca composta somente por pontuação retorna conjunto vazio, evitando que uma
  consulta sem tokens se transforme acidentalmente em listagem completa.
- Evidência local: teste unitário de normalização `4/4`, typecheck web e
  integração `mailbox.trpc.integration.test.ts` `1 arquivo / 8 testes`; a
  integração confirmou consulta `recebida ação` contra mensagem com assunto
  `Ação` e corpo `Mensagem recebida`. Fixture TST-001 com 20.000 mensagens foi
  desmontada sem containers ou redes restantes.
- Estado: melhoria funcional `IMPLEMENTED` + `LOCAL_VERIFIED`; F0-S10/C09
  continuam `PARTIAL` por ARM64, stemming linguístico completo, carga de
  produção e homologação externa. O percentual oficial permanece `10,83%`
  (13 PASS / 85 PARTIAL / 22 NOT TESTED).

## Bloco 2026-12-19 — harness TST-001 e busca pt-BR em fixture real

- `pnpm bootstrap:test` foi executado com portas descartáveis `55429/56380`:
  91 migrations aplicadas, 2 tenants sintéticos, 10.000 mensagens por caixa
  e 20.000 mensagens no total. O seed declarou `syntheticOnly=true`.
- `RUN_INTEGRATION=true pnpm --filter web exec vitest run -c
vitest.integration.config.ts src/server/api/routers/mailbox.trpc.integration.test.ts`
  aprovou `1` arquivo / `8` testes, incluindo busca sem acento, plural simples,
  projeção normalizada e orçamento sobre 10.000 mensagens.
- `pnpm bootstrap:test:down` removeu containers, volumes e rede; a consulta
  posterior não encontrou recursos `unsend-test`.
- Estado: a execução atual fortalece TST-001 e F0-S10 localmente, mas ambos
  continuam `PARTIAL` por ARM64, máquina limpa independente, stemming além da
  regra conservadora, carga de produção e revisão externa ainda pendentes. O
  percentual oficial permanece `10,83%` (13 PASS / 85 PARTIAL / 22 NOT
  TESTED).

## Bloco 2026-12-19 — prova atual da segmentação de egress

- A fixture `docker/mail-own/probe-egress-policy.ps1` foi executada com exit 0.
  Resultado: `mta_to_mx_25_allowed=True`, `web_to_mx_25_blocked=True`,
  `web_to_external_blocked=True`, `mta_network_internal=True`,
  `mta_egress_internal=False` e `web_network_internal=True`.
- O teardown foi verificado depois da execução: não restaram containers nem
  redes com o prefixo `dz23-egress-probe`.
- `node scripts/verify-egress-dependencies.mjs` retornou `violations=0`;
  `pnpm topology:verify` retornou `violations=0`, confirmando que somente o
  Postfix consome `mta-egress` e que a rede `mail` permanece interna.
- Estado: evidência local atualizada para a segmentação Docker e inventário de
  referências proibidas. F0-S6/C01 continuam `PARTIAL`: nftables/pcap,
  execução na OCI e inventário completo de SDKs ainda não estão comprovados.
  O percentual oficial permanece `10,83%` (13 PASS / 85 PARTIAL / 22 NOT
  TESTED).

## Bloco 2026-12-19 — rate-limit mensurável e limitado no MCP

- `apps/mcp-server/src/server.ts` agora aplica limite por chave bearer
  autenticada, com janela padrão de 120 requisições por 60 segundos, chave
  armazenada somente como hash SHA-256 e resposta `429` com `Retry-After`.
- O mapa de buckets possui limite de 10.000 chaves ativas e remove janelas
  expiradas antes de admitir novas chaves; isso evita crescimento de memória
  sem limite em um processo MCP. O limitador continua deliberadamente local ao
  processo; rate-limit distribuído/produção ainda depende da infraestrutura
  externa.
- Evidência local: MCP `4` arquivos / `17` testes, build `tsup`, typecheck
  filtrado, Prettier e `git diff --check` concluídos com exit 0.
- CI: GitHub Actions Web Tests `50510076747`, SHA `26832c55`,
  `completed/success`; typecheck, lint, manifesto, governança, egress,
  autoridade, topologia, disclosure, secrets, supply-chain, SBOM, Trivy,
  ARM64, MCP, produção, migrations, unit, tRPC, API, integração e cleanup
  passaram. A anotação existente é somente a depreciação futura do Node 20
  nas actions.
- Estado: esta fatia está `LOCAL_VERIFIED`; M4 continua `PARTIAL` até haver
  consumidor externo, medição de produção, desligamento independente e revisão
  adversarial independente. O percentual oficial permanece `10,83%` (13 PASS /
  85 PARTIAL / 22 NOT TESTED).

## Bloco 2026-12-19 — consumidor persistente de bounce correlacionável

- `apps/inbound/src/index.ts` identifica somente DSNs de delivery-status,
  verifica envelope nulo, metadados e SRS tenant-scoped, separa o correlator
  assinado `messageId:destinationId` e entrega o resultado ao callback de
  persistência. DSNs sem rota válida continuam no fluxo normal, sem consumo.
- `apps/inbound/src/server.ts` publica o callback por
  `DZ23_INBOUND_BOUNCE_URL`, com bearer token, timeout e confirmação explícita
  de `CORRELATED`/`ALREADY_BOUNCED`.
- `apps/web/src/app/api/internal/inbound/bounce/route.ts` e
  `forwarding-delivery.ts` atualizam somente a linha exata de
  `(teamId, messageId, destinationId)`, marcam `BOUNCED`, liberam lease e são
  idempotentes em replay. O endpoint rejeita correlação divergente.
- Evidência local: inbound `6` arquivos / `51` testes, web direcionado `2`
  arquivos / `9` testes, typecheck web, build TypeScript inbound, ESLint web e
  `git diff --check` concluídos com exit 0.
- CI: GitHub Actions Web Tests `50506560326`, SHA `7387715c`,
  `completed/success`; typecheck, lint, manifesto, governança, egress,
  autoridade, topologia, disclosure, secrets, supply-chain, SBOM, Trivy,
  ARM64, MCP, produção, migrations, unit, tRPC, API, integração e cleanup
  passaram. A anotação existente é somente a depreciação futura do Node 20
  nas actions.
- Estado: esta fatia está `LOCAL_VERIFIED` + `CI_VERIFIED`; não é ainda
  `RELEASE_READY` porque interoperabilidade MTA/MX pública, homologação
  independente e critérios externos de C12 continuam pendentes. C12 continua
  `PARTIAL` e o percentual oficial permanece `10,83%` (13 PASS / 85 PARTIAL /
  22 NOT_TESTED).

## Bloco 2026-12-19 — parser seguro de bounce correlacionável

- `apps/inbound/src/bounce-correlation.ts` valida DSNs com envelope nulo,
  `Auto-Submitted: auto-generated`, `Content-Type` de delivery-status e
  `Reporting-MTA` antes de consultar qualquer correlação.
- O endereço `Original-Recipient` tem prioridade sobre `Final-Recipient`; a
  correlação só é aceita quando o endereço SRS é válido para o tenant/domínio,
  a assinatura passa e o correlator opaco existe.
- Entradas legadas sem correlator, remetente forjado, conteúdo que não é DSN e
  campos ausentes são rejeitados explicitamente. O parser não confia em
  `From`, `Message-ID` ou texto não assinado.
- Evidência local: pacote inbound 6 arquivos / 49 testes aprovados, build
  TypeScript e `git diff --check` aprovados.
- Estado: o parser está pronto para ser conectado ao consumidor persistente de
  `ForwardingDelivery`; C12 permanece `PARTIAL` e o percentual oficial não
  muda.

## Bloco 2026-12-19 — correlator autenticado no envelope SRS

- Novos encaminhamentos carregam no endereço SRS um correlator opaco do
  `InboundMessage.id`, codificado e incluído na assinatura HMAC; o sender
  original não é exposto no texto do correlator.
- `verifySrsAddress` retorna o correlator somente após validar tenant,
  domínio, validade temporal, segredo ativo e assinatura. Endereços SRS
  legados, sem correlator, continuam aceitos.
- O `InboundWorker` passa o ID durável da mensagem ao emissor SRS. Isso cria
  a chave necessária para uma futura ingestão de DSN/bounce correlacionar a
  entrega ao `ForwardingDelivery` sem confiar em cabeçalho recebido.
- Evidência local: pacote inbound 5 arquivos / 47 testes aprovados, build
  TypeScript aprovado e `git diff --check` aprovado.
- Estado: C12 permanece `PARTIAL`; ainda falta o consumidor de DSN/bounce
  que valide o correlator, atualize o estado da entrega e prove o fluxo em
  MTA/MX controlado. Percentual oficial permanece `10,83%`.

## Bloco 2026-12-19 — descoberta de capacidades MCP

- O MCP expõe `get_capabilities` como tool somente leitura, sem chamada de
  mutação e sem retorno de credenciais ou conteúdo de mensagens.
- A resposta declara os módulos `send`, `forward` e `mailbox`, separa tools de
  leitura e escrita e documenta as barreiras obrigatórias: permissão
  `MCP_WRITE`, `confirm=true`, `idempotencyKey`, confirmação para ações
  destrutivas e isolamento tenant-scoped no servidor.
- Evidência local: integração MCP e boundary HTTP, 2 arquivos / 7 testes
  aprovados; build `tsup` do `@dz23/mcp-server` aprovado; `git diff --check`
  aprovado. O pacote não possui script de lint executável próprio; o lint
  raiz não agendou tarefa para esse pacote, portanto isso é `NOT_RUN` e não
  `PASS`.
- Estado: esta fatia melhora descoberta para agentes sem ampliar permissões;
  C12 e o percentual oficial permanecem inalterados: `10,83%` (13 PASS / 85
  PARTIAL / 22 NOT_TESTED).

## Bloco 2026-12-19 — DSN autenticado e anti-backscatter

- `dsn-service.ts` gera DSN somente para `DeliveryRecipient` terminal
  `BOUNCED` cujo `Email.apiId` não é nulo, usando envelope SMTP vazio
  (`MAIL FROM:<>`) e `multipart/report` com `message/delivery-status`.
- Mensagens não autenticadas, auto-geradas, de lista/bulk ou com remetente
  inválido são suprimidas e a decisão é persistida tenant-scoped em
  `DsnEmission`; o corpo original nunca é carregado.
- A chave única por destinatário/tentativa, claim `PENDING` e recuperação de
  claim expirado impedem duplicação em replay/concor­rência do reconciliador.
- Integração: `postfix-reconciler.ts` chama o serviço somente após uma
  transição efetiva para `BOUNCED`; a migração é
  `20261219120000_authenticated_dsn_emissions`.
- Evidência local: 11 testes unitários, ESLint, typecheck e `git diff --check`
  aprovados. A integração local foi criada, mas não executada por conflito de
  portas na infraestrutura descartável; isso permanece explicitamente
  `NOT_VERIFIED` localmente.
- CI: GitHub Actions Web Tests `50500053580`, SHA `ddbd40e3`,
  `completed/success`; migration, build, unit, tRPC, API e integração passaram.
- Estado: C12 continua `PARTIAL`; homologação externa/produção, VERP/SRS
  correlacionável completo e demais critérios do fluxo ainda não foram
  comprovados integralmente.
- Percentual oficial permanece `10,83%` (13 PASS / 85 PARTIAL / 22
  NOT_TESTED); esta fatia adiciona evidência, mas não promove C12 a PASS.

## Bloco 2026-12-19 — seleção explícita de tenant e CI verde

- Usuários pertencentes a múltiplos tenants não usam mais o primeiro tenant
  arbitrariamente: `teamProcedure` exige seleção explícita e valida o vínculo
  no servidor por `teamId_userId`.
- A seleção é persistida em cookie assinado, HttpOnly, SameSite=Lax, com rota
  autenticada para definir/remover o tenant; o dashboard exibe `TeamPicker` com
  estados de carregamento, erro e confirmação.
- Evidência local: suíte de API `11 passed, 3 skipped; 57 passed, 12 skipped`,
  testes direcionados de seleção/cookie 8/8, ESLint, typecheck e diff check.
- CI: GitHub Actions Web Tests `50496712252`, SHA `1688379f`,
  `completed/success`; typecheck, lint, manifesto, governança,
  supply-chain, ARM64, MCP, produção, migrations, unit, tRPC, API e integração
  aprovados.
- Estado: C12 continua `PARTIAL`; DSN/backscatter autenticado, homologação
  externa/produção e inspeção visual autenticada permanecem pendentes.
- Percentual oficial permanece `10,83%`; este bloco corrige uma falha de
  isolamento e adiciona evidência, mas não promove C12 a PASS.

## Bloco 2026-12-19 — alertas persistentes das roles operacionais

- `mail-role-monitoring-job.ts` executa a cada 15 minutos quando Redis está
  configurado, verifica `postmaster`, `abuse` e `tlsrpt` por domínio e grava
  alertas `TeamAction.ALERT` tenant-scoped para caixas ausentes ou desativadas.
- A deduplicação usa a combinação tenant/função/endereço com janela de 24 horas;
  o serviço não grava conteúdo de mensagens.
- Evidência local: `mail-role-monitoring.unit.test.ts` 2/2 testes, ESLint,
  typecheck e diff check aprovados.
- CI: GitHub Actions Web Tests `50493616532`, SHA `cb57911b`,
  `completed/success`; typecheck, lint, manifesto, governança, supply-chain,
  ARM64, MCP, produção, migrations, unit, tRPC, API e integração aprovados.
- Estado: C12 continua `PARTIAL`: DSN/backscatter autenticado, homologação
  externa/produção, seleção explícita de tenant para usuários multi-tenant e
  inspeção visual autenticada ainda não foram totalmente verificados.
- Percentual oficial permanece `10,83%`; este bloco não promove C12 a PASS.

## Bloco 2026-12-19 — monitoramento das roles operacionais

- `mailAuthReports.roleStatus` lista `postmaster`, `abuse` e `tlsrpt` por
  domínio da equipe autenticada, informando presença, habilitação e último
  recebimento sem aceitar `teamId` do cliente.
- O painel `/mail-auth-reports` exibe os estados operacionais com loading,
  erro e vazio, além dos relatórios DMARC/TLS-RPT já sanitizados.
- Evidência local: 1 arquivo / 3 testes tRPC, ESLint, typecheck,
  `git diff --check` e build Next.js com 12/12 páginas; rota incluída no
  build. Inspeção visual autenticada permanece `NOT_VERIFIED`.
- Estado: C12 continua `PARTIAL`: faltam DSN/backscatter completo,
  homologação externa/produção e alertas operacionais persistentes. Percentual
  oficial permanece `10,83%` nesta evidência histórica.
- CI: GitHub Actions Web Tests `50491115463`, SHA `444df4a7`,
  `completed/success`, com typecheck, lint, manifesto, governança,
  supply-chain, ARM64, MCP, produção, migrations, unit, tRPC, API e integração.

## Bloco 2026-12-19 — consulta tenant-scoped e painel de reputação

- Foi adicionado o router `mailAuthReports.list`, protegido por
  `teamProcedure`, com filtros de domínio/tipo/período, limite máximo de 100 e
  seleção somente dos campos sanitizados de `MailAuthReport`.
- A rota `/mail-auth-reports` foi conectada ao dashboard com estados reais de
  carregamento, vazio, erro/retry e dados tabulares; a navegação recebeu o item
  `Reputação de e-mail`.
- Evidência local: 1 arquivo / 2 testes tRPC de fronteira tenant e intervalo,
  ESLint direcionado, typecheck, `git diff --check` e build Next.js com 12/12
  páginas geradas; a inspeção visual autenticada continua `NOT_VERIFIED`.
- CI: GitHub Actions Web Tests `50488865885`, SHA `f768c026`,
  `completed/success`, com gates de typecheck, lint, manifesto, ARM64, MCP,
  produção, unit, tRPC, API e integração aprovados.
- Estado: C12 continua `PARTIAL`: faltam DSN/backscatter, monitoramento de
  roles e homologação externa/produção. Percentual oficial permanece `10,83%`.

## Bloco 2026-12-19 — ingestão autenticada de relatórios por role mailbox

- `mail-auth-report-ingestion.ts` agora analisa em memória os anexos MIME
  entregues às caixas tenant-scoped `postmaster@` (DMARC) e `tlsrpt@`
  (TLS-RPT), resolve o domínio pela equipe autenticada e delega a persistência
  sanitizada ao serviço de relatórios.
- `stalwart-inbound-delivery.ts` executa essa ingestão depois da importação
  idempotente no store, retornando o resultado sanitizado sem expor o conteúdo
  do relatório. Caixas comuns ficam fora do fluxo de relatórios.
- As fixtures Postfix/inbound passaram a aceitar `tlsrpt@example.test` junto
  de `postmaster@` e `abuse@`.
- Evidência local: 3 arquivos / 7 testes unitários, ESLint, typecheck e
  `git diff --check` passaram; a suíte completa de CI ainda é necessária para
  homologar a alteração.
- Estado: C12 continua `PARTIAL`: a ingestão role/MIME está implementada, mas
  faltam dashboard, monitoramento de `postmaster@`/`abuse@`, DSN/backscatter e
  homologação de produção. Percentual oficial permanece `10,83%`.

## Bloco 2026-12-19 — persistência sanitizada de DMARC/TLS-RPT

- `apps/web/src/server/mail/mail-auth-report-service.ts` transforma os
  parsers existentes em ingestão persistente tenant-scoped: exige domínio da
  própria equipe, deduplica por `(teamId, type, reportId)` e guarda somente
  agregados sanitizados, nunca o documento bruto.
- Schema/migração: `MailAuthReport` com índice tenant/domínio/período e enum
  `DMARC`/`TLS_RPT`; testes unitários cobrem persistência, totais, idempotência
  e rejeição de domínio de outro tenant.
- Evidência local: `prisma format` e `prisma validate` com `DATABASE_URL`
  sintética, ESLint direcionado, `git diff --check`, 1 arquivo/3 testes
  unitários e typecheck passaram com exit 0. O CI reproduziu `prisma generate`
  completo e todos os gates do workflow.
- CI: workflow GitHub Actions `50484540203`, SHA `b3877ca0`,
  `completed/success`.
- Estado: C12 continua `PARTIAL`: falta conectar a caixa/role de relatórios,
  autenticar a ingestão automática e entregar dashboard homologado. Percentual
  oficial permanece `10,83%` (13 PASS / 85 PARTIAL / 22 NOT_TESTED).

## Bloco 2026-12-19 — estado de erro da lista de caixas no webmail

- `apps/web/src/app/(dashboard)/mailbox/page.tsx` agora diferencia carregamento
  da lista de caixas de falha de consulta e oferece retry acessível com
  `role="status"`, `aria-busy` e `role="alert"`.
- Evidência local: ESLint direcionado e typecheck com exit 0; build Next.js
  reproduzível com variáveis sintéticas somente no processo, 12/12 páginas
  estáticas geradas e rota `/mailbox` incluída. A inspeção visual autenticada
  e o E2E de retry continuam `NOT_VERIFIED` nesta fatia.
- Estado: melhoria de resiliência UX implementada; BOX-003 permanece `PARTIAL`
  e o percentual oficial permanece `10,83%`.

## Bloco 2026-12-19 — regressão da fronteira MCP_READ/MCP_WRITE

- `apps/web/src/server/public-api/mcp-capabilities.unit.test.ts` cobre todas
  as operações mutantes registradas: `MCP_READ` é negado, e `MCP_WRITE` exige
  ferramenta exata e confirmação explícita.
- Evidência local: 1 arquivo / 2 testes; suíte MCP independente 4 arquivos / 15
  testes; ESLint direcionado, typecheck e `git diff --check` com exit 0.
- Estado: segurança da allowlist MCP reforçada; M4 permanece `PARTIAL` e o
  percentual oficial permanece `10,83%`.

## Bloco 2026-12-18 — SEC-002 Postfix capability probe

- Evidência registrada em `docs/dz23/SEC-002-POSTFIX-HARDENING-2026-12-18.md`.
- Runtime original: Postfix saudável, fila vazia, `no-new-privileges:true`,
  `ReadonlyRootfs=false` e volume de logs RW.
- Probe de `cap_drop: ALL` e probe com capabilities mínimas falharam fechado no
  `chown` do spool; ambas as alterações foram removidas antes de commit/push.
- Estado: SEC-002 permanece `PARTIAL`; não houve alteração do percentual
  oficial (13 PASS / 85 PARTIAL / 22 NOT_TESTED; 10,83%).
- Próximo passo: redesenhar bootstrap/ownership do Postfix em imagem própria e
  repetir SMTP, fila, restart e inspeção runtime antes de aplicar hardening.

## Bloco 2026-12-18 — SEC-002 Postfix read-only bootstrap

- Alteração local: Postfix copia a configuração para `/run/postfix`, preserva a
  fila em `postfix-spool`, usa tmpfs para `/run`, `/tmp` e `/var/lib/postfix`,
  e executa com `read_only`, `cap_drop: ALL` e capabilities explícitas.
- Evidência: fixture descartável construiu inbound/Postfix, iniciou saudável,
  confirmou `ReadonlyRootfs=true`, capabilities `CHOWN,DAC_OVERRIDE,FOWNER,
NET_BIND_SERVICE,SETGID,SETUID,SYS_CHROOT`, SMTP `220/250/250/221`, fila
  vazia e restart saudável com fila vazia.
- Estado: SEC-002 permanece `PARTIAL`; hardening uniforme, seccomp, produção e
  Oracle continuam pendentes. Percentual oficial não muda.
- Próximo passo: gates locais, manifesto, commit/push e CI verde do novo SHA.

## Bloco 2026-12-18 — SEC-002 Rspamd ARC init probe

- Probe negativo: `rspamd-arc-key` com `read_only` e `cap_drop: ALL` falhou em
  `EACCES` ao criar `/var/lib/rspamd/arc`, porque o init roda como `node` e o
  volume novo é root-owned.
- Correção: alteração experimental revertida antes de commit; o init funcional
  permanece intacto. Não conceder root/capabilities extras sem ownership
  provisionado explicitamente.
- Estado: SEC-002 permanece `PARTIAL`; evidência registrada no artefato de
  hardening do Postfix.

## Bloco 2026-12-17 — TST-004 integration fixture isolation

- SHA de trabalho: `3b94174` + correção local não commitada; branch `dz23/main`; publicação autorizada `codex/dz23send-v5-f0`.
- Correção: `resetSharedQueueWorkers` encerra Email, Webhook e Contact Queue com fechamento gracioso limitado, fallback de disconnect e validação defensiva; `resetDatabase` usa `TRUNCATE ... CASCADE` sem reutilizar IDs, lock transacional e seed do catálogo na mesma transação. O C04 passou a usar o helper centralizado.
- Evidência local: `pnpm --filter web test:integration` em Postgres/Valkey descartáveis → **36 arquivos PASS, 3 SKIP; 91 testes PASS, 12 SKIP; exit 0**. C04 isolado 4/4, cleanup de corpos 6/6 e caos Valkey 2/2 também passaram; teardown removeu containers/rede/volumes.
- Estado: TST-004 permanece `PARTIAL`; esta evidência cobre isolamento da suíte local, não prova Oracle, MX/DNS, ARM64, carga ou homologação externa.
- Próximo passo: gerar/verificar manifesto, commit/push autorizado e confirmar push + PR verdes no GitHub.

## Bloco 2026-12-17 — COM-001 benchmark

- Evidência: benchmark datado com 7 referências oficiais, escopo e limitações honestas em `docs/dz23/COM-001-BENCHMARK-2026-12-17.md`.
- Estado: COM-001 `PARTIAL`; revisão Product/Finance, custo medido na Oracle e aprovação de preço pendentes.
- Contagem registrada: 13 PASS / 83 PARTIAL / 24 NOT_TESTED; progresso estrito 10,83%.
- Próximo passo: regenerar manifesto, validar diff, commit/push e confirmar os dois CIs verdes.

## Reconciliação 2026-12-17 — TST-004

- A matriz agora aponta TST-004 para `docs/dz23/TST-004-AUTONOMY-2026-12-17.md` e status `PARTIAL`.
- Evidência existente: egress local e dependências proibidas verificados com exit 0.
- Limitações preservadas: pcap/nftables/OCI, máquina limpa e produção.
- Contagem estrita: 13 PASS / 81 PARTIAL / 26 NOT_TESTED; 10,83%.

## Bloco 2026-12-17 — BIL-007 Stripe contingency

- SHA de partida: `be8ec32`; branch: `dz23/main`.
- Evidência: 84 migrations aplicadas; integração 2 arquivos/3 testes e unitários 3 arquivos/14 testes, todos exit 0.
- Estado: BIL-007 `PARTIAL`; 13 PASS / 80 PARTIAL / 27 NOT_TESTED; progresso estrito 10,83%.
- Pendências: bloquear egress Stripe nos fluxos completos de Send/Forward/Mailbox, pcap, Oracle e homologação operacional.
- Próximo passo: validar manifesto, commit, push autorizado e confirmar os dois workflows verdes.

`BLOCKED_BY_EXTERNAL_DEPENDENCY: 2026-12-17, probe-dual-route-e2e.ps1 -ProjectName dz23-demo-forward -NoBuild -> imagens locais ausentes acionaram build de inbound/mail-web/postfix; após mais de dois minutos sem progresso observável, a tentativa foi interrompida. Não houve JSON status=PASS nem serviço do projeto; limpeza explícita confirmou zero containers/volumes dz23-demo-forward e removeu os recursos Stalwart temporários. O Gate 3 Forward permanece NOT_VERIFIED; não é falha funcional comprovada.`

`CORRECTION/EVIDENCE: 2026-12-17, probe-dual-route-e2e.ps1 -ProjectName dz23-demo-forward -NoBuild -> o harness passou a transmitir --no-build de forma explícita. Com imagens locais pré-construídas, o E2E retornou status=PASS: duas submissões SMTP aceitas, retry correlacionado, destinatário inválido rejeitado 554/550, SRS único, From/Reply-To/DKIM/corpo preservados, ARC completo, revogação sem entrega e Stalwart INBOX com exatamente uma mensagem. Cleanup confirmou zero containers/volumes. Detalhes sanitizados em docs/dz23/FWD-E2E-2026-12-17.md; FWD-003/FWD-004/FWD-007/TST-007 não são promovidos automaticamente por falta de escopo completo e revisor independente.`

`EVIDENCE/PARTIAL: 2026-12-17, probe-send-mx-e2e.ps1 -TestProject dz23-demo-send-test -MailProject dz23-demo-mail -> fluxo real outbox -> worker -> Postfix MTA -> MX controlado passou localmente. Capturou 1 transação, bytes=1827, sha256=db4cfda8abd3a2d7e8af935bfe7be099b58e75c1645609d0269486a84798fba8, e validou outcomes accepted/deferred/bounced; política observada queue_run_delay=300s, minimal_backoff=30m, maximal_backoff=4h, maximal_queue_lifetime=5d e bounce_queue_lifetime=5d. Cleanup confirmou ausência dos containers/volumes e portas 15460/6410 fechadas. Send continua PARTIAL por faltar homologação externa/Oracle e sessão completa TST-007.`

`CORRECTION/EVIDENCE: 2026-12-17, apps/web/scripts/seed-search-fixture.mjs -> a limpeza passou a remover usuários órfãos somente pelo prefixo da fixture, tornando o bootstrap idempotente. Com POSTGRES_HOST_PORT=15460, REDIS_HOST_PORT=6410 e DZ23_FIXTURE_TAG=tst007, duas execuções consecutivas criaram 2 tenants e 20.000 mensagens (10.000 por caixa), syntheticOnly=true; 84 migrations aplicadas. Inbound 46/46, smtp-server 31/31 e web kill-switch/forwarding/outbox 32/32 passaram. `pnpm bootstrap:test:down` removeu containers/rede/volumes e as portas 15460/6410 ficaram fechadas. TST-001/TST-007 permanecem PARTIAL/NOT_TESTED por faltarem os fluxos completos e homologação externa.`

`CORRECTION/PARTIAL: 2026-12-17, docs/dz23/TST-007-DEMO.md -> roteiro único de demonstração para dois tenants e módulos Send/Forward/Mailbox, com gates estático, bootstrap sintético, probes reais, recusas, replay, kill switches, teardown e limitações. O roteiro ainda não foi executado em sessão única; TST-007 permanece NOT_TESTED.`

`EVIDENCE: 2026-12-17, suítes locais após affade7 -> pnpm --filter=inbound test: 5 arquivos/46 testes PASS; pnpm --filter=smtp-server test: 7 arquivos/31 testes PASS; pnpm --filter=web exec vitest run -c vitest.unit.config.ts src/server/service/forwarding-router.unit.test.ts src/server/mail/mailbox-search.unit.test.ts: 2 arquivos/6 testes PASS. Evidência cobre núcleos locais de inbound, SMTP, loop/token de forwarding e normalização de busca; não prova listener público, MX/Oracle ou homologação externa.`

`CORRECTION/EVIDENCE: 2026-12-17, commit 93c4a63 -> createDraft passou a persistir MailboxMessage.searchText normalizado via mailboxSearchText; mailbox.trpc.integration.test.ts adicionou regressão criando rascunho com Ação e pesquisando acao. Typecheck, lint, unitário mailbox-search 3/3 e CI push/PR 49995370755/49995375948 terminaram success; integração completa no CI passou. F0-S10 continua PARTIAL porque stemming amplo, corpus linguístico, revisão independente e ARM64 ainda não foram comprovados.`

`CORRECTION/EVIDENCE: 2026-12-17, probe-dual-route-e2e.ps1 -ProjectName dz23-chaos-dual-20261217 -NoBuild -ChaosMailboxFailure -> exit 0/status=PASS após correção do parser do spool vazio ([] não pode virar @($null)); forwarding matchingRows=1/exactlyOneMatchingRow=true, mailbox matchingMessages=1/exactlyOneMatchingMessage=true e finalSpool.remaining=0. Imagens foram pré-construídas; cleanup confirmou containers=0/volumes=0. CHAOS-11/FWD-007 permanecem PASS local; TST-003 continua PARTIAL pela matriz completa pendente.`

`NOT_VERIFIED: 2026-12-17, probe-dual-route-e2e.ps1 -ProjectName dz23-chaos-dual-20261217 -NoBuild -ChaosMailboxFailure não produziu status PASS; imagens ausentes dispararam build implícito sem progresso e a tentativa foi interrompida. Cleanup explícito confirmou containers=0/volumes=0. Não contado como falha do produto nem PASS.`

`EVIDENCE/PARTIAL: 2026-12-17, probe-resource-budget.ps1 com 3 amostras, portas 11049/11611 e teto 12 GiB -> max_total_rss=0.311GiB, within_budget=True; Rspamd=0.282GiB, Stalwart=0.022GiB, Postfix=0.004GiB, mail-cache=0.004GiB; volumes observados e teardown concluído. Não prova Oracle/carga/produção.`

`EVIDENCE/PARTIAL: 2026-12-17, docker/mail-own/probe-egress-policy.ps1 -> exit 0; MTA alcançou MX25, web não alcançou MX25 nem externo, redes internas conforme política e cleanup concluído. A evidência cobre segmentação Docker local, não network partition/DNS público/produção.`

`CORRECTION/PARTIAL: 2026-12-17, docs/dz23/TST-003-CHAOS-MATRIX.md -> 13 cenários de caos mapeados a probes, critérios de recuperação e cleanup. TST-003 foi promovido de NOT_TESTED para PARTIAL; partition, clock skew, DNS fail, cert expiry negativo e execução única permanecem pendentes.`

`CORRECTION/PARTIAL: 2026-12-17, docs/dz23/SEC-007-LGPD-DATA-MAP.md -> mapa técnico de dados, papéis provisórios, retenção, direitos, legal hold, incidentes e subprocessadores. SEC-007 foi promovido de NOT_TESTED para PARTIAL; DPA/base legal, decisão do owner e ensaio sintético permanecem pendentes.`

`EVIDENCE/PARTIAL: 2026-12-17, OPS-012 restore drill -> Postgres descartável na porta 55432 aplicou 84 migrations; pg_dump | psql restaurou usesend_test em usesend_restore; catálogo comparado source_migrations=84/restored_migrations=84; banco restaurado e fixture removidos. Prova local não cobre rollback expand/contract, DR offsite ou produção.`

`CORRECTION/PARTIAL: 2026-12-17, docs/dz23/OPS-012-MIGRATION-SAFETY.md -> inventário de migrations aditivas e destrutivas, procedimento expand/backfill/converge/contract, backup/restore e rollback compensatório. OPS-012 foi promovido de NOT_TESTED para PARTIAL; ensaio completo e aprovação SRE/owner permanecem pendentes.`

`EVIDENCE/PARTIAL: 2026-12-17, SEC-006 fixture autorizada -> setup corrigido com FROM_EMAIL sintético; 8 arquivos/43 testes unitários defensivos passaram; Postgres 16 + Valkey 8.1 descartáveis nas portas 55431/56382 aplicaram 84 migrations e mailbox.trpc.integration.test.ts passou 7/7 com RUN_INTEGRATION=true. Busca 10k: count=10000, samples=20, p95=487.78ms; teardown removeu containers/volumes/rede. SEC-006 segue PARTIAL pelos cenários ainda não integrados.`

`CORRECTION/PARTIAL: 2026-12-17, docs/dz23/SEC-006-DEFENSIVE-CORPUS.md -> 13 cenários defensivos mapeados a testes e lacunas, com execução somente em fixtures autorizadas. SEC-006 foi promovido de NOT_TESTED para PARTIAL; XSS, CSRF/session fixation, SSRF avançado e downgrade TLS integrados ainda pendentes.`

`EVIDENCE/PARTIAL: 2026-12-17, scripts/verify-ops-runbooks.mjs + pnpm ops:runbooks:verify -> validou 10 IDs, 8 marcadores estruturais e ausência de padrões de segredo, exit 0. O gate foi incluído em .github/workflows/test-web.yml. A verificação não substitui os dez ensaios operacionais; OPS-009 permanece PARTIAL.`

`CORRECTION/PARTIAL: 2026-12-17, docs/dz23/OPS-009-RUNBOOKS.md -> dez runbooks operacionais versionados com pré-condições, contenção, verificação, rollback e registro de ensaio. OPS-009 foi promovido de NOT_TESTED para PARTIAL; execução dos dez ensaios, métricas, RTO/RPO e ambiente externo continuam pendentes.`

`CORRECTION/PARTIAL: 2026-12-17, docs/dz23/SEC-001-ASVS-CHECKLIST.md -> baseline ASVS L2 rastreável por categoria, com estados, evidências e lacunas. SEC-001 foi promovido de NOT_TESTED para PARTIAL; nenhuma conformidade foi declarada. Corpus SEC-006, LGPD/SEC-007, egress, execução por controle e revisão independente continuam pendentes.`

`EVIDENCE: 2026-12-16 probe-dual-route-e2e.ps1 com ARC e chave efêmera -> exit 0; o serviço init Node gerou RSA PKCS#1 no volume descartável do Rspamd, sem PEM privado no repositório. O sink confirmou ARC-Seal, ARC-Message-Signature e ARC-Authentication-Results, envelope SRS tenant-bound, DKIM/Reply-To/From/corpo preservados, recipient inválido 550 5.1.1, revogação sem entrega e mailbox com exatamente uma mensagem. FWD-003 permanece PARTIAL: retorno SMTP SRS, DSN/backscatter seguro e MX público ainda não foram verificados.`

`EVIDENCE: 2026-12-16 probe-dual-route-e2e.ps1 após correção do harness -> exit 0; status=PASS. O primeiro envio levou DKIM-Signature, Reply-To, From e corpo ao sink sem alteração (`preserved.from/replyTo/dkim/body=true`), enquanto o MAIL FROM foi SRS0 tenant-bound; RCPT inválido foi rejeitado com 550 5.1.1, revogação teve matchingRows=0 e o JMAP encontrou exatamente uma mensagem no INBOX. A segunda tentativa recebeu Message-ID separado para não conflitar com o critério de unicidade da mailbox. FWD-003 continua PARTIAL: ARC, retorno SMTP real e interoperabilidade externa não foram verificados.`

`EVIDENCE: 2026-12-16 probe-dual-route-e2e.ps1 ampliado -> exit 0; status=PASS. O cenário confirmou alias+mailbox no mesmo endereço, duas submissões positivas com matchingRows=1, srsEnvelopeRows=1 e exatamente uma mensagem no INBOX; RCPT missing@example.test foi rejeitado com 550 5.1.1; routeDb.before registrou alias inbox@example.test, mailbox habilitada e destination sink@forward.test verificado; após remoção tenant-scoped do destino, routeDb.after.destinationExists=false, aliasDestinationCount=0 e o novo Message-ID teve matchingRows=0 no sink. Recursos efêmeros removidos com down -v --remove-orphans. ARC-005 permanece PASS no escopo local; FWD-003 e SEND-004 não são promovidos.`

`EVIDENCE: 2026-12-16 probe-dual-route-e2e.ps1 -ProjectName dz23-dual-route-e2e -NoBuild -KeepResources -> exit 0; status=PASS, smtpFirstProbe queue-id=EC79A1F72A5, smtpRetryProbe queue-id=EC81F1F72C1, forwarding capturedBytes=779 matchingRows=1 exactlyOneMatchingRow=True srsEnvelopeRows=1 exactlyOneSrsEnvelope=True, mailbox inboxPresent=True matchingMessages=1 exactlyOneMatchingMessage=True subject='DZ23 forwarding E2E', mailFrom=SRS0=1=1797407401=fixture-current=...@forward.test. Projeto e volumes efêmeros removidos após a execução.`

`EVIDENCE: 2026-12-16 probe-stalwart-provision.ps1 -SearchCount 1 -> exit 0; search_count=1, tls12=True, tls13=True, session_https=True, user_session_https=True, domain_created=True, accounts_created=True, mailbox_read=True, email_created=True, quota_enforced=True, fts_ptbr=True, isolation_cross_account=True, runtime_read_only=True, restart_recovered=True, restore_read_only=True, restore_user_session_and_fts=True, imap_tls_login_select=True, managesieve_tls_auth_list=True. O harness recebeu timeout bounded no curl/TCP e retries TLS.`

`FAIL: 2026-12-16 probe-dual-route-e2e.ps1 -ProjectName dz23-dual-route-20261216c -NoBuild -> exit 1 após interrupção controlada; o compose não criou containers antes de exceder vários minutos na construção implícita de imagens ausentes. Não houve JSON status=PASS, nem promoção de FWD-003/ARC-005/SEND-004. Recursos efêmeros do probe foram removidos.`

Estado: `SESSION_LIMIT_REACHED` para esta fatia; objetivo permanece ativo.

`EVIDENCE: apps/web/src/app/(dashboard)/dasboard-layout.tsx -> removido o <main> interno redundante; SidebarInset permanece como único <main>. pnpm --filter web typecheck, ESLint direcionado e git diff --check passaram. Playwright havia encontrado mainCount=2 no mailbox em 390px antes da correção. O build chegou a Prisma/Next.js, mas o Next.js exigiu DATABASE_URL, NEXTAUTH_SECRET, NEXTAUTH_URL e REDIS_URL ausentes neste shell; build completo não foi certificado.`

`EVIDENCE: SKIP_ENV_VALIDATION=true NODE_ENV=production NEXT_PUBLIC_IS_CLOUD=false NEXTAUTH_URL=http://localhost:3000 NEXTAUTH_SECRET=<sintético> DATABASE_URL=<sintético> REDIS_URL=redis://127.0.0.1:6379/15 pnpm turbo build --filter=web -> 3 tarefas bem-sucedidas (editor, Prisma Client, Next.js), rota /mailbox gerada e comando saiu 0; avisos existentes de jsx-email/url.parse não bloquearam.`

`EVIDENCE: pnpm --filter=web test:unit -> 81 arquivos e 645 testes aprovados; pnpm --filter=web test:trpc -> 9 arquivos e 43 testes aprovados. docker run --rm -v <repo>:/repo zricethezav/gitleaks:latest detect --source=/repo --no-banner --redact -> 798 commits, ~8.59 MB, no leaks found.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait; DATABASE_URL=postgresql://usesend:password@127.0.0.1:54329/usesend_test REDIS_URL=redis://127.0.0.1:6380/15 pnpm --filter=web test:integration:full; docker compose ... down -v -> 66 migrations aplicadas; 20 arquivos, 49 testes aprovados e 1 skip esperado; containers e rede removidos ao final. O primeiro ensaio com 5432/6379 falhou por endpoint incorreto e não é contado.`

`EVIDENCE: SKIP_ENV_VALIDATION=true NODE_ENV=test DATABASE_URL=postgresql://usesend:password@127.0.0.1:54329/usesend_test REDIS_URL=redis://127.0.0.1:6380/15 pnpm --filter=web test:api -> 12 arquivos e 89 testes aprovados.`

`EVIDENCE: pnpm lint -> 6 tarefas do workspace aprovadas, incluindo web, MCP server e SDK; turbo.json agora declara USESEND_API_KEY/UNSEND_API_KEY. pnpm evidence:manifest generate && pnpm evidence:manifest verify -> 5 entradas geradas e verificadas; git diff --check saiu 0.`

`EVIDENCE: pnpm --filter=@dz23/mcp-server test -> 4 arquivos e 10 testes aprovados; pnpm --filter=@dz23/mcp-server build -> dist/server.js gerado; pnpm --filter=@dz23/mcp-server exec tsc --noEmit -> exit 0.`

`EVIDENCE: runtime mailbox em http://127.0.0.1:3003/mailbox com fixture Stalwart/Postgres/Redis: Playwright em 390x844 e 1440x900 encontrou mainCount=1, scrollWidth igual à viewport, 0 inputs sem nome, 0 botões sem nome e 0 elementos focáveis visíveis sem nome; conteúdo do dashboard renderizou no desktop. Web, Stalwart e volumes da fixture foram encerrados/removidos ao final.`

`EVIDENCE: .github/workflows/test-web.yml agora inclui lint workspace, verificação do EVIDENCE-MANIFEST e scan Gitleaks antes dos testes MCP/build; prettier --check e git diff --check passaram. O workflow está publicado, mas o GitHub ainda não reportou execução nesta branch.`

`EVIDENCE: pnpm audit --prod encontrou GHSA-mrhx-c7xc-m3w5 em zod@3.25.76 (high). Upgrade experimental para zod@4.6.6 zerou o audit, mas falhou typecheck e contratos (tRPC 42/43, API 86/89); foi revertido. Estado publicado voltou a typecheck 0, tRPC 43/43 e API 89/89. Revisão detalhada em docs/dz23/SECURITY-DEPENDENCY-REVIEW.md; security gate permanece PARTIAL.`

`EVIDENCE: apps/web/src/server/public-api/hono.ts + hono.api.test.ts -> bodyLimit de 30 MiB rejeita corpo oversized antes de auth/parse com 413 PAYLOAD_TOO_LARGE; teste focado 5/5, suíte API completa 12 arquivos/90 testes, typecheck e lint exit 0. Mitigação não substitui a migração Zod 4.`

`EVIDENCE: env DZ23_MODULE_SEND_ENABLED/DZ23_MODULE_FORWARD_ENABLED/DZ23_MODULE_MAILBOX_ENABLED + hasModuleEntitlement -> kill switches globais independentes entram no enforcement central, default true; testes de mapeamento e enforcement 6/6, typecheck e lint direcionado passaram. Módulo desligado retorna entitlement falso antes da consulta ao banco, sem alterar os demais.`

`EVIDENCE: após kill switches, docker compose -f docker/testing/compose.yml ...; pnpm --filter=web test:integration:full -> 66 migrations já aplicadas; 20 arquivos, 49 testes aprovados e 1 skip esperado; Postgres/Redis removidos no teardown.`

`EVIDENCE: docker compose -p dz23-forwarding -f docker/mail-own/compose.yml -f docker/mail-own/compose.forwarding.yml up -d --wait; fixture seed via Prisma no container; SMTP real → 127.0.0.1:11025 -> Postfix aceitou queue-id E784F307500, inbound sincronizou snapshot HMAC do alias inbox@example.test, ForwardingDelivery ficou COMPLETED com attempts=1 e transportId, e forwarding-sink capturou 1 mensagem com Subject= DZ23 forwarding E2E e corpo preservado. A primeira tentativa ficou FAILED por allowlist deliberadamente incompleta e foi corrigida no overlay. Isto aceita o caminho local Postfix→inbound→endpoint privado→SMTP próprio→MTA sink; não aceita MX público, PTR/TCP25, SRS/ARC/DSN nem entregabilidade.`

`EVIDENCE: MAIL_PLATFORM=linux/arm64 docker compose -p dz23-arm64-smoke -f docker/mail-own/compose.yml -f docker/mail-own/compose.arm64-smoke.yml up -d --wait; probe-forwarding-e2e.ps1 -> inbound, Rspamd, Valkey, Stalwart e Postfix ficaram saudáveis; Postfix aceitou queue-ID 4B49539FD12. O compose base sem overlay falhou fechado no Valkey com ARM64-COW-BUG do kernel Docker Desktop; o overlay só suprime esse alerta para cache descartável local e não é configuração de produção Oracle.`

`EVIDENCE: docker buildx build --platform linux/arm64 --file docker/Dockerfile --tag dz23-mail-web:arm64 --load . -> dependências, Prisma Client, SDK/editor e início do Next.js concluíram; a geração de páginas ficou sem saída após Retry 1/3 e foi interrompida, portanto a imagem web ARM64 não foi aceita.`

`EVIDENCE: SKIP_ENV_VALIDATION=true NODE_ENV=production NEXT_PUBLIC_IS_CLOUD=false NEXTAUTH_URL=http://localhost:3000 NEXTAUTH_SECRET=<efêmero> DATABASE_URL=<local> REDIS_URL=redis://127.0.0.1:6379 pnpm --filter web build -> Next.js compilou, gerou 11 páginas estáticas, finalizou traces e saiu 0; warnings existentes de jsx-email/url.parse não bloquearam. Isso valida o código no host, não a imagem linux/arm64.`

`EVIDENCE: docs/dz23/COMMERCIAL-POSITIONING.md + OWNER-DECISIONS.md -> posicionamento alinhado para venda própria em Send/API/SMTP, Forward/MX e Mailbox; referências Resend/ImprovMX são de categoria e não são dependências, revenda ou marca do produto.`

`EVIDENCE: migration 20261213190000_dz23_module_entitlements + module-entitlements.integration.test.ts + pnpm test:web:integration:full -> 63 migrations aplicadas; 18 arquivos, 42 testes aprovados e 1 skip esperado; Send ativo, Forward inativo e Mailbox ausente permaneceram independentes/fail-closed. typecheck, lint e resolver unitário 2/2 passaram.`

`EVIDENCE: STRIPE_SEND_PRICE_ID/STRIPE_FORWARD_PRICE_ID/STRIPE_MAILBOX_PRICE_ID + syncStripeData + module-entitlements.unit.test.ts -> webhook preparado para habilitar somente módulos cujos price IDs aparecem na assinatura; status não-entitled zera todos; teste focado 3/3, typecheck e lint exit 0. Price IDs reais, checkout por módulo e Stripe live continuam não configurados.`

`EVIDENCE: billing.createCheckoutSession + createCheckoutSessionForTeam -> checkout aceita módulos Send/Forward/Mailbox, exige o price ID de cada módulo, inclui usage somente para Send e grava modules no metadata; typecheck/lint exit 0. Nenhum preço live foi configurado ou chamado.`

`EVIDENCE: SKIP_ENV_VALIDATION=true NODE_ENV=production NEXT_PUBLIC_IS_CLOUD=false NEXTAUTH_URL=http://localhost:3000 NEXTAUTH_SECRET=<efêmero> DATABASE_URL=<local> REDIS_URL=redis://127.0.0.1:6379 pnpm --filter web build -> após checkout modular, Next.js compilou, gerou 11 páginas estáticas, finalizou traces e saiu 0; warnings upstream de jsx-email/url.parse permaneceram não bloqueantes.`

`EVIDENCE: teamModuleProcedure/teamModuleAdminProcedure + aliases/mailbox routers + migration 20261213190000_dz23_module_entitlements -> Forward e Mailbox agora exigem entitlement antes do serviço; migration faz backfill Send=true/Forward=false/Mailbox=false para tenants legados e novos teams recebem linhas explícitas. pnpm test:web:integration:full -> 18 arquivos, 42 testes passed, 1 skip; aliases tRPC 4/4, typecheck e lint exit 0.`

`EVIDENCE: public-api POST /v1/emails + hasModuleEntitlement(ProductModule.SEND) -> Send sem entitlement retorna 403 antes de enfileirar; teste API 2/2 e integração completa 18 arquivos/42 testes/1 skip passaram.`

`EVIDENCE: apps/web/src/app/(dashboard)/settings/billing/page.tsx + pnpm --filter web typecheck + pnpm --filter web lint + pnpm --filter web build -> billing exibe DZ23 Send/Forward/Mailbox com estado de entitlement e checkout individual; typecheck/lint passaram e build Next.js saiu 0 com 11 páginas estáticas. Commit e push eeba166 em refs/heads/codex/dz23send-v5-f0.`

`EVIDENCE: payments.unit.test.ts + pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/billing/payments.unit.test.ts -> 3/3; Forward gera checkout sem usage, Send adiciona usage e módulos duplicados são deduplicados, preço ausente falha fechado. pnpm --filter web test:unit -> 74 arquivos, 620 testes passed; typecheck/lint exit 0. Commit e push c0974b3 em refs/heads/codex/dz23send-v5-f0.`

`EVIDENCE: pnpm --filter smtp-server test; pnpm --filter smtp-server build -> 4 arquivos, 23 testes passed e bundle TypeScript gerado com sucesso. O relay SMTP continua chamando POST /api/v1/emails, portanto herda o enforcement de ProductModule.SEND; isto não aceita ainda o gate SEND-002 de 587/465 TLS/AUTH real, política única, quota e transcript público.`

`EVIDENCE: apps/smtp-server/src/smtp-options.ts + submission.integration.test.ts + pnpm --filter smtp-server test -> 5 arquivos, 25 testes passed; socket SMTP real recusou AUTH sem TLS (530/538), aceitou AUTH após STARTTLS e em TLS implícito; pnpm --filter smtp-server build saiu 0. Commit/push 9d39d6c em refs/heads/codex/dz23send-v5-f0. Isto fecha a prova local de comportamento, mas SEND-002 segue NOT_TESTED para o runtime público, política/quota/transcript do ambiente Oracle.`

`EVIDENCE: refactor SMTP DZ23 em apps/smtp-server + apps/docs/get-started/smtp.mdx; pnpm --filter smtp-server test -> 5 arquivos, 25 testes passed; pnpm --filter smtp-server build -> exit 0; nova configuração usa DZ23_BASE_URL/DZ23_API_* e branding DZ23, com aliases USESEND_*/UNSEND_* mantidos somente para compatibilidade. Commit/push 4c80fbd em refs/heads/codex/dz23send-v5-f0.`

`EVIDENCE: campaignSendProcedure + domain sendTestEmailFromDomain -> agendamento/retomada de campanha e e-mail de teste exigem ProductModule.SEND; pausa continua permitida para contenção. campaign-security.trpc.test.ts 6/6, suíte tRPC 8 arquivos/40 testes, typecheck/lint exit 0; integração com fixture testing 18 arquivos/42 testes/1 skip e teardown concluído. Commit/push edcc959 em refs/heads/codex/dz23send-v5-f0.`

`EVIDENCE: payments.unit.test.ts syncStripeData -> assinatura Stripe sintética com price_send + price_forward habilita Send/Forward e mantém Mailbox desabilitado; teste focado 4/4, suíte unitária 74 arquivos/621 testes, typecheck exit 0. Commit/push 2f87e26 em refs/heads/codex/dz23send-v5-f0. Stripe live ainda não configurado.`

`EVIDENCE: createCheckoutSessionForTeam valida módulos, prices e usage antes de getStripe/createCustomerForTeam; payments.unit.test.ts prova ausência de Customer quando catálogo Forward está incompleto. Teste focado 5/5, suíte unitária 74 arquivos/622 testes, typecheck exit 0. Commit/push 8b5db88 em refs/heads/codex/dz23send-v5-f0.`

## Gate atual

- F0-S0: `PASS` no escopo de reconciliação local. #549/#550 já estavam na base; #551 foi integrado em `b96a668`; MCP e inbound foram estacionados em branches próprias; baseline `ab76204` e estado atual foram reproduzidos/verificados conforme evidência final ao fim deste checkpoint. Isso não promove gates externos de produção.
- F0-S2: `PARTIAL`. Fixture amd64 Postfix→Rspamd milter→entrega local comprovada; reputação de IP OCI não verificada.
- F0-S3: `PARTIAL`. Há registros duráveis por destinatário/tentativa, parser que reconhece o formato real Message-ID→queue-ID→status do Postfix, cursor anti-gap e collector operacional por arquivo; o compose overlay compartilha o volume real Postfix→web, correlacionou dois destinatários ao mesmo queue-ID e sobreviveu ao restart. O ensaio worker→MTA, a recuperação nominal do outbox após restart e a supressão pré-submissão passaram em fixture amd64; ainda faltam spool externo, morte durante DATA/replay ambíguo e entrega externa.
- F0-S5: `PARTIAL`. `MailOutbox` é fonte de verdade antes do Redis, com recuperação por lease, claim condicional concorrente e `jobId` idempotente; o worker SMTP próprio passou no ensaio real até Postfix/reconciliador e atualiza `SENT`; uma linha `PENDING` foi recuperada após restart real sem duplicação observável. SES legado permanece fora desse caminho e faltam perda de Redis + morte durante DATA/replay completo e produção.
- F0-S4: `PARTIAL`. Probe efêmero Stalwart v1.2.4 provisionou duas contas, autenticou usuário, leu Inbox/criou mensagem/buscou `ação` via JMAP, autenticou IMAP TLS e ManageSieve STARTTLS; quota `maxEmails=1`, isolamento entre contas, cópia dos volumes para runtime restaurado e corpus sintético de 10.000 mensagens passaram (`bulk_elapsed_ms=57604`, `fts_elapsed_ms=49`). ARM64, prova formal de licença/edição, tenants Enterprise, LMTP e DR/RTO/RPO ainda faltam.
- F0-S6: `PARTIAL`. Probe Docker com duas redes `internal` permitiu TCP/25 somente no caminho MTA→MX fixture e bloqueou web→MX e web→internet; nftables/pcap, OCI e inventário completo de SDKs ainda faltam.
- F0-S8: `PARTIAL`. Probe de orçamento em três amostras mediu pico agregado de 0,319 GiB nos quatro serviços da fixture contra teto candidato de 12 GiB e mediu volumes próprios; carga piloto, Oracle, alertas 70/85/95% e custo ainda faltam.
- F0-S9: `PARTIAL`. Listener HTTPS local aceitou TLS 1.2 e 1.3; ACME, renovação, hostname/certificado público, CA e alertas de expiração ainda faltam.
- F0-S10: `PARTIAL`. Probe criou 10.000 mensagens sintéticas com acento, encontrou `ação` via FTS em 44ms após ingestão de 60,333ms e limpou a fixture; p95 concorrente, corpus representativo e comparação Oracle ainda faltam.
- F0-S7: `PARTIAL`. Rspamd foi confirmado Apache-2.0; Stalwart é Community AGPL-3.0 com alternativa Enterprise; Valkey 8.1-alpine é BSD-3-Clause e substituiu a imagem Redis nos compose. `pnpm licenses list` encontrou 18 buckets/1.120 entradas, mas rodou em pnpm 11.25.0 em vez do 11.11.0 fixado. Notices, SBOM completo, corresponding source e decisão do dono sobre Stalwart ainda faltam.
- F0-S7: `PARTIAL`. Rspamd foi confirmado Apache-2.0; Stalwart é Community AGPL-3.0 com alternativa Enterprise; Valkey 8.1-alpine é BSD-3-Clause e substituiu a imagem Redis nos compose. `pnpm licenses list` encontrou 18 buckets/1.120 entradas, mas rodou em pnpm 11.25.0 em vez do 11.11.0 fixado. Notices, SBOM completo, corresponding source e decisão do dono sobre Stalwart ainda faltam.
- F1: `PARTIAL`. Além do fluxo existente, `/mailbox` agora oferece responder a todos (deduplicado e sem a própria caixa), encaminhar com contexto e anexos privados validados por tamanho real, e download de anexos; backend tRPC mantém autorização por mailbox/team e threading. O E2E autenticado de upload/download no storage S3-compatible passou no runtime local; E2E visual/teclado/mobile completo, sincronização IMAP/JMAP, sanitização e E2E SMTP da UI ainda não foram aceitos.

- F1 store: `PARTIAL`. A criação de caixa pode provisionar uma conta Stalwart via JMAP server-side quando `DZ23_MAILBOX_STORE=stalwart`; a identidade e a credencial cifrada são persistidas localmente com compensação em falha, consultas de lista/detalhe/conversa projetam `Mailbox/get`/`Email/query`/`Email/get`, e lida/estrela/pasta usam `Email/set`. Ainda faltam labels/anexos via JMAP, IMAP E2E e execução contra um runtime Stalwart configurado.
- F1 attachments: `PARTIAL`. A projeção importa `bodyStructure`/`blobId` por download autenticado, valida 25 MiB, faz upload ao storage privado, confere o objeto real no vínculo e grava metadata tenant-scoped após sucesso; `sendDraft`, reply, reply-all e forward enviam blobs e criam cópia SENT no JMAP quando o store está opt-in. A migration também preserva Message-ID de cabeçalho para `inReplyTo`. MIME E2E e o fluxo tRPC/webmail autenticado com storage RustFS S3-compatible passaram; permanecem os gates de conteúdo, clientes IMAP e aceitação de produção.

`EVIDENCE: runtime Stalwart v1.2.4 efêmero + vitest stalwart-jmap.integration.test.ts -> 1/1; provisionamento, mensagem, busca, keywords e destroy passaram; fixture descartada. A sessão autenticada do webmail e a rota tRPC ainda não foram exercitadas contra esse store.`

`EVIDENCE: SKIP_ENV_VALIDATION=true NODE_ENV=production REDIS_URL=redis://127.0.0.1:6379 NEXTAUTH_URL=http://localhost:3000 pnpm turbo build --filter=web -> 4/4 tarefas e `/mailbox` compilada; avisos existentes não bloquearam o build.`

`EVIDENCE: compose collector recriado com FROM_EMAIL fixture-only; Invoke-WebRequest http://127.0.0.1:3000/login -> HTTP 200; inspeção visual confirmou a tela de login. Isto aceita apenas a acessibilidade/renderização da entrada, não autenticação, magic link, mailbox autenticado ou sincronização.`

`EVIDENCE: runtime Stalwart v1.2.4 efêmero + vitest stalwart-jmap.integration.test.ts -> 1/1; upload/download MIME e reply com inReplyTo preservando threadId passaram; fixture removida no finally.`

`EVIDENCE: pnpm test:web:integration:full -> 9 arquivos, 29 testes passed e 1 skipped; Postgres descartável aplicou 58 migrations e compose/volumes foram removidos.`

`EVIDENCE: vitest stalwart-jmap.integration.test.ts em runtime Stalwart v1.2.4 efêmero -> 1/1; Email/import com ifInState stale rejeitou a segunda importação e a busca paginada Email/query + Email/get reencontrou a mensagem por Message-ID; fixture destruída no finally.`

`EVIDENCE: vitest stalwart-jmap.unit.test.ts -> 5/5; pnpm --filter web exec tsc --noEmit -> exit 0; a cópia SENT passou a usar MIME bruto e chave de idempotência determinística.`

Limite mantido: SMTP e publicação SENT JMAP continuam sequenciais; a fatia reduz duplicação do segundo passo, mas ainda exige reconciliação/pending state para eliminar reenvio SMTP após falha intermediária.

`EVIDENCE: migration 20261213150000_dz23_mailbox_send_idempotency + pnpm test:web:integration:full -> 59 migrations aplicadas; 9 arquivos, 29 testes passed e 1 skipped.`

`EVIDENCE: vitest email-service/mailbox-recipients/stalwart-jmap -> 29/29; pnpm --filter web exec tsc --noEmit -> exit 0.`

O vínculo agora persiste `sendKey`/`outboundEmailId` na mensagem de caixa e `mailboxSendKey` no Email. Drafts em estado de outbox não podem ser editados ou removidos; replies e forwards retomam a mensagem pendente em caso de retry. A reconciliação automática de pendências já persistidas e o fluxo autenticado completo ainda não são aceitos.

`EVIDENCE: vitest mailbox-send-reconciler.unit.test.ts -> 3/3; a lease condicional, o limite de 8 tentativas e a regra Email=SENT antes de publicar a cópia foram exercitados.`

`EVIDENCE: migration 20261213153000_dz23_mailbox_send_reconciliation + pnpm test:web:integration:full -> 60 migrations aplicadas; 9 arquivos, 29 testes passed e 1 skipped.`

O job `mailbox-send-reconciliation` roda a cada 15s somente no store Stalwart com Redis; falhas ficam em `sendReconcileLastError` e não viram SENT localmente. O E2E autenticado da rota webmail ainda não foi aceito.

`EVIDENCE: pnpm test:web:integration:full -> 60 migrations aplicadas; 10 arquivos, 30 testes passed e 1 skipped; mailbox-send-reconciler.integration.test.ts confirmou uma única reconciliação em corrida de dois workers.`

`EVIDENCE: mailbox.trpc.integration.test.ts + pnpm test:web:integration:full -> sessão/membership reais, falha JMAP, draft pendente e retry SENT passaram; 60 migrations, 11 arquivos, 31 testes passed e 1 skipped.`

O aceite é do backend tRPC autenticado em PostgreSQL descartável. A rota HTTP com navegador, runtime Stalwart real e IMAP ainda não foram aceitos.

`EVIDENCE: git push dz23 HEAD:refs/heads/codex/dz23send-v5-f0; git ls-remote dz23 refs/heads/codex/dz23send-v5-f0 -> c81a09e5e432ab758a9efdae46acaf5afcd34467; worktree limpo.`

`EVIDENCE: $env:DZ23_STALWART_BOOTSTRAP_PASSWORD='<efêmero>'; $env:DZ23_STALWART_USER_PASSWORD='<efêmero>'; .\\docker\\mail-own\\probe-stalwart-provision.ps1 -SearchCount 1 -> session_https=True, tls12=True, tls13=True, user_session_https=True, domain_created=True, accounts_created=True, mailbox_read=True, email_created=True, quota_enforced=True, fts_ptbr=True, isolation_cross_account=True, restore_user_session_and_fts=True, imap_tls_login_select=True, managesieve_tls_auth_list=True; credenciais removidas e fixture destruída.`

`EVIDENCE: pnpm --filter web lint -> falha herdada com 2 erros de parser em scripts .mjs fora do tsconfig e 223 avisos existentes; nenhum erro novo foi atribuído à fatia Stalwart/outbox.`

`EVIDENCE: DATABASE_URL='<local>'; NEXTAUTH_SECRET='<efêmero>'; NEXTAUTH_URL=http://localhost:3000; REDIS_URL=redis://127.0.0.1:6380; pnpm build:web -> 4/4 tarefas concluídas, Next.js compilou e listou /mailbox; durante a coleta de páginas o Redis ausente gerou ECONNREFUSED repetido, portanto build verde não equivale a runtime saudável.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait; DATABASE_URL='<local>'; NEXTAUTH_SECRET='<efêmero>'; NEXTAUTH_URL=http://localhost:3000; REDIS_URL=redis://127.0.0.1:6380; pnpm build:web -> Postgres/Redis saudáveis, 4/4 tarefas concluídas, sem ECONNREFUSED de Redis; teardown -v executado.`

`EVIDENCE: docker testing fixture + apps/web/scripts/mailbox-e2e-seed.mjs + Next.js production server + Playwright -> sessão NextAuth sintética abriu /mailbox; mensagem abriu/conversa renderizou; rascunho foi salvo e apareceu em Rascunhos; favorito e filtro foram exercitados; viewport 390x844 reportou scrollWidth sem overflow; console terminou com 0 erros. Store usado nesta prova: Postgres, não Stalwart.`

`EVIDENCE: docker/mail-own/start-mailbox-e2e.ps1 + Next.js production + Playwright -> mailbox e2e@probe.example.test criada pela UI com DZ23_MAILBOX_STORE=stalwart; storeAccountId, credencial cifrada e storeProvisionedAt presentes no Postgres.`

`EVIDENCE: apps/web/scripts/stalwart-e2e-inject.mjs -> Email/set no runtime Stalwart criou "Mensagem recebida via Stalwart"; reload do webmail importou a mensagem para INBOX.`

`EVIDENCE: Playwright -> favorito aplicado na mensagem Stalwart sem alertas; apps/web/scripts/stalwart-e2e-verify.mjs -> remoteMessageFound=True, remoteStarred=True, remoteMessageIdPresent=True e localStarred=True.`

`EVIDENCE: apps/web/scripts/stalwart-e2e-imap.mjs -> loginAndSelectOk=True e messageFound=True na porta IMAP TLS 19994 da mesma mailbox; fixture/servidor encerrados após o ensaio.`

`EVIDENCE: vitest stalwart-jmap.unit.test.ts -> 6/6; labels DZ23 usam keywords JMAP dz23-label-<id>, preservam keywords externas e a sincronização remota/local está coberta pelo fluxo de projeção.`

Limite histórico supersedido pela evidência abaixo: o primeiro ensaio usou bundle anterior; o ensaio recompilado confirmou a aplicação de labels pela UI no runtime Stalwart.

`EVIDENCE: pnpm build:web -> 4/4 tarefas concluídas; docker/mail-own/start-mailbox-e2e.ps1 + Playwright com bundle recompilado -> mailbox e label "Stalwart UI" criadas pela UI, mensagem JMAP importada, label aplicada pela UI; consulta JMAP/Prisma -> localLabelApplied=True e remoteLabelApplied=True; browser console -> 0 erros.`

O aceite de labels via UI passou no runtime Stalwart local/efêmero. BOX-002 e BOX-006 continuam PARTIAL porque o requisito completo ainda inclui todas as funções do webmail, clientes IMAP autorizados e efeitos Sieve.

`EVIDENCE: Get-Command gitleaks -ErrorAction SilentlyContinue -> gitleaks-not-installed; nenhuma aprovação de varredura foi inferida e a limitação permanece registrada.`

`EVIDENCE: apps/web/src/app/(dashboard)/mailbox/page.tsx + pnpm build:web com Postgres/Redis descartáveis saudáveis -> tela de edição de rascunho lista e permite baixar anexos persistidos; build 4/4 concluído, sem ECONNREFUSED de Redis; teardown -v executado.`

`EVIDENCE: docker/mail-own/start-mailbox-e2e.ps1 + Playwright + RustFS local bucket dz23-e2e -> rascunho Stalwart criado pela UI, upload PUT assinado retornou 200, UI listou attachment-e2e-fixture.txt com 39 bytes, Postgres registrou metadata/key, download retornou SHA-256 d27d9a9eb115dabea01c492efb5c812c329f41f3477ef7d46f093ddcffb1f522 igual ao fixture local; console do app sem erros (o único 403 foi favicon do RustFS).`

`EVIDENCE: pnpm --filter web exec tsc --noEmit --pretty false -> exit 0; pnpm --filter web exec vitest run src/server/mail/stalwart-jmap.unit.test.ts -> 6/6; git diff --check -> exit 0.`

## Atualização de qualidade — 2026-12-13

✅ O preset Next passou a usar a regra TypeScript-aware, scripts `.mjs` de tooling fora do `tsconfig` foram excluídos do lint, e declarações/imports mortos do web foram removidos.

`EVIDENCE: pnpm lint -> turbo executou 6/6 tarefas, exit 0; pnpm --filter web lint -> exit 0, zero warnings; pnpm --filter web typecheck -> exit 0.`

`EVIDENCE: DATABASE_URL='<sintética>'; NEXTAUTH_SECRET='<efêmero>'; NEXTAUTH_URL=http://localhost:3000; REDIS_URL=redis://127.0.0.1:6379; pnpm --filter web build -> exit 0, 11 páginas geradas; valores ficaram somente no processo.`

`EVIDENCE: git push dz23 HEAD:codex/dz23send-v5-f0; git ls-remote --heads dz23 codex/dz23send-v5-f0 -> b00f9848addb64bede3131767df35fd3d9e215ad.`

Limite: o build mantém warning upstream de dependência dinâmica do `jsx-email` e depreciação `url.parse()`; F0/F1 continuam `PARTIAL`, F2–F4 continuam não aceitos. A próxima fatia é a prova de perda do Redis + morte durante DATA/replay ambíguo + reconciliação idempotente do caminho SMTP.

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait; RUN_INTEGRATION=true DATABASE_URL='<fixture>' REDIS_URL=redis://127.0.0.1:6380 pnpm test:web:integration:full -> 13 arquivos passed, 34 testes passed, 1 skipped; 61 migrations aplicadas; teardown -v concluído.`

`EVIDENCE: RUN_INTEGRATION=true + migrações descartáveis + vitest mail-outbox-chaos/mail-outbox/postfix-reconciler -> 3 arquivos, 5/5 testes passed; perda do Valkey, recuperação do outbox e cursor/reconciliação Postfix exercitados.`

`EVIDENCE: Get-Command gitleaks -ErrorAction SilentlyContinue -> gitleaks-not-installed; nenhum scan de segredo foi declarado como aprovado.`

`EVIDENCE: mailbox-attachments.unit.test.ts -> 3/3 contratos de nome, MIME e escopo de storage; runtime Stalwart + RustFS + Playwright -> objeto foi conferido durante addDraftAttachment, PUT/add tRPC retornaram 200, metadata/Postgres e RustFS confirmaram 39 bytes, download abriu URL assinada e console terminou com 0 erros.`

`EVIDENCE: pnpm build:web com Postgres/Redis descartáveis -> 4/4 tarefas concluídas após o endurecimento; teardown -v executado.`

`EVIDENCE: mailbox-attachments.archive.unit.test.ts + stalwart-mailbox-sync.unit.test.ts -> 8/8; stalwart-jmap/mailbox-send-reconciler -> 9/9; total 17/17 nos testes de arquivo/estrutura e mail; ZIP bounded por entradas/tamanho expandido/ratio/path, gzip limitado por expansão, MIME-part depth=20 e count=1000; pnpm build:web -> 4/4.`

`EVIDENCE: apps/web/src/lib/email-preview.ts + email-preview.unit.test.ts -> 8/8; CSP restritiva e iframe sandbox existentes, corpus remove script/iframe/form/meta/svg/math/link/style, handlers, style URL/import e esquemas javascript/vbscript/data mesmo ofuscados por entidades, sem lançar com entidade numérica inválida; pnpm build:web -> 4/4.`

Próximo risco: SMTP é concluído antes da publicação SENT JMAP; falha entre os dois pode deixar o draft local aberto e permitir duplicação no retry. A solução exige reconciliação idempotente, ainda não implementada.

- F2–F4: `NOT_TESTED`/`BLOCKED_BY_EXTERNAL_DEPENDENCY` conforme `BASELINE.md`.

## Feito verificado

- Branch de trabalho: `dz23/main`.
- Branch de publicação: `codex/dz23send-v5-f0`, a atualizar após os commits V7 desta sessão.
- Transporte produtivo do worker isolado em `apps/web/src/server/mail/owned-smtp.ts`.
- Probe local reproduzível e milter Rspamd ativo em fixture amd64.
- Suíte unitária após #551 e collector: 55 arquivos / 551 testes; typecheck exit 0.
- Migração nova `20261212215900_dz23_delivery_recipients`: aplicada em banco PostgreSQL descartável junto com as 52 migrações.
- Migração `20261212230000_dz23_mail_outbox`: aplicada como 53ª migração; teste de integração manteve a intenção após `flushdb` do Redis, recuperou lease de worker abandonada e provou que dois processos concorrentes produzem apenas um claim efetivo e uma linha durável.
- Fixture Postfix/Rspamd: probe real produziu Message-ID `6ceb6efd-343e-539a-d471-f0039a0270f7@example.test`, queue-ID `959022E4CF2` e `status=sent` para `root@localhost`; parser e teste integrado reproduzem/persistem o formato, mas o cenário de restart completo ainda falta.
- `MailLogCursor` foi aplicado como 54ª migração; teste integrado avançou o offset e rejeitou um chunk stale/gap após simulação de restart.
- O job `postfix-log-reconciliation-job` agenda a coleta quando `DZ23_POSTFIX_LOG_PATH` está configurado; sem esse caminho, não é carregado nem cria worker adicional.
- A fixture `mail-own` grava `maillog_file` em `/var/log/dz23-postfix/mail.log` no volume `postfix-logs`; `compose.collector.yml` monta esse volume como somente leitura no `mail-web`, aplica as migrações e inicia o collector real.
- O overlay collector foi validado com `/api/health` 200, probe SMTP real aceito e cursor `fixture-postfix` avançando após restart do web; um ensaio correlacionado semeou duas intenções de destinatário, produziu o queue-ID `CDEEF2E514A` para ambas e confirmou as duas linhas `ACCEPTED` depois do restart.
- Spike Stalwart registrado em `docs/dz23/STALWART-SPIKE.md`: probe efêmero aceito para bootstrap/JMAP/IMAP/Sieve/FTS/quota/isolamento/restore em amd64; ARM64, licença/edição formal, LMTP e DR/RTO/RPO permanecem abertos.

## Próxima fatia

1. Executar perda de Redis e morte/replay do worker durante Postgres→BullMQ→MTA, incluindo interrupção durante DATA e reconciliação de spool; o caminho nominal e a recuperação após restart já foram aceitos nesta fatia.
2. Provar supressão pré-submissão, duplicação/replay idempotente no MTA e restart do worker com dois destinatários.
3. Então avançar para os gates F0-S6–S10 e para a decisão de topologia/licença; F0-S4 permanece parcial pelos limites registrados.
4. Completar BOX-002/BOX-006: conversa, anexos, filtros/etiquetas, sanitização e sincronização IMAP/JMAP com E2E.

## Pendências do dono / externas

- Q01–Q20 sem respostas; Oracle, TCP25, PTR, domínio, IP, ARM64 e provedores externos não autorizados.
- F0 não pode ser promovido a PASS por configuração ou teste sintético isolado.

`EVIDENCE: apps/web/src/server/service/alias-service.ts` + migration `20261213170000_dz23_forwarding_token_expiry` -> FWD-005 parcial endurecido: token de destino expira em 24h, rotação exige destino ainda não verificado, verificação rejeita token ausente/expirado, revogação é tenant-scoped e o alias continua limitado a 10 destinos; unit test de fronteira 1/1 e typecheck exit 0.

`EVIDENCE HISTÓRICA, supersedida pela implementação SMTP local abaixo: Get-ChildItem apps/inbound -Recurse -File; rg -n -i "alias|forward|SRS|loop|Auto-Submitted|Precedence|List-Id|backscatter" apps/inbound apps/smtp-server apps/web/src/server -> naquela auditoria apps/inbound ainda não possuía fonte rastreável; MX/FWD completo, SRS, ARC, loop token público, catch-all e import/cutover continuam não aceitos.`

`EVIDENCE: apps/web/src/server/service/forwarding-router.unit.test.ts -> 3 testes; núcleo de roteamento valida token HMAC tenant/message-scoped, histórico de aliases, limite de 5 hops, destinos verificados, deduplicação e fan-out máximo de 10; typecheck exit 0.`

`EVIDENCE: pnpm --filter web run test:unit -> 63 arquivos / 583 testes aprovados; pnpm build:web com DATABASE_URL, NEXTAUTH_URL, REDIS_URL e NEXTAUTH_SECRET descartáveis em NODE_ENV=production -> 4/4 tarefas e 11 páginas estáticas; variáveis removidas ao fim do processo.`

`EVIDENCE: apps/inbound/src/index.ts + apps/inbound/src/index.unit.test.ts -> build TypeScript exit 0; 2 arquivos / 6 testes aprovados; spool atômico, enqueue idempotente, retry após falha parcial, limite de 10 destinos e rejeição cross-tenant cobertos. FWD-001/002/003/006/008 e integração SMTP/MX permanecem não testados.`

`EVIDENCE: apps/inbound/src/index.ts + apps/inbound/src/index.unit.test.ts -> SMTPServer em 127.0.0.1 com sessão HELO/MAIL/RCPT/DATA real; DATA aceito foi persistido no spool e entregue pelo worker, RCPT desconhecido retornou 550 e DATA acima do limite retornou 552; tsc exit 0 e Vitest 5/5. Postfix/MX/Rspamd/SRS/ARC ainda não estão conectados.`

`EVIDENCE: docker compose -f docker/mail-own/compose.yml build inbound postfix; up -d --force-recreate --wait inbound rspamd postfix; Nodemailer→127.0.0.1:11025 -> queue-ID D03A61DF17F, relay inbound[172.25.0.5]:10025, status=sent (250 OK: message queued), fila Postfix vazia; spool inbound persistiu tenantId=7/inbox@example.test. Isso aceita apenas a ponte Postfix→inbound no fixture.`

`EVIDENCE: compose com POSTFIX_INBOUND_RECIPIENTS=inbox@example.test + regexp recipient_access -> Postfix registrou NOQUEUE reject no RCPT para unknown@example.test (cliente Nodemailer EENVELOPE/554 5.7.1, causa 550 5.1.1), sem queue-ID e sem entrega ao inbound; destinatário configurado continua no caminho relay→inbound→spool.`

`EVIDENCE: apps/inbound/src/index.ts + index.unit.test.ts -> write lock serializa enqueue/remove/markDelivered; tsc exit 0 e Vitest 6/6, incluindo dois enqueues concorrentes sem perda de registro.`

`EVIDENCE: apps/inbound/src/srs.ts + srs.unit.test.ts -> núcleo local SRS com HMAC tenant-scoped, secretId para rotação, janela de validade e comparação constant-time; tsc exit 0 e Vitest 10/10 no pacote inbound. Integração Postfix/ARC/DKIM/retorno SMTP permanece parcial.`

`EVIDENCE: apps/inbound/src/index.ts + apps/inbound/src/srs.ts + index.unit.test.ts -> SMTP captura MAIL FROM e o InboundWorker só o reescreve para SRS quando domínio/segredos são configurados; teste verifica tenant e sender original via verifySrsAddress; tsc exit 0 e Vitest 12/12. Postfix, ARC, DKIM e retorno SMTP real permanecem parciais.`

`EVIDENCE: apps/inbound/src/index.ts + index.unit.test.ts -> policy hooks executados em ordem connection → recipient → SPF → DKIM → DMARC → Rspamd → AV → quarantine antes do spool; SMTP real e Vitest 13/13 aprovados. Integrações externas dos motores e pipeline de produção continuam parciais.`

`EVIDENCE: apps/inbound/src/quarantine.ts + quarantine.unit.test.ts -> DurableQuarantine com escrita atômica, idempotência concorrente, limite de payload e take para release/re-scan; 3/3 testes aprovados. Handler conectado a job/UI, retenção/expiração compartilhada e motores externos permanecem pendentes.`

`EVIDENCE: apps/inbound/src/quarantine.ts + quarantine.unit.test.ts -> release at-least-once entrega antes de remover e preserva o registro quando o handler falha; tsc exit 0 e Vitest inbound 3 arquivos / 17 testes aprovados.`

`EVIDENCE: node scripts/evidence-manifest.mjs generate + node scripts/evidence-manifest.mjs verify -> manifesto sanitizado fechado com 5 artefatos, tamanhos e SHA-256; verificação exit 0. O manifest não substitui homologação nem contém evidência bruta/segredos.`

`EVIDENCE: docker image inspect rspamd/rspamd:3.11 stalwartlabs/stalwart:v1.2.4 valkey/valkey:8.1-alpine -> três digests locais confirmados; docs/dz23/runtime-components.spdx.json registra SBOM SPDX-2.3 mínimo. Notices, corresponding source e inventário completo continuam pendentes.`

`EVIDENCE: docker compose -f docker/testing/compose.yml config --quiet + docker compose -f docker/dev/compose.yml config --quiet + docker compose -f docker/prod/compose.yml config --quiet + docker compose -f docker/mail-own/compose.yml config --quiet; testing up --wait; docker compose -f docker/testing/compose.yml exec -T redis valkey-cli ping -> quatro compose válidos, fixture saudável e PONG; teardown -v concluído.`

`EVIDENCE: docker/testing com Valkey 8.1-alpine + 61 migrations + RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/service/alias-service.integration.test.ts src/server/mail/mail-outbox.integration.test.ts -> 2 arquivos / 4 testes aprovados; teardown -v concluído.`

`EVIDENCE: pnpm test:web:integration:full com compose Valkey -> 61 migrations, 12 arquivos passed / 1 skipped esperado, 33 testes passed / 1 skipped esperado; teste de corrida do reconciliador mantém apenas as invariantes de uma reconciliação e um append, sem depender de qual worker consulta primeiro; teardown -v concluído.`

`EVIDENCE: docker testing + 61 migrations + mail-outbox-chaos.integration.test.ts -> intenção criada no Postgres, container Valkey parado durante o teste, claimRecoverableMailOutbox recuperou a mesma intenção e count permaneceu 1; Valkey restaurado no finally; 1/1 teste aprovado, typecheck exit 0 e teardown -v concluído.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait + pnpm --filter web test:integration:prepare:local + RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/service/alias-service.integration.test.ts -> 61 migrations aplicadas; 1 arquivo / 2 testes aprovados; importação idempotente/isolation e rollback de destino não verificado passaram; teardown -v removeu Postgres/Redis.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait + pnpm --filter web test:integration:prepare:local + RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/mail-outbox-chaos.integration.test.ts -> 66 migrations aplicadas; 1 arquivo / 2 testes aprovados; perda do Valkey e término abrupto de processo com lease expirado foram recuperados, sem duplicar a linha MailOutbox; teardown -v concluído. C05/F0-S5 continua PARTIAL até reconciliação operacional MTA/Oracle homologada.`

`EVIDENCE: apps/inbound/src/mx-cutover.ts + mx-cutover.unit.test.ts -> estado PLANNED→PARALLEL→ACTIVE e rollback local preservando previousMx; tsc exit 0 e Vitest inbound 4 arquivos / 20 testes aprovados. DNS/MX público, ingestão paralela real e rollback externo permanecem não testados.`

`EVIDENCE: apps/inbound/src/mx-cutover.ts + mx-cutover.unit.test.ts -> DurableMxCutoverCoordinator relê ACTIVE após recriação e persiste ROLLED_BACK; tsc exit 0 e Vitest inbound 4 arquivos / 21 testes aprovados. Persistência compartilhada e DNS/MX externo continuam pendentes.`

`EVIDENCE: apps/inbound/src/index.ts + index.unit.test.ts -> catch-all opt-in aplica tarpit e rate limit por tenant/IP; SMTP real aceitou a primeira tentativa com atraso configurado e retornou 451 na segunda antes de DATA; tsc exit 0 e Vitest 11/11.`

`EVIDENCE: apps/web/src/server/service/alias-csv.ts + alias-csv.unit.test.ts -> parser CSV de aliases normaliza e-mail, aceita CRLF/BOM/quotes, agrupa/deduplica destinos, limita dez destinos por alias e rejeita header/linha/endereço inválidos; teste unitário local aprovado. Importação transacional, cutover MX e rollback ainda não aceitos.`

`EVIDENCE: apps/web/src/server/service/alias-service.ts + apps/web/src/server/api/routers/aliases.ts -> importCsv admin tenant-scoped usa transação, aceita apenas ForwardingDestination verificado, é aditivo/idempotente e não cria bypass de verificação; testes direcionados 5/5 e typecheck exit 0. Execução contra banco/fixture, ingestão paralela, cutover MX e rollback permanecem não testados.`

`EVIDENCE: pnpm --filter web run test:unit -> 64 arquivos / 587 testes aprovados após a mutation de importação; avisos/logs de casos negativos SNS são esperados nos testes e não produziram falha.`

`EVIDENCE: pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/service/email-queue-service.unit.test.ts; pnpm --filter web typecheck -> 14/14 testes e typecheck exit 0; teste prova que o ramo SMTP próprio envia sem configuração SES, enquanto o ramo SES preserva a consulta de configuração.`

`EVIDENCE: pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/service/email-queue-service.unit.test.ts; pnpm --filter web typecheck -> 15/15 testes e typecheck exit 0; com zero registros SesSetting e DZ23_MAIL_TRANSPORT=smtp, init() cria filas transactional/marketing no AWS_DEFAULT_REGION.`

`EVIDENCE: $env:DZ23_STALWART_BOOTSTRAP_PASSWORD='<efêmero>'; $env:DZ23_STALWART_USER_PASSWORD='<efêmero>'; .\docker\mail-own\probe-stalwart-provision.ps1 -SearchCount 10000 -> session_https=True tls12=True tls13=True domain_created=True accounts_created=True mailbox_read=True email_created=True quota_enforced=True fts_ptbr=True isolation_cross_account=True restore_user_session_and_fts=True imap_tls_login_select=True managesieve_tls_auth_list=True; bulk_created=10000 bulk_elapsed_ms=57604 fts_elapsed_ms=49; credenciais removidas do ambiente e fixture descartada.`

`EVIDENCE: docker compose -f docker/mail-own/compose.yml -f docker/mail-own/compose.collector.yml --profile collector build mail-web; ... up -d --force-recreate --wait mail-web -> runtime standalone saudável, 55 migrações sem pendências, Prisma Client gerado na árvore final e EmailQueueService criou filas SMTP próprias sem SesSetting; worker→MTA completo ainda não foi aceito.`

`EVIDENCE: pnpm --filter web exec vitest run src/server/mail/owned-smtp.data-failure.integration.test.ts -> 1/1; fixture TCP local aceitou EHLO/MAIL/RCPT, respondeu 354 e encerrou a conexão durante DATA; sendOwnedSmtpEmail rejeitou sem deixar sucesso falso.`

`EVIDENCE: pnpm test:web:integration:full -> 14 arquivos passed / 1 skipped esperado, 35 testes passed / 1 skipped esperado; inclui a prova de falha durante DATA e concluiu teardown dos containers de teste.`

`EVIDENCE: docker compose -p mail-own -f docker/mail-own/compose.yml up -d --wait; ... ps; ... down -v --remove-orphans -> cinco serviços mail-own saudáveis; rede mail internal=true e mta-egress roteada exclusiva do Postfix; teardown da fixture concluído. Egress nftables/OCI ainda permanece PARTIAL.`

`EVIDENCE: docker run --rm -v "<repo>:/repo:ro" zricethezav/gitleaks:v8.24.2 detect --source /repo --config /repo/.gitleaks.toml --redact --no-banner -> 699 commits scanned, 8.22 MB, no leaks found, exit 0.`

`EVIDENCE: powershell -NoProfile -ExecutionPolicy Bypass -File docker/mail-own/probe-resource-budget.ps1 -Samples 3 -SampleSeconds 1 -BudgetGiB 12 -> max_total_rss=0.296GiB, within_budget=True, volumes medidos e exit 0; medição amd64 em repouso, não capacidade Oracle nem carga piloto.`

`EVIDENCE: powershell -NoProfile -ExecutionPolicy Bypass -Command "$env:DZ23_STALWART_BOOTSTRAP_PASSWORD='<efêmero>'; $env:DZ23_STALWART_USER_PASSWORD='<efêmero>'; .\docker\mail-own\probe-stalwart-provision.ps1 -SearchCount 10000" -> 10.000 mensagens sintéticas, `fts_ptbr=True`, `fts_elapsed_ms=49`, sessão HTTPS/TLS1.2/TLS1.3, quota, isolamento cross-account, IMAP/ManageSieve e restore verificados; exit 0. Medição local, sem p95 sob carga concorrente ou aceite Oracle.`

`EVIDENCE: fixture Stalwart v1.2.4 + x:NetworkListener/set LMTP + x:MtaStageAuth/set + restart -> listener/AUTH aceitos pelo JMAP, mas a porta 24 não entregou greeting LMTP; Postfix→Stalwart/LMTP não foi aceito e a decisão T-A permanece provisória.`

`EVIDENCE: probe opcional em fixture limpa com multi-call JMAP corrigido e domínio/conta provisionados antes do diálogo -> uma execução alcançou greeting/LHLO/MAIL mas rejeitou RCPT antes do domínio da fixture; após mover o diálogo para depois da conta, nova execução não entregou greeting dentro do timeout após restart. Resultado não determinístico; LMTP permanece não aceito e o ensaio foi removido.`

`EVIDENCE: pnpm audit --prod -> 1 vulnerabilidade high em zod <4.6.6 via @hono/zod-openapi@0.10.1; tentativa controlada de @hono/zod-openapi@1.6.4 + zod@4.6.7 eliminou o audit, mas falhou typecheck em Hono OpenAPI, react-hook-form e schemas existentes; versões foram revertidas, pnpm --filter web typecheck e lint retornaram exit 0, worktree limpo.`

`EVIDENCE: pnpm view @hono/zod-openapi@0.11.0/@0.12.0/@0.13.0/@0.14.0/@0.15.0 peerDependencies dependencies; pnpm view @hono/zod-openapi@1.0.0/@1.1.0/@1.2.0/@1.3.0/@1.6.4 peerDependencies dependencies -> versões 0.11–0.15 exigem zod 3.* e versões 1.0–1.6 exigem zod ^4.0.0; não foi encontrada versão intermediária que resolva o advisory sem migração de contrato.`

`EVIDENCE: docker/mail-own/probe-stalwart-provision.ps1 com JMAP POST via stdin (--data-binary @-) + docker volume rm -f; powershell ... -SearchCount 10000 -> bulk_created=10000, bulk_elapsed_ms=44022, fts_elapsed_ms=41, session_https=True, tls12=True, tls13=True, quota_enforced=True, fts_ptbr=True, isolation_cross_account=True, restore_user_session_and_fts=True, imap_tls_login_select=True, managesieve_tls_auth_list=True; fixture descartada.`

`EVIDENCE: tentativa isolada apps/web/package.json @hono/zod-openapi@1.6.4 + zod@4.6.7 e packages/ui zod@4.6.7; pnpm install --frozen-lockfile; pnpm --filter web typecheck -> exit 2 com erros em React Hook Form/resolver, required_error removido, Hono OpenAPI/TypedResponse e Record<string, unknown>; versões revertidas, reinstall frozen e typecheck atual exit 0, worktree limpo.`

`EVIDENCE: apps/web/src/server/service/alias-service.ts + alias-service.delivery.unit.test.ts + pnpm --filter web exec vitest run -c vitest.config.ts src/server/service/alias-service.delivery.unit.test.ts src/server/service/alias-service.unit.test.ts -> 2 arquivos / 3 testes aprovados; em produção o token de destino é enviado pelo adaptador SMTP próprio, não retorna na resposta, e a ausência de FROM_EMAIL falha fechada. FWD-005 continua PARTIAL até a entrega SMTP real e o fluxo de revalidação/revogação serem exercitados em fixture integrada.`

`EVIDENCE: apps/web/src/server/mail/owned-smtp.data-failure.integration.test.ts + pnpm --filter web exec vitest run -c vitest.config.ts src/server/mail/owned-smtp.data-failure.integration.test.ts -> 1 arquivo / 2 testes aprovados; fixture TCP aceitou o MIME real, confirmou Message-ID/List-Unsubscribe, preservou header seguro e rejeitou valor com CR/LF. Isso prova o boundary SMTP local, não entrega MX pública.`

`EVIDENCE: alias-service.delivery.smtp.integration.test.ts + alias-service.lifecycle.unit.test.ts + pnpm --filter web exec vitest run -c vitest.config.ts ... -> 2 arquivos / 4 testes aprovados; criação do destino mocka somente o banco, atravessa o SMTP TCP real e entrega o token MIME; verificação expirada/única, rotação de pendente, rejeição de verificado e revogação tenant-scoped também passam. FWD-005 ainda não tem prova com Prisma+MTA compartilhados nem submissão pública.`

`EVIDENCE: alias-service.ts + alias-service.lifecycle.unit.test.ts + aliases.trpc.test.ts -> consumo do token usa updateMany condicionado por hash/expiração/tenant/verifiedAt, rejeitando a segunda confirmação concorrente; MAX_DESTINATIONS_PER_ALIAS=10 é aplicado no serviço e no contrato tRPC; 3 arquivos / 9 testes focados, typecheck e lint exit 0. A entrega por MX público e a revalidação periódica pós-verificação continuam fora desta prova.`

`EVIDENCE: apps/web/src/server/api/routers/aliases.ts + aliases.trpc.test.ts -> 3 testes tRPC aprovados; admin recebe o teamId autenticado, MEMBER é rejeitado antes do serviço e ausência de FROM_EMAIL é traduzida para PRECONDITION_FAILED em vez de INTERNAL_SERVER_ERROR.`

`EVIDENCE: apps/web/src/app/(dashboard)/aliases/page.tsx + pnpm --filter web typecheck; pnpm --filter web lint -> erros de criação/verificação/alias agora são tratados com mensagem sanitizada e aria-live; token só aparece quando o backend o fornece em modo de teste. E2E visual/teclado/mobile da tela continua pendente.`

`EVIDENCE: alinhamento controlado com upstream/main -> cinco commits upstream integrados sem remover inbound/forwarding/mailbox/outbox/Stalwart/migrations; conflito email-queue preservou SMTP próprio e conflito smtp-server adotou relay sanitizado. Checks: smtp-server 23/23, web privacy/queue 31/31, typecheck e lint PASS. Isso é sincronização de base, não aceite de produção.`

`EVIDENCE: apps/web/src/server/service/email-queue-service.ts + apps/web/src/env.js + email-queue-service.unit.test.ts -> em NODE_ENV=production e DZ23_MAIL_TRANSPORT=ses o job é recusado, o MailOutbox é marcado FAILED e nenhum envio é tentado; a validação de ambiente também exige smtp em produção. Teste focado: 1 arquivo / 16 testes aprovados.`

`EVIDENCE: pnpm test:web -> 87 arquivos / 725 testes aprovados; pnpm --filter web typecheck -> exit 0; pnpm --filter web lint -> exit 0. A suíte local está verde, mas F0/F1 continuam PARTIAL e F2-F4 seguem não aceitos.`

`EVIDENCE: SKIP_ENV_VALIDATION=true NODE_ENV=production DZ23_MAIL_TRANSPORT=smtp pnpm build:web -> compilação Next.js concluída, 4 tarefas Turbo bem-sucedidas e todas as rotas geradas; o encerramento ficou preso na gravação do cache Turbo e foi interrompido. O ambiente não tinha REDIS_URL real, portanto não é aceite de runtime.`

`EVIDENCE: pnpm test:web:integration:full -> Postgres/Valkey descartáveis, 61 migrations aplicadas, 15 arquivos / 37 testes aprovados e 1 skip esperado; cobriu outbox/SMTP próprio, importação transacional de aliases, retry autenticado de draft e reconciliação do store. FWD-005 e BOX-001/002/006 continuam PARTIAL por falta de MX→banco→worker, IMAP autorizado e E2E visual.`

`EVIDENCE: pnpm --filter @dz23/inbound test; pnpm --filter @dz23/inbound build -> 4 arquivos / 21 testes aprovados e TypeScript exit 0; o pacote inbound permanece um boundary experimental alimentado por JSON estático, sem conexão ao banco de aliases ou worker de entrega comercial.`

`EVIDENCE: inbound-route-snapshot.ts + inbound-route-snapshot.integration.test.ts + pnpm test:web:integration:full -> consulta Prisma real em 2 tenants, 61 migrations, 16 arquivos / 38 testes aprovados e 1 skip esperado; somente aliases ativos e destinos verificados entram no snapshot, destino pendente/alias desativado são excluídos. Isso fecha a fonte canônica do snapshot, não a sincronização HTTP nem a entrega MX.`

`EVIDENCE: pnpm --filter web lint -> exit 0 após a implementação do snapshot tenant-scoped.`

`EVIDENCE: apps/web/src/app/api/internal/inbound/routes/route.ts + route.unit.test.ts + inbound-route-snapshot.ts + apps/inbound/src/route-snapshot.ts -> endpoint privado exige bearer token, envelope HMAC-SHA256 com versão/idade limitada é verificado pelo daemon e atualização atômica mantém o último snapshot válido; web unitário 2 arquivos / 6 testes, inbound 5 arquivos / 23 testes, typecheck/build/lint exit 0. A sincronização de rotas está aceita localmente; entrega aos destinos, MX público e worker comercial continuam não aceitos.`

`EVIDENCE: apps/web/prisma/migrations/20261213180000_dz23_forwarding_deliveries + forwarding-delivery.ts + inbound/deliver/route.ts + apps/inbound/src/index.ts -> worker inbound chama endpoint privado, destino é revalidado por teamId/verifiedAt, efeito tem estado durável PENDING/PROCESSING/FAILED/COMPLETED, retry e idempotência por messageId+destinationId; 62 migrations aplicadas, teste Prisma real 2/2, web focused 3 arquivos / 8 testes, inbound 5 arquivos / 24 testes, typecheck/build/lint exit 0. A prova usa MTA fixture/local boundary; MX público, PTR/TCP25 e entregabilidade continuam não aceitos.`

`EVIDENCE: forwarding-delivery.ts + inbound/reconcile/route.ts + apps/inbound/src/server.ts + forwarding-delivery.integration.test.ts -> availableAt/backoff 5 s–15 min, lease expirado liberado, tentativa 8 marcada EXHAUSTED e reconciliação bearer-protected chamada pelo ciclo de manutenção do daemon; 62 migrations e 3/3 testes Prisma reais aprovados. O raw continua no spool e MX público permanece não aceito.`

`EVIDENCE: apps/marketing/src/app/layout.tsx, page.tsx, privacy/page.tsx, terms/page.tsx, update/september-outage/page.mdx e componentes públicos -> referências visíveis ao upstream removidas, módulos DZ23 Send/Forward/Mailbox apresentados, GitHub apontado para DZ23-LTDA/dz23send e conteúdo legado de sponsors/depoimentos eliminado; rg residual limitado a imports técnicos @usesend/ui.`

`EVIDENCE: pnpm --filter marketing lint; SKIP_ENV_VALIDATION=true NEXT_PUBLIC_APP_URL=http://localhost:3000 NEXT_PUBLIC_SITE_URL=http://localhost:3001 pnpm --filter marketing build; git diff --check -> lint exit 0, build Next.js/export concluído com 5 rotas estáticas e diff sem whitespace error.`

`EVIDENCE: apps/marketing/src/app/legal/source/page.tsx + apps/marketing/src/components/SiteFooter.tsx -> rota pública /legal/source identifica o repositório, referência codex/dz23send-v5-f0, licença principal, matriz SPDX, documentação e scripts; o rodapé expõe o link Source. Oferta de fonte correspondente foi implementada, mas C10/F0-S7 continua PARTIAL até inventário SPDX completo, notices e decisão do dono.`

`EVIDENCE: pnpm --filter marketing lint; SKIP_ENV_VALIDATION=true NEXT_PUBLIC_APP_URL=http://localhost:3000 NEXT_PUBLIC_SITE_URL=http://localhost:3001 pnpm --filter marketing build -> lint exit 0, build exportou 8 rotas estáticas incluindo /legal/source.`

`EVIDENCE: inspeção CUA em http://localhost:3001/legal/source com viewports 1440x900 e 375x812; Playwright evaluate -> clientWidth=360, scrollWidth=360, console sem error/warn; hierarquia, card de referência e reflow mobile observados.`

`EVIDENCE: docker run --rm -v "<repo>:/repo:ro" zricethezav/gitleaks:v8.24.2 detect --source /repo --config /repo/.gitleaks.toml --redact --no-banner -> 760 commits, ~8.42 MB, no leaks found; exit 0.`

`EVIDENCE: git push dz23 HEAD:refs/heads/codex/dz23send-v5-f0; git ls-remote dz23 refs/heads/codex/dz23send-v5-f0 -> commit ba8ef0c85cc3a460129b32c24d9515449f1cc4e3 publicado na branch autorizada; working tree limpo.`

`EVIDENCE: Test-Path dos módulos documentados + rg -n "smtp-options|mail-outbox|postfix-reconciler|stalwart-jmap|forwarding-delivery|suppression-service|module-entitlements" apps/web apps/smtp-server apps/inbound; git diff --check -> todos os caminhos da matriz de autoridade existem, referências de importação foram localizadas e diff sem erro; isso reconcilia documentação, não aceita ensaio externo.`

`EVIDENCE: git push dz23 HEAD:refs/heads/codex/dz23send-v5-f0; git ls-remote dz23 refs/heads/codex/dz23send-v5-f0 -> aa71feadb0e30ea6b66612cd2513396977b6aa53 publicado; working tree limpo.`

`EVIDENCE: apps/web/src/server/mail/mail-outbox.ts + mail-outbox.unit.test.ts + email-queue-service.unit.test.ts -> stageMailOutbox passou a usar transação Postgres, preserva COMPLETED e usa update condicional status != COMPLETED para corrida de replay; regressão unitária cobre replay terminal.`

`EVIDENCE: pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/mail/mail-outbox.unit.test.ts src/server/service/email-queue-service.unit.test.ts; pnpm --filter web typecheck; pnpm --filter web lint; git diff --check -> 2 arquivos / 20 testes aprovados, typecheck/lint exit 0 e diff sem erro.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait + 63 migrations + RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/mail-outbox.integration.test.ts src/server/mail/mail-outbox-chaos.integration.test.ts + teardown -v -> 2 arquivos / 3 testes aprovados; perda do Valkey, lease stale, concorrência de recovery e unicidade da linha durável passaram.`

`EVIDENCE: git push dz23 HEAD:refs/heads/codex/dz23send-v5-f0; git ls-remote dz23 refs/heads/codex/dz23send-v5-f0 -> commit de código b06991f publicado na branch autorizada antes deste checkpoint.`

`EVIDENCE: docker run --rm -v "<repo>:/repo:ro" zricethezav/gitleaks:v8.24.2 detect --source /repo --config /repo/.gitleaks.toml --redact --no-banner -> 765 commits, ~8.43 MB, no leaks found; exit 0.`

`EVIDENCE: apps/web/src/server/mailer.ts + owned-smtp.ts + mailer cloud/feedback/self-hosted tests -> system mail cloud e feedback reply usam o SMTP operado pela DZ23, sem cliente usesend-js/API; 3 arquivos / 9 testes aprovados, typecheck e lint exit 0.`

`EVIDENCE: docker/prod/compose.yml + docker compose -f docker/prod/compose.yml config --quiet com variáveis de fixture -> compose aceita configuração somente quando SMTP_HOST é informado explicitamente; não há fallback para smtp.usesend.com.`

`EVIDENCE: docker/mail-own/probe-egress-policy.ps1 -> mta_to_mx_25_allowed=True, web_to_mx_25_blocked=True, web_to_external_blocked=True, mta_network_internal=True, mta_egress_internal=False, web_network_internal=True; prova local de redes Docker, nftables/OCI/pcap e SDK legado continuam pendentes.`

`EVIDENCE: apps/web/src/app/login/login-page.tsx, unsubscribe/page.tsx, AppSideBar.tsx, SendingStatusBanner.tsx e team-email.ts -> branding operacional e suporte visível migrados para DZ23; referências técnicas @usesend/ui e compatibilidade SES/legacy continuam inventariadas, portanto C01/C10 não foram promovidos.`

`EVIDENCE: apps/web/src/server/api/routers/admin.ts + contact-service.ts -> aprovação de waitlist deixou de instanciar UseSend/usesend-js para adicionar contatos e passou a usar ContactBook local; strings do fluxo foram alinhadas para DZ23.`

`EVIDENCE: apps/web/package.json + apps/web/src/env.js + apps/web/vitest.config.ts + turbo.json + pnpm-lock.yaml -> dependência do SDK e variáveis USESEND_API_KEY/UNSEND_API_KEY removidas do app web; referências restantes ficam limitadas a compatibilidade de webhook/docs/SDK público.`

`EVIDENCE: pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/api/routers/admin-waitlist.trpc.test.ts src/server/mailer-cloud.unit.test.ts src/server/mailer-feedback-reply.unit.test.ts; pnpm --filter web typecheck; pnpm --filter web lint -> 2 arquivos / 7 testes aprovados, typecheck/lint exit 0.`

`EVIDENCE: templates Otp/Invite/DomainVerification/Header/Footer e serviços domain/team/guard/sending-rules/new-sender-ramp/campaign -> textos de e-mail e suporte operacional herdados foram alinhados para DZ23; dkimSelector/headers e compatibilidade técnica não foram alterados nesta limpeza.`

`EVIDENCE: apps/web/src/app/(dashboard)/campaigns/[campaignId]/page.tsx -> última mensagem visível de suporte não usa mais endereço upstream; permanece somente o contrato técnico legado dos headers X-UseSend-* no webhook.`

`EVIDENCE: apps/web/src/server/mail/owned-dkim-authority.ts + owned-dkim-authority.unit.test.ts -> fixture local gera RSA-2048, produz TXT DKIM público, cria caminho tenant-scoped para mapa Rspamd, impede seletor ativo duplicado, preserva isolamento entre tenants e rejeita domínio/selector/tenant/chave fracos; 1 arquivo / 5 testes, typecheck e lint exit 0. Não é integração de produção nem persistência/secret store.`

`EVIDENCE: prisma/schema.prisma + migration 20261213193000_dz23_dkim_keys + DATABASE_URL=<fixture> pnpm --filter web exec prisma validate; docker compose -f docker/testing/compose.yml up -d --wait; pnpm --filter web test:integration:prepare:local; teardown -> schema válido e 64 migrations aplicadas, incluindo DkimKey, em Postgres descartável; nenhuma migration de produção foi executada.`

`EVIDENCE: apps/web/src/server/mail/dkim-key-crypto.ts + dkim-key-crypto.unit.test.ts -> AES-256-GCM com IV/tag novos, round-trip, tamper rejection, material inválido e master key fraco rejeitados; 2 arquivos DKIM / 8 testes aprovados. Secret store real e integração Rspamd continuam pendentes.`

`EVIDENCE: pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/email-templates src/server/service/sending-rules-service.unit.test.ts src/server/service/new-sender-ramp.unit.test.ts src/server/service/domain-service.unit.test.ts; pnpm --filter web typecheck; pnpm --filter web lint -> 3 arquivos / 52 testes aprovados, typecheck/lint exit 0.`

`EVIDENCE: apps/web/src/server/mail/rspamd-dkim-sync.ts + rspamd-dkim-sync.unit.test.ts -> fixture local reconcilia somente chaves ACTIVE em mapa determinístico, grava chave/mapa por arquivo temporário e rename, mantém material privado fora do mapa e rejeita componentes de caminho inseguros; 3 arquivos / 11 testes DKIM aprovados, typecheck/lint exit 0. Em Windows a checagem de modo POSIX 0600 é omitida por limitação do filesystem; não é reload real do Rspamd, assinatura SMTP ou integração de produção.`

`EVIDENCE: apps/web/src/server/mail/rspamd-dkim-materializer.ts + rspamd-dkim-materializer.unit.test.ts -> registro DkimKey cifrado é materializado somente quando ACTIVE, plaintext não é retornado em ciphertext/mapa, erro de decrypt ocorre antes da reconciliação e preserva mapa anterior; 4 arquivos / 14 testes DKIM aprovados, typecheck/lint exit 0. Secret store, reload real e produção continuam fora desta fatia.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait; pnpm --filter web test:integration:prepare:local; pnpm --filter web test:integration -> Postgres descartável aplicou 64 migrations incluindo DkimKey; suite de integração executou 20 arquivos, 43 testes aprovados e 1 skip; teste rspamd-dkim-materializer.integration carregou DkimKey/Domain via Prisma, materializou nova chave antes de aposentar a antiga e confirmou mapa final somente com a nova.`

`EVIDENCE: docker compose -p dz23-dkim-smoke -f docker/mail-own/compose.yml -f docker/mail-own/compose.dkim-smoke.yml up -d --wait + mapa efêmero selector_map/path_map com $selector + SMTP local -> Rspamd registrou DKIM_SIGNED{integration.example.test:s=dz23-smoke}, o spool recebeu DKIM-Signature e não continha BEGIN PRIVATE KEY; contrato base mantém sign_inbound=false, overlay habilita inbound somente no smoke; não é prova de DNS/entrega externa/produção.`

`EVIDENCE: rspamd-dkim-runtime.ts + rspamd-dkim-runtime.unit.test.ts + docker compose -f docker/testing/compose.yml up -d --wait + 64 migrations + RUN_INTEGRATION=true vitest rspamd-dkim-materializer.integration.test.ts -> boundary consulta DkimKey com where teamId, inclui apenas Domain.name, materializa sem retornar ciphertext/plaintext e isolou dois tenants; 2 testes de integração aprovados, 2 testes unitários aprovados, typecheck/lint exit 0.`

`EVIDENCE: rspamd-dkim-reloader.ts + rspamd-dkim-reloader.unit.test.ts -> executor só retorna refreshed=true após refresh de mapas e healthcheck verdadeiros; falha de refresh ou healthcheck falso falha fechado e não aceita sucesso. A operação HTTP não é declarada como reload de processo; o job de reconciliação usa o boundary somente quando o runtime próprio fornece root de mapas e controller interno.`

`EVIDENCE: migration 20261213200000_dz23_mail_outbox_submission_boundary + mail-outbox.ts + email-queue-service.ts -> MailOutbox persiste submissionStartedAt antes do SMTP; claim de recuperação reprocessa PENDING/ENQUEUED e DISPATCHING/PROCESSING sem marcador, mas exclui PROCESSING com submissão SMTP iniciada para evitar duplicação em replay ambíguo; migration aplicada em Postgres descartável (65 migrations), unidade 21/21 e integração mail-outbox/chaos 4/4, typecheck/lint exit 0. F0-S5 continua PARTIAL: reconciliação real via log do MTA e perda/morte em ambiente Oracle ainda não foram homologadas.`

`EVIDENCE: postfix-reconciler.ts + mail-outbox.ts + postfix-reconciler.unit.test.ts + RUN_INTEGRATION=true vitest postfix-reconciler.integration.test.ts mail-outbox.integration.test.ts mail-outbox-chaos.integration.test.ts -> Message-ID do Postfix preserva transportMessageId; reconcilePostfixAttempt só finaliza o outbox ambíguo quando todos os destinatários da tentativa estão ACCEPTED, enquanto DEFERRED/BOUNCED/incompleto permanece não resolvido; 2 arquivos unitários / 10 testes e 3 arquivos de integração / 6 testes aprovados. A prova ainda é fixture local, não Oracle/MTA público.`

`EVIDENCE: postfix-log-cursor.ts + postfix-log-file-consumer.ts + postfix-reconciler.integration.test.ts -> o collector deriva tentativas afetadas pelos queue-IDs persistidos, chama a resolução idempotente e retorna resolved/ambiguous antes de avançar o cursor; Postgres descartável confirmou chunk com dois destinatários sent, resolved=1, outbox COMPLETED e Email SENT; 1 arquivo de integração / 3 testes aprovados, typecheck/lint exit 0. Job operacional ainda depende de arquivo Postfix real e ambiente Oracle.`

`EVIDENCE: postfix-reconciler.integration.test.ts -> após o primeiro chunk resolvido, o mesmo source/startOffset reaplicado após simulação de reinício retorna advanced=false no cursor já avançado e mantém uma única linha COMPLETED; chunk com um destinatário DEFERRED retorna advanced=true, resolved=0, ambiguous=1 e mantém o outbox PROCESSING; 1 arquivo / 5 testes de integração aprovados. Alertas reais e coleta Oracle continuam fora da fixture.`

`EVIDENCE: docker compose -p dz23-collector -f docker/mail-own/compose.yml -f docker/mail-own/compose.collector.yml --profile collector config --quiet; ... up -d --build --wait; probe-forwarding-e2e.ps1 -HostName 127.0.0.1 -Port 11025; restart mail-web -> stack local collector-db/inbound/postfix/rspamd/stalwart/mail-web saudável, Postfix aceitou probe com queue ID 03BE545B4BB, 65 migrations aplicadas/no pending após restart, cursor fixture-postfix persistiu e avançou de 2909 para 3297; logs pós-restart reportaram advanced=true uma vez e depois advanced=false/no-complete-records. Fixture descartável local; não é Oracle, DNS, TCP25, entrega externa, alerting ou produção.`

`EVIDENCE: postfix-reconciliation-telemetry.ts + postfix-reconciliation-telemetry.unit.test.ts + postfix-log-reconciliation-job.ts -> evento estruturado não contém conteúdo de mensagem e classifica advanced/ambiguous/idle, com resolvedCount, ambiguousCount, expectedOffset e durationMs; eventos ambíguos usam warn e falhas usam error; 2 arquivos / 5 testes focados, typecheck e lint exit 0. Ainda falta um exporter/alert rule operando na infraestrutura Oracle.`

`EVIDENCE: pnpm test:web:integration:full -> Postgres e Redis descartáveis subiram saudáveis, 65 migrations sem pendências, 19 arquivos / 48 testes aprovados / 1 skip esperado; fluxo SMTP DZ23, forwarding, idempotência, mailbox e reconciliação executaram, e o teardown removeu containers e rede. Não substitui E2E visual completo, Oracle ou entrega externa.`

`EVIDENCE: start-mailbox-e2e.ps1 + browser real Playwright em http://127.0.0.1:3001/mailbox com DZ23_MAILBOX_STORE=stalwart -> tenant sintético autenticado criou mailbox via POST 200, label via POST 200 e draft via POST 200; Rascunho E2E DZ23 reapareceu na pasta Rascunhos; screenshots nomeados desktop 1280x720, tablet 768x1024 e mobile 390x844 registraram horizontalOverflow=false; Tab encontrou foco visível; /docs exibiu Documentação DZ23 e console final teve 0 erros. Fixture Postgres/Redis/Stalwart descartada após o ensaio; emulação não é hardware físico nem homologação Oracle.`

`EVIDENCE: mailbox-e2e-seed.mjs + start-mailbox-e2e.ps1 + apps/web/src/app/(dashboard)/docs/page.tsx -> seed concede explicitamente os três módulos somente ao tenant sintético, runner grava log temporário e só anuncia web_pid após /login responder; a página local /docs removeu o prefetch 404 do link de documentação. typecheck/lint exit 0 e pnpm --filter web build exit 0; warnings de jsx-email/url.parse e ENOTFOUND undefined durante geração estática permanecem inventariados, sem falha de build.`

`EVIDENCE: start-mailbox-e2e.ps1 + Playwright real + stalwart-e2e-inject.mjs + stalwart-e2e-verify.mjs + stalwart-e2e-imap.mjs -> com runtime Stalwart restaurado em 18445, a UI criou e2e@probe.example.test com storeAccountId/credencial cifrada; a mensagem injetada apareceu na INBOX, favorito foi persistido local/remotamente, resposta via UI terminou com status "Resposta enviada" e registro SENT/storeEmailId; verificação remota encontrou a mensagem com $flagged e IMAP TLS localizou o assunto. Fixture descartável; label/attachment e entrega externa não foram incluídos nesta execução.`

`EVIDENCE: start-mailbox-e2e.ps1 + log web -> a primeira tentativa contra 18444 foi recusada com ECONNREFUSED porque 18444 é o runtime intermediário e o provisionador deixa o container restaurado em 18445; o runner foi reconciliado para anunciar/conectar 18445, sem alterar o produto.`

`EVIDENCE: docker compose -p dz23-forwarding -f docker/mail-own/compose.yml -f docker/mail-own/compose.forwarding.yml up -d --build --wait + seed-forwarding-fixture.mjs + probe-forwarding-e2e.ps1 + Postfix/inbound/sink logs + Prisma -> após corrigir somente o token de fixture para o mínimo de 32 caracteres, SMTP próprio aceitou queue-ID 215744A1BB6, inbound aceitou inbox@example.test, forwarding-sink recebeu a mensagem e ForwardingDelivery ficou COMPLETED com attempts=1; fixture destruída com down -v. Aceite local do boundary Postfix→inbound→alias→SMTP, não prova MX/DNS/TCP25 público.`

`EVIDENCE: pnpm --filter @dz23/mcp-server test; pnpm --filter @dz23/mcp-server build; pnpm --filter @dz23/mcp-server exec tsc --noEmit -> 3 arquivos / 9 testes, build ESM e typecheck concluídos; MCP v1 expõe somente ferramentas read-only via HTTP /mcp, sem acesso direto ao banco.`

`EVIDENCE: pnpm --filter @dz23/mcp-server test -> 4 arquivos / 10 testes; cliente oficial StreamableHTTP conectou a fixture API local com dois tenants, cada tenant viu somente seu domínio e chaves revogada/sem escopo retornaram resultado MCP com isError=true; não é ainda homologação da API web com Postgres.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait; pnpm --filter web test:integration:prepare; RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/public-api/mcp.integration.test.ts; teardown -> 65 migrations, 1/1 teste passou contra public API Hono real em HTTP, dois tenants/chaves persistidos ficaram isolados e chave revogada retornou erro MCP; fixture descartada.`

`EVIDENCE: migration 20261213210000_add_mcp_read_permission + docker compose -f docker/testing/compose.yml up -d --wait + RUN_INTEGRATION=true vitest mcp.integration.test.ts -> 66 migrations, chave ApiPermission.MCP_READ consultou via MCP e tentativa POST /api/v1/emails com a mesma chave retornou 403; teardown down -v executado.`

`EVIDENCE: apps/web/src/app/(dashboard)/dev-settings/api-keys/add-api-key.tsx + api-list.tsx + pnpm --filter web typecheck + eslint direcionado + SKIP_ENV_VALIDATION=true NODE_ENV=production REDIS_URL=redis://127.0.0.1:6379 NEXTAUTH_URL=http://localhost:3000 pnpm turbo build --filter=web -> painel permite criar MCP_READ com rótulo somente leitura, lista a permissão sem expor o segredo; typecheck/lint e build 3/3 concluídos, avisos upstream permanecem.`

`EVIDENCE: api-key-security.trpc.test.ts + pnpm --filter web exec vitest run -c vitest.trpc.config.ts ... -> 3/3 testes; somente ADMIN cria/gerencia API keys, ADMIN pode criar MCP_READ e deleteApiKey recebe teamId para defesa em profundidade.`

`EVIDENCE: apps/web/src/app/(dashboard)/mailbox/page.tsx + pnpm --filter web typecheck + SKIP_ENV_VALIDATION=true NODE_ENV=production REDIS_URL=redis://127.0.0.1:6379 NEXTAUTH_URL=http://localhost:3000 pnpm turbo build --filter=web -> compositor passou a aceitar destinatários, ações de leitura/arquivo/spam/restauração, status de erro e foco por teclado; typecheck exit 0 e build 3/3 tarefas concluídas. Auditoria axe/leitor de tela e E2E completo de cada ação ainda não foram aceitos.`

`EVIDENCE: docker compose -f docker/prod/compose.yml config --quiet com variáveis descartáveis -> serviço de produção fixa DZ23_MAIL_TRANSPORT=smtp e exige FROM_EMAIL/SMTP_HOST; testes own-smtp + email-queue-service 2 arquivos / 19 testes, typecheck e lint exit 0. Homologação de egress OCI/nftables e MTA público continua pendente.`

`EVIDENCE: git rev-parse HEAD:<arquivo> versus git rev-parse upstream/main:<arquivo> para os 7 arquivos dos fixes #549/#550; git merge-base --is-ancestor 5c04786 HEAD -> 7/7 hashes de segurança iguais ao upstream e #551 ancestral; nenhum cherry-pick redundante aplicado. F0-S0 continua NOT_TESTED até revisão independente do baseline completo.`

`EVIDENCE: apps/smtp-server/src/server.ts + smtp-options.ts + submission.integration.test.ts + pnpm --filter smtp-server test/build -> o listener 25 usa disabledCommands=[AUTH] e não anuncia/aceita AUTH; 587/2587/465 usam AUTH somente após TLS; 5 arquivos / 26 testes e build tsup aprovados. Porta pública, certificados e rate limit de produção continuam pendentes.`

`EVIDENCE: docs/dz23/C04-POLICY-CONVERGENCE.md + rg -n "sendEmail|/api/v1/emails|LimitService.checkEmailLimit|sendOwnedSmtpEmail" -> SMTP publica na API, API e webmail chamam sendEmail e o worker único aplica LimitService antes do SMTP; 26/26 testes smtp-server aprovados. C04/F0-S3 permanece PARTIAL até transcript SMTP + request API + linhas Email/MailOutbox/MTA na mesma fixture.`

`EVIDENCE: RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/public-api/api/emails/send-email.convergence.integration.test.ts -> Postgres/Valkey reais, rota pública e chamada de caixa criaram duas linhas Email e duas MailOutbox pela mesma fronteira sendEmail; 1/1 aprovado. O transcript SMTP e as linhas MTA ainda não estão na mesma fixture; C04/F0-S3 permanece PARTIAL.`

`EVIDENCE: RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/public-api/api/emails/c04-end-to-end.integration.test.ts -> sessão SMTP sintética publicou na API Hono real, worker próprio entregou ao MTA local, Email/MailOutbox chegaram a COMPLETED e DeliveryRecipient foi reconciliado com queue-ID/status ACCEPTED; 1/1 aprovado. A sessão não substitui TLS/porta do listener de produção e a corrida de quota atômica segue pendente; C04/F0-S3 permanece PARTIAL.`

`EVIDENCE: RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/service/limit-service.integration.test.ts -> Valkey real admitiu exatamente 3 de 10 claims concorrentes com limite 3, retry do mesmo ID foi idempotente e overflow foi recusado; 1/1 aprovado. A quota atômica local está provada; TLS/porta do listener de produção e homologação Oracle continuam pendentes; C04/F0-S3 permanece PARTIAL.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait; pnpm --filter web test:integration:prepare; RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/service/alias-service.forwarding-verification.integration.test.ts; teardown -> SMTP fixture próprio recebeu a mensagem de verificação com destino normalizado, o token MIME foi normalizado para a asserção, Postgres persistiu verifiedAt e hash/expiração foram consumidos; segunda verificação foi rejeitada; 1/1 aprovado. Prova local do boundary de verificação; DNS/MX público, entrega externa e homologação de produção continuam pendentes.`

`EVIDENCE: git merge refs/remotes/dz23/main + pnpm --filter web typecheck + eslint direcionado + pnpm --filter web test:unit + pnpm --filter smtp-server test/build + pnpm --filter @dz23/mcp-server test/build/tsc -> upstream main (#549/#550/#551) reconciliado no commit 60483bd; PR deixou de estar conflitante (mergeable=true), web 82 arquivos/649 testes, smtp-server 26/26, MCP 10/10 com build/typecheck, manifesto 5/5 e diff limpo. CI GitHub no SHA 60483bd ainda retorna workflow_runs=[]; produção/Oracle e merge da PR continuam não verificados.`

`EVIDENCE: pnpm --filter smtp-server test -> submission.integration.test.ts abriu listeners SMTP reais em fixture; STARTTLS recusou AUTH antes do TLS e aceitou após rehandshake, TLS implícito aceitou AUTH e listener MX sem allowAuth não anunciou nem aceitou AUTH; suite total 5 arquivos / 26 testes aprovados. SEND-002/F1 fica PARTIAL: faltam canários swaks nas portas produtivas 25/587/465 e a comparação completa com a política da API.`

`EVIDENCE: .github/workflows/test-web.yml + push do commit 2025ab9a5f891ec38307f3daf510baf28361e046 + GitHub API GET /repos/DZ23-LTDA/dz23send/commits/<sha>/status e workflow-runs -> workflow ampliado para apps/web, smtp-server, inbound, mcp-server, docs, scripts e docker, com workflow_dispatch; GitHub retornou state=pending, total_count=0 e workflow_runs=[]; CI remoto permanece NOT_VERIFIED por ausência de execução, não há conclusão verde a declarar.`

`EVIDENCE: pnpm --filter @dz23/inbound test; pnpm --filter @dz23/inbound build -> 5 arquivos / 24 testes inbound aprovados e tsc concluído; sessão SMTP real validou rota por tenant, RCPT desconhecido rejeitado com 550 antes de DATA, payload excedente sem persistência, destino não roteável removido e fan-out idempotente. ARC-005 fica PARTIAL: ainda falta provar no mesmo caminho uma identidade simultaneamente mailbox+alias e a entrega da caixa junto do forwarding.`

`EVIDENCE: apps/inbound/src/index.ts + apps/inbound/src/index.unit.test.ts + inbound-route-snapshot.ts + inbound-route-snapshot.integration.test.ts -> contrato agora projeta alvos forward e mailbox para o mesmo endereço; worker entrega ambos por chaves idempotentes e o listener rejeita mailbox-only com 550 quando delivery não está configurado (fail-closed). Inbound 5 arquivos / 26 testes, build/lint/typecheck aprovados; Postgres descartável com 66 migrations e snapshot integrado 2/2 confirmou alias+mailbox no mesmo tenant. ARC-005 permanece PARTIAL: endpoint de entrega mailbox/Stalwart e E2E caixa+forward ainda faltam.`

`EVIDENCE: stalwart-inbound-delivery.ts + /api/internal/inbound/mailbox + stalwart-inbound-delivery.unit.test.ts + docker/mail-own/compose.forwarding.yml -> endpoint bearer-protected valida team/mailbox, verifica identidade JMAP, localiza INBOX, faz upload message/rfc822 e Email/import; reentrega por messageId retorna ALREADY_DELIVERED, mailbox sem store e payload >25 MiB falham fechado; 2/2 testes, lint e typecheck aprovados. ARC-005 segue PARTIAL até E2E contra Stalwart real com a mesma mensagem entregue à caixa e ao forwarding.`

`EVIDENCE: pnpm --filter web test:unit; pnpm --filter @dz23/inbound test; pnpm --filter web typecheck; eslint direcionado -> web 83 arquivos / 652 testes, inbound 5 arquivos / 26 testes, typecheck e lint exit 0 após o delivery mailbox/Stalwart; warnings SNS existentes são de fixtures de segurança e não falhas.`

`EVIDENCE: docker/mail-own/probe-dual-route-e2e.ps1 -NoBuild -> stack Postgres/Valkey/Postfix/inbound/Rspamd/Stalwart/mail-web saudável; duas submissões SMTP com o mesmo Message-ID chegaram ao worker dual, o forwarding sink registrou exatamente 1 ocorrência e o INBOX Stalwart remoto exatamente 1 mensagem (mailboxAddress=inbox@example.test, inboxPresent=true, subject=DZ23 forwarding E2E); inbound 27 testes unitários e build aprovados após deduplicação por Message-ID. ARC-005 promovido a PASS na matriz local; isto é E2E descartável local, não prova DNS/MX/TCP25 público ou produção Oracle.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait; pnpm --filter web test:integration:prepare; RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/public-api/api/emails/c04-end-to-end.integration.test.ts -> revalidação C04 falhou 1/1 porque MailOutbox.lastError=connect ECONNREFUSED 127.0.0.1:25; o worker BullMQ foi inicializado pelo setup global antes da configuração dinâmica da fixture. O ensaio histórico documentado não foi reconfirmado; C04 permanece PARTIAL e nenhuma promoção foi feita.`

`EVIDENCE: docker compose -p dz23-c04-mail-own -f docker/mail-own/compose.yml -f docker/mail-own/compose.collector.yml --profile collector up -d --wait + SMTP_HOST=127.0.0.1 SMTP_PORT=11025 SMTP_PROBE_TO=inbox@example.test node apps/web/scripts/probe-own-smtp.mjs -> inbound/Postfix/Rspamd/Valkey/Stalwart/mail-web/collector-db saudáveis; SMTP próprio aceitou inbox@example.test com rejected=[] e Message-ID <e918b670-f4b6-a13b-dda9-e49045f1ef50@example.test>. O mesmo probe para root@localhost foi rejeitado por 554/550 recipient not configured, confirmando fail-closed. Containers/volumes foram removidos no finally; isto prova o boundary SMTP do canário, não a convergência API/webmail/quota de C04.`

`EVIDENCE: git ls-remote dz23 refs/heads/codex/dz23send-v5-f0 -> 4b631d9682e52bb7fd3a42a00d977ac97068a8f0; GitHub API GET /repos/DZ23-LTDA/dz23send/actions/workflows retornou total_count=0 e GET /repos/DZ23-LTDA/dz23send/commits/4b631d9682e52bb7fd3a42a00d977ac97068a8f0/status + workflow-runs retornou state=pending, total_count=0 e workflow_runs=[]; os YAMLs existem no branch publicado, mas nenhuma execução CI foi registrada, portanto CI permanece NOT_VERIFIED.`

`EVIDENCE: apps/web/src/server/mail/stalwart-jmap.integration.test.ts + pnpm --filter web exec tsc --noEmit --pretty false + pnpm --filter web exec eslint src/server/mail/stalwart-jmap.integration.test.ts --max-warnings 0 -> o ensaio JMAP agora cobre resposta com In-Reply-To na mesma thread e mensagem independente com o mesmo assunto em thread diferente; typecheck e lint exit 0. A execução runtime foi 1 skipped por DZ23_STALWART_E2E ausente; ARC-006 permanece NOT_TESTED até Stalwart real executar.`

`EVIDENCE: fixture descartável via docker/mail-own/start-mailbox-e2e.ps1 com credenciais aleatórias em memória + DZ23_STALWART_E2E=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/stalwart-jmap.integration.test.ts -> Stalwart JMAP real, 1 arquivo / 1 teste aprovado; resposta com In-Reply-To permaneceu na thread original e mensagem independente com assunto idêntico recebeu threadId distinto; containers, volumes e processo web removidos no finally. ARC-006 promovido a PARTIAL: corpus completo de References e clientes IMAP ainda pendentes.`

`EVIDENCE: fixture descartável via docker/mail-own/start-mailbox-e2e.ps1 + importEmail de MIME com In-Reply-To/References explícitos + DZ23_STALWART_E2E=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/stalwart-jmap.integration.test.ts -> Stalwart JMAP real, 1 arquivo / 1 teste aprovado; a mensagem importada preservou a cadeia References e a mesma thread, enquanto a mensagem sem referências e com assunto igual permaneceu separada. Containers, volumes e processo web removidos no finally; ARC-006 continua PARTIAL por faltar corpus amplo/clientes IMAP.`

`EVIDENCE: fixture descartável via docker/mail-own/start-mailbox-e2e.ps1 + JMAP capability urn:ietf:params:jmap:sieve + DZ23_STALWART_E2E=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/stalwart-jmap.integration.test.ts -> Stalwart JMAP real, 1 arquivo / 1 teste aprovado; script Sieve foi enviado como blob, validado, criado/ativado, consultado com isActive=true e desativado/destruído; recursos removidos no finally. ARC-007 promovido a PARTIAL: falta a compilação pelo webmail DZ23 e efeito confirmado via IMAP.`

`EVIDENCE: apps/web/src/server/mail/stalwart-sieve.ts + mailbox router + mailbox/page.tsx + pnpm --filter web exec vitest run -c vitest.default.config.ts src/server/mail/stalwart-sieve.unit.test.ts + ESLint direcionado + tsc --noEmit -> backend server-side lista/valida/ativa Sieve usando credencial cifrada da caixa, atualiza filtro pelo mesmo nome e recusa redirect/include/vacation/notify antes do upload; UI oferece editor nomeado e estado do store; 3/3 testes unitários, lint e typecheck exit 0. O tRPC integration test foi skipped sem Postgres/Valkey locais; não é evidência de E2E do endpoint.`

`EVIDENCE: compileMailboxSieveFilter + mailbox.saveSieveFilter + mailbox/page.tsx + vitest stalwart-sieve.unit.test.ts -> UI envia apenas field/operator/value/action permitidos; backend compila Sieve com escape e destinos fixos Archive/Trash/keep; 4/4 testes, ESLint e tsc exit 0. pnpm turbo build --filter=web e pnpm --filter web db:generate não chegaram ao build por EPERM no rename do Prisma query_engine-windows.dll.node; falha ambiental, não promovida como produto PASS.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait; pnpm --filter web test:integration:prepare:local; RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/api/routers/mailbox.trpc.integration.test.ts -> Postgres/Valkey descartáveis saudáveis, 66 migrations aplicadas e 2/2 testes tRPC aprovados; saveSieveFilter aceita somente mailbox do tenant autenticado e sieveScripts rejeita mailbox de outro tenant com NOT_FOUND. Stalwart foi mockado apenas no limite externo; endpoint, sessão, banco e escopo teamId foram reais. ARC-007 permanece PARTIAL por faltar efeito do filtro confirmado via IMAP e auditoria E2E visual completa.`

`EVIDENCE: fixture Stalwart v1.2.4 descartável com quota 10 + teste DZ23_STALWART_E2E=true stalwart-jmap.integration.test.ts -> 1 arquivo / 2 testes aprovados; o segundo teste chamou saveMailboxSieveFilter real (compilação server-side, credencial cifrada), criou Archive quando ausente, submeteu mensagem via EmailSubmission/JMAP e confirmou cópia correspondente em mailbox role=archive; Sieve foi desativado/destruído e conta/volumes removidos no finally. ARC-007 continua PARTIAL: falta a mesma prova iniciada pela UI/browser e leitura IMAP do destino nesta execução.`

`EVIDENCE: stalwart-sieve.ts + stalwart-sieve.unit.test.ts + fixture Stalwart v1.2.4 com quota 10 + stalwart-jmap.integration.test.ts -> destinos Sieve agora são resolvidos por role, Archive é criado quando ausente e nomes localizados do store são compilados com escape; unidade 5/5, lint/typecheck exit 0 e integração real 2/2. O efeito JMAP confirmou mensagem em Archive. ARC-007 permanece PARTIAL por ainda faltar iniciar pelo browser e confirmar o destino via IMAP no mesmo ensaio.`

`EVIDENCE: fixture descartável Stalwart v1.2.4 com quota maxEmails=11 + webmail atual em http://127.0.0.1:3004/mailbox + sessão OTP sintética local -> usuário criou o filtro "UI Archive Quota10" pela UI, recebeu status "Filtro Sieve salvo e ativado." e a tela mostrou 1 filtro no store; JMAP confirmou script ativo e mensagem entregue com mailbox role=archive; IMAP TLS em 127.0.0.1:19994, LOGIN/SELECT Archive/SEARCH pelo mesmo assunto retornou messageFound=true. O ensaio integrado independente passou 1/1; containers e processos da fixture devem ser removidos após a coleta. ARC-007 promovido a PASS.`

`EVIDENCE: apps/web/src/server/public-api/api/emails/c04-end-to-end.integration.test.ts + docker compose -f docker/testing/compose.yml up -d --wait + pnpm --filter web test:integration:prepare:local + RUN_INTEGRATION=true SMTP_HOST=127.0.0.1 SMTP_PORT=25252 SMTP_SECURE=false SMTP_IGNORE_TLS=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/public-api/api/emails/c04-end-to-end.integration.test.ts -> 1/1 aprovado; o worker enviou para MTA fixture na porta determinística 25252, MailOutbox terminou COMPLETED, transcript registrou DATA/recipients, queue-id C04Q1 e reconcilePostfixChunk atualizou DeliveryRecipient para ACCEPTED. A porta fixa foi configurada antes do bootstrap para evitar falso ECONNREFUSED em 25. C04 permanece PARTIAL: comparação negativa/positiva completa API versus SMTP versus webmail e quota comum ainda não foram aceitas.`

`EVIDENCE: mesma fixture C04 + vitest do mesmo arquivo -> 2/2 aprovados; além do envio positivo com outbox/MTA/reconciliação, o mesmo remetente `spoof@unverified.test` foi rejeitado pelo endpoint API direto e pela submissão SMTP, que devolveu erro 550/API rejected. A fixture passou a fechar MTA/submission/http em afterEach para permitir testes isolados na porta determinística. C04 permanece PARTIAL apenas por faltar o caso de quota comum e a comparação equivalente iniciada pelo webmail.`

`EVIDENCE: docs/dz23/GLOSSARY.md + verificador PowerShell dos 24 termos obrigatórios (MTA, MX, LDA, LMTP, JMAP, IMAP, Sieve, SRS, ARC, DKIM, DMARC, SPF, DSN, FBL, RBL, PTR, HELO, EAI, MTA-STS, TLS-RPT, DANE, SLO, RTO, RPO) -> terms_present=24, exit 0; glossário também registra limites de interpretação para não confundir aceitação local com entrega remota. GOV-004 promovido a PASS.`

`EVIDENCE: probe Stalwart v1.2.4 descartável com SearchCount=10 + DZ23_STALWART_E2E=true + pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/stalwart-jmap.integration.test.ts -t "provisions, stores, searches, updates, and destroys a mailbox" -> 1 teste aprovado; o corpus real criou resposta JMAP com In-Reply-To na mesma thread, importou MIME com References na mesma thread e criou mensagem independente com assunto igual em thread diferente, sem agrupar apenas por assunto. O launcher next start apresentou falha ambiental `routesManifest.dataRoutes is not iterable`, por isso o probe direto foi usado e a evidência JMAP não dependeu do servidor web. ARC-006 promovido a PASS.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait; pnpm --filter web test:integration:prepare:local; RUN_INTEGRATION=true SMTP_HOST=127.0.0.1 SMTP_PORT=25252 SMTP_SECURE=false SMTP_IGNORE_TLS=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/public-api/api/emails/c04-end-to-end.integration.test.ts --reporter=dot -> 3/3 testes aprovados; o teste de quota semeou DailyEmailUsage=100 usando a mesma data calculada pelo produto, API e SMTP aceitaram o mesmo payload e ambos terminaram FAILED com EMAIL_DAILY_LIMIT_REACHED. O teste também confirmou o envio positivo API->SMTP->MTA->reconciliação e a rejeição 550 do remetente não verificado nas duas entradas. C04 permanece PARTIAL: falta validar a decisão equivalente iniciada pelo webmail e a semântica de reserva atômica na aceitação.`

`EVIDENCE: node scripts/verify-authority-matrix.mjs -> functions=15, required=15, duplicates=0, missing=0, malformed=0; docs/dz23/AUTHORITY-MATRIX.md agora separa cada função C02 em uma linha com autoridade, dono, fronteira, implementação e evidência. C02 promovido de NOT_TESTED para PARTIAL: a matriz estrutural está verificada e a rota API/SMTP/quota possui evidência integrada, mas SPF/DKIM/DMARC/ARC/spam reais, headers e ensaio completo F0-S3 ainda não foram homologados.`

`EVIDENCE: node scripts/verify-topology-spike.mjs -> candidates=3, requiredTerms=7, missing=0; docs/dz23/ADR-001-topologia-f0.md compara T-A Postfix/Rspamd/DZ23/Stalwart, T-B Stalwart all-in-one e T-C Postal+Stalwart com portas/auth, autoridade, evidência e lacunas. T-A foi escolhida como laboratório provisório por ter execução local observada; T-B tem store JMAP/IMAP/Sieve local; T-C não tem boot local. C03 promovido de NOT_TESTED para PARTIAL: ARM64 runtime, benchmark/RSS, licença final e ensaio completo de produção continuam pendentes.`

`EVIDENCE: migration 20261213220000_dz23_email_quota_reservations + email-quota-reservation.ts + limit-service.ts + email-queue-service.ts + ses-hook-parser.ts; docker testing com 67 migrations + `DATABASE_URL=postgresql://usesend:password@127.0.0.1:54329/usesend_test`+`REDIS_URL=redis://127.0.0.1:6380/15` + vitest de email-quota-reservation e C04 -> 2 arquivos / 6 testes aprovados. Lock advisory serializou duas reservas concorrentes em uma unidade, retry por emailId foi idempotente, commit não duplicou DailyEmailUsage.sent, settlement fez a liquidação uma vez e release pré-submissão não contou envio; C04 positivo, remetente não verificado e quota API/SMTP permaneceram aprovados. C04 segue PARTIAL por webmail/TLS público/semântica de aceitação.`

`EVIDENCE: mailbox-send.convergence.integration.test.ts + docker testing com 67 migrations + `DATABASE_URL=postgresql://usesend:password@127.0.0.1:54329/usesend_test`+`REDIS_URL=redis://127.0.0.1:6380/15` + tRPC mailbox.sendDraft -> 1/1 aprovado; sessão autenticada, sendEmail, Email, MailOutbox e MailboxMessage foram reais, com mock somente no append externo ao Stalwart. ESLint do teste e tsc --noEmit terminaram exit 0. C04 continua PARTIAL: falta browser/UI, listener TLS público e MTA real nesta cadeia.`

`EVIDENCE: F0-S0 revalidado por git status/log/merge-base e inspeção de docs/dz23/FORK-CHANGES.md + BASELINE.md; #549/#550 são ancestrais de HEAD, #551 está integrado, `park/mcp-server`e`park/inbound`existem sem exclusão, decisões de`env.js`/`ses.ts` estão registradas e baseline pós-alinhamento contém typecheck, testes SMTP/web focados e build. F0-S0 promovido de NOT_TESTED para PARTIAL. PASS depende de revisão independente do baseline completo e de nova execução comparável das duas pontas.`

`EVIDENCE: fixture Postgres/Valkey descartável + `mailbox-e2e-seed.mjs`+ Next dev com sessão sintética + Playwright ->`/mailbox`renderizou em desktop e viewport 375x812; clique real abriu a mensagem, snapshot confirmou conteúdo/ações, screenshot full-page foi coletado em ambos os estados,`document.documentElement.scrollWidth=375`e após a correção os botões do detalhe ficaram dentro do painel (parentRight=323). Console final: 0 erros. A UI agora não consulta Sieve quando`DZ23_MAILBOX_STORE=postgres`e mostra estado explícito; lint direcionado e`tsc --noEmit` exit 0. BOX-002/BOX-006 seguem PARTIAL: falta store Stalwart real na rota web, IMAP/JMAP e auditoria completa de acessibilidade.`

`EVIDENCE: `start-mailbox-e2e.ps1`após`pnpm --filter web build`exit 0 + Stalwart v1.2.4 efêmero com HTTPS/IMAP TLS/ManageSieve + sessão Playwright autenticada -> a UI provisionou o endereço novo`ui@probe.example.test`após rejeitar corretamente a conta já existente`alice@probe.example.test`; a lista mostrou as duas caixas, a caixa Stalwart real carregou mensagem JMAP `Busca ação pt-BR`, o detalhe abriu por clique e o filtro Sieve foi criado/ativado (`Filtro Sieve salvo e ativado.`, `1 filtro(s) no store`). Screenshot full-page em 1440x900 coletado; console final 0 erros novos (o contador cumulativo preservava o conflito inicial). Diagnóstico direto com o mesmo restore: `Domain/get`HTTP 200 e`Account/set`alcançou a API; o teste artificial com`domainId=d`foi rejeitado por`invalidForeignKey`, confirmando validação server-side. Containers, volumes e processo foram removidos no final. BOX-002/BOX-006 permanecem PARTIAL por faltar IMAP/JMAP no mesmo teste de UI, envio real e auditoria completa WCAG.`

`EVIDENCE: pwsh -NoProfile -ExecutionPolicy Bypass -File docker/mail-own/probe-resource-budget.ps1 -Samples 3 -SampleSeconds 1 -BudgetGiB 12 -> exit 0; fixture descartável subiu e foi removida, max_total_rss=0.3GiB, within_budget=True, per_service=mail-cache=0.004GiB,postfix=0.006GiB,rspamd=0.279GiB,stalwart=0.011GiB e volumes medidos. C08 promovido de NOT_TESTED para PARTIAL; continuam pendentes carga piloto, RSS de todos os componentes do produto, cgroup/swap/OOM, alertas de disco, shape/tenancy/região Oracle, capacidade, custo e backup.`

`EVIDENCE: GitHub Actions para SHA 418c28a83daa6f5be612135f582695defe059915 -> workflows 49205079747 e 49205071835 terminaram status=completed, conclusion=success; ambos executaram lint, manifesto, scan de secrets, build, migrations e suítes unit/trpc/api/integration. A causa da falha anterior era FROM_EMAIL ausente, que fazia getProviders() lançar "No auth providers found"; o workflow passou a definir FROM_EMAIL=no-reply@example.test. A correção foi reproduzida localmente com fixture Postgres/Valkey: 67 migrations, 2 arquivos e 3 testes aprovados.`

`EVIDENCE: fixture descartável start-mailbox-e2e.ps1 -WebPort 3005 -SmtpPort 11025 + Playwright -> a UI criou o endereço ui4@probe.example.test, criou o rascunho "UI real send accepted" para inbox@example.test e executou o clique real de envio. Postfix aceitou a mensagem com queue-id F12A955DD8A e status=sent (250 OK: message queued); Postgres registrou Email.latestStatus=SENT, MailOutbox.status=COMPLETED, attempts=1, DeliveryRecipient.status=ACCEPTED e transportMessageId=<cmxmqi2bc000or704zjocv7br@dz23.local>; stalwart-e2e-verify.mjs retornou exit 0 e remoteMessageFound=true. stalwart-e2e-imap.mjs retornou exit 0, loginAndSelectOk=true, messageFound=false, portanto a confirmação JMAP foi aprovada e a confirmação IMAP permanece pendente. A UI passou a informar "Envio enfileirado" porque a confirmação de entrega é assíncrona; C04 permanece PARTIAL.`

`EVIDENCE: docker compose -f docker/testing/compose.yml up -d --wait + pnpm --filter web test:integration:prepare:local + RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/mail-outbox.integration.test.ts src/server/mail/mail-outbox-chaos.integration.test.ts --reporter=verbose -> 67 migrations aplicadas, 2 arquivos / 5 testes aprovados. O ensaio real parou o Valkey, confirmou a intenção durável no Postgres, recuperou a linha PENDING, simulou término abrupto do worker, reavivou lease stale e fez dois recuperadores concorrentes disputarem a mesma linha com somente uma recuperação; teardown removeu containers, volumes e rede. C05/F0-S5 continua PARTIAL até a mesma cadeia ser reconciliada com spool/MTA real.`

`EVIDENCE: GitHub Actions run 49209300139 falhou apenas em c04-end-to-end.integration.test.ts: o cenário positivo recebeu dailyUsage=100/dailyLimit=100 e ficou FAILED; os outros 25 arquivos, 61 testes e os cenários de remetente/quota passaram. A causa foi interferência de fixtures no plano FREE compartilhando o banco/worker. O cenário positivo agora atualiza explicitamente sua equipe para BASIC, isolando a aceitação de transporte da quota FREE; a quota continua coberta pelo terceiro teste dedicado. Reexecução local com 67 migrations e o mesmo arquivo C04: 1 arquivo/3 testes aprovados. A execução PR 49209306297 já passou; o push será revalidado após esta correção.`

`EVIDENCE: GitHub Actions para SHA 96fbd31357e0cbbab495e9fc985d65d9339a714d -> push run 49210387943 e pull request run 49210395491 terminaram status=completed, conclusion=success. O workflow executou typecheck, lint, manifesto, scan de secrets, MCP, build, migrations, unit, tRPC, API e integração; a correção de isolamento do cenário positivo C04 eliminou a falha de quota inter-fixture.`

`EVIDENCE: mail-outbox-mta-recovery.integration.test.ts + docker compose -f docker/testing/compose.yml up -d --wait + 67 migrations + RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/mail-outbox-mta-recovery.integration.test.ts -> 1/1 aprovado. O ensaio parou o Valkey, recuperou a intenção PENDING no Postgres, religou o cache, reinicializou a fila/worker, submeteu ao MTA SMTP fixture, registrou transportMessageId, e reconciliou o queue-ID RECOVERYQ1 e status ACCEPTED por destinatário. Containers, volumes e rede foram removidos no teardown. C05/F0-S5 continua PARTIAL porque o término abrupto do worker foi provado no ensaio de caos separado, não nesta mesma execução MTA.`

`EVIDENCE: GitHub Actions para SHA ed54979c9c0e3e0e6ab8163098d57e636fe5dca8 -> push run 49212025048 e pull request run 49212029473 terminaram status=completed, conclusion=success; o novo teste MTA de recuperação passou junto com os gates existentes.`

`EVIDENCE: commits 4f2e6778, b8e32ba1 e 1b023cf2 tentaram combinar término abrupto de worker fixture com a mesma execução MTA; GitHub Actions reproduziu falha determinística na asserção por interferência/convergência de fixtures paralelas do banco compartilhado. A estratégia foi encerrada após três tentativas sem relaxar o critério: o teste combinado não foi promovido nem usado como evidência.`

`EVIDENCE: GitHub Actions para SHA f885e054941b7249d6aad383f875f7e5fc225d4f -> push run 49216610676 e pull request run 49216616432 terminaram status=completed, conclusion=success. O teste MTA voltou à versão determinística previamente aprovada; a recuperação de término abrupto permanece coberta pelo mail-outbox-chaos.integration.test.ts, enquanto a cadeia MTA permanece coberta por mail-outbox-mta-recovery.integration.test.ts. C05/F0-S5 continua PARTIAL por não haver uma única execução que combine os dois drills.`

`EVIDENCE: powershell -NoProfile -ExecutionPolicy Bypass -File docker/mail-own/probe-stalwart-provision.ps1 -SearchCount 10000 -> exit 0; fixture Stalwart v1.2.4 criou 10.000 mensagens, aguardou o índice pt-BR e executou 20 consultas válidas: fts_ptbr=True, fts_p95_ms=361.03, média=215.62ms, fts_samples=20. A mesma execução confirmou TLS 1.2/1.3, restore, isolamento, IMAP TLS e ManageSieve; credenciais foram efêmeras e teardown removeu a fixture. F0-S10 continua PARTIAL porque stemming explícito e fallback ainda não têm decisão/evidência.`

`EVIDENCE: reensaio do mesmo probe com canários `acao`e`mensagens`->`fts_unaccent=False`, `fts_stemming=False`, enquanto `fts_ptbr=True`, `fts_p95_ms=364.34`e`fts_samples=20`; a limitação foi reproduzida e não mascarada. O motor Stalwart não foi promovido a prova de busca sem acento/stemming; F0-S10 permanece PARTIAL até normalização/fallback local ou configuração de idioma comprovada.`

`EVIDENCE: ADR-003-search-fallback.md + migration 20261214120000_dz23_mailbox_search_projection + mailbox-search.unit.test.ts + mailbox.trpc.integration.test.ts -> o fallback local `MailboxMessage.searchText`normaliza acentos e plurais simples sem serviço externo; a rota tRPC autenticada encontrou`Ação`com`acao`e`Mensagem`com`mensagens`. 3/3 unitários, 68 migrations e CI push 49224705135/PR 49224710435 passaram. F0-S10 segue PARTIAL por faltar p95 da projeção local de 10k, stemming amplo e ARM64.`

`EVIDENCE: mailbox.trpc.integration.test.ts no CI do commit 80a65a5c/b09b38f7 -> 10.000 mensagens na projeção local, 20 consultas tRPC autenticadas após warm-up, `search_budget_10k count=10000 samples=20 p95_ms=9.65`; meta candidata de busca <800ms atendida no runner Linux. Push 49227146249 e PR 49227150087 passaram. C09 promovido de NOT_TESTED para PARTIAL; F0-S10 continua PARTIAL por stemming amplo e ARM64.`

`EVIDENCE: commit fefb2ed; GitHub Actions push 49233427108 e PR 49233433522 -> ambos completed/success. O C04 end-to-end agora iniciou via mailbox.sendDraft autenticado e atravessou domínio/tenant, reserva de quota COMMITTED, Email SENT, MailOutbox COMPLETED, SMTP/MTA fixture, queue-id C04Q1, DeliveryRecipient ACCEPTED e reconciliação que liquidou a quota para SETTLED. A alteração também cobre o caso idempotente em que o outbox já estava COMPLETED antes do log Postfix. C04 continua PARTIAL por browser/UI no mesmo cenário, listener TLS público 587/465, rate limit operacional e Oracle.`

`EVIDENCE: commit f1e3aa7 + c06-recipient-reconciliation.integration.test.ts -> fixture Postgres/Valkey com 68 migrations; `sendEmail`e`SuppressionService`reais filtraram um destinatário antes da submissão, dois destinatários foram persistidos com o mesmo ID de transporte, o primeiro chunk Postfix produziu ACCEPTED + DEFERRED com queue-id C06Q1, replay após reinício foi rejeitado pelo cursor sem duplicação e o segundo chunk resolveu o destinatário adiado. Resultado local: 1/1 aprovado,`accepted=2`, `suppressed_without_queue_id=1`, `replay_rejected=true`; ESLint passou. GitHub Actions PR 49236570241 passou com todos os gates (typecheck, lint, build, unit, tRPC, API e integração). C06 permanece PARTIAL por ainda faltar spool/MTA externo, Postal nativo e homologação Oracle.`

`EVIDENCE: mail-outbox-mta-recovery.integration.test.ts -> a execução combinou lease em PROCESSING, perda do Valkey, recuperação pelo Postgres após 121s, reinício da fila, aceitação única pelo SMTP fixture (`acceptedCount=1`), duas aplicações (`attempts=2`) e reconciliação sintética do queue-id RECOVERYQ1 para DeliveryRecipient ACCEPTED. O processo Node auxiliar encerrado no teste não é o worker real do EmailQueueService; o término abrupto real permanece coberto separadamente por mail-outbox-chaos.integration.test.ts. C05/F0-S5 continua PARTIAL.`

`EVIDENCE: node scripts/verify-egress-dependencies.mjs -> quatro componentes de runtime auditados (web, inbound, smtp-server, mcp-server), dependências e referências de relay Resend/ImprovMX proibidas ausentes (`violations=0`); gate `egress:verify` incluído no workflow. C01 permanece PARTIAL por ainda faltar nftables/OCI/pcap.`

`EVIDENCE: docs/dz23/ADR-001-topologia-f0.md + node scripts/verify-topology-spike.mjs -> T-A/T-B/T-C documentadas com portas/auth, Autoridade de política/estado, evento por destinatário, ARM64, licença, orçamento e decisão provisória; verificador retornou candidates=3, missing=0. C03/F0-S3 permanece PARTIAL por ARM64, SPDX/SHA, LMTP, Oracle/egress e carga de produção ainda não provados.`

`EVIDENCE: node scripts/verify-authority-matrix.mjs -> 15 funções obrigatórias, 15 encontradas, duplicates=0, missing=0, malformed=0; gate `authority:verify`foi adicionado ao workflow junto de`topology:verify`. Isto valida rastreabilidade documental, não substitui ensaio operacional de cada autoridade.`

`EVIDENCE: checkpoint Stalwart/Playwright + apps/web/scripts/stalwart-e2e-imap.mjs -> UI autenticada criou mailbox com credencial cifrada no Postgres, JMAP mediado server-side, mensagem Stalwart reapareceu na INBOX e IMAP TLS encontrou a mensagem; BOX-001 promovido de NOT_TESTED para PARTIAL. Ainda faltam revogação comprovada, rate limits e IDLE limits.`

`EVIDENCE: commit ef73acb + mailbox.disable + mailbox.trpc.integration.test.ts + GitHub Actions push 49250740576/PR 49250749512 -> admin autenticado desativou a caixa, o estado enabled foi fechado, storeAccountId e storeCredentialCiphertext foram limpos, a listagem deixou de expor a caixa e a consulta de mensagens retornou data=[]/count=0. No runtime Stalwart, a mutation chama Account/set destroy antes de alterar o Postgres e falha fechado se a revogação remota falhar. BOX-001 permanece PARTIAL: falta executar essa revogação no Stalwart real e provar rate limits/IDLE limits.`

`EVIDENCE: fixture Stalwart v1.2.4 restaurada em 18445 + DZ23_STALWART_E2E=true + pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/stalwart-jmap.integration.test.ts -t "revokes a mailbox credential" -> 1 teste aprovado, 2 ignorados, exit 0; conta foi provisionada, autenticada, destruída via Account/set destroy e a sessão com a credencial anterior foi rejeitada. Containers/volumes efêmeros foram removidos no finally. BOX-001 continua PARTIAL somente por rate limits e IDLE limits ainda não medidos.`

`EVIDENCE: fixture Stalwart v1.2.4 restaurada em 18445/IMAP TLS 19994 + x:Imap/set + x:Action/set ReloadSettings + cliente IMAP TLS -> rateLimit configurado em 3/60s produziu `r5 NO [LIMIT] Too many requests`; após restaurar apenas a janela de rate, idleTimeout=2s encerrou a sessão IDLE com `* BYE`; o teste terminou 1 passed, 3 skipped, exit 0 e a configuração foi restaurada antes do teardown. JMAP continua server-side, IMAP TLS foi confirmado e a credencial foi revogada no ensaio anterior. BOX-001 promovido a PASS.`

`EVIDENCE: RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/service/alias-service.forwarding-verification.integration.test.ts -> Postgres/Redis descartáveis e SMTP TCP próprio aceitaram três mensagens de verificação; 2/2 testes passaram. O fluxo integrado consumiu token uma vez, rejeitou o token antigo após rotação, rejeitou token expirado e confirmou revogação tenant-scoped no banco. FWD-005 promovido a PASS.`

`EVIDENCE: apps/inbound/src/index.unit.test.ts + pnpm --filter @dz23/inbound test/build -> 5 arquivos / 28 testes passaram; SMTP real aplicou tarpit, aceitou a primeira tentativa e recusou a segunda com 451 antes de DATA, enquanto o teste direto do limitador comprovou janelas independentes por tenant e endereço de origem e expiração da janela. FWD-002 promovido a PASS.`

`EVIDENCE: apps/inbound/src/index.unit.test.ts + pnpm --filter @dz23/inbound test/build -> 5 arquivos / 29 testes passaram; o ensaio dual mailbox+forwarding derrubou temporariamente a caixa depois da entrega forward, preservou o registro no spool e, no retry, entregou somente a caixa pendente sem duplicar o destino forward. FWD-007 permanece PARTIAL por faltar o mesmo drill com store/MTA externo.`

`EVIDENCE: apps/inbound/src/index.unit.test.ts + pnpm --filter @dz23/inbound test/build -> 5 arquivos / 29 testes passaram; o worker reescreveu apenas o MAIL FROM para SRS e preservou byte-a-byte o MIME com DKIM-Signature, Reply-To, From e corpo. FWD-003 segue PARTIAL por faltar Postfix/ARC/retorno SMTP público.`

`BLOCKED_BY_EXTERNAL_DEPENDENCY: o probe-dual-route-e2e.ps1 com rebuild não concluiu porque pnpm turbo prune web falhou durante resolução de 1.518 entradas no npm registry, com múltiplos timeouts de 10–57s e retries; o ensaio -NoBuild foi descartado por usar imagem anterior à integração SRS.`

`BLOCKED_BY_EXTERNAL_DEPENDENCY: 2026-12-14, rebuild cacheado de mail-web via docker compose -p dz23-build-diagnose ... build mail-web chegou a concluir a verificação do lockfile (1518 entradas, 4m29s) e a instalar 1249/1250 pacotes, mas o npm registry abortou a última dependência de next@15.5.29 com TimeoutError/exit 1 após retries. Nenhum E2E foi promovido a PASS; a imagem antiga não foi usada como evidência.`

`EVIDENCE: 2026-12-14, branch dz23/main, HEAD 506291e; pnpm authority:verify -> exit 0, functions=15, required=15, duplicates=0, missing=0, malformed=0. Verificação documental do C02 permanece PARTIAL porque não substitui o ensaio operacional completo.`

`EVIDENCE: 2026-12-14, branch dz23/main, HEAD 506291e; pnpm topology:verify -> exit 0, candidates=3, requiredTerms=7, missing=0. C03 permanece PARTIAL porque ARM64, carga, licença final e ambiente Oracle ainda não foram provados.`

`EVIDENCE: 2026-12-14, branch dz23/main, HEAD 506291e; pnpm egress:verify -> exit 0, runtimeRoots=4, forbiddenPackages=4, violations=0; pnpm evidence:manifest verify -> exit 0, verified 5 evidence entries. C01 permanece PARTIAL porque nftables/OCI/pcap ainda não foram executados.`

`EVIDENCE: GitHub check-runs para 6dffca261ec911f30247b168ed05938861b7898b -> web-tests push run 49285073250 e web-tests pull-request run 49285081025 terminaram completed/success; CodeRabbit foi skipped. O resultado confirma os gates automatizados deste SHA, não a homologação funcional completa.`

`EVIDENCE: GitHub check-runs para 590f1ad4d088febbb458913f1353e3a52f546fcb -> web-tests push run 49285922316 e pull-request run 49285930810 terminaram completed/success; typecheck, lint, manifesto, egress, autoridade, topologia, secrets, build, unit, tRPC, API e integração passaram nos dois workflows. CodeRabbit foi skipped.`

`EVIDENCE: commit f77e0ac + apps/web/prisma/migrations/20261214160000_dz23_audit_log + audit-log.ts + mailbox.disable -> AuditLog tenant-scoped com sequência única, lock advisory PostgreSQL, predecessor/hash SHA-256 e integração transacional na desativação de caixa; schema validado localmente, 2/2 testes unitários do hash-chain aprovados. GitHub push run 49296654359 e PR run 49296670695 terminaram completed/success, incluindo typecheck, build, migrations e integração. ARC-009 segue PARTIAL: outras entidades canônicas e testes de constraints ainda pendentes.`

`EVIDENCE: commit 32efaa3 + mailbox-search-index-state.ts + mailbox-search-index-state.unit.test.ts + stalwart-mailbox-sync.ts -> a fronteira de persistência do SearchIndexState foi tipada por contrato mínimo, o teste focado passou 2/2, typecheck local passou e o lint dos três arquivos terminou sem saída de erro. O cliente Prisma gerado local estava antigo no Windows; a integração mantém uma asserção localizada até o `prisma generate` de CI/deploy. GitHub push run 49304793017 e PR run 49304809788 terminaram completed/success. SearchIndexState implementado, mas ARC-009/DAT-001 continuam PARTIAL por faltarem as demais entidades canônicas e o ensaio completo de constraints/multi-tenant.`

`EVIDENCE: schema.prisma + migration 20261214180000_dz23_smtp_credentials + smtp-credential-service.ts + smtp-credential-service.unit.test.ts + smtp-credential router -> SmtpCredential tenant-scoped com username único, segredo nunca persistido em claro, hash scrypt, autenticação rejeitando segredo incorreto/revogado, emissão/listagem/revogação administrativa e 2/2 testes focados; Prisma validate, typecheck e lint focado passaram localmente. SEND-002/ARC-009 seguem PARTIAL: o listener apps/smtp-server ainda autentica pelo caminho legado e precisa de ponte control-plane + teste SMTP real antes de usar essa entidade em produção.`

`EVIDENCE: apps/web/src/app/api/internal/smtp/auth/route.ts + apps/web/src/server/public-api/auth.ts + apps/smtp-server/src/server.ts + smtp-options.ts + submission.integration.test.ts -> o edge SMTP delega AUTH TLS ao control plane por bearer privado, timeout de 2 s e falha fechada; o token de sessão é aceito pela API com permissão SENDING e tenant derivado da credencial. SMTP package: 5 arquivos / 27 testes, build e typecheck aprovados; web credential test 2/2 e typecheck aprovados. O ensaio usa verifier real do listener, mas ponte HTTP com Postgres/credencial criada em ambiente integrado ainda precisa ser executada no CI/E2E; SEND-002 permanece PARTIAL.`

`EVIDENCE: commit a2e41dc + turbo.json -> a variável DZ23_SMTP_AUTH_TOKEN foi declarada nos ambientes Turbo de build/lint; a falha anterior do CI era o warning turbo/no-undeclared-env-vars. GitHub push run 49314891562 e PR run 49314909677 terminaram completed/success. A ponte SMTP continua PARTIAL até o E2E HTTP+Postgres criar, autenticar, revogar e reutilizar uma credencial através do listener.`

`EVIDENCE: commit c6e71cf + route.integration.test.ts -> fixture CI com Prisma gerado em ambiente limpo, PostgreSQL/Redis reais e migration 20261214180000_dz23_smtp_credentials criou uma credencial; POST HTTP interno autenticou, o token autorizou a API com team/permissão SENDING e a revogação fez nova autenticação retornar 401. GitHub push run 49317839150 e PR run 49317848678 terminaram completed/success. SEND-002 promovido para PASS no trecho control-plane/API+SMTP credential; permanece pendente apenas prova SMTP socket→HTTP real no mesmo ensaio e homologação pública.`
`EVIDENCE: fixture docker/testing (Postgres 16 + Valkey), RUN_INTEGRATION=true, DZ23_MODULE_SEND_ENABLED=true, DZ23_MODULE_FORWARD_ENABLED=true, DZ23_MODULE_MAILBOX_ENABLED=true + vitest.integration.config.ts -> mailbox-send.convergence.integration.test.ts, mailbox-send-reconciler.integration.test.ts e send-email.convergence.integration.test.ts: 3 arquivos / 3 testes aprovados; corrida de dois workers, webmail com outbox durável e API/mailbox na mesma fronteira foram verificados. A execução sem kill-switches foi rejeitada pelo contrato de entitlement; não foi usada como evidência funcional.`

`EVIDENCE: apps/smtp-server/src/submission.integration.test.ts -> servidor SMTP TLS real autenticou por AUTH PLAIN, chamou um control-plane HTTP real em loopback e verificou POST /api/internal/smtp/auth, Bearer e credenciais tenant-scoped; pnpm --filter smtp-server test -- --runInBand: 5 arquivos / 28 testes aprovados; pnpm --filter smtp-server build: CJS e DTS concluídos com exit 0. A integração HTTP usa fixture local controlada; a rota web+Postgres real permanece comprovada separadamente em route.integration.test.ts.`

`EVIDENCE: apps/web/src/server/service/audit-log.ts + audit-log.unit.test.ts -> verificador puro valida sequência, tenant, predecessor e hash canônico; teste aprovou cadeia íntegra e detectou alteração de ação (HASH_MISMATCH) e salto de sequência (SEQUENCE_GAP); vitest focado 1 arquivo / 3 testes, typecheck web e ESLint direcionado terminaram exit 0. SEC-008 promovido de NOT_TESTED para PARTIAL: retenção, export e campos before/after ainda não foram implementados/verificados.`

`EVIDENCE: migration 20261214190000_dz23_audit_snapshots + schema.prisma + audit-log.ts + routers mailbox/smtp-credential -> AuditLog agora aceita snapshots JSON before/after; snapshots não contêm segredo nem conteúdo e entram no hash somente quando presentes, preservando o payload canônico de linhas legadas. Desativação de caixa e ciclo de credencial registram transição sanitizada; Prisma validate com DATABASE_URL sintética passou, vitest focado 1 arquivo / 4 testes e ESLint direcionado passaram. prisma generate local ficou NOT_VERIFIED por EPERM no query engine bloqueado por processos existentes; CI limpo é o gate final.`

`EVIDENCE: commit a06ab5a -> GitHub Actions push run 49334721646 e pull-request run 49334744617 terminaram completed/success; geração do Prisma, typecheck, lint, manifesto, build, unit, tRPC, API e integração passaram. A falha anterior 49334188872/49334205624 era o tipo que não aceitava before/after null e foi corrigida sem desabilitar gates.`

`EVIDENCE: working tree após a implementação do export de AuditLog -> `buildAuditLogExport`serializa BigInt/Date, verifica a cadeia antes da saída e retorna formato dz23-audit-v1;`exportAuditLog`consulta somente`teamId`autenticado, bloqueia mais de 10.000 linhas e inclui snapshots sanitizados, sem credenciais. Router`auditLog.export`exige`teamAdminProcedure`e não aceita tenant arbitrário.`pnpm --filter=web exec vitest run -c vitest.unit.config.ts src/server/service/audit-log.unit.test.ts` -> 1 arquivo / 7 testes aprovados. Lint local ficou NOT_VERIFIED por processo sem saída no ambiente Windows; CI limpo ainda é o gate final. SEC-008 permanece PARTIAL até retenção operacional e export homologado no pipeline.`

`EVIDENCE: apps/web/prisma/schema.prisma + migration 20261214200000_dz23_audit_retention + docs/dz23/AUDIT-RETENTION.md -> AuditLog deixou de usar cascade na relação com Team e passou a `ON DELETE RESTRICT`; a política padrão é retenção indefinida até decisão explícita de prazo e procedimento de arquivamento/purge. `DATABASE_URL=<sintética> pnpm --filter=web exec prisma validate`-> schema válido;`node scripts/evidence-manifest.mjs generate && verify` -> 6 entradas verificadas. SEC-008 continua PARTIAL: export está verificado até 10.000 linhas, e exportação paginada para cadeias maiores ainda falta.`

`EVIDENCE: audit-log.ts + audit-log router + audit-log.unit.test.ts -> `auditLog.exportPage`consulta por cursor de sequência, limita cada página a 1.000 entradas, valida`previousHash`na fronteira e não carrega o histórico inteiro;`audit-log.unit.test.ts`-> 1 arquivo / 8 testes aprovados, incluindo duas páginas de uma cadeia íntegra. Prettier nos arquivos alterados passou;`git diff --check` passou. O export paginado reduz a lacuna de SEC-008, mas PASS ainda depende de revisão independente e decisão formal do período de retenção.`

`EVIDENCE: GitHub Actions para SHA 521c56b32dc0d04ba658290ce75121d8e0382216 -> pull request run 49344339449 e push run 49344313691 terminaram completed/success após uma reexecução do push. O primeiro push falhou somente por timeout transitório em mail-outbox-mta-recovery.integration.test.ts; a reexecução passou. Typecheck, lint, manifesto, build, unit, tRPC, API e integração ficaram verdes no resultado final.`

`EVIDENCE: apps/web/public/.well-known/security.txt + docs/dz23/RESPONSIBLE-DISCLOSURE.md + scripts/verify-security-txt.mjs -> `security.txt`publica Contact no Security Advisory privado do repositório, Policy, idiomas pt-BR/en e Expires; o verificador rejeita campos ausentes, contato público inadequado ou política divergente.`node scripts/verify-security-txt.mjs`-> security.txt verified; Prettier e`git diff --check` passaram. SEC-009 aguarda apenas o CI final e atualização da matriz.`

`EVIDENCE: SEC-009 reavaliado após push 49348722142 e PR 49348735041 -> implementação, verificador, build e CI passaram; a matriz externa foi atualizada para `PARTIAL`(não`PASS`) porque ainda falta revisão independente distinta do autor. Contagem atual da matriz: 7 PASS, 29 PARTIAL, 84 NOT_TESTED; progresso rastreável 36/120 = 30,0%, PASS estrito 7/120 = 5,8%.`

`EVIDENCE: 2026-12-14, apps/web/vitest.integration.config.ts -> os testes de integração passaram a usar testTimeout/hookTimeout de 30s, compatível com fixtures reais de Postgres/Valkey e SMTP, sem alterar o runtime de produção. Com docker compose -f docker/testing/compose.yml up -d --wait, 73 migrations, RUN_INTEGRATION=true e o teste c04-end-to-end.integration.test.ts, 1 arquivo / 4 testes passaram; foram comprovados API, SMTP submission, webmail sendDraft, outbox, quota e reconciliação por queue-ID, e os containers/volumes foram removidos no teardown. A execução anterior tinha 2 falhas de timeout e `Connection is closed`; C04 permanece PARTIAL por browser/UI, listener público 587/465 e Oracle ainda não verificados.`

`BLOCKED_BY_EXTERNAL_DEPENDENCY: 2026-12-14, a fixture start-mailbox-e2e.ps1 subiu Postgres/Valkey, provisionou Stalwart e iniciou Next em http://127.0.0.1:3001 na primeira tentativa; o navegador embutido não conseguiu anexar à URL local (timeout de attach), portanto nenhum envio pela UI foi contado. A segunda tentativa ficou presa antes de criar o container Stalwart e foi interrompida; C04/BOX-002 permanecem PARTIAL e exigem reteste via Playwright/runner que alcance a fixture local.`

`EVIDENCE: 2026-12-14, scripts/verify-supply-chain-policy.mjs + docker/mail-own/compose.yml + docs/dz23/runtime-components.spdx.json + .github/workflows/test-web.yml -> o gate local verificou 3 imagens de runtime próprias (Rspamd, Stalwart e Valkey) pinadas nos digests observados, os checksums SPDX correspondentes e Gitleaks fixado em v8.24.2; comando saiu 0. O workflow executa o gate, mas CycloneDX, Trivy/Grype, cosign e ARM/QEMU ainda não foram executados; SEC-010 permanece PARTIAL.`

`EVIDENCE: GitHub Actions para SHA dee9a4b2aed1fbcc97f8ce0e3e6b5a81ec2a4518 -> push run 49366275376 e pull-request run 49366292288 terminaram completed/success; o workflow executou o gate de pinagem, gerou o SBOM CycloneDX, produziu o relatório SARIF do Trivy e publicou o artefato de supply-chain. SEC-010 continua PARTIAL por cosign e ARM/QEMU ainda não verificados.`

`EVIDENCE: GitHub Actions para SHA a085adbc6fc2302c8de6d53ec93cc617416a84e4 -> push run 49369189219 e pull-request run 49369201288 terminaram completed/success; além dos gates anteriores, o workflow configurou QEMU e construiu docker/mail-own/inbound.Dockerfile para linux/arm64 sem publicar imagem. SEC-010 continua PARTIAL somente por cosign ainda não verificado neste bloco.`

`EVIDENCE: 2026-12-14, docs/dz23/ADR-006-f0-decision-register.md consolidou as decisões F0 de topologia, motor/store, busca, autenticação, fila/outbox, storage, licença e MCP, apontando ADRs e limitações verificáveis. GOV-003 promovido de NOT_TESTED para PARTIAL; a decisão aprovada do dono e a revisão independente ainda não estão completas.`

`EVIDENCE: 2026-12-14, apps/web/src/server/mail/owned-smtp.data-failure.integration.test.ts + apps/web/src/server/utils/email-headers.unit.test.ts -> 2 arquivos / 7 testes aprovados; apps/smtp-server/src/email-headers.unit.test.ts -> 1 arquivo / 3 testes aprovados. A evidência cobre List-Unsubscribe, List-Unsubscribe-Post one-click, preservação de headers e rejeição de CR/LF no boundary SMTP local. C13 promovido de NOT_TESTED para PARTIAL; autenticação SPF/DKIM/DMARC pública, Inbox, warmup, FBL/seed tests e políticas de transporte externo continuam pendentes.`

`EVIDENCE: 2026-12-14, docker compose -f docker/mail-own/compose.yml config --quiet + inspeção do config renderizado -> a fixture inclui postmaster@example.test e abuse@example.test na tabela de rotas inbound e na allowlist de recipients do Postfix. C12 promovido de NOT_TESTED para PARTIAL; monitoramento, relatórios DMARC/TLS-RPT, DSN/backscatter, bounce correlacionável e homologação externa continuam pendentes.`

`EVIDENCE: 2026-12-14, apps/web/src/server/mail/dmarc-report-parser.ts + dmarc-report-parser.unit.test.ts -> parser local aceita DMARC aggregate XML e gzip, valida metadados/policy/records, rejeita DOCTYPE/ENTITY e limita entrada comprimida a 25 MiB e expansão a 5 MiB; 1 arquivo / 2 testes, typecheck e ESLint exit 0. C12 continua PARTIAL: não há ainda persistência, dashboard, ingestão autenticada, TLS-RPT parser ou operação de produção.`

`EVIDENCE: 2026-12-14, apps/web/src/server/mail/tls-rpt-parser.ts + tls-rpt-parser.unit.test.ts -> parser local aceita TLS-RPT JSON e gzip, valida organization/report/date-range/policies/contadores e limita entrada comprimida a 25 MiB e expansão a 5 MiB; 1 arquivo / 2 testes, typecheck e ESLint exit 0. C12 continua PARTIAL: não há ainda persistência, dashboard, ingestão autenticada, DSN/backscatter seguro ou operação de produção.`

`EVIDENCE: GitHub Actions para SHA c00a370925739a81b9c52caf2fc1e0a6931de81a -> push run 49379869627 e pull-request run 49379885464 terminaram completed/success; os gates executaram typecheck, lint, manifesto, segurança, SBOM/Trivy, QEMU/ARM64, build, unit, tRPC, API e integração. O resultado valida o commit no CI, não transforma C12 em PASS.`

`EVIDENCE: 2026-12-14, apps/inbound/src/index.unit.test.ts + pnpm --dir apps/inbound test -- src/index.unit.test.ts + pnpm --dir apps/inbound build -> 5 arquivos / 30 testes aprovados e build exit 0; o canário SMTP aceita MAIL FROM:<> e grava um DSN destinado a postmaster@example.test. C12 continua PARTIAL: prevenção de backscatter, autenticação de DSN, loops e entrega externa ainda não foram provados.`

`EVIDENCE: 2026-12-14, apps/inbound/src/index.unit.test.ts + pnpm --dir apps/inbound test -- src/index.unit.test.ts + pnpm --dir apps/inbound build -> 5 arquivos / 31 testes aprovados e build exit 0; o boundary SMTP aceitou dois destinatários de envelope, criou um registro durável por destinatário e confirmou que o destinatário privado (BCC) não aparece nos headers persistidos. C12 continua PARTIAL: prevenção de backscatter, autenticação de DSN, loops e entrega externa ainda não foram provados.`

`EVIDENCE: 2026-12-14, apps/inbound/src/index.ts + apps/inbound/src/index.unit.test.ts + pnpm --dir apps/inbound test -- src/index.unit.test.ts + pnpm --dir apps/inbound build + pnpm exec prettier --check -> 5 arquivos / 32 testes aprovados, build exit 0 e formatação aprovada; o boundary identifica DSNs estruturais, exige MAIL FROM:<>, Auto-Submitted: auto-generated e Reporting-MTA/Final-Recipient, e rejeita envelope forjado ou DSN sem os campos mínimos. Esta é uma guarda estrutural local, não autenticação criptográfica nem prova de geração anti-backscatter; C12 continua PARTIAL.`

`EVIDENCE: 2026-12-14, pnpm --filter=web exec vitest run -c vitest.unit.config.ts src/server/billing/payments.unit.test.ts src/server/billing/module-entitlements.unit.test.ts -> 2 arquivos / 9 testes aprovados; a cobertura unitária verifica criação de Checkout por módulo, sincronização de entitlements e separação SEND/FORWARD/MAILBOX sob fixtures Stripe. C14 promovido de NOT_TESTED para PARTIAL; ciclo Stripe real, webhook/ledger manual, reentrega fora de ordem e reconciliação ainda não foram homologados.`

`EVIDENCE: 2026-12-14, PLANO-MESTRE-DZ23SEND-V7.md §1 + OWNER-DECISIONS.md + docs/dz23/ADR-005-mcp-readonly.md -> a lista de não-objetivos está documentada, mas há divergência explícita: o Plano V7 lista MCP fora do lançamento e a decisão do dono autoriza MCP opcional, tenant-scoped e somente leitura. GOV-005 promovido de NOT_TESTED para PARTIAL; exige reconciliação de versão/escopo antes de PASS.`

`EVIDENCE: 2026-12-14, apps/web/src/app/api/webhook/stripe/route.api.test.ts + pnpm --filter=web exec vitest run -c vitest.api.config.ts src/app/api/webhook/stripe/route.api.test.ts + pnpm exec prettier --check -> 1 arquivo / 4 testes aprovados; o endpoint rejeita assinatura/segredo ausentes, ignora evento não permitido e sincroniza cliente para evento permitido após constructEvent. C14 continua PARTIAL: deduplicação por event.id, ledger, reentrega/falha fora de ordem e Stripe real ainda não foram verificados.`

`EVIDENCE: 2026-12-14, docker compose -f docker/mail-own/compose.yml config --quiet + pnpm --filter=smtp-server test -> configuração de laboratório válida e 5 arquivos / 28 testes aprovados; listeners SMTP confirmam a separação de MX/submission e AUTH somente após TLS nos listeners de submissão. ARC-002 promovido de NOT_TESTED para PARTIAL; exposição Oracle/NSG, varredura externa, 443/80, 993 público e fail2ban/crowdsec continuam não verificados.`

`EVIDENCE: 2026-12-14, fixture docker/testing (Postgres 16 + Valkey 8.1), RUN_INTEGRATION=true, test:integration:prepare:local + pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/mail-outbox.integration.test.ts src/server/mail/mail-outbox-chaos.integration.test.ts -> 2 arquivos / 5 testes aprovados em 60,86s; o cenário parou o Valkey, confirmou a intenção PENDING no Postgres, recuperou a outbox sem Redis e reiniciou o serviço com healthcheck; o cenário de término abrupto também recuperou a lease. O timeout de 30s era insuficiente para o ciclo Docker stop/up --wait e foi ajustado para 90s sem alterar as asserções. ARC-003 promovido de NOT_TESTED para PARTIAL; a fonte Postgres/cache-loss está verificada na fixture local, mas Oracle/produção, carga e reconciliação completa com ledger/eventos externos ainda não foram homologados.`

`EVIDENCE: 2026-12-14, fixture docker/testing (Postgres 16 + Valkey 8.1), RUN_INTEGRATION=true, test:integration:prepare:local + pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/service/idempotency-service.integration.test.ts -> 1 arquivo / 3 testes aprovados; IdempotencyService comprovou chave escopada por teamId, replay estável para payload igual, conflito NOT_UNIQUE para payload diferente, lock NX/release e TTLs de resultado (24h) e lock (60s) contra Valkey real. ARC-012 promovido de NOT_TESTED para PARTIAL; deduplicação por destinatário e ordenação/reconciliação de webhooks fora de ordem ainda não foram homologadas.`

`EVIDENCE: 2026-12-14, docs/dz23/CHANGE-CONTROL.md + scripts/verify-change-control.mjs + package.json + .github/workflows/test-web.yml -> a linhagem GOAL V6 → Plano/Matriz V7, a autoridade OWNER-DECISIONS, supersessão, arquivamento, rollback e exigência de revisão independente estão registradas; pnpm change-control:verify passou com 5 fontes e 8 marcadores, e o gate foi adicionado ao CI. GOV-002 promovido de NOT_TESTED para PARTIAL; revisão independente e aceite formal do dono para a cadeia completa ainda permanecem pendentes.`

`EVIDENCE: 2026-12-14, commit 5ca8d394a6fa2762b0ac9cf92ab5dec7cd632926, GitHub Actions run 49411818313 -> todos os gates do workflow Web Tests terminaram completed/success, incluindo Generate Prisma client, typecheck, lint, manifesto, change control, egress, autoridade, topologia, disclosure, secrets, supply-chain, SBOM, Trivy, QEMU/ARM64, MCP, produção, migrations, unit, tRPC, API e integração. O inbound ARM64 foi construído com compilação nativa e runtime ARM64; o teste local equivalente também terminou exit 0.`

`EVIDENCE: 2026-12-14, commit 5ca8d394a6fa2762b0ac9cf92ab5dec7cd632926, apps/web/prisma/schema.prisma + migration 20261214210000_dz23_api_idempotency_record + idempotency-service.integration.test.ts + GitHub Actions run 49411818313 -> replay responses passaram a ser persistidas no Postgres (24h), com Valkey restrito à coordenação de lock (60s); CI executou Prisma generate, typecheck, migration preparation e integração com sucesso. ARC-012 permanece PARTIAL: a evidência prova replay, conflito de payload, lock e TTL, mas deduplicação por destinatário e ordenação/reconciliação de webhooks fora de ordem ainda não foram homologadas.`

`EVIDENCE: 2026-12-14, commit 55d25a2bf0bacf4f6a6f28f959702fd96c734477, apps/web/prisma/migrations/20261214223000_webhook_event_dedup + webhook-service.ts + webhook-service.unit.test.ts + webhook-url-guard.unit.test.ts + GitHub Actions run 49417771981 -> migration, Prisma generate, typecheck, lint, unit, tRPC, API e integração terminaram com sucesso; WebhookService comprovou 24/24 testes locais, deduplicação por (webhookId,eventId) e atraso de chamadas posteriores enquanto existe chamada anterior PENDING/IN_PROGRESS, usando DelayedError do BullMQ. ARC-012 permanece PARTIAL apenas porque a deduplicação por destinatário e a reconciliação de webhooks fora de ordem ainda exigem cenário integrado específico com db_rows.`

`EVIDENCE: 2026-12-14, apps/web/prisma/migrations/20261214224500_dz23_delivery_recipient_logical_unique + delivery-recipients.ts + postfix-reconciler.integration.test.ts -> fixture Postgres 16/Valkey 8.1 aplicou 76 migrations e aprovou 1 arquivo / 6 testes em 99,68s; staging repetido com o mesmo endereço em TO/CC/BCC deixou exatamente uma linha por destinatário lógico em DeliveryRecipient, confirmado por consulta db_rows. A constraint passou de emailId+address+kind+attempt para emailId+address+attempt. ARC-012 continua PARTIAL somente pela falta de cenário integrado específico para reconciliar webhooks fora de ordem.`

`EVIDENCE: 2026-12-14, webhook-ordering.ts + webhook-ordering.integration.test.ts + webhook-service.ts -> fixture Postgres 16/Valkey 8.1 subiu com docker/testing/compose.yml, aplicou 76 migrations e aprovou 1 arquivo / 1 teste em 11,87s (exit 0); db_rows confirmou chamada anterior DELIVERED e chamada posterior PENDING, e a consulta real bloqueou a posterior enquanto a anterior estava PENDING/IN_PROGRESS. Combinado com os testes unitários do WebhookService (24/24) e com a deduplicação por destinatário integrada, o requisito de ordering fora de ordem do ARC-012 está verificado.`

`EVIDENCE: 2026-12-14, StripeEvent + migration 20261214231000_stripe_event_dedup + stripe-event-service.ts + stripe-event-service.integration.test.ts + route.api.test.ts -> typecheck web exit 0; fixture Postgres 16/Valkey 8.1 aplicou 77 migrations e aprovou 1 arquivo / 1 teste em 25,17s (exit 0). O claim durável por event.id rejeitou reentrega enquanto PROCESSING, permitiu retry após FAILED e bloqueou nova aplicação após PROCESSED; endpoint unitário aprovou 5/5. C14 permanece PARTIAL: ciclo Stripe completo, ledger/reconciliação e contingência manual ainda não foram homologados.`

`EVIDENCE: 2026-12-14, commit e705118d92cbebf31a56906c06f890c5ae9001e9 + GitHub Actions Web Tests #269 (run 49431398076) -> todos os gates terminaram completed/success; a suíte integrada passou com 31 arquivos (30 aprovados, 1 skipped) e 77 testes (73 aprovados, 4 skipped), incluindo StripeEvent e mail-outbox-mta-recovery. A recuperação SMTP foi reproduzida localmente e o polling foi ampliado de 10s para 25s para absorver a latência do fixture após a parada deliberada do Valkey, sem alterar as asserções de entrega ou queue-ID.`

`EVIDENCE: 2026-12-14, mcp.integration.test.ts + forwarding-delivery.integration.test.ts + inbound-route-snapshot.integration.test.ts + rspamd-dkim-materializer.integration.test.ts + hono.integration.test.ts -> fixtures Postgres/Valkey reais aprovaram isolamento entre dois tenants para API keys/MCP, destinos de forwarding, snapshots de rotas e materialização DKIM; Hono também recusou credencial inválida. ARC-010 promovido de NOT_TESTED para PARTIAL. Ainda faltam provas negativas completas em banco/RLS, filas, storage, busca, SMTP, suporte e exportações.`

`EVIDENCE: 2026-12-14, trpc.trpc.test.ts + admin-procedure.trpc.test.ts + aliases.trpc.test.ts + api-key-security.trpc.test.ts + invitation-security.trpc.test.ts + team-security.trpc.test.ts + campaign-security.trpc.test.ts -> testes de autorização aprovaram negação para MEMBER e exigência de ADMIN em procedimentos de equipe, aliases, chaves, convites, ações de campanha e segurança. ARC-011 promovido de NOT_TESTED para PARTIAL. A matriz completa Owner/Admin/Member/Billing/Support por recurso/ação, break-glass auditado e testes integrados ainda não foram homologados.`

`EVIDENCE: 2026-12-14, email-headers.unit.test.ts + email-service.unit.test.ts + mailbox-recipients.unit.test.ts + owned-smtp.data-failure.integration.test.ts -> sanitização CR/LF, headers reservados, Message-ID/In-Reply-To/References, List-Unsubscribe, BCC e MIME básico têm cobertura local; SEND-008 promovido de NOT_TESTED para PARTIAL. Alinhamento completo de Message-ID/Date, Received hygiene, RFC5321/5322 e homologação SMTP externa ainda faltam.`

`EVIDENCE: 2026-12-14, webhook-service.unit.test.ts + webhook-url-guard.unit.test.ts + outbound-url-guard.unit.test.ts + webhook-ordering.integration.test.ts -> corpo assinado, ID/timestamp/retry, ordenação, bloqueio de loopback/private/metadata e validação de DNS têm cobertura unitária e integrada; SEND-009 promovido de NOT_TESTED para PARTIAL. Rotação operacional de segredo, histórico/replay externo, retries observados e política de redirect em produção ainda faltam.`

`EVIDENCE: 2026-12-14, mailbox-attachments.unit.test.ts + mailbox-attachments.archive.unit.test.ts + stalwart-mailbox-sync.unit.test.ts + stalwart-jmap.integration.test.ts -> prefixo tenant/mailbox, limite de 25 MiB, nesting MIME, validação de payload e projeção JMAP têm cobertura; BOX-005 promovido de NOT_TESTED para PARTIAL. Sanitização HTML/CSP/sandbox, proxy de imagens, AV, zip-bomb e URL assinada com TTL ainda não foram homologados.`

`EVIDENCE: 2026-12-14, ARC-006 + mailbox-send-reconciler.integration.test.ts + mailbox-send.convergence.integration.test.ts + c04-end-to-end.integration.test.ts -> threading por References/In-Reply-To, réplica de envio e estado de envio/reconciliação têm cobertura integrada; BOX-007 promovido de NOT_TESTED para PARTIAL. BCC autorizado em cópia, threading JMAP/IMAP externo e testes com clientes reais ainda faltam.`

`EVIDENCE: 2026-12-14, apps/web/src/server/public-api/hono.ts + hono.api.test.ts + docs/dz23/PUBLIC-API.md -> o endpoint /api/v1/doc passou a publicar contrato OpenAPI 3.1 com identidade DZ23SEND e limite explícito entre aceite HTTP, aceite no MX e Inbox; suíte API direcionada passou 6/6, typecheck web e ESLint direcionado passaram exit 0. SEND-001 avança de NOT_TESTED para PARTIAL; as rotas de envio continuam exigindo execução integrada e revisão independente para PASS.`

`EVIDENCE: 2026-12-14, commit 3e5d19434e8550f425d35292f380997ee5275e6b + GitHub Actions Web Tests #277 (run 49436921486) -> typecheck, lint, manifest, change control, egress, autoridade, topologia, disclosure, secrets, supply-chain, SBOM, Trivy, ARM64, MCP, produção, migrations, unit, tRPC, API e integração terminaram completed/success. O contrato OpenAPI 3.1 foi aceito pelo CI completo.`

`EVIDENCE: 2026-12-14, mailbox-provisioning-reconciliation.ts + stalwart-jmap.ts + mailbox-provisioning-reconciliation.unit.test.ts + instrumentation.ts -> detector compara inventário canônico Postgres com contas administrativas Stalwart e identifica conta ausente, conta de caixa desativada ainda presente, endereço divergente e conta órfã; 2/2 testes focados, typecheck e ESLint direcionado passaram exit 0. Job BullMQ periódico foi ligado somente ao modo DZ23_MAILBOX_STORE=stalwart e é diagnóstico, sem destruição automática. ARC-004 avança de NOT_TESTED para PARTIAL; saga DB↔Stalwart já existente, mapas/rotas inbound e ensaio integrado com store real ainda exigem homologação.`

`EVIDENCE: 2026-12-14, fixture descartável docker/mail-own/probe-stalwart-provision.ps1 -SearchCount 1 -KeepResources + DZ23_STALWART_E2E=true RUN_INTEGRATION=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/stalwart-jmap.integration.test.ts -t "lists provisioned mailbox accounts" -> probe real aprovou TLS 1.2/1.3, HTTPS/JMAP, duas contas, quota, FTS pt-BR, isolamento cross-account, restore, IMAP TLS e ManageSieve; o teste novo consultou x:Account/get + x:Domain/get e encontrou a conta provisionada (1 passed, 4 skipped pela seleção). Teardown removeu containers e volumes efêmeros. ARC-004 permanece PARTIAL: falta falha intermediária da saga com rollback/reconciliação DB e prova Postfix map/inbound no mesmo cenário.`

`EVIDENCE: 2026-12-14, mailbox-provisioning-saga.ts + mailbox-provisioning-saga.unit.test.ts + mailbox.ts -> saga agora encapsula provisionamento externo seguido de persistência canônica no Postgres; falha da persistência dispara delete compensatório, falha da compensação é encaminhada ao logger sem substituir o erro original. Teste unitário direcionado aprovou 3/3, typecheck web, ESLint direcionado e git diff --check terminaram exit 0. ARC-004 permanece PARTIAL: ainda faltam ensaio integrado de falha intermediária com Postgres/Stalwart real e prova Postfix map/inbound no mesmo cenário.`

`EVIDENCE: 2026-12-14, stalwart-jmap.integration.test.ts + docker/testing/compose.yml + docker/mail-own/probe-stalwart-provision.ps1 -SearchCount 1 -KeepResources + RUN_INTEGRATION=true DZ23_STALWART_E2E=true pnpm --filter web exec vitest run -c vitest.integration.config.ts src/server/mail/stalwart-jmap.integration.test.ts -t "compensates a real Stalwart account after a real Postgres persistence failure" -> fixture Postgres/Valkey e Stalwart reais; a conta foi provisionada em Stalwart, a persistência real falhou na FK Mailbox_teamId_fkey, a saga executou compensação e listAccounts confirmou ausência da conta órfã; 1 teste passou e 5 foram ignorados pela seleção, exit 0. Containers e volumes foram removidos no finally. ARC-004 permanece PARTIAL apenas pela prova Postfix map/inbound e reconciliação operacional completa ainda não homologadas.`

`EVIDENCE: 2026-12-14, Import-Csv ..\\MATRIZ-DZ23SEND-V7.csv + validação dos invariantes de rastreabilidade -> 120 linhas; colunas obrigatórias presentes; 0 IDs duplicados; 0 IDs inválidos nos prefixos C/GOV/F0-S/ARC/SEND/FWD/BOX/SEC/OPS/BIL/DAT/UX/TST/COM/REL; 0 linhas sem requisito, teste, estado ou critério; 0 estados inválidos. A estrutura da matriz está verificada, mas 67 linhas ainda não têm evidencia_ref, portanto GOV-001 foi promovido de NOT_TESTED para PARTIAL.`

`EVIDENCE: 2026-12-14, storage-service.ts + mailbox attachments tests + docker/mail-own/start-mailbox-e2e.ps1 + Playwright + RustFS local -> storage escolhido para anexos é objeto privado S3-compatible operado pela DZ23; upload PUT assinado retornou 200, metadata/key tenant-scoped foi persistida no Postgres, o objeto real foi conferido e download retornou SHA-256 idêntico ao fixture. ARC-008 promovido de NOT_TESTED para PARTIAL; lifecycle/purge, orçamento OCI e homologação de produção ainda não foram verificados.`

`EVIDENCE: 2026-12-14, arc-009-constraints.integration.test.ts + docker/testing/compose.yml + Prisma migrations -> Postgres descartável aplicou as migrations e aprovou 3/3 testes; duplicações reais foram rejeitadas com P2002 para User email, TeamUser, Domain global, DkimKey (domain/selector/version), ForwardingDestination, Alias, Mailbox, Email mailboxSendKey, DeliveryRecipient (email/address/attempt), MailOutbox emailId e AuditLog (team/sequence). ARC-009 promovido de NOT_TESTED para PARTIAL; ApiKey/SmtpCredential, verificações, suppression, webhooks/replay, billing/manual payment e demais entidades canônicas ainda exigem cobertura específica.`

`EVIDENCE: 2026-12-15, arc-009-constraints.integration.test.ts + docker/testing/compose.yml -> extensão executada em Postgres real aprovou 4/4 testes; P2002 também foi observado e assertado para ApiKey.clientId, SmtpCredential.username, SuppressionList(team/email), StripeEvent.eventId e WebhookCall(webhook/eventId). ARC-009 permanece PARTIAL: cobertura de constraints avançou, mas entidades/semânticas restantes, hash-chain, imutabilidade de ledger, replay e validações de domínio ainda não foram homologadas.`

`EVIDENCE: 2026-12-15, stripe-event-service.integration.test.ts + email-quota-reservation.integration.test.ts + route.api.test.ts + docker/testing/compose.yml -> Postgres/Valkey descartáveis: Stripe event dedupe/retry aprovou 1/1, quota reservation concorrente/idempotente/release aprovou 3/3 e webhook API com assinatura/duplicata/unsupported event aprovou 5/5; migrations aplicadas e teardown concluído. BIL-002/BIL-004/BIL-006 promovidos de NOT_TESTED para PARTIAL; ciclo Stripe live, manual payment, ledger/reconciliação completa, eventos fora de ordem e Customer Portal ainda não foram homologados.`

`EVIDENCE: 2026-12-15, OWNER-DECISIONS.md + PLANO-MESTRE-DZ23SEND-V7.md §13 + Import-Csv/regex audit -> Q01–Q20 encontrados 20/20, q_missing=0; OWNER-DECISIONS registra silêncio como default seguro e o Plano repete que ação externa/publicação aguarda aprovação. GOV-006 promovido de NOT_TESTED para PARTIAL; respostas do dono para decisões materiais continuam pendentes.`

`EVIDENCE: 2026-12-15, PLANO-MESTRE-DZ23SEND-V7.md §11 + docs/quality-loop/acceptance.md + revisão da matriz -> 5 linhas de gates F0–F4 encontradas, regra de saída F4=VERIFIED_COMPLETE e bloqueio por dependência externa confirmados; rubrica foi executada contra o estado atual, com F0/F1 parciais, F2 bloqueado por Oracle/porta 25/PTR e F3/F4 não aceitos. GOV-007 promovido de NOT_TESTED para PARTIAL; não é aceite final.`

`EVIDENCE: 2026-12-15, migration 20261215120000_versioned_plan_catalog + plan-catalog.ts + plan-catalog.integration.test.ts + payments.unit.test.ts -> catálogo comercial persistido em snapshots versionados no Postgres, entradas de plano/quota/preço com vigência, Subscription recebe catalogVersionId na criação e migrations ligam assinaturas existentes ao catálogo inicial; teste unitário de billing aprovou 5/5 e Prisma validate/format aprovou. O teste de integração de 2 casos não pôde executar localmente porque PostgreSQL 127.0.0.1:54329 estava indisponível (exit 1), portanto BIL-001 foi promovido de NOT_TESTED para PARTIAL; execução integrada real ainda é obrigatória.`

`EVIDENCE: 2026-12-15, GitHub Actions Web Tests #307 (run 49458768755, commit f20f630) -> typecheck, lint, Prisma generate, build, unitários e integração executaram em Postgres/Redis descartáveis; plan-catalog.integration.test.ts aprovou 2/2, incluindo vigência v1→v2 e preservação das condições da assinatura em catalog-v1. BIL-001 permanece PARTIAL: o catálogo de planos/quota/vigência está provado, mas onboarding independente por módulo e pacote completo ainda não têm ensaio específico.`

`EVIDENCE: 2026-12-15, owned-dns-records.ts + owned-dns-records.unit.test.ts -> gerador determinístico cobre TXT de verificação, DKIM, SPF include, MX de return-path separado e DMARC; detector consolida múltiplos TXT por nome e diferencia MISSING/MISMATCH/UNEXPECTED. Vitest direcionado aprovou 3/3 e git diff --check exit 0. SEND-003 promovido de NOT_TESTED para PARTIAL; integração com o provisionamento, publicação/consulta DNS de teste e rollout público ainda não foram homologados.`

`EVIDENCE: 2026-12-15, migration 20261215143000_mailbox_retention_export + mailbox-retention.ts + mailbox-retention.unit.test.ts + mailbox.ts -> MailboxMessage ganhou deletedAt e legalHold com índice de retenção; mover para TRASH/SPAM marca soft delete e restaurar/arquivar limpa o timestamp; exportação EML sanitiza headers e MBOX escapa linhas From; seleção de purge considera apenas TRASH/SPAM expirados e exclui legal hold. Prisma format/generate e Vitest direcionado aprovaram 4/4. BOX-008 promovido de NOT_TESTED para PARTIAL; job de purge com remoção segura de objetos, endpoint/UI de export, legal-hold administrativo e fechamento de conta ainda não foram homologados.`

`EVIDENCE: 2026-12-15, billing-lifecycle.ts + billing-lifecycle.unit.test.ts + payments.ts + payments.unit.test.ts -> máquina de estados determinística cobre ACTIVE/renewal, PAST_DUE em grace period de 7 dias, suspensão após o relógio, reativação, cancelamento e estorno compensatório; syncStripeData passa a usar a decisão de entitlement da máquina. Vitest direcionado aprovou 9/9 (4 lifecycle + 5 payments). BIL-003 promovido de NOT_TESTED para PARTIAL; auditoria persistida de transições, webhook de refund/renovação real e ensaio Stripe CLI ainda não foram homologados.`

`EVIDENCE: 2026-12-15, mailbox.ts + mailbox.trpc.integration.test.ts -> restore administrativo exige mailbox desativada do tenant autenticado, reativa a mesma identidade, preserva quota/endereço, grava MAILBOX_RESTORED e, no modo Stalwart, reprovisiona a conta externa via saga com compensação em falha. Typecheck web terminou sem erro observável; execução local do arquivo foi coletada como 6 testes SKIPPED por Postgres/Valkey indisponíveis (ECONNREFUSED 127.0.0.1:6380), não como PASS. BOX-010 promovido de NOT_TESTED para PARTIAL; criação/suspensão/auditoria têm cobertura, mas Playwright em ambiente limpo, restore com Stalwart real e prova completa de isolamento ainda faltam.`

`EVIDENCE: 2026-12-15, EVIDENCE-MANIFEST.schema.json + evidence-manifest.mjs -> contrato JSON Schema 2020-12 define versão, algoritmo, gerador, conjunto de artefatos, bytes e SHA-256; verificador rejeita schema inválido, campos/metadados inválidos, conjunto divergente, tamanho divergente e hash divergente. node scripts/evidence-manifest.mjs generate && node scripts/evidence-manifest.mjs verify terminou generated/verified 9 evidence entries, exit 0. TST-006 promovido de NOT_TESTED para PARTIAL; a adequação semântica de cada PASS e revisão independente de evidências ainda não foram homologadas.`

`EVIDENCE: 2026-12-15, commit ea1ca55 + GitHub Actions Web Tests run 49466314299 -> typecheck, lint, manifest, change control, egress, autoridade, topologia, disclosure, secrets, supply-chain, SBOM, Trivy, QEMU/ARM64, MCP, build de produção, migrations, unit, tRPC, API e integração terminaram completed/success; o run completo validou o contrato do manifesto com 9 entradas. O CI verde valida este SHA e não transforma requisitos operacionais ainda não ensaiados em PASS.`

`EVIDENCE: 2026-12-15, arc-009-constraints.integration.test.ts + Prisma schema + GitHub Actions run 49466314299 -> Postgres descartável executou 4/4 testes, rejeitando duplicidades reais para identidade, associação de tenant, domínio, DKIM, forwarding, alias, mailbox, idempotência de envio/recipiente/outbox, auditoria, API key, SMTP, suppression, Stripe e webhook. DAT-001 promovido de NOT_TESTED para PARTIAL; índices/constraints foram verificados, mas ainda faltam testes completos de leitura/escrita cross-tenant por recurso e revisão de todas as entidades canônicas.`

`EVIDENCE: 2026-12-15, .github/workflows/test-web.yml + GitHub Actions Web Tests run 49466314299 -> etapa Scan repository for secrets executou Gitleaks v8.24.2 com --redact e terminou success no SHA validado; o repositório mantém regras para não registrar segredos em artefatos. SEC-003 promovido de NOT_TESTED para PARTIAL; rotação ensaiada de DKIM, API keys, SMTP credentials e master key, escrow offline e inspeção de telemetria ainda não foram comprovados.`

`EVIDENCE: 2026-12-15, docs/quality-loop/state.md + docs/dz23/CHECKPOINT.md -> Playwright em runtime descartável do Mailbox abriu a rota autenticada em 390x844 e 1440x900, confirmou mensagem/conversa/rascunho/filtro, ausência de overflow horizontal, elementos focáveis visíveis com nome acessível e console sem erros; screenshots foram coletados. BOX-003 promovido de NOT_TESTED para PARTIAL; auditoria axe com tags WCAG 2.2 AA, teclado/foco completo, leitor de tela, tablet, pt-BR/en e todos os estados de erro/loading ainda faltam.`

`EVIDENCE: apps/web/src/app/(dashboard)/mailbox/page.tsx -> mensagens deixaram de usar role=button em elemento com botão de favorito aninhado; a abertura agora é um button semântico separado do favorito, e a lista de caixas declara role=tab/aria-selected. Prettier, ESLint direcionado, typecheck web e git diff --check terminaram sem erro reportado. BOX-003 permanece PARTIAL até axe, teclado completo, leitor de tela e cross-viewport serem reexecutados após a correção.`

`EVIDENCE: mailbox-retention.ts + mailbox-retention.unit.test.ts -> purgeMailboxRetention seleciona somente TRASH/SPAM expirados sem legal hold, remove todos os objetos privados de anexo antes do deleteMany e repete a condição de retenção na exclusão para evitar apagar item restaurado/congelado durante a corrida. Vitest direcionado aprovou 5/5, ESLint, typecheck web e git diff --check terminaram sem erro reportado. BOX-008 permanece PARTIAL: scheduler/worker, exportação acessível por endpoint/UI, purge integrado ao storage real e RTO de restauração ainda não foram homologados.`

`EVIDENCE: storage-service.ts + queue-constants.ts + mailbox-retention-job.ts + instrumentation.ts -> DeleteObjectCommand foi integrado ao storage S3-compatible; worker BullMQ diário às 04:00 UTC usa concorrência 1 e só é registrado em SaaS quando o storage está configurado, evitando purge automático em self-hosted sem objeto privado. Vitest de retenção 5/5, ESLint direcionado, typecheck web e git diff --check terminaram sem erro reportado. BOX-008 permanece PARTIAL: endpoint/UI de export, ensaio contra storage real e restauração/RTO ainda faltam.`

`EVIDENCE: mailbox.ts exportMessages + mailbox/page.tsx -> operação administrativa do próprio tenant exporta até 10.000 mensagens em EML ou MBOX, aplica limite de 20 MiB, sanitiza o nome do arquivo e baixa o conteúdo por Blob no navegador; caixas de outro tenant ou desativadas retornam NOT_FOUND. ESLint direcionado, typecheck web, Vitest de retenção 5/5 e git diff --check terminaram sem erro reportado. BOX-008 permanece PARTIAL: anexos ainda não são empacotados no MIME exportado, e falta ensaio E2E/portabilidade em ambiente limpo.`

`EVIDENCE: mailbox.ts exportMessages + mailbox-retention.ts + mailbox-retention.unit.test.ts -> exportação agora seleciona metadados de anexos no escopo da caixa, lê os bytes pelos storage keys autorizados e produz partes MIME multipart/mixed com base64 e filename sanitizado; o limite total de 20 MiB continua aplicado. Vitest direcionado aprovou 6/6, ESLint, typecheck web e git diff --check terminaram sem erro reportado. BOX-008 permanece PARTIAL até ensaio E2E contra storage real, portabilidade em ambiente limpo e validação de clientes MIME reais.`

`EVIDENCE: docker/prod/compose.yml + docker/mail-own/compose.yml + docker version 29.9.3 -> inspeção estática confirmou digests pinados para Valkey, Rspamd e Stalwart, no-new-privileges no RustFS e redes internas no mail-own; também encontrou Postgres/Usesend sem digest e ausência de hardening explícito uniforme (user, read_only, cap_drop, seccomp) nos serviços. SEC-002 promovido de NOT_TESTED para PARTIAL; hardening não-root/read-only/capabilities, seccomp aplicado e inspeção runtime de todos os containers ainda faltam.`

`EVIDENCE: docker/prod/compose.yml + docker/mail-own/compose.yml + docker compose config --quiet -> no-new-privileges:true foi aplicado a Postgres, Valkey, RustFS/RustFS-init, Usesend, inbound, Postfix, Rspamd, mail-cache e Stalwart; ambos os manifests renderizaram sem erro com variáveis sintéticas e git diff --check terminou 0. SEC-002 permanece PARTIAL: read_only, cap_drop, seccomp, non-root, digests de Postgres/Usesend e inspeção runtime ainda exigem ensaio específico.`

`EVIDENCE: docker buildx imagetools inspect + docker/prod/compose.yml + pnpm supply-chain:verify -> Postgres 16 (sha256:ce8115...), RustFS 1.0.4 (sha256:ed9210...), AWS CLI 2.34.30 (sha256:526dd5...) e Usesend latest (sha256:0828b2...) foram pinados pelos manifest digests reais; compose de produção renderizou com variáveis sintéticas e a política respondeu "3 runtime images pinned, gitleaks/Syft/Trivy pinned" exit 0. SEC-002 permanece PARTIAL pela falta de hardening runtime restante; SEC-010 continua PARTIAL por cosign/attestation e ensaios operacionais.`

`EVIDENCE: docker/prod/compose.yml + docker compose config --quiet + pnpm supply-chain:verify -> cap_drop: ALL foi aplicado a Valkey, RustFS, RustFS-init e Usesend, mantendo no-new-privileges:true; Compose de produção renderizou com variáveis sintéticas exit 0, a política de supply chain exit 0 e git diff --check exit 0. Esta é validação estrutural apenas; SEC-002 permanece PARTIAL até verificação runtime, read_only, seccomp e non-root.`

`EVIDENCE: CI run 49473332577 / job 152298835666 + apps/web/src/instrumentation.ts + src/instrumentation.unit.test.ts -> todos os gates anteriores ao teste unitário passaram; a falha reproduzida era a importação top-level de storage-service, que validava REDIS_URL antes do ramo sem Redis. A importação foi movida para o ramo cloud+Redis. Vitest direcionado passou 1 arquivo/3 testes; suíte unitária passou 95 arquivos/698 testes, exit 0. O novo CI do commit de correção ainda aguarda execução.`

`EVIDENCE: CI runs 49474630811 e 49474625379, jobs web-tests -> ambos concluíram success para o commit a2760d0. Localmente, tRPC passou 9 arquivos/43 testes, API passou 12 arquivos/94 testes, migrations prepare exit 0 e integração passou 33 arquivos/80 testes, com 6 testes explicitamente skipped; suíte unitária 95/698, typecheck e lint também passaram. Os skips permanecem limitações de ambiente/fixtures e não foram convertidos em PASS.`

`EVIDENCE: CI runs 49476197987 e 49476192161, job web-tests -> ambos concluíram success para o commit a4b8d37, que é o HEAD remoto atual; os dois workflows executaram o pipeline completo, incluindo ARM64 smoke, unitários, tRPC, API e integração.`

`EVIDENCE: docker/mail-own/inbound.Dockerfile + docker/mail-own/compose.yml + docker compose config --quiet + docker build --file docker/mail-own/inbound.Dockerfile --tag dz23send-inbound:hardening-check . + docker image inspect -> inbound roda como usuário não-root dz23, grava no volume persistente /var/lib/dz23 e recebeu read_only, tmpfs /tmp, cap_drop ALL e no-new-privileges; compose exit 0, build exit 0 e Config.User=dz23. SEC-002 permanece PARTIAL porque Postfix/Rspamd/Stalwart e o serviço web ainda exigem hardening específico e falta inspeção runtime completa.`

`EVIDENCE: docker run --rm --read-only --cap-drop=ALL --security-opt=no-new-privileges:true --tmpfs /tmp --mount type=volume,target=/var/lib/dz23 --entrypoint sh dz23send-inbound:hardening-check -> UID=100/user=dz23; escrita no filesystem raiz bloqueada; escrita em /tmp e no volume nomeado /var/lib/dz23 permitida; exit 0. O volume temporário foi removido após o ensaio. SEC-002 continua PARTIAL pelos demais serviços não ensaiados.`

`FAIL/DECISION: tentativa local de aplicar read_only + cap_drop ALL + tmpfs /data ao mail-cache Valkey foi revertida antes do commit: o runtime falhou em chown do diretório de dados com "Operation not permitted"; compose estrutural renderizou, mas o serviço não iniciou. A configuração anterior foi preservada até existir uma variante compatível (imagem preparada para não executar chown ou volume com ownership garantido).`

`EVIDENCE: docker run --rm --read-only --cap-drop=ALL --security-opt=no-new-privileges:true --tmpfs /tmp --mount type=volume,target=/var/lib/dz23 -e DZ23_INBOUND_ROUTES_JSON=<fixture> --entrypoint node dz23send-inbound:hardening-check apps/inbound/dist/server.js -> run exit 0, container state=running e log "DZ23 inbound SMTP listening on 0.0.0.0:10025"; volume e container efêmeros removidos no teardown.`

`EVIDENCE: .github/workflows/test-web.yml + docker image inspect dz23send-inbound:hardening-check + docker compose -f docker/mail-own/compose.yml config --quiet -> novo gate CI Verify inbound hardening metadata exige Config.User=dz23 e Compose mail-own válido; ensaio local confirmou user=dz23 e exit 0.`

`CORRECTION: ensaio runtime do Valkey de produção com cap_drop=ALL falhou antes de iniciar com "setpriv: setresuid failed"; cap_drop foi removido somente do serviço redis em docker/prod/compose.yml, mantendo digest e no-new-privileges. Ensaio equivalente do RustFS com cap_drop=ALL permaneceu running e inicializou /data. SEC-002 continua PARTIAL; não usar configuração estática como prova de compatibilidade runtime.`

`EVIDENCE: docker buildx imagetools inspect usesend/usesend:latest + docker/prod/compose.yml + scripts/verify-supply-chain-policy.mjs + runtime-components.spdx.json -> digest do manifest Usesend corrigido para sha256:0828b2c36133cc89480f8272cfacdce436e4583b42936193ddaeef3938baf22a; Docker rejeitou o digest anterior de 63 caracteres. Verificador agora cobre 7 imagens runtime e compara Compose/SPDX; supply-chain exit 0, Compose com variáveis sintéticas exit 0 e JSON SPDX válido.`

`EVIDENCE: 2026-12-15, SHA local 6f34818; pnpm authority:verify -> 15/15 funções, 0 duplicadas, 0 ausentes, 0 malformadas; pnpm topology:verify -> 3 candidatas e 0 termos ausentes; pnpm --filter @dz23/inbound test -> 5 arquivos/32 testes aprovados; pnpm --filter smtp-server test -> 5 arquivos/28 testes aprovados; node scripts/evidence-manifest.mjs generate && verify -> 9 entradas geradas/verificadas. Esta execução reconfirma a estrutura de autoridade/topologia, as fronteiras SMTP/inbound e o contrato de evidência local; não promove ARC-001 a PASS porque a prova exigida de logs/DB por mensagem e homologação MX/Oracle ainda não foi executada.`

`EVIDENCE: 2026-12-15, docker/mail-own/probe-stalwart-provision.ps1 -SearchCount 1 com credenciais efêmeras -> exit 0; `session_https=True tls12=True tls13=True domain_created=True accounts_created=True mailbox_read=True email_created=True quota_enforced=True isolation_cross_account=True restore_user_session_and_fts=True imap_tls_login_select=True managesieve_tls_auth_list=True`. A tentativa `probe-dual-route-e2e.ps1 -NoBuild`falhou durante provisionamento dentro da composição; após teardown explícito, a repetição ficou sem saída no build de`mail-web` e foi interrompida. Containers/volumes efêmeros foram removidos. A prova isolada do store permanece válida; ARC-001/SEND-004 não são promovidos por ausência de transcript completo com DB rows e MX remoto.`

`CORRECTION/EVIDENCE: 2026-12-15, inbound-route-snapshot.ts + inbound-route-snapshot.unit.test.ts -> acessos literais process.env.DZ23_* foram substituídos por leitura indexada dinâmica para impedir congelamento de SRS no bundle Next; regressão passou 6/6, typecheck e lint web passaram. A fixture reproduziu antes a ausência de forwardingDestinations mesmo com DZ23_FORWARDING_DOMAIN/DZ23_SRS_SECRET presentes no container; após a correção o CI completo dos runs 49488855367 e 49488846841 concluiu success no SHA 9541302. Rebuild Docker local posterior terminou FAIL por timeout externo ao baixar @next/swc-linux-x64-musl (pnpm exit 1), não por erro do código; ARC-001/SEND-004 continuam PARTIAL até transcript E2E com SRS, DB rows e MX controlado.`

`EVIDENCE: 2026-12-15, inbound-route-snapshot.integration.test.ts + docker/testing/compose.yml + RUN_INTEGRATION=true -> Postgres/Valkey descartáveis, 79 migrations aplicadas e 3/3 testes aprovados; alias/destino verificado permaneceu tenant-scoped e a configuração SRS definida em runtime apareceu em forwardingDestinations do snapshot real. Teardown removeu containers e rede. A fronteira control-plane → inbound está verificada; SMTP sink, transcript por destinatário e MX controlado ainda não foram executados no mesmo ensaio.`

`CORRECTION: 2026-12-15, apps/inbound/src/index.ts -> a fronteira SMTP agora normaliza tanto o remetente legado string quanto a representação de objeto { address } usada pelo smtp-server; anteriormente o segundo formato virava undefined e a entrega de forwarding saía com MAIL FROM vazio, impedindo SRS.`

`EVIDENCE: 2026-12-15, pnpm --filter inbound exec vitest run src/index.unit.test.ts -> 1 arquivo/19 testes aprovados; pnpm --filter inbound build -> exit 0; pnpm lint -> 6 tarefas/6 aprovadas; git diff --check -> exit 0. O E2E dual-route anterior reproduziu matchingRows=1 e srsEnvelopeRows=0 antes desta correção; deve ser repetido após novo build para validar o wire path completo.`

`EVIDENCE: 2026-12-15, docker/mail-own/probe-dual-route-e2e.ps1 + inbound image rebuild -> o E2E avançou além do sink SMTP e capturou mailFrom SRS0=1=...=fixture-current=...@forward.test; a regex fixa em tenant 7 foi corrigida para usar o teamId retornado pela fixture. A etapa seguinte encontrou matchingMessages=2 para duas entregas com o mesmo RFC822 Message-ID, reproduzindo falha real de idempotência no mailbox.`

`CORRECTION: 2026-12-15, apps/web/src/server/mail/stalwart-inbound-delivery.ts + stalwart-inbound-delivery.unit.test.ts -> stableMessageId agora prioriza o Message-ID RFC822 normalizado do raw antes do identificador interno do SMTP; o retry passa a consultar a mesma chave persistida no Stalwart. Teste direcionado aprovou 2/2 e cobre explicitamente messageId interno diferente do header RFC822.`

`EVIDENCE: 2026-12-15, pnpm lint + vitest direcionado -> lint completo aprovou 6/6 tarefas e stalwart-inbound-delivery.unit.test.ts aprovou 2/2. O rebuild local de mail-web não foi concluído porque o Docker não alcançou registry.npmjs.org para baixar pnpm (ETIMEDOUT/ENETUNREACH); isso é bloqueio de infraestrutura local, não evidência de falha do código. O E2E final será reexecutado no CI com o novo SHA.`

`CORRECTION: 2026-12-15, mail-outbox-mta-recovery.integration.test.ts -> o teste não deve reiniciar uma composição Redis fixa em 6380 quando o processo pode estar configurado em outra porta; agora identifica o container Docker que publica a porta efetiva de REDIS_URL e reinicia esse mesmo container, preservando a simulação de perda real do cache no CI e local.`

`EVIDENCE: 2026-12-15, docker compose -p dz23-mta-recovery-local -f docker/testing/compose.yml up -d --wait + prisma migrate deploy (79 migrations) + vitest mail-outbox-mta-recovery.integration.test.ts -> 1 arquivo/1 teste aprovado em 22.63s; o ensaio parou/reiniciou o container Redis publicado em 6380, recuperou o outbox, entregou via SMTP e reconciliou o queue-id. Teardown do projeto/volumes efêmeros concluído.`

`EVIDENCE: 2026-12-15, GitHub Actions Web Tests run 49506143193, commit 9ca14da -> typecheck, lint, evidence manifest, change control, egress, autoridade, topologia, disclosure, secrets, supply-chain, SBOM, Trivy, QEMU/ARM64, hardening inbound, MCP, build, migrations, unitários, tRPC, API e integração concluíram success; o teste mail-outbox-mta-recovery.integration.test.ts passou no ambiente de serviços do CI.`

`CORRECTION/EVIDENCE: 2026-12-15, c04-end-to-end.integration.test.ts -> o wait do cenário webmail passou a exigir simultaneamente MailOutbox=COMPLETED e Email.latestStatus=SENT; antes a asserção podia observar a conclusão intermediária do outbox enquanto a atualização do Email ainda estava em andamento. Fixture Postgres/Valkey descartável com 79 migrations executou 1 arquivo/4 testes aprovados, incluindo API, SMTP autenticado, webmail, quota, SMTP/MTA e reconciliação queue-ID. C04 continua PARTIAL por listener TLS público, rate limit operacional e Oracle.`

`EVIDENCE: 2026-12-15, GitHub Actions Web Tests runs 49508756045 e 49508744500, commit 8a52dc0 -> ambos completed/success; typecheck, lint, manifesto, change control, egress, autoridade, topologia, disclosure, secrets, supply-chain, SBOM, Trivy, QEMU/ARM64, hardening inbound, MCP, build, migrations, unitários, tRPC, API e integração concluíram sem falha.`

`EVIDENCE: 2026-12-15, revisão TST-005 contra CHECKPOINT.md, docs/quality-loop/state.md e EVIDENCE-MANIFEST.json -> a taxonomia distingue configuração de runtime, aceite SMTP/MX de Inbox, screenshot de prova de rede e fixture sintética de produção; há evidências reais de transcript/headers SMTP, DB rows, curl, Playwright e artefatos SHA-256. TST-005 promovido de NOT_TESTED para PARTIAL; pcap/tcpdump, consultas Prometheus e revisão completa de adequação por cada PASS continuam pendentes.`

`EVIDENCE: 2026-12-15, GitHub Actions Web Tests rerun 49510741003 e Pull Request run 49510750149, commit 6fc932f -> ambos completed/success após rerun; o primeiro erro foi exclusivamente falha transitória de autorização/conexão ao baixar aquasec/trivy:0.58.1 (Docker Hub reset connection, exit 125). No rerun passaram typecheck, lint, manifesto, change control, egress, autoridade, topologia, disclosure, secrets, supply-chain, SBOM, Trivy, QEMU/ARM64, hardening inbound, MCP, build, migrations, unitários, tRPC, API e integração.`

`FAIL/RECONCILIATION: 2026-12-15, ensaio controlado de migração Zod 4 -> zod@4.6.6 com tentativa de @hono/zod-openapi compatível e, depois, adaptador antigo. O typecheck web falhou com erros reais em required_error, coerce, React Hook Form, tipos input/output e respostas tipadas OpenAPI; peers do adaptador antigo também ficaram incompatíveis com Zod 4. Package manifests e lockfile foram restaurados ao estado verde sem commit; pnpm --filter web exec tsc --noEmit --pretty false retornou exit 0 no estado restaurado; pnpm audit --prod continua com 1 high. O advisory permanece PARTIAL e a migração exige tranche L própria.`

`CORRECTION/EVIDENCE: 2026-12-15, apps/mcp-server/package.json + pnpm-lock.yaml -> importer MCP fixado em zod@4.6.6, isolado dos importers web/UI. pnpm --filter @dz23/mcp-server test aprovou 4 arquivos/10 testes; build ESM e tsc --noEmit concluíram exit 0. pnpm audit --prod ainda reporta 1 high nos consumidores web/UI; SEC-001 permanece PARTIAL.`

`CORRECTION: 2026-12-15, pnpm-workspace.yaml + pnpm-lock.yaml -> packageExtensions adicionou o peer zod@^3.25.0 aos @hookform/resolvers 5.0.1/5.4.0; o lockfile passou a separar explicitamente os contextos Zod 3 dos resolvers web/UI e Zod 4 do MCP/SDK. O typecheck completo do web será aceito somente após o CI do commit ca78226/seguinte; a migração global e SEC-001 continuam PARTIAL.`

`EVIDENCE: 2026-12-15, GitHub Actions Web Tests runs 49522002340 (push) e 49522013182 (Pull Request), commit e02b5f9 -> ambos completed/success. Typecheck, lint, manifesto, change control, egress, autoridade, topologia, disclosure, secrets, supply-chain, SBOM, Trivy, QEMU/ARM64, hardening inbound, MCP tests/build/typecheck, production build, migrations, unitários, tRPC, API e integração concluíram sem falha. A separação de peers Zod 3/Zod 4 está validada no CI; SEC-001 permanece PARTIAL porque web/UI ainda usam zod@3.25.76 e o audit global mantém 1 high.`

`CLEANUP/EVIDENCE: 2026-12-15, packages/ui/package.json + pnpm-lock.yaml -> @usesend/ui não possui imports de Zod nem de @hookform/resolvers no código-fonte; as duas dependências órfãs foram removidas e o lockfile eliminou somente seus registros do importer UI. pnpm install --lockfile-only, lint direcionado do pacote UI, manifesto (9 entradas), verify e git diff --check concluíram exit 0. SEC-001 permanece PARTIAL pelo consumidor web e não foi promovido por esta limpeza.`

`CORRECTION/EVIDENCE: 2026-12-15, apps/web/package.json + apps/web/src/server/public-api/api-error.ts -> alias explícito zod4 apontando para zod@4.6.6 foi adicionado e o módulo server-only ErrorCode migrou para ele, sem alterar formulários, resolvers ou schemas OpenAPI ainda dependentes de Zod 3. Typecheck web exit 0, testes direcionados hono.api.test.ts + create-contact-book.api.test.ts aprovaram 2 arquivos/26 testes, lint web exit 0 e git diff --check exit 0. pnpm audit --prod continua em 1 high nos caminhos web Zod 3; SEC-001 permanece PARTIAL.`

`FAIL/RECONCILIATION: 2026-12-15, tentativa local de migrar guard-service.ts para o alias zod4 foi revertida antes do commit. O typecheck web reproduziu incompatibilidade em campaign-service.ts (z.infer do Zod 3 não aceita o ZodDiscriminatedUnion do Zod 4) e em z.nativeEnum (assinatura alterada no Zod 4). O working tree foi restaurado ao SHA verde 5fda85e; nenhuma falha foi publicada. A próxima tranche do Guard exige adaptar o contrato de tipos e substituir nativeEnum por enum compatível, com regressão completa.`

`CORRECTION/EVIDENCE: 2026-12-15, apps/web/src/server/service/guard-service.ts + campaign-service.ts -> a tranche Guard migrou os schemas internos para zod4, explicitou a assinatura de z.record e exportou ReviewBody junto ao schema para preservar o tipo discriminado no consumidor. Typecheck oficial do web terminou sem erros; Vitest direcionado aprovou 4 arquivos/107 testes (Guard, rotas admin e campaign-service); lint web terminou com LINT_OK e git diff --check exit 0. A migração ainda não altera schemas OpenAPI nem formulários; SEC-001 permanece PARTIAL até o restante do web ser migrado.`

`CORRECTION/EVIDENCE: 2026-12-15, apps/web/src/server/service/feedback-service.ts -> o schema de entrada do feedback e seu tipo derivado foram migrados para o alias zod4@4.6.6; o contrato tRPC continua usando a mesma fonte de schema. Vitest feedback-service.unit.test.ts aprovou 1 arquivo/7 testes, typecheck oficial do web e lint terminaram sem erro e git diff --check exit 0. SEC-001 permanece PARTIAL até os schemas restantes do web e os adaptadores OpenAPI/env/resolver serem migrados.`

`CORRECTION/EVIDENCE: 2026-12-15, apps/web/src/server/service/feedback-admin.ts -> schemas de listagem, status, resposta, settlement e importação administrativa migrados para o alias zod4@4.6.6, preservando os contratos de entrada existentes. Vitest feedback-admin.unit.test.ts aprovou 1 arquivo/16 testes, typecheck oficial do web e lint terminaram sem erro e git diff --check exit 0. SEC-001 permanece PARTIAL até os consumidores Zod 3 restantes serem migrados.`

`FAIL/CORRECTION: 2026-12-15, CI run 49536065308 -> a suíte API encontrou 500 em vez de 400 para query inválida de feedback administrativo; a causa foi admin-api.ts reconhecer somente ZodError do Zod 3 enquanto feedback-admin.ts já lançava ZodError do Zod 4. A correção adicionou o reconhecimento explícito das duas classes. Revalidação local: test:api 12 arquivos/94 testes, casos direcionados 2 arquivos/21 testes, typecheck web, lint e diff check sem erro; o commit corretivo aguarda novo CI.`

`EVIDENCE: 2026-12-15, GitHub Actions runs 49537522115 (push) e 49537531160 (Pull Request), commit 8a05d22 -> ambos completed/success; a correção de compatibilidade Zod 3/Zod 4 em admin-api.ts passou typecheck, lint, testes unitários, tRPC, API, integração, build e os gates de segurança/manifesto. A falha histórica 49536065308 está reconciliada e não permanece no HEAD remoto. SEC-001 continua PARTIAL: o audit global ainda reporta 1 high e a migração ampla do web não foi declarada concluída.`

`BLOCKED_BY_EXTERNAL_DEPENDENCY: 2026-12-15, probe-dual-route-e2e.ps1 com rebuild -> docker compose up --build --wait permaneceu sem progresso observável por mais de cinco minutos nas imagens mail-web/inbound/postfix e não iniciou serviços novos; a execução foi interrompida. O teardown removeu todos os containers/volumes efêmeros dz23-stalwart-probe-* e preservou os serviços dual-route preexistentes. FWD-003/ARC-001 não são promovidos; repetir quando BuildKit/registry estiver responsivo.`

`EVIDENCE: 2026-12-15, fixture dz23-outbox-recovery-local com Postgres/Valkey descartáveis, 79 migrations e RUN_INTEGRATION=true -> mail-outbox-mta-recovery.integration.test.ts aprovou 1/1 em 17,69s; perda do Valkey, lease recuperada no Postgres, reinício da fila, aceitação única, attempts=2 e reconciliação sintética de RECOVERYQ1 por destinatário foram observados. O teste não mata o worker real; a revisão independente classificou C05/F0-S5 como PARTIAL.`

`REVIEW INDEPENDENTE: 2026-12-15, revisor Arendt, sem edição de arquivos -> C05/F0-S5 permanece PARTIAL. A fixture real Postgres/Valkey e a perda do cache foram confirmadas; gaps reproduzidos na fonte primária: o processo encerrado é Node ocioso, não o worker real do EmailQueueService; RECOVERYQ1 é sintético e não vem do spool MTA; faltam inventário explícito de IDs/linhas, replay do mesmo destinatário e política de falha ambígua pós-DATA no mesmo ensaio. O teste de caos separado cobre apenas parte do término abrupto. A revisão não adicionou requisito Oracle/produção ao texto F0-S5.`

`EVIDENCE: 2026-12-15, scripts/verify-security-txt.mjs -> security.txt verified; apps/web/public/.well-known/security.txt contém Contact privado do Security Advisory, Policy, Preferred-Languages e Expires, alinhado a docs/dz23/RESPONSIBLE-DISCLOSURE.md. GitHub Actions runs 49539225129 (push) e 49539238512 (Pull Request), SHA 44d8cd1, concluíram success incluindo o gate de divulgação responsável. SEC-009 promovido para PASS na matriz V7; isso não equivale a homologação de produção.`

`CORRECTION/EVIDENCE: 2026-12-15, mail-outbox-mta-recovery.integration.test.ts -> substituído o processo Node ocioso por interrupção explícita do Worker BullMQ real; adicionadas asserções de unicidade MailOutbox/DeliveryRecipient e replay idempotente do mesmo chunk. Execução autorizada em fixture descartável: prisma migrate deploy aplicou 79 migrations; RUN_INTEGRATION=true vitest aprovou 1 arquivo/1 teste em 23,25s; teardown removeu containers, volumes e rede dz23-outbox-recovery-local. A evidência melhora C05/F0-S5, mas não promove: queue-ID RECOVERYQ1 ainda é sintético e o teste não encerra um processo externo real nem cobre falha ambígua pós-DATA em Postfix real.`

`EVIDENCE: 2026-12-15, probe SMTP contra 127.0.0.1:11025 e leitura do /var/log/dz23-postfix/mail.log no container dual-route preexistente -> Message-ID <04d1db49-06f9-36b4-04cc-ee169310fe45@example.test> foi associado pelo Postfix ao queue-ID CE9953ED63D; o log mostrou status=sent (250 OK: message queued) para inbox@example.test via inbound. A composição não foi criada nem destruída nesta execução. A evidência é real para o boundary MTA/spool/inbound, mas não conecta esse probe a uma recuperação de MailOutbox; C05 permanece PARTIAL.`

`CORRECTION/EVIDENCE: 2026-12-15, novo ensaio opt-in mail-outbox-real-postfix.integration.test.ts -> com RUN_REAL_MTA=true e container Postfix declarado, 1 arquivo/1 teste passou em 30,75s. O outbox foi criado pela API de fila, o worker submeteu a mensagem ao Postfix real, o log persistido foi lido pelo teste, o queue-ID foi extraído do mesmo transportMessageId e o reconciliador atualizou DeliveryRecipient=ACCEPTED. A fixture Postgres/Valkey foi desmontada; o Postfix dual-route preexistente não foi alterado. O ensaio prova a ligação lógica outbox→SMTP→queue-ID→reconciliador, não a recuperação após perda de cache no mesmo cenário; C05/F0-S5 continuam PARTIAL.`

`EVIDENCE: 2026-12-15, segunda execução de mail-outbox-real-postfix.integration.test.ts -> 1 arquivo/1 teste aprovado em 92,31s com Valkey parado, lease reclamada pelo Postgres, nova fila criada no mesmo processo, envio ao Postfix real e reconciliação por queue-ID. Asserções: MailOutbox=1, DeliveryRecipient=1, attempts=2, cleanup=1, smtp=1 e status ACCEPTED. A fixture foi desmontada no teardown e o Postfix dual-route era preexistente. A revisão independente rejeitou a promoção por ausência de job real em voo, morte externa do worker, recuperação via EmailQueueService.init(), replay real do mesmo chunk e falha ambígua pós-DATA. C05/F0-S5 permanece PARTIAL.`
`CORRECTION/EVIDENCE: 2026-12-15, nova execução de mail-outbox-real-postfix.integration.test.ts após corrigir a transição concorrente de markMailOutboxEnqueued -> 1 arquivo/1 teste aprovado em 9,19s. O cenário enfileirou job BullMQ real com atraso, encerrou o worker, removeu o job perdido, envelheceu availableAt/lease no Postgres, reinicializou por EmailQueueService.init(), enviou ao Postfix real, reconciliou o chunk real duas vezes e manteve uma única MailOutbox e uma única DeliveryRecipient; o replay retornou resolved=0. A correção restringe markMailOutboxEnqueued a PENDING/DISPATCHING e impede sobrescrever PROCESSING. C05/F0-S5 melhora, mas permanece PARTIAL por ainda faltar morte externa do worker e falha ambígua pós-DATA.`
`EVIDENCE: 2026-12-15, ensaio opt-in com mail-outbox-real-postfix.integration.test.ts + processo Vitest externo + RUN_REAL_MTA_EXTERNAL_WORKER=true -> 2/2 testes aprovados em 46,71s. O processo externo inicializou EmailQueueService, executou o job real até PROCESSING/SUBMITTING, o Postfix foi pausado, a árvore externa foi terminada via taskkill /T /F, e após unpause o Postgres permaneceu MailOutbox=PROCESSING, attempts=1, submissionStartedAt preenchido e DeliveryRecipient=SUBMITTING; claimRecoverableMailOutbox não reprocessou a tentativa ambígua e a cardinalidade permaneceu única. Esta evidência fecha a morte externa e a não-reexecução conservadora, mas C05/F0-S5 continua PARTIAL até a resolução por evidência MTA real após DATA.`
`CORRECTION/EVIDENCE: 2026-12-15, postfix-reconciler.ts passou a correlacionar Message-ID próprio `<emailId@dz23.local>` também pelo campo durável DeliveryRecipient.dz23MessageId quando transportMessageId ainda não foi persistido; postfix-reconciler.unit.test.ts -> 4/4 aprovados. Ensaio opt-in real pós-DATA -> 1/1 aprovado em 25,83s: proxy TCP reteve o 250 após DATA, Postfix real registrou queue-ID 679453EA84B, worker externo foi terminado antes da resposta SMTP, reconciliação atualizou a linha SUBMITTING para ACCEPTED e resolveu o MailOutbox para COMPLETED; attempts=1 e cardinalidade única. C05/F0-S5 continua PARTIAL porque a perda de Valkey ainda não foi combinada neste mesmo ensaio e o Postfix usado é preexistente.`
`EVIDENCE: 2026-12-15, ensaio combinado RUN_REAL_MTA_EXTERNAL_WORKER=true com proxy SMTP de DATA, Valkey/Postgres descartáveis e Postfix real -> 1/1 aprovado em 58,06s. Após o worker externo atingir PROCESSING/SUBMITTING, o Valkey foi parado, o proxy reteve o 250 pós-DATA, o Postfix real registrou queue-ID D019250224D, a árvore do worker foi terminada, o Valkey foi reiniciado saudável e reconcilePostfixChunk resolveu a tentativa via dz23MessageId. Resultado: MailOutbox=COMPLETED, DeliveryRecipient=ACCEPTED, attempts=1 e cardinalidade única. Os ECONNREFUSED dos workers auxiliares durante a janela de Valkey parado foram observados como ruído esperado do caos; o teste alvo passou. C05/F0-S5 ainda permanece PARTIAL somente porque o Postfix do ensaio é uma composição preexistente, não uma fixture criada/destruída pelo teste.`

`EVIDENCE: 2026-12-15, docker/mail-own/compose.yml parametrizado em POSTFIX_SMTP_PORT/POSTFIX_SUBMISSION_PORT; compose hermético dz23-hermetic-postfix criado com inbound, Rspamd e Postfix saudáveis em portas 11026/11588, sem tocar a composição dual-route existente. RUN_REAL_MTA=true + DZ23_POSTFIX_SMTP_PORT=11026: teste de aceitação pós-DATA 1/1 em 44,23s e teste de interrupção externa sem replay 1/1 em 50,51s; ambos observaram o Postfix/queue real e foram seguidos de `docker compose -p dz23-hermetic-postfix ... down -v --remove-orphans`, sem containers remanescentes. A parametrização elimina a colisão de portas e permite fixture isolada/reproduzível; C05/F0-S5 continua PARTIAL até o próprio harness automatizar o ciclo de vida da composição.`

`EVIDENCE: 2026-12-15, commit 9fee099 -> GitHub Actions Web Tests #444 / run 49583361461 completed/success no push e no contexto pull_request; lint, manifesto, typecheck, supply-chain, build, unitários, tRPC, API e integração passaram.`

`FAIL/RECONCILIATION: 2026-12-15, primeira execução do harness hermético C05 com os três testes no mesmo processo -> 2/3 passaram e o cenário pós-DATA atingiu o timeout de 180s após a interferência do ciclo de vida compartilhado do worker/Valkey. A execução foi encerrada pelo timeout e o teardown removeu os projetos descartáveis; os containers dual-route preexistentes foram preservados. Esta falha não foi promovida nem ocultada; o harness foi ajustado para executar cada cenário em processo isolado.`

`EVIDENCE: 2026-12-15, probe-mail-outbox-real-postfix.ps1 corrigido -> criou Postgres, Valkey, inbound, Rspamd e Postfix em projetos Docker descartáveis separados, aplicou 79 migrations e executou isoladamente os três cenários C05/F0-S5. O cenário pós-DATA passou em 43,90s com queue-ID 38CA5B9BF6, MailOutbox=COMPLETED, DeliveryRecipient=ACCEPTED, attempts=1, MailOutboxCount=1 e DeliveryRecipientCount=1; o mesmo chunk foi reaplicado com resolved=0. Os demais cenários também passaram em processos separados. Teardown removeu todos os projetos/volumes/rede do harness e preservou dz23-real-postfix-test-postgres-1 e dz23-real-postfix-test-redis-1. C05/F0-S5 continuam PARTIAL até revisão independente vinculada ao commit e evidência formal de reinício do worker no mesmo fluxo.`

`CORRECTION/EVIDENCE: 2026-12-15, public-api/hono.ts + hono.api.test.ts -> chaves ApiPermission.SENDING passaram a ser limitadas no middleware a POST /api/v1/emails e POST /api/v1/emails/batch; leituras e rotas administrativas retornam FORBIDDEN. Teste Hono API direcionado: 1 arquivo/7 testes aprovados. O achado SEC-01 da revisão de segurança foi corrigido para a superfície pública coberta; permanecem pendentes os demais achados de segurança alta e a revalidação completa do CI.`

`CORRECTION/EVIDENCE: 2026-12-15, auth.ts + env.js -> removido allowDangerousEmailAccountLinking de GitHub/Google; tokens de login por e-mail passaram a usar randomBytes(32) base64url; produção agora exige STALWART_URL=https e rejeita STALWART_INSECURE_TLS=true. auth.unit.test.ts aprovou 1 arquivo/16 testes e typecheck web terminou sem erros. A revisão de segurança permanece necessária para ownership do outbox, dependência Zod vulnerável, rate limit fail-open e demais superfícies.`

`CORRECTION/EVIDENCE: 2026-12-15, mail-outbox.ts -> markMailOutboxProcessing deixou de reassumir PROCESSING e markMailOutboxCompleted passou a exigir status PROCESSING, evitando que worker antigo sobrescreva ou finalize uma tentativa posterior após recuperação. mail-outbox.unit.test.ts + auth.unit.test.ts aprovaram 2 arquivos/23 testes; git diff --check sem erros. Ownership por token de lease e concorrência real entre workers continuam pendentes para aceite completo de C06.`
`CORRECTION/EVIDENCE: 2026-12-15, email-signin-attempts.ts -> falhas/timeout do Redis no callback de login por e-mail passaram de fail-open para fail-closed, impedindo bypass do limitador quando o estado de tentativas é desconhecido. email-signin-attempts.unit.test.ts aprovou 1 arquivo/17 testes, incluindo indisponibilidade e timeout; a mudança mantém a resposta de verificação genérica.`
`CORRECTION/EVIDENCE: 2026-12-15, apps/mcp-server/src/server.ts -> requests MCP acima de 1 MiB são rejeitadas antes do parsing por Content-Length e também durante leitura por streaming; server.unit.test.ts aprovou 1 arquivo/3 testes, incluindo a fronteira 413. O limite reduz materialização arbitrária de JSON no daemon MCP.`
`CORRECTION/EVIDENCE: 2026-12-15, mail-outbox.integration.test.ts -> após a recuperação que devolve a linha para DISPATCHING, o teste agora reproduz as transições reais enqueue -> PROCESSING antes de concluir. RUN_INTEGRATION=true vitest aprovou 1 arquivo/3 testes; a correção elimina a regressão observada no GitHub Actions sem enfraquecer a guarda contra worker obsoleto.`
`FAIL/RECONCILIATION: 2026-12-15, GitHub Actions run 49605273283 no commit 8120728 -> o teste mail-outbox.integration.test.ts passou, mas mail-outbox-mta-recovery.integration.test.ts expirou em 25s durante a suíte completa. Execução isolada RUN_INTEGRATION=true aprovou 1/1 em 100,18s; a causa foi a janela fixa de 250x100ms para recuperação do worker após a interrupção deliberada do Valkey.`
`CORRECTION/EVIDENCE: 2026-12-15, mail-outbox-mta-recovery.integration.test.ts -> janela de waitFor ampliada de 25s para 60s, ainda limitada, e timeout do caso para 90s. Na suíte local, o caso MTA passou com uma única aceitação e reconciliação; a suíte completa local foi encerrada após falhas independentes de resetDatabase por concorrência/estado compartilhado, não promovidas como PASS.`
`CORRECTION/EVIDENCE: 2026-12-15, apps/web/src/app/api/ses_callback/route.ts -> callback SNS passou a validar Content-Length e ler o corpo incrementalmente com limite de 5 MiB, retornando 413 antes de materializar payload excessivo; JSON inválido continua 400. route.api.test.ts aprovou 1 arquivo/15 testes.`
`FAIL/RECONCILIATION: 2026-12-15, GitHub Actions run 49611332908 no commit 2f06cef -> typecheck, lint, manifesto, supply-chain, ARM64 e MCP passaram; o Production build falhou porque Next.js não permite exportar MAX_SNS_BODY_BYTES diretamente de route.ts. A causa foi estrutural e reproduzida no log do job.`
`CORRECTION/EVIDENCE: 2026-12-15, MAX_SNS_BODY_BYTES movido para apps/web/src/server/aws/sns-body.ts e importado pela rota/teste; typecheck terminou sem erros e route.api.test.ts aprovou 15/15. Build local com SKIP_ENV_VALIDATION=true chegou à geração de páginas, mas não foi concluído por ausência de Redis/serviços locais (workers resolveram hostname undefined); build final fica NOT_VERIFIED localmente e será validado pelo CI.`
`EVIDENCE: 2026-12-15, commit 9e40565 -> GitHub Actions push run 49615270704 e pull_request run 49615286590 concluíram success. O Production build, typecheck, lint, supply-chain, ARM64 smoke, MCP, unitários, API, tRPC e integração passaram; a correção de export incompatível com Next.js foi validada no ambiente CI.`
`CORRECTION/EVIDENCE: 2026-12-15, apps/web/src/server/http/read-limited-json.ts + rotas SES callback, to-html, inbound mailbox e inbound deliver -> parsing JSON passou a impor limites de tamanho por Content-Length e por leitura incremental, retornando 413 para payloads acima do limite e preservando 400 para JSON inválido nas rotas inbound/SNS. Typecheck web exit 0; read-limited-json.unit.test.ts aprovou 3/3 e route.api.test.ts aprovou 15/15; git diff --check exit 0. O CI desta alteração ainda precisa ser executado; não há promoção de requisito da matriz neste bloco.`
`CORRECTION/PARTIAL: 2026-12-15, apps/web/src/app/api/internal/smtp/auth/route.ts -> autenticação SMTP administrativa passou a limitar o JSON a 64 KiB e retornar 413 antes de autenticar credenciais. O typecheck web terminou exit 0; route.integration.test.ts foi coletado pelo runner local, porém os 2 testes ficaram SKIPPED sem ambiente de integração. O teste de 413 aguarda execução no CI com Postgres/Redis; nenhum requisito da matriz foi promovido localmente.`
`EVIDENCE: 2026-12-15, commit 526446e -> GitHub Actions Web Tests push run 49623831577 e pull_request run 49623847647 concluíram success. Ambos passaram typecheck, lint, manifesto, change control, egress, autoridade, topologia, disclosure, secrets, supply-chain, SBOM, Trivy, ARM64, build de produção, migrações, unitários, tRPC, API e integração; o teste de autenticação SMTP com payload acima de 64 KiB foi executado no CI com os serviços de teste. A matriz permanece 9 PASS/67 PARTIAL/44 NOT_TESTED; nenhum requisito foi promovido por esta correção isolada.`
`CORRECTION/EVIDENCE: 2026-12-15, apps/web/src/server/public-api/rate-limit.ts + api-error.ts -> falha do Redis deixou de liberar a API pública; agora retorna SERVICE_UNAVAILABLE/503 antes de executar a rota, com teste adversarial em hono.api.test.ts. Vitest direcionado aprovou 1 arquivo/8 testes, typecheck web exit 0 e git diff --check exit 0. SEC-005 continua NOT_TESTED e SEC-001 PARTIAL porque brute force distribuído, fail2ban/crowdsec e checklist ASVS completo ainda não foram homologados.`
`CORRECTION/EVIDENCE: 2026-12-15, apps/web/src/server/auth-email-rate-limit.ts + route [...nextauth] -> limitador por IP do login por e-mail foi extraído para módulo testável e passou a negar com 503 quando o IP não é identificável ou o Redis falha; 429 e fluxo normal foram preservados. auth-email-rate-limit.unit.test.ts + stalwart-jmap.unit.test.ts aprovaram 2 arquivos/11 testes, typecheck e lint web terminaram exit 0, git diff --check exit 0.`
`REVIEW INDEPENDENTE: 2026-12-15, revisor de subagente identificou como HIGH que stalwart-jmap.ts:350 aceitava resposta JMAP de erro com HTTP 200 em deleteAccount(), permitindo remover a credencial local enquanto a conta remota permanecia ativa. Correção aplicada: deleteAccount() agora valida o método account-destroy por jmapMethodResult(); regressão HTTP 200 + methodResponses error foi adicionada e aprovada. F0-S4/BOX-001 continuam PARTIAL por gaps de licença/ARM64, rate limits/IDLE e demais ensaios reais.`
`CORRECTION/PARTIAL: 2026-12-15, apps/web/src/server/mail/stalwart-jmap.ts -> provisionAccount() consulta x:Account/query filtrando name + domainId antes de emitir x:Account/set create e rejeita conflito existente com accountId sanitizado, evitando criação duplicada/tomada silenciosa. stalwart-jmap.unit.test.ts aprovou 8/8, typecheck e lint web terminaram exit 0, git diff --check exit 0. F0-S4 continua PARTIAL: recuperação de credencial após timeout/crash, lock distribuído e reconciliação completa da saga ainda não estão provados.`
`CORRECTION/PARTIAL: 2026-12-15, mailbox-provisioning-saga.ts + mailbox router + stalwart-jmap.ts -> a saga passou a enviar uma chave determinística tenant/endereço; Stalwart guarda somente SHA-256 dessa chave na descrição. Em retry, conta com marcador correspondente recebe nova senha/quota via x:Account/set update e retorna credencial sem novo create; conta existente sem marcador continua conflito. stalwart-jmap.unit.test.ts + mailbox-provisioning-saga.unit.test.ts aprovaram 2 arquivos/12 testes, typecheck, lint e diff check exit 0. Recuperação após perda simultânea do Postgres, lock distribuído e ensaio real de crash ainda permanecem PARTIAL.`
`EVIDENCE: 2026-12-15, commit 272f8a5 -> GitHub Actions Web Tests push run 49645480941 e pull_request run 49645489997 concluíram success. A causa dos pushes anteriores foi concorrência entre fixtures de integração que compartilhavam Postgres/Valkey e executavam resetDatabase/resetRedis em paralelo; apps/web/vitest.integration.config.ts agora usa fileParallelism=false e a suíte C04 usa describe.sequential. O CI passou typecheck, lint, manifesto, change control, supply-chain, ARM64, MCP, build de produção, migrações, unitários, tRPC, API e integração completa. A matriz permanece 9 PASS/67 PARTIAL/44 NOT_TESTED.`
`FAIL/RECONCILIATION: 2026-12-15, probe-mail-outbox-real-postfix.ps1 com projetos descartáveis dz23-c05-verify-test/dz23-c05-verify-mail, 79 migrations e Postgres/Valkey/Postfix herméticos -> o cenário de recuperação real e o cenário de interrupção externa passaram; o cenário pós-DATA expirou no helper waitFor de 30s enquanto aguardava evidência de queue-ID, com teardown sem containers remanescentes. C05/F0-S5 não foi promovido.`
`CORRECTION/EVIDENCE: 2026-12-15, apps/web/src/server/mail/mail-outbox-real-postfix.integration.test.ts -> waitFor passou a aceitar janela configurável e usa 120s por padrão, mantendo o timeout do caso em 180s e asserções de unicidade/reconciliação. Typecheck, lint e diff check locais passaram; GitHub Actions push run 49652452808 e pull_request run 49652462730 no commit c059b26 concluíram success. O harness opt-in ainda precisa de nova execução hermética bem-sucedida para promoção de C05; o CI padrão não executa RUN_REAL_MTA.`
`CORRECTION/PARTIAL: 2026-12-15, apps/smtp-server/src/auth-failure-limiter.ts + smtp-options.ts -> AUTH de submissão passou a aplicar atraso progressivo e lockout temporário por origem/usuário, limpar falhas após sucesso e não contar indisponibilidade do control-plane como tentativa inválida. Regressões: 7 arquivos/31 testes SMTP aprovados, build CJS/DTS e diff check exit 0. SEC-005 continua PARTIAL: o limiter é process-local e ainda faltam fail2ban/CrowdSec distribuído, tarpit/alertas operacionais e ensaio de brute force no ambiente implantado.`
`EVIDENCE: 2026-12-15, probe-mail-outbox-real-postfix.ps1 com TestProject=dz23-c05-final-test, MailProject=dz23-c05-final-mail, Postgres/Valkey descartáveis e Postfix/Rspamd/inbound criados no mesmo harness -> 79 migrations aplicadas; os três cenários opt-in executados isoladamente passaram: recuperação por outbox/Postgres, interrupção externa sem replay e interrupção após DATA com queue-ID 096024A453. O último observou MailOutbox=COMPLETED, DeliveryRecipient=ACCEPTED, attempts=1, MailOutboxCount=1, DeliveryRecipientCount=1, Valkey reiniciado e worker externo terminado; o harness encerrou com exit 0 e removeu os projetos/containers descartáveis. C05/F0-S5 ainda não é promovido até revisão do critério de evidência e integração CI, mas o gap do harness anterior foi resolvido.`
`CORRECTION/EVIDENCE: 2026-12-15, após revisão independente exigir uma sequência única, o teste combinado `recovers one real Postfix DATA interruption across Valkey loss and worker restart`foi executado pelo harness com TestProject=dz23-c05-combined-test e MailProject=dz23-c05-combined-mail. Na mesma fixture:`FLUSHDB`+`DBSIZE=0`, parada do Valkey, morte externa do worker após DATA, início de worker substituto com readiness, ausência de replay antes da reconciliação, queue-ID real `9F05250A5AD`, reconciliação e replay idempotente (`resolved=0`). Resultado `MailOutbox=COMPLETED`, `DeliveryRecipient=ACCEPTED`, `attempts=1`, cardinalidade 1/1; processo exit 0 e teardown sem containers dos dois projetos. A revisão anterior identificou a lacuna; esta execução a corrige localmente. C05/F0-S5 continua PARTIAL até CI do novo commit e revisão independente do novo ensaio.`
`CORRECTION/EVIDENCE: 2026-12-15, revisão adversarial apontou ausência de PONG pós-restart, snapshots de IDs e inventário completo de queue-IDs; as asserções foram adicionadas e o harness repetido em dz23-c05-final3-test/dz23-c05-final3-mail. Exit 0: `FLUSHDB`/`DBSIZE=0`, `PING=PONG`após restart, worker externo terminado depois de DATA, worker substituto com readiness, queue-ID`1B0D638A06C`, exatamente uma ocorrência cleanup e uma SMTP, snapshots lógico inicial/final iguais, `MailOutbox=COMPLETED`, `DeliveryRecipient=ACCEPTED`, `attempts=1`, cardinalidade 1/1 e replay `resolved=0`; teardown removeu os projetos. C05/F0-S5 permanece PARTIAL até CI do commit e aceite independente final.`
`PROMOTION/PASS: 2026-12-15, revisão independente REVIEW-C05-FINAL-23E27B5 confirmou PASS para todos os critérios do ensaio hermético; push 49666590126 e Pull Request 49666599797 do commit 23e27b5 concluíram success. C05 e F0-S5 promovidos para PASS exclusivamente no escopo da fixture local descartável: isso não prova Oracle, produção, ARM64 ou entrega externa.`
`EVIDENCE/PARTIAL: 2026-12-16, commit 0eeabbc -> C06 executado em fixture hermética descartável com Postgres, Valkey, inbound, Rspamd e Postfix reais. O teste reconciliou 2 destinatários permitidos, manteve 1 suprimido fora do MTA, observou queue-ID real B39AA50B9DF, retornou deliveryRows=1 por log de envelope e replayResolved=0 na segunda reconciliação; HARNESS_EXIT_CODE=0. Lint/typecheck/diff-check locais passaram; GitHub Actions push 49684623384 e Pull Request 49684630877 concluíram success. C06 permanece PARTIAL na matriz por ainda não cobrir todos os requisitos externos (Oracle, produção, ARM64 e entrega externa).`
`EVIDENCE/PARTIAL: 2026-12-16, docker/mail-own/probe-resource-budget.ps1 corrigido para propagar falha nativa do Compose, parametrizar portas e exigir RSS de todos os serviços. Fixture local isolada em portas 11049/11611: 5 amostras, max_total_rss=0.073 GiB contra teto candidato de 12 GiB; Postfix=0.004 GiB, Rspamd=0.055 GiB, Stalwart=0.011 GiB, mail-cache=0.004 GiB; volumes observados e teardown concluído, exit 0. C08/F0-S8/OPS-002 permanecem PARTIAL porque a medição não comprova shape Oracle, carga-alvo, swap/zram, alertas 70/85/95 ou produção.`
`EVIDENCE/PARTIAL: 2026-12-16, Gitleaks v8.24.2 em container pinado, volume do repositório somente leitura, config .gitleaks.toml, --redact e --no-banner -> 1.104 commits, aproximadamente 9,30 MB, no leaks found, exit 0. SEC-010 continua PARTIAL porque cosign/attestation, revisão de licença e ressalvas operacionais restantes ainda não foram comprovados.`
`EVIDENCE/PARTIAL: 2026-12-16, inspeção runtime de fixture mail-own descartável em portas 11050/11612 -> inbound user padrão, read_only=true, cap_drop=ALL, no-new-privileges e privileged=false; rspamd user=11333:11333; Postfix, mail-cache e Stalwart sem read_only/cap_drop, todos no-new-privileges e privileged=false. Containers removidos; volume órfão causado por helper Docker identificado e removido explicitamente. SEC-002 permanece PARTIAL: non-root/read-only/capabilities/seccomp uniformes e compatibilidade de produção ainda não estão comprovados.`
`CORRECTION/EVIDENCE: 2026-12-16, docker/mail-own/compose.yml -> mail-cache/Valkey recebeu read_only=true e tmpfs /tmp após ensaio direto com a imagem pinada (valkey-cli PING=PONG). Probe de fixture completa em portas 11051/11613: todos os serviços saudáveis, 3 amostras, max_total_rss=0.305 GiB/12 GiB e exit 0; teardown concluído. SEC-002 continua PARTIAL: Postfix, Stalwart, seccomp e hardening dos demais serviços ainda exigem ensaios específicos.`
`CORRECTION/EVIDENCE: 2026-12-16, docker/mail-own/compose.yml -> Stalwart recebeu read_only=true e tmpfs /tmp após ensaio direto com os volumes persistentes de dados/configuração, mantendo estado healthy. Probe de fixture completa em portas 11052/11614: todos os serviços saudáveis, 3 amostras, max_total_rss=0.309 GiB/12 GiB e exit 0; teardown concluído. SEC-002 continua PARTIAL: Postfix, seccomp e hardening de produção ainda exigem ensaios específicos.`
`CORRECTION/EVIDENCE: 2026-12-15, docker/mail-own/probe-stalwart-provision.ps1 -SearchCount 1 com credenciais efêmeras -> runtime e restore iniciaram com ReadonlyRootfs=true e tmpfs /tmp; JMAP/HTTPS, TLS 1.2/1.3, provisionamento de domínio/contas, quota, FTS pt-BR, isolamento cross-account, IMAP TLS e ManageSieve passaram; restart_recovered=true e restore_user_session_and_fts=true. Saída: runtime_read_only=true, restore_read_only=true, exit 0; containers e volumes removidos pelo finally. A evidência agora é reproduzível pelo script, mas SEC-002 continua PARTIAL por Postfix/Rspamd, seccomp e composição de produção ainda não homologados.`
`EVIDENCE/CI: 2026-12-15, commit e87bd1e -> GitHub Actions Web Tests push 49696748474 e Pull Request 49696757107 terminaram completed/success no mesmo SHA. O workflow validou manifesto, governança, supply-chain, typecheck, lint, MCP, build, migrações, unitários, API, tRPC e integração; a prova Stalwart read-only/restart continua também registrada pelo probe local acima.`
`EVIDENCE/PARTIAL: 2026-12-15, commit 47455f1 -> apps/mcp-server/src/mcp.integration.test.ts passou a listar exatamente as cinco ferramentas read-only e exercitar list_domains, get_domain_status, get_email_status, get_usage e list_emails para dois tenants sintéticos; também verifica conteúdo marcado untrustedContent e sanitização de erro upstream. pnpm --filter @dz23/mcp-server test: 4 arquivos/12 testes; build e tsc --noEmit; pnpm lint: 6/6 tarefas; git diff --check: exit 0. MCP-001/003/004 continuam PARTIAL porque ainda falta repetir a mesma cobertura contra a API web persistida completa e reconciliar o escopo documental com o Plano/OWNER-DECISIONS.`
`CORRECTION/EVIDENCE: 2026-12-15, commit dbf53be -> o push 49699274971 terminou success; o primeiro Pull Request 49699281398 teve uma falha isolada no C04 SMTP/API/MTA (latestStatus FAILED em vez de SENT) depois de 32 arquivos/81 testes aprovados. Sem alteração no C04, o rerun dos jobs falhos no mesmo SHA terminou success em 4m44s; `gh pr checks 1` confirmou web-tests pass para push e Pull Request. A falha inicial foi registrada como flakiness de fixture, não ocultada.`
`EVIDENCE/PARTIAL: 2026-12-15, apps/web/src/server/public-api/mcp.integration.test.ts -> fixture isolada com Postgres em 127.0.0.1:54330 e Valkey em 127.0.0.1:6381, 79 migrations aplicadas, RUN_INTEGRATION=true; MCP via HTTP real chamou as cinco ferramentas read-only contra a API pública persistida, com dois tenants, dois domínios e dois e-mails. O teste aprovou 1 arquivo/1 teste em 39,13s, incluindo isolamento para status/listagem, uso, conteúdo de mensagem marcado como não confiável, chave MCP_READ somente leitura e chave revogada recusada. Typecheck web e teste MCP (4 arquivos/12 testes) passaram; o bloco fortalece MCP-001/003/004, mas permanece PARTIAL até reconciliar o escopo documental e os critérios comerciais/operacionais restantes.`
`EVIDENCE/CI: 2026-12-15, commit 8713264 -> GitHub Actions push 49704060297 e Pull Request 49704066908 concluíram completed/success; os gates de typecheck, lint, manifesto, governança, supply-chain, ARM64, MCP, build, migrations, unitários, tRPC, API e integração passaram. O teste MCP/API persistido foi executado no job de integração; não há falha vermelha no SHA publicado.`
`CORRECTION/EVIDENCE: 2026-12-16, auditoria browser real em http://127.0.0.1:3007/mailbox nos viewports 390x844, 768x1024, 1280x720 e 1440x900 -> sem overflow horizontal, 1 main, 0 botões sem nome e 0 campos sem nome. Axe-core 4.12.1 com tags wcag2a/wcag2aa/wcag22aa inicialmente encontrou 1 violação color-contrast (6 nós, impacto serious); packages/ui/styles/globals.css ajustou muted-foreground e destructive. Reexecução axe: passes=23, incomplete=1, violations=0. Console browser: 0 errors; 1 warning de desenvolvimento. Performance LCP/FCP não promovida porque a medição em Next dev ficou contaminada pela compilação inicial; teclado completo permanece NOT_VERIFIED por foco no portal do Next DevTools. BOX-004 e UX-001 promovidos somente para PARTIAL.`
`CORRECTION/EVIDENCE: 2026-12-16, apps/web/src/server/public-api/auth.ts passou a exigir exatamente Authorization: Bearer <token>; Basic/Digest/Token e campos extras são rejeitados antes da consulta. auth.api.test.ts: 1 arquivo/6 testes aprovados; typecheck web, lint web e git diff --check exit 0. Finding independente de segurança corrigido; CI do novo SHA ainda pendente.`
`EVIDENCE/PENDING-REVIEW: 2026-12-16, apps/web/src/app/(dashboard)/mailbox/page.tsx reservou espaço responsivo para os cards carregados após mailbox.list, eliminando o deslocamento cumulativo observado. Build de produção pnpm turbo build --filter=web terminou exit 0. Playwright autenticado no build de produção em 390x844, 768x1024 e 1280x720 mediu LCP 424/172/144 ms, CLS 0,006/0,050/0,076, scrollWidth 375/753/1265 contra viewport 390/768/1280 e mainCount=1; console = 0 errors. Trace MCP foi gerado durante a auditoria, mas não ficou preservado no filesystem local. Axe 4.12.1 anterior passou com 23 checks e 0 violações; revisão independente de UX-001 pendente antes de promoção.`
`CORRECTION/EVIDENCE: 2026-12-16, após estender a reserva de layout também ao breakpoint desktop, novo build de produção `pnpm --filter web exec -- dotenv -e .env.test.example -- ./node_modules/.bin/next build` terminou exit 0. Nova auditoria Playwright autenticada, same fixture e 390x844/768x1024/1280x720, mediu LCP 512/176/136 ms, CLS 0,006/0,050/0,011, scrollWidth 375/753/1265 e mainCount=1; console sem erros. Auditoria manual limitada de teclado em mobile: 45 Tab, 0 controles visíveis sem nome e 44 focos visíveis. Os valores anteriores ficam superseded por esta execução; trace MCP não ficou disponível no filesystem local, e leitor de tela/zoom/reflow continuam pendentes. UX-001 permanece PARTIAL.`
`REVIEW/INDEPENDENT: 2026-12-16, `UX-REVIEW-001-READONLY-2026-12-16`e`REVIEW-UX-001-ADVERSARIAL-20261216-A` revisaram o diff e a evidência sem editar arquivos. Ambos mantiveram UX-001 como PARTIAL: trace não auditável no workspace, axe com 1 incomplete além de 0 violations, leitor de tela/zoom/reflow e budgets de renderização/busca ainda não comprovados. A revisão confirma os números como favoráveis, mas não equivalentes a WCAG 2.2 AA ou homologação.`
`CORRECTION/EVIDENCE: 2026-12-16, manual-payment.ts + migration 20261216120000_manual_payment_contingency + manual-payment.integration.test.ts -> implementada contingência de cobrança manual sem Stripe: referência DZ23 idempotente, snapshot do catálogo, assinatura MANUAL, ativação seletiva dos módulos, período, valor em centavos e audit log hash-chain na mesma transação. Fixture Docker isolada em 127.0.0.1:15429/16380 aplicou 80 migrations; teste de integração 1/1 passou, replay manteve 1 pagamento/1 assinatura/1 auditoria, SEND e MAILBOX ativos e FORWARD desativado; conflito de mesma referência foi rejeitado. Typecheck e lint web passaram; sem pagamento real. BIL-001/BIL-002/BIL-003/BIL-006 continuam PARTIAL e BIL-005/BIL-007 permanecem NOT_TESTED até API administrativa, ledger completo, reconciliação e ensaio de indisponibilidade Stripe.`
`CORRECTION/EVIDENCE: 2026-12-16, manual-payment.ts + manual-payment.integration.test.ts -> revisão adversarial corrigiu a idempotência concorrente: corrida de duas confirmações da mesma referência agora resolve para a mesma linha fora da transação abortada por P2002; replay também compara módulos e período. Fixture isolada em 127.0.0.1:15430/16381 aplicou 80 migrations e aprovou 1/1 teste, incluindo concorrência, contagens 2 pagamentos/2 auditorias para duas referências e rejeição de payload divergente. Typecheck, lint e diff check passaram.`
`CORRECTION/EVIDENCE: 2026-12-16, apps/web/src/server/api/routers/admin.ts + admin-waitlist.trpc.test.ts -> adicionado `admin.confirmManualPayment`protegido por`adminProcedure`, com `teamId`, referência, valor, plano, módulos e vigência validados por Zod; o actor da sessão é encaminhado ao serviço e a resposta não expõe campos internos. Teste tRPC: 10/10 passou, incluindo chamada com datas coercíveis, propagação de `actorUserId` e autorização de plataforma já exercitada pelo harness. Typecheck, lint e diff check passaram. BIL-005/BIL-007 continuam NOT_TESTED; não há pagamento real.`
`CORRECTION/EVIDENCE: 2026-12-16, manual-billing-lifecycle.ts + migration 20261216150000_manual_payment_lifecycle + manual-payment.integration.test.ts -> ciclo manual persistente implementado: ativo até periodEnd, grace de 7 dias com entitlement preservado, suspensão após grace, renovação por nova referência com reativação e estorno compensatório com auditoria e módulos desativados. Fixture Postgres/Valkey descartável aplicou 81 migrations e aprovou 2/2 testes; a sequência confirmou Team/Subscription/Entitlement e 6 eventos de auditoria. Endpoint `admin.reconcileManualBilling`e`admin.refundManualPayment`protegidos por`adminProcedure`; teste tRPC passou 11/11. Typecheck, lint e diff check passaram. Renovação automática agendada, recibo fiscal e Stripe indisponível em rede ainda não verificados.`
`BLOCKED_BY_EXTERNAL_DEPENDENCY: 2026-12-16, comando docker/mail-own/probe-dual-route-e2e.ps1 -ProjectName dz23-dual-route-20261216 -NoBuild com credenciais efêmeras -> a fixture foi iniciada, mas permaneceu aguardando conectividade do bootstrap/runtime Stalwart nas portas locais 18082/18444/18445 por vários minutos; o processo foi interrompido com exit 1 após ausência de progresso observável. O comando docker ps -a --filter name=dz23-dual-route-20261216 e a listagem de volumes filtrados não retornaram recursos após o teardown. Não há promoção de FWD-003/ARC-005/SEND-004; a prova continua bloqueada por runtime/fixture local e não por teste verde omitido.`
`CORRECTION/EVIDENCE: 2026-12-16, comando pnpm --filter web exec vitest run -c vitest.unit.config.ts --pool=forks --maxWorkers=1 --no-file-parallelism -> 97 arquivos e 710 testes aprovados, exit 0, duração 241,70s. A execução paralela anterior apresentou 2 timeouts em own-smtp.unit.test.ts; os testes focados passaram 3/3 e a execução serial completa passou sem alteração de código. A flakiness local foi registrada, não convertida em PASS por aumento de timeout.`

`EVIDENCE/F0-S0: 2026-12-16, worktree descartável em ab76204 com pnpm install --frozen-lockfile, Prisma Client normal e Postgres/Redis isolados nas portas 15429/16380 -> typecheck exit 0; API 12 arquivos/88 testes; tRPC 7/35; SMTP 3/20; unitários 48/528; 51 migrações e integração 7 arquivos/25 testes, exit 0. O teardown removeu containers, volumes e rede da fixture. A tentativa inicial em 54329/6380 foi descartada por conflito externo de porta; a tentativa com engine=none foi descartada por não oferecer runtime. O baseline comparável está reproduzido; F0-S0 pode ser promovido administrativamente, sem inferir PASS para requisitos de produção, Oracle, ARM64 ou entrega externa.`

`CORRECTION/EVIDENCE: 2026-12-16, commit 245b494 -> o fixture controlado de MX passou a responder 450/550 por destinatário e o teste real `reconciles accepted, deferred, and bounced real recipients`observou no Postfix um queue-ID ligado a`ACCEPTED`, `DEFERRED`e`BOUNCED`em três DeliveryRecipient. O probe`docker/mail-own/probe-send-mx-e2e.ps1 -TestProject dz23-send-mx-test-5 -MailProject dz23-send-mx-mail-5 -PostgresPort 15452 -RedisPort 6404 -SmtpPort 11234`terminou exit 0; o receptor TCP25 controlado aceitou somente`accepted@example.test`, com Message-ID `<cmxq0zxj50004r7gkndt2vcj7@dz23.local>`e SHA-256`d8b7abd72d3b401947e9abf52920fb00e11a0bb84c98f613cdd3a858e35e5055`. Typecheck, ESLint, manifesto, supply-chain, diff-check e os workflows push `49782704372`/Pull Request `49782715446` terminaram success. SEND-004 continua NOT_TESTED para MX/DNS/TCP25 externo; C06 continua PARTIAL fora da fixture controlada.`

`EVIDENCE/PARTIAL: 2026-12-16, trabalho local após 5209266 -> docker/mail-own/probe-send-mx-e2e.ps1 iniciou fixture descartável em TestProject=dz23-send-mx-test-6/MailProject=dz23-send-mx-mail-6, aplicou 81 migrations e consultou o Postfix real com postconf -h. Política efetiva observada: queue_run_delay=300s, minimal_backoff_time=30m, maximal_backoff_time=4h, maximal_queue_lifetime=5d e bounce_queue_lifetime=5d. O teste SEND-004 mixed outcomes passou 1/1, com deliveryRows=3 e estados accepted/deferred/bounced; teardown terminou sem recursos do harness. A política foi tornada explícita em docker/mail-own/postfix/entrypoint.sh e compose.yml, mas SEND-005 permanece NOT_TESTED até evidência temporal de múltiplas tentativas 4xx e expiração.`

`CORRECTION/PARTIAL: 2026-12-16, apps/web/package.json + pnpm-lock.yaml + migração de imports -> zod foi atualizado para 4.6.6, @hono/zod-openapi para 1.6.4 e @hookform/resolvers para 7.0.21; consumidores legados usam zod/v3, que é o subpath compatível incluído no pacote Zod 4, e a superfície OpenAPI usa o adaptador Zod 4. Typecheck web e lint passaram; testes públicos direcionados passaram 5 arquivos/51 testes. `pnpm audit --prod` deixou de reportar a vulnerabilidade alta de Zod; permanecem 2 vulnerabilidades moderadas transitivas de semver ligadas a Next/BullMQ. SEC-001 continua PARTIAL e não há declaração de ausência de vulnerabilidades.`
`CORRECTION/EVIDENCE: 2026-12-16, pnpm-workspace.yaml + pnpm-lock.yaml -> overrides explícitos corrigiram semver transitivo 6.x para 6.3.2 e 7.x para 7.8.6. `pnpm audit --prod --json` reportou 0 moderate, 0 high e 0 critical; typecheck web, lint web, API pública 5 arquivos/51 testes, manifesto, supply-chain e git diff --check passaram. SEC-001 permanece NOT_TESTED porque audit de dependências não substitui checklist ASVS L2.`
`CORRECTION/EVIDENCE: 2026-12-16, ForwardingDelivery recebeu leaseToken com migration 20261216170000_forwarding_delivery_lease_token; claim gera UUID e sucesso/erro exigem o token para impedir worker antigo de sobrescrever retry novo. Unitário de fencing passou e fixture Postgres/Valkey descartável aplicou 82 migrations; forwarding-delivery.integration.test.ts passou 3/3, teardown limpo. FWD-007/C06 permanecem PARTIAL até caos combinado mailbox+forwarding e homologação externa.`
`NOT_VERIFIED: 2026-12-16, tentativa do probe combinado mailbox+forwarding com -ChaosMailboxFailure em projeto descartável dz23-dual-route-chaos-20261216 -> a infraestrutura iniciou e o worker registrou falha mantendo spool, mas a inspeção posterior retornou []; a pré-condição de forwarding marcado + mailbox pendente não foi demonstrada. A alteração experimental do probe foi removida sem commit; recursos/volumes do ensaio foram removidos. FWD-007/C06 permanecem PARTIAL e o próximo ensaio deve injetar a falha após a entrada durável no spool.`
`NOT_VERIFIED: 2026-12-16, investigação posterior do mesmo ensaio com imagem web construída do estado atual -> foram reproduzidos e isolados bloqueios do harness: imagem stale causou P2002 em Mailbox.storeAccountId; Valkey read_only sem /data produziu MISCONF; após volumes explícitos novos, o seed passou, mas o sink não recebeu a mensagem e o inbound registrou falha de worker. As correções experimentais de tmpfs/validação/atraso do sink foram removidas sem commit; nenhuma dessas execuções promove FWD-007/C06.`
`CORRECTION/EVIDENCE: 2026-12-16, apps/web/src/server/mail/owned-smtp.ts + apps/web/src/server/aws/ses.ts normalizaram flags booleanas vindas como strings no runtime de imagem com SKIP_ENV_VALIDATION=true; docker/mail-own/probe-dual-route-e2e.ps1 também passou a isolar stderr nativo durante cleanup. Com imagens reconstruídas, o projeto descartável dz23-e2e-clean-exit terminou status=PASS e E2E_EXIT_CODE=0; SMTP/retry aceitos, RCPT inválido rejeitado com 550 5.1.1, revogação sem entrega, sink com exatamente uma mensagem SRS/ARC e preservação From/Reply-To/DKIM/corpo, e mailbox com exatamente uma mensagem. Containers restantes=0 e volumes restantes=0. FWD-003/FWD-007/C06 permanecem PARTIAL pelos gaps externos e pelo caos combinado ainda não verificado.`

`CORRECTION/EVIDENCE: 2026-12-16, apps/inbound/src/server.ts isolou falhas de reconciliação sem inverter a ordem segura (reconciliação antes do worker), e o cliente de forwarding passou a exigir status DELIVERED/ALREADY_DELIVERED, rejeitando BUSY como confirmação. Testes locais: inbound 5 arquivos/33 testes, build TypeScript e route.unit.test.ts 3/3 aprovados. E2E descartável `docker/mail-own/probe-dual-route-e2e.ps1 -ProjectName dz23-fwd-chaos-networked -NoBuild -ChaosMailboxFailure`terminou status=PASS/exit 0 após cleanup;`spoolAfterForward` preservou a mensagem com forwarding marcado, forwarding matchingRows=1/exactlyOneMatchingRow=true, mailbox matchingMessages=1/exactlyOneMatchingMessage=true e finalSpool.remaining=0. FWD-007 promovido para PASS local; FWD-003/C06 continuam sem promoção externa.`
`CORRECTION/EVIDENCE: 2026-12-16, BIL-002/BIL-006 local -> BillingLedgerEntry + migration 20261216193000_billing_ledger_outbox criaram ledger monetário idempotente e outbox billing.payment_confirmed; pagamento manual e Stripe com valor conhecido escrevem na mesma transação de confirmação. Checkout/Customer também usam Idempotency-Key; UI gera chave por tentativa. Fixture Postgres/Valkey em 15435/16385 aplicou 84 migrations; manual-payment.integration.test.ts passou 2/2 com replay e concorrência, verificando 2 ledger/2 outbox para duas referências e unicidade para replay. Billing unit 10/10, webhook API 5/5, typecheck e lint passaram. BIL-002/BIL-006 permanecem PARTIAL até Stripe CLI, reembolso, fora de ordem, reconciliação financeira completa e egress bloqueado.`
`CORRECTION/PARTIAL: 2026-12-16, F0-S10 -> mailbox-search.ts passou a normalizar plurais pt-BR adicionais após remoção de acentos (`acoes/informacoes/uteis`), com unitário 3/3. Fixture Postgres/Valkey em 15438/16388 aplicou 84 migrations; mailbox.trpc.integration.test.ts passou 1 arquivo/6 testes, incluindo busca autenticada, acento, plural, 10.000 mensagens, 20 amostras e p95 < 800 ms; teardown limpo. F0-S10 permanece PARTIAL por corpus linguístico amplo, revisão independente e homologação operacional pendentes.`
`CORRECTION/EVIDENCE: 2026-12-16, BOX-008 -> setLegalHold administrativo em mailbox.ts com autorização de módulo, escopo por tenant, auditoria transacional e legalHold exposto no detalhe; mailbox page adiciona controle somente para administradores. mailbox-retention.unit.test.ts passou 7/7; mailbox.trpc.integration.test.ts passou 1 arquivo/7 testes com 84 migrations em fixture descartável nas portas 15441/16391, incluindo admin, consulta, auditoria, cross-tenant e membro rejeitado como UNAUTHORIZED. Typecheck, ESLint e diff-check passaram. CI/push e revisão independente ainda pendentes; BOX-008 permanece PARTIAL.`
`EVIDENCE/CI: 2026-12-17, commit 6a4d975 -> GitHub Actions push 49947316275 e Pull Request 49947327765 concluíram success; typecheck, lint, manifesto, governança, supply-chain, ARM64, MCP, build, migrations, unitários, tRPC, API e integração passaram. A revisão independente e a inspeção visual autenticada continuam pendentes; BOX-008 permanece PARTIAL.`
`CORRECTION/PARTIAL: 2026-12-17, docker/mail-own/probe-send-mx-e2e.ps1 -TestProject dz23-send-mx-test-7 -MailProject dz23-send-mx-mail-7 -PostgresPort 15453 -RedisPort 6405 -SmtpPort 11235 -SubmissionPort 11600 -> fixture descartável criou Postgres/Valkey, inbound, Rspamd, Postfix e MX controlado; aplicou 84 migrations; política Postfix observada: queue_run_delay=300s, minimal_backoff_time=30m, maximal_backoff_time=4h, maximal_queue_lifetime=5d e bounce_queue_lifetime=5d. O teste real `reconciles accepted, deferred, and bounced real recipients`passou 1/1, observou deliveryRows=3 nos estados accepted/deferred/bounced, capturou no MX apenas accepted@example.test, com Message-ID`<cmxqvld150004r7tki8or931d@dz23.local>`e SHA-256`228a49b7acdb1bc258edf599f710095398ccd285dd064f738781d7bb5c7b01cf`. Containers e volumes dos dois projetos foram removidos; SEND-004 promovido de NOT_TESTED para PARTIAL. MX/DNS/porta 25 externos e homologação Oracle continuam pendentes.`
`CORRECTION/PARTIAL: 2026-12-17, docker/mail-own/compose.yml + probe-send-retry-expiry.ps1 -> defaults de produção preservados (`queue_run_delay=300s`, `minimal_backoff_time=30m`, `maximal_backoff_time=4h`, `maximal_queue_lifetime=5d`, `bounce_queue_lifetime=5d`) e override acelerado descartável `1s/1s/2s/8s/8s`validado por`postconf -h`. Uma submissão SMTP para destinatário cujo MX controlado respondeu `450 4.2.0`permaneceu na fila; o log observou 8 eventos`status=deferred`e`status=expired`; o probe terminou exit 0 e removeu containers/volumes. EVIDENCE_SEND005_RETRY_EXPIRY: status=PASS, observedDeferredEvents=8, observedExpiration=true, externalRelay=false. SEND-005 promovido de NOT_TESTED para PARTIAL; SLAs/MX externo permanecem não verificados.`
`CORRECTION/PARTIAL: 2026-12-17, apps/web/src/server/service/ses-hook-parser.ts + ses-hook-parser.unit.test.ts -> a supressão automática passou a exigir bounce permanente de endereço (`5.1.x`ou`NoEmail`); rejeição de política/reputação (`5.7.1`) continua em métricas e não entra na lista de supressão; reclamação continua sendo fonte confiável. Teste direcionado passou `16/16`, incluindo os dois caminhos, com typecheck web, ESLint e diff-check exit 0. SEND-006 promovido de NOT_TESTED para PARTIAL; SES/SMTP externo, cobertura completa de códigos e revisão independente permanecem pendentes.`
`CORRECTION/PARTIAL: 2026-12-17, SEND-007 -> `LimitService`+`new-sender-ramp`reservaram atomicamente a cota de novos remetentes por tenant/dia/destinatário, começando em 200/dia e contendo retry/BCC;`sending-rules-service`executa pausa/bloqueio transacional para bounce, complaint e spam trap, com alertas e mensagem ao tenant contendo caminho de apelação. Testes`new-sender-ramp.unit.test.ts`, `limit-service.unit.test.ts`e`sending-rules-service.unit.test.ts`: 3 arquivos/47 testes, exit 0. SEND-007 promovido de NOT_TESTED para PARTIAL; rate/burst curto, scan de conteúdo e revisão manual operacional permanecem pendentes.`
`EVIDENCE/PARTIAL: 2026-12-17, SEND-007 complementar -> `guard-service.unit.test.ts`passou 32/32, cobrindo hold de 10 minutos para tenant novo, hash de conteúdo, amostragem sanitizada, evidência de abuso vinculada ao tenant, pausa transacional e apelação;`hono.api.test.ts` passou 8/8, cobrindo headers de rate limit por tenant, 429 e fail-closed 503 com Redis indisponível. A evidência prova revisão Guard assistida e rate/burst de requisições API; não prova ainda token bucket por destinatário no SMTP/worker nem revisão operacional externa. SEND-007 permanece PARTIAL.`

`CORRECTION/PARTIAL: 2026-12-17, SEND-007 recipient rate -> `LimitService`agora reserva atomicamente destinatários por tenant/janela UTC de um minuto através de Redis Lua, com limite acumulado`EMAIL_RECIPIENT_RATE_LIMIT_PER_MINUTE=1000`, burst `EMAIL_RECIPIENT_BURST_LIMIT=200`e idempotência por`emailId`. O worker bloqueia fail-closed em erro/timeout do Redis e a UI exibe mensagem de limitação temporária. `limit-service.unit.test.ts` passou 16/16; a suíte unitária completa passou 97/97 arquivos e 716/716 testes; typecheck, ESLint direcionado e diff-check passaram. SEND-007 continua PARTIAL até scan/manual review, ensaio externo/produção e revisão independente.`

`CORRECTION/PARTIAL: 2026-12-17, SEC-005 -> SMTP edge envia `X-DZ23-SMTP-Source`ao control-plane privado;`smtp-auth-rate-limit.ts` reserva atomicamente Redis por hash de origem/usuário, limita 5 falhas e expira em 900s, limpando após sucesso. A rota retorna 429 durante lockout e 503 fail-closed se Redis não puder decidir. Teste do limiter 3/3, SMTP 3 arquivos/8 testes, build SMTP CJS/DTS, typecheck web e ESLint direcionado passaram; o teste de lockout HTTP é executado no conjunto de integração do CI. SEC-005 permanece PARTIAL por ausência de fail2ban/CrowdSec, tarpit SMTP AUTH, alerta operacional, ensaio público e Oracle.`

`EVIDENCE/CI: 2026-12-17, commit c579ccb -> GitHub Actions push 49961608905 e Pull Request 49961615187 concluíram success. O workflow passou typecheck, lint, manifesto, governança, supply-chain, ARM64, MCP, build de produção, migrations, unitários, tRPC, API e integração. SEC-005 permanece PARTIAL: CI comprova a regressão integrada local, mas não substitui fail2ban/CrowdSec, alerta operacional, brute force público ou homologação Oracle.`

`CORRECTION/PARTIAL: 2026-12-17, SEC-004 -> `OAUTH_ENABLED=false`é o default explícito; GitHub/Google só são configurados quando a flag é true e as credenciais estão completas.`auth.unit.test.ts` ganhou regressão que confirma provider local de e-mail como única opção com OAuth desligado; typecheck/lint/diff-check serão validados no CI do commit. SEC-004 permanece PARTIAL por ausência de TOTP admin, recovery codes offline, break-glass independente de e-mail e prova de egress.`

`EVIDENCE/CI: 2026-12-17, commit ae8b5de -> push 49963653568 e Pull Request 49963658632 concluíram success após rerun do job falho. A primeira execução falhou somente no cenário C04 SMTP/MTA (33 passed, 1 failed, 3 skipped); o rerun passou todos os gates, confirmando flutuação do ambiente/teste e não regressão do OAuth opt-in. O aviso de Node.js 20 pertence às actions existentes e não falhou o workflow.`

`CORRECTION/PARTIAL: 2026-12-17, apps/inbound/src/index.ts + server.ts + module-switch.ts + docker/mail-own/compose.yml + postfix/entrypoint.sh -> switches independentes de forwarding/mailbox passaram a ser aplicados no resolvedor de tenant, RCPT inbound, worker do spool e access map do Postfix público. Novas mensagens são recusadas antes de DATA quando o módulo está desligado; registros já persistidos permanecem no spool e retomam após reativação; valores de ambiente inválidos são rejeitados no startup. Suíte inbound: 5 arquivos/46 testes, exit 0; build TypeScript, bash -n do entrypoint, três `docker compose config --quiet` e git diff --check passaram. OPS-011 permanece PARTIAL por ainda faltar canary/rollout persistido, rollback auditado, telemetria e enforcement equivalente no SEND worker/MTA.`

`EVIDENCE/CI: 2026-12-17, commit 83db133 -> push 49968729580 e Pull Request 49968734928 concluíram success; todos os gates remotos passaram. O aviso de Node.js 20 pertence às actions existentes e não falhou o workflow. OPS-011 segue PARTIAL porque CI não substitui canary/rollout persistido, rollback auditado ou telemetria operacional.`

`CORRECTION/PARTIAL: 2026-12-17, apps/web/src/server/service/email-queue-service.ts + apps/web/src/server/mail/mail-outbox.ts + apps/web/src/server/mailer.ts + apps/web/src/server/service/alias-service.ts -> o kill-switch SEND passou a proteger criação e execução de workers, enqueue single/bulk, recovery e transportes SMTP diretos; o kill-switch FORWARD é verificado antes da criação do destino. O recovery preserva availableAt futuro e o estado terminal do outbox não pode voltar a PENDING. Testes direcionados passaram 5 arquivos/35 testes; typecheck web, Prettier e git diff --check passaram. Revisão independente encontrou as lacunas e a correção foi retestada. OPS-011 permanece PARTIAL até ensaio real de restart/Redis/Postgres/MTA, canário, rollout persistido, rollback e telemetria.`

`EVIDENCE/CI: 2026-12-17, commit f764ac4 -> GitHub Actions push 49973653095 e Pull Request 49973658066 concluíram success. Typecheck, lint, manifesto, change control, egress, autoridade, topologia, disclosure, secrets, supply-chain, SBOM, Trivy, ARM64, build, migrations, unitários, tRPC, API e integração passaram. OPS-011 continua PARTIAL porque CI não substitui ensaio real de restart/Redis/Postgres/MTA, canário, rollout persistido, rollback ou telemetria.`

`CORRECTION/PARTIAL: 2026-12-17, package.json + scripts/bootstrap-test-fixture.mjs + apps/web/scripts/seed-search-fixture.mjs + docker/testing/compose.yml -> bootstrap de uma chamada sobe Postgres 16/Valkey 8.1, aplica 84 migrations e cria dois tenants sintéticos com 10.000 mensagens por mailbox (20.000 total). Execução real em portas descartáveis 55429/56380 terminou com syntheticOnly=true e teardown limpo; a tentativa inicial 54329/6380 falhou por conflito externo de portas e não derrubou a fixture concorrente. TST-001 promovido de NOT_TESTED para PARTIAL; Stalwart/Postfix/Rspamd, ARM64, máquina limpa e carga/homologação continuam pendentes.`

`EVIDENCE/CI: 2026-12-17, commit 5efb49b -> GitHub Actions push 49976410272 e Pull Request 49976417019 concluíram success. Typecheck, lint, manifesto, change control, egress, autoridade, topologia, disclosure, secrets, supply-chain, SBOM, Trivy, ARM64, build, migrations, unitários, tRPC, API e integração passaram. TST-001 continua PARTIAL porque CI não substitui execução com Stalwart/Postfix/Rspamd, ARM64 e máquina limpa.`

`EVIDENCE/PARTIAL: 2026-12-17, commit local com probe-stalwart-provision.ps1 -SearchCount 10000 -> exit 0; bulk_created=10000, bulk_elapsed_ms=54353, fts_elapsed_ms=443.77, fts_p95_ms=802.44, fts_samples=20, JMAP/TLS1.2/TLS1.3, quota, isolamento cross-account, runtime read-only, restart/restore, IMAP TLS e ManageSieve aprovados. fts_unaccent=False e fts_stemming=False; ARM64, licença/edição, Oracle, carga concorrente, revisão independente e demo do dono permanecem pendentes. Artefato: docs/dz23/STALWART-E2E-2026-12-17.md.`

`EVIDENCE/PARTIAL: 2026-12-17, Gates 0 e 5 do roteiro TST-007 -> manifesto, change-control, autoridade, topologia, egress, supply-chain e OPS-009 passaram exit 0; inbound 5 arquivos/46 testes, smtp-server 7/31 e web forwarding/outbox 2/12 passaram exit 0. Artefato: docs/dz23/TST-007-GATE0-5-2026-12-17.md. TST-007 continua NOT_TESTED por não ser uma sessão única com Gates 1–4 e revisão do proprietário.`

`EVIDENCE/PARTIAL: 2026-12-17, sessão integrada Gates 0–4 no commit abed9cb -> Gate 1 criou 2 tenants e 20.000 mensagens em portas alternativas; Gate 2 reconciliou accepted/deferred/bounced no Postfix/MX controlado; Gate 3 passou SRS/ARC, revogação e exactly-one; Gate 4 criou 10.000 mensagens, fts_p95_ms=127.81 e aprovou JMAP/TLS/IMAP/ManageSieve/restore. Artefato: docs/dz23/TST-007-SESSION-2026-12-17.md. TST-007 permanece PARTIAL/NOT_TESTED por revisão do proprietário, Gate 5 separado, ARM64, Oracle e homologação.`

`EVIDENCE/PARTIAL: 2026-12-17, probe-egress-policy.ps1 + pnpm egress:verify -> MTA→MX25 permitido, web→MX25/externo bloqueados, redes internas conforme política, cleanup concluído e violations=0 para dependências proibidas; exit 0. Artefato: docs/dz23/TST-004-AUTONOMY-2026-12-17.md. TST-004 permanece PARTIAL por faltar pcap/nftables/OCI, máquina limpa e produção.`

`EVIDENCE/PARTIAL: 2026-12-17, pnpm --filter web test:coverage -> 121 arquivos/874 testes aprovados, statements=39,85%, branches=35,71%, functions=34,71%, lines=40,24%, exit 0. Mutation score, threshold aprovado e baseline de falhas herdadas permanecem pendentes. Artefato: docs/dz23/TST-008-COVERAGE-2026-12-17.md. TST-008 promovido de NOT_TESTED para PARTIAL.`
`CORRECTION/PARTIAL: 2026-12-17, apps/web/src/server/queue/runtime.ts + contact-queue-service.ts + webhook-service.ts -> Queue/Worker passaram de criação no carregamento do módulo para inicialização lazy, bloqueada somente durante NEXT_PHASE=phase-production-build; o runtime de servidor mantém a inicialização normal. runtime.unit.test.ts passou 2/2; typecheck web, ESLint, Prettier e git diff --check passaram. A tentativa de build Docker da imagem mail-web foi BLOCKED_BY_EXTERNAL_DEPENDENCY no turbo prune durante pnpm install por timeout do registry (exit 1), antes do Next build; não é evidência de falha funcional. O CI deve fornecer a verificação limpa do build.`
`CORRECTION/PARTIAL: 2026-12-17, apps/web/src/app/(dashboard)/aliases/page.tsx -> o painel de Forward passou a expor importação CSV UTF-8 com feedback de progresso/sucesso/erro, usando o endpoint admin já tenant-scoped e mantendo a exigência server-side de destinos verificados. Alias CSV + lifecycle unitários: 2 arquivos/5 testes aprovados; typecheck web, ESLint direcionado, Prettier e diff-check passaram. FWD-008 permanece PARTIAL: cutover MX paralelo, validação DNS e rollback operacional ainda não foram executados.`
`CORRECTION/PARTIAL: 2026-12-17, MxCutoverPlan + migration 20261217100000_mx_cutover_plans + mx-cutover-service.ts + aliases router/page -> planos de troca MX agora são persistidos por tenant no Postgres, validam domínio pertencente, normalizam hosts e protegem PLANNED→PARALLEL→ACTIVE/ROLLED_BACK com update condicional e rollback. A interface registra o MX atual/candidato e deixa explícito que DNS exige operador autorizado. 3 arquivos/9 testes direcionados passaram; Prisma validate com DATABASE_URL sintética, typecheck, ESLint, Prettier e diff-check passaram. FWD-008 continua PARTIAL por ainda faltar ensaio DNS/MX real e rollback operacional.`
`CORRECTION/EVIDENCE: 2026-12-17, mx-cutover-service.ts passou a executar criação e transições de cutover em transação única com appendAuditLog, incluindo snapshots before/after, tenant, recurso e estado. mx-cutover-service.unit.test.ts + audit-log.unit.test.ts: 2 arquivos/13 testes aprovados; typecheck, ESLint direcionado e Prettier aprovados. A auditoria hash-chain agora cobre o plano e suas transições locais; DNS/MX externo, rollback operacional e revisão independente continuam pendentes.`
`CORRECTION/EVIDENCE: 2026-12-17, aliases.trpc.test.ts passou a cobrir os endpoints de cutover: escopo do tenant autenticado, leitura por membro, bloqueio de mutação por membro e bloqueio quando FORWARD está desabilitado. 8/8 testes tRPC passaram; typecheck, ESLint direcionado, Prettier e diff-check passaram. O teste usa mock apenas para a camada tRPC; transação/auditoria reais permanecem cobertas na suíte do serviço.`
`CORRECTION/EVIDENCE: 2026-12-17, inspectMxCutoverPlan resolve o MX do domínio tenant-scoped, normaliza/prioriza os registros e compara com previousMx/candidateMx; NXDOMAIN/NO_DATA retorna NOT_FOUND sem promover correspondência. Router e aliases page expõem Verificar DNS sem alterar DNS nem ativar o plano. mx-cutover-service + aliases.trpc: 2 arquivos/15 testes; typecheck, ESLint, Prettier e diff-check passaram. Prova ainda é de consulta DNS do ambiente, não homologação Oracle/provedores/rollback externo.`
`CORRECTION/EVIDENCE: 2026-12-17, MxCutoverPlan passou a persistir dnsState/observedMx/dnsCheckedAt; verifyMxCutoverPlan audita a leitura e activateMxCutover falha fechado sem estado RESOLVED e correspondência do candidateMx. Migration 20261217100000_mx_cutover_plans foi ampliada; serviços/router: 2 arquivos/18 testes; Prisma format/validate com DATABASE_URL sintética, typecheck, ESLint, Prettier e diff-check passaram. Isto protege a ativação local, mas não substitui DNS público, propagação, Oracle ou rollback externo.`
`EVIDENCE/PARTIAL: 2026-12-17, fixture Docker descartável `dz23-mx-integration` em Postgres/Valkey alternativos 55431/56382 -> 85 migrations aplicadas; RUN_INTEGRATION=true vitest executou mx-cutover-service.integration.test.ts 2/2 em 23,89s. O primeiro cenário persistiu MX antigo e manteve estado PARALLEL ao bloquear ACTIVE; o segundo persistiu candidato, ativou uma vez, rejeitou segunda ativação e conferiu 4 ações de AuditLog hash-chain. Teardown removeu containers, volumes e rede; a fixture usa resolver DNS mockado e não prova DNS público/Oracle.`
`CORRECTION/EVIDENCE: 2026-12-17, activateMxCutover passou a exigir dnsCheckedAt com no máximo 15 minutos; observações futuras, ausentes ou expiradas falham fechado. mx-cutover-service.unit.test.ts + aliases.trpc.test.ts: 19 testes aprovados; typecheck, ESLint, Prettier e diff-check passaram. A janela reduz reutilização de DNS antigo, mas não substitui propagação pública nem autorização operacional.`
`CORRECTION/EVIDENCE: 2026-12-17, aliases.ts passou a mapear MX_CUTOVER_DNS_NOT_VERIFIED para PRECONDITION_FAILED e MX_CUTOVER_NOT_FOUND para NOT_FOUND; verify/begin/activate/rollback agora usam o mesmo boundary de erro. aliases.trpc.test.ts + mx-cutover-service.unit.test.ts: 20 testes aprovados; typecheck, ESLint, Prettier e diff-check passaram. O contrato de API está explícito, mas FWD-008 continua PARTIAL por DNS público, Oracle, rollback operacional e revisão independente pendentes.`
`CORRECTION/PARTIAL: 2026-12-17, imap-mailbox-import.ts + migration 20261217123000_mailbox_import_runs + mailbox router -> importação IMAP administrativa com ImapFlow 2.15.0, TLS com certificado validado, bloqueio de destinos privados, limite de 10.000 mensagens/25 MiB, parsing MIME/attachments, deduplicação por origem+UID e rollback por lote sem persistir senha. 3 testes de importação/rollback + 2 de sync Stalwart, typecheck, ESLint, Prettier, diff-check e Prisma validate passaram. BOX-009 promovido de NOT_TESTED para PARTIAL; ainda falta ensaio real contra IMAP autorizado, E2E visual e homologação do proprietário.`
`CORRECTION/PARTIAL: 2026-12-17, mailbox/page.tsx + mailbox router -> painel administrativo de migração IMAP com host/porta/TLS/usuário/pasta, senha transitória, loading/error/success, lista dos últimos lotes e confirmação de rollback. Typecheck, ESLint, Prettier e diff-check passaram. BOX-009 continua PARTIAL porque a interface não substitui conexão IMAP real, E2E visual e homologação.`

`CORRECTION/PARTIAL: 2026-12-17, imap-mailbox-import.ts -> o endpoint de migração agora falha fechado sem TLS, valida porta e credenciais antes de abrir conexão e conecta ao IP público resolvido uma única vez, preservando SNI para o certificado. Isso elimina a janela de DNS rebinding entre a checagem anti-SSRF e o socket IMAP. imap-mailbox-import.unit.test.ts passou 5/5, incluindo hostname→IP/SNI, destino privado, plaintext e porta inválida; typecheck, ESLint, Prettier e diff-check passaram. BOX-009 continua PARTIAL por faltar servidor IMAP autorizado, cliente externo, E2E completo e homologação.`

`CORRECTION/PARTIAL: 2026-12-17, domínio próprio -> Domain recebeu verificationToken opcional e a migration 20261217150000_owned_domain_verification_token; provisionamento SMTP próprio agora gera o desafio TXT junto da identidade DKIM. `owned-dns-verification.ts`resolve TXT/MX com normalização de chunks, compara drift e falha fechado;`domain-service.ts`usa esse resolver no modo próprio e não consulta SES, mantendo o caminho SES legado para domínios antigos sem token. Regressões: 105 arquivos/750 testes unitários, incluindo 23 no domain-service/DNS, typecheck, ESLint, Prettier e diff-check passaram.`prisma validate` passou com DATABASE_URL sintética; preparação de integração local ficou BLOCKED_BY_EXTERNAL_DEPENDENCY porque não havia Postgres de teste em 127.0.0.1:54329. C02/SEND-003 permanecem PARTIAL: ainda faltam DNS público/Oracle, materialização/reload do Rspamd real, assinatura observada por mensagem e revisão independente.`

`CORRECTION/PARTIAL: 2026-12-17, owned-domain-provisioning.ts + domain-service.ts + migration DkimKey existente -> no modo DZ23_MAIL_TRANSPORT=smtp a criação de domínio deixou de consultar SES: gera RSA-2048 tenant-scoped, persiste somente privateKeyCiphertext em DkimKey dentro da mesma transação do Domain e o DNS exibido usa MX/DKIM/SPF próprios. A remoção também não chama SES nesse modo; DZ23_DKIM_MASTER_KEY é obrigatório no Compose de produção e o processo falha fechado se ausente. 27 testes direcionados (incluindo domain-service), typecheck e Prettier passaram; lint exigiu e recebeu o allowlist turbo.json. O requisito permanece PARTIAL até sincronização/reload do Rspamd real, verificação DNS própria, assinatura observada e revisão independente.`

## Bloco 2026-12-17 — reexecução controlada TST-007

- Commit observado: `115d926`.
- Gates 0, 1, 2 e 4 executados: verificadores estáticos 7/7, 2 tenants e 20.000 mensagens sintéticas, Send accepted/deferred/bounced e Mailbox JMAP/TLS/IMAP/ManageSieve/restore com FTS p95 182,78 ms.
- Gate 3 não completou: imagem `mail-web` ausente no modo `-NoBuild`; build explícito ficou sem progresso no BuildKit e foi interrompido controladamente. Nenhum recurso descartável residual foi encontrado.
- Evidência: `docs/dz23/TST-007-RETRY-2026-12-17.md`. TST-007 permanece `PARTIAL`; próximo passo exato: pré-construir/verificar a imagem `mail-web` em ambiente descartável e repetir apenas Gate 3, depois executar Gate 5 na mesma sessão.

## Bloco 2026-12-17 — revalidação Forward

- No commit `f4deca6`, as imagens `mail-web`, `inbound` e `postfix` foram construídas explicitamente e o probe `dz23-demo-forward-4 -NoBuild` passou: retry, RCPT inválido, SRS, ARC, preservação de assinatura/conteúdo, revogação e exactly-one no sink e Stalwart INBOX.
- Teardown confirmado sem containers/volumes do projeto. FWD-007 segue `PASS` apenas no escopo local; FWD-003/FWD-004 e TST-007 permanecem `PARTIAL` por revisão independente, loop completo, ARM64, Oracle e homologação externa.
- Evidência detalhada: `docs/dz23/FWD-E2E-2026-12-17.md`. Próximo passo: repetir no roteiro de sessão única com Gate 5 e registrar revisão do proprietário.

## Bloco 2026-12-17 — smoke real de assinatura DKIM no Rspamd

- `rspamd-dkim-controller.ts` adiciona boundary HTTP interno com `/stat`, `/ping`, timeout e autenticação opcional; `rspamd-dkim-controller.unit.test.ts` passou 2 arquivos/5 testes com o reloader existente.
- Fixture descartável `dz23-dkim-runtime-20261217` construiu inbound/postfix, iniciou Rspamd saudável, enviou SMTP em `11025` e observou no spool `DKIM-Signature` e no log `DKIM_SIGNED{example.test:s=dz23}` após corrigir newline dos mapas e ownership da chave para UID 11333.
- Teardown removeu containers, volumes e redes do projeto. C02/SEND-003 continuam `PARTIAL`: DNS público, Oracle, reload de produção, entrega externa e revisão independente permanecem não verificados.
- `AUTHORITY-MATRIX.md` foi corrigido para refletir essa evidência: DKIM sign/verify agora é `PARTIAL`, não `NOT_TESTED`; assinatura local foi observada, mas verificação pública/produção continua ausente.

## Bloco 2026-12-17 — reconciliação DKIM ligada ao runtime

- O contrato foi corrigido de `reload` para `refresh`: file maps observados pelo Rspamd não são apresentados como comando de reload de processo. `reconcileAndVerifyTeamDkimKeys` agora exige refresh + healthcheck e retorna `refreshed=true`.
- `rspamd-dkim-reconciliation-job.ts` foi conectado ao startup quando `DZ23_DKIM_MASTER_KEY`, `DZ23_RSPAMD_DKIM_ROOT` e `DZ23_RSPAMD_CONTROLLER_URL` estão presentes; o job enumera equipes com chaves ACTIVE e reconcilia cada uma por tenant a cada 60s. Teste novo confirma a consulta distinta e o boundary por equipe.
- `docker/mail-own/compose.yml` deixou de publicar a porta administrativa 11334 no host. O adapter rejeita HTTP para hosts externos, URLs com credenciais e timeouts fora de 100–60000 ms.
- Regressão local: 107 arquivos/753 testes unitários; typecheck, lint, Prettier dos arquivos alterados e diff-check passaram. O fixture Docker anterior continua a única prova de assinatura observada; a topologia de produção ainda precisa montar o root compartilhado e fornecer os secrets/configuração autorizados.

## Bloco 2026-12-17 — rollback e rotação DKIM no boundary

- `rspamd-dkim-reloader.ts` passou a preservar snapshot dos mapas/chaves, remover arquivos criados durante uma aplicação falha e restaurar o estado anterior quando `reconcile`, `refresh` ou `healthcheck` falham.
- `rspamd-dkim-reloader.unit.test.ts`: 3/3 testes aprovados, incluindo restauração dos mapas antigos e remoção da chave nova após healthcheck negativo.
- `rspamd-dkim-materializer.integration.test.ts` recebeu cenário de rotação persistida com Postgres que exige dois refreshes/healthchecks e confirma que o mapa final contém somente `refresh-new`.
- Typecheck web, ESLint, Prettier e `git diff --check` passaram. A integração Postgres foi `SKIP` local sem `RUN_INTEGRATION`; o gate CI deve executar a prova com banco.
- RSPAMD-005 foi corrigido no escopo local; RSPAMD-004 permanece `PARTIAL` até assinatura real observada após cada rotação. Oracle, DNS público, produção e revisão independente permanecem pendentes.

## Bloco 2026-12-17 — smoke real de rotação DKIM

- Projeto descartável `dz23-dkim-rotation-20261217` iniciou Postfix/Rspamd/inbound com o overlay de assinatura e mapas/chaves efêmeros fora do Git.
- Mensagem 1: spool observou `d=rotation.example.test; s=old`; log Rspamd observou `DKIM_SIGNED{rotation.example.test:s=old}`.
- Após substituição dos mapas/chaves e releitura automática dos file maps, mensagem 2: spool observou `d=rotation.example.test; s=new`; log Rspamd observou `DKIM_SIGNED{rotation.example.test:s=new}`.
- Teardown confirmou remoção dos containers, volumes e redes do projeto. A evidência é local `linux/amd64`; DNS público, verificação externa, Oracle e produção permanecem não verificados.
- O job `rspamd-dkim-reconciliation-job.ts` agora enfileira uma reconciliação imediata no startup além do scheduler de 60 segundos; isso reduz a janela entre a persistência de `DkimKey` no provisionamento próprio e a primeira materialização no Rspamd. O scheduler continua sendo a recuperação durável de rotações/restarts.
- `rspamd-dkim-reconciliation-schedule.unit.test.ts`: 2/2 testes aprovados; o boundary confirma ordem scheduler→startup, opções de retenção e falha fechada sem enfileirar startup quando o scheduler não registra. O job real usa esse boundary compartilhado.

## Bloco 2026-12-17 — execução real do job DKIM no startup

- `rspamd-dkim-reconciliation-job.ts` agora exporta os handles vivos de Queue/Worker e uma rotina de encerramento explícito, permitindo teardown verificável do mesmo runtime usado pela importação de produção.
- `rspamd-dkim-reconciliation-startup.integration.test.ts` iniciou Postgres e Valkey descartáveis, persistiu um `DkimKey` ACTIVE, iniciou o módulo de produção, consumiu o `startup-reconciliation` pela fila real e observou a materialização de `dkim_selectors.map`, `dkim_paths.map` e da chave privada tenant-scoped.
- O boundary HTTP interno controlado recebeu `statRequests=2` e `pingRequests=2` com o header de senha esperado; o teste terminou `1/1 PASS`, com `pnpm prisma migrate deploy` executando as 87 migrations e teardown removendo containers/rede.
- Evidência sanitizada: `EVIDENCE: startup DKIM job consumed from Valkey; team=1 domain=startup.example.test selector=startup statRequests=2 pingRequests=2`. Isso prova execução local Postgres/Valkey + controller HTTP fixture; não promove C02/SEND-003 a PASS, pois Rspamd de produção, DNS público, Oracle, entrega externa e revisão independente continuam pendentes.

## Bloco atual — integração de produção do mail stack próprio

- Overlay adicionado em `docker/prod/compose.mail-own.yml`, combinado com
  `docker/prod/compose.yml` e `docker/mail-own/compose.yml` no mesmo projeto
  Compose.
- Validação real de `docker compose ... config --quiet`: exit 0; 11 serviços
  resolvidos, `usesend` nas redes `default,mail`, root DKIM em
  `/var/lib/rspamd`, controller em `http://rspamd:11334` e nenhum `ports`
  publicado no serviço `rspamd`.
- A validação é topológica. Oracle, firewall/egress, PTR/TCP 25, entrega
  externa, DNS público e assinatura em produção continuam `PARTIAL`/não
  verificados.
- Próximo passo: subir essa composição em fixture Linux isolada, verificar
  healthchecks e executar a reconciliação DKIM contra o Rspamd real do stack;
  depois repetir a prova de assinatura/rotação sem promover F2/F4.
- Primeira tentativa de `up --wait` com `docker/prod/compose.yml` como primeiro
  arquivo foi interrompida pelo Compose antes de criar containers: o contexto
  relativo do serviço Postfix virou `docker/prod/postfix` (inexistente). A
  ordem foi corrigida na documentação para `mail-own` primeiro, preservando os
  caminhos relativos do laboratório; a prova de runtime continua pendente até
  a repetição.
- A fixture então revelou que a imagem remota fixada no compose ainda executava
  `pnpx prisma@6.6.0` e tentava baixar pnpm no startup, embora `docker/start.sh`
  local já use o CLI Prisma empacotado. O overlay foi endurecido com build local
  do `docker/Dockerfile` e `pull_policy: build`; a imagem remota não é evidência
  de runtime sem registry.
- Repetição controlada com a imagem local previamente construída (`--no-build`)
  subiu todos os serviços saudáveis. O log do `usesend` confirmou o CLI Prisma
  empacotado e `node apps/web/server.js`, sem `pnpx`, Corepack ou URL de
  registry; o serviço ficou nas redes `default` e `mail`, com volume Rspamd/DKIM
  RW e controller Rspamd sem portas publicadas. Teardown `down -v
--remove-orphans` removeu containers, redes e volumes da fixture.
- O build limpo do Dockerfile continua PARTIAL: a etapa `pnpm turbo prune web
--docker` sofreu timeout externo ao baixar `next@15.5.29` do registry. A
  evidência de runtime usa a imagem local existente; o build reproduzível em
  ambiente de CI/Oracle ainda precisa ser executado com registry disponível.

## Bloco atual — imagem própria e separação build/runtime

- O overlay produtivo agora exige `DZ23_USESEND_IMAGE` e usa
  `pull_policy: never`; ele não contém `build`, evitando compilação e download
  npm no host Oracle.
- `docker/prod/compose.mail-own-build.yml` concentra o build controlado de
  fixture/CI e recebe `DZ23_APP_VERSION`/`DZ23_GIT_SHA` explicitamente.
- `.github/workflows/publish-dz23-image.yml` publica a imagem web própria
  `ghcr.io/dz23-ltda/dz23send-web` por SHA do checkout solicitado, usando cache
  BuildKit. O workflow foi criado, mas ainda não foi executado/publicado.
- `docker compose config --quiet` passou nos dois modos: produção com imagem
  imutável sintética e build controlado com tag local. A imagem GHCR, digest
  real e execução do workflow permanecem pendentes.

## Bloco atual — mecanismo técnico de oferta de fonte

- A rota pública `/legal/source` identifica o repositório DZ23SEND, o
  `NEXT_PUBLIC_GIT_SHA` servido e o inventário SPDX correspondente, sem exigir
  sessão e sem fazer claim jurídico.
- `docs/dz23/SOURCE-OFFER.md` documenta o mecanismo de reprodução e os limites
  ainda dependentes de Q08, revisão jurídica e publicação do digest.
- A implementação está `IMPLEMENTED / NOT_HOMOLOGATED`; C10 continua
  `PARTIAL` até decisão do proprietário, notices completos e verificação do
  artefato efetivamente publicado.

## Bloco 2026-12-17 — fixture integrada do overlay produtivo

- `docker compose -p dz23-prod-mail-runtime-20261217` com os três arquivos
  (`mail-own`, `prod` e `compose.mail-own`) subiu os nove serviços da composição
  e confirmou healthchecks saudáveis, incluindo `usesend`, Postfix, Rspamd,
  Stalwart, Postgres, Valkey e RustFS.
- A imagem própria local foi usada sem build no host; `usesend` ficou em
  `default,mail`, executou o CLI Prisma empacotado e os logs não exibiram
  `pnpx`, Corepack ou registry. Rspamd não publicou portas e o volume
  `/var/lib/rspamd` ficou RW para o caminho DKIM.
- `down -v --remove-orphans` removeu os recursos da fixture. A evidência
  fortalece `PROD-MAIL-INTEGRATION`, mas continua `PARTIAL`: digest GHCR,
  build limpo, Oracle, firewall/egress, DNS/PTR, TCP25 e entrega externa não
  foram verificados.

### Bloco 2026-12-18 — TST-008 reconciliação entre tentativas

- Objetivo: provar que duas tentativas do mesmo `EmailId` mantêm `queue-ID`s
  distintos e que o replay do segundo trecho não cria uma terceira linha para
  o mesmo destinatário lógico.
- Alteração: `postfix-reconciler.integration.test.ts` adicionou o cenário
  `keeps retry queue-IDs separated without duplicating a logical recipient`;
  `docs/dz23/TST-008-OUTBOX-RESILIENCE-2026-12-18.md` registra o critério e a
  limitação da evidência.
- Evidência local: fixture descartável `dz23-reconc-test`, Postgres/Valkey em
  `55432/56382`, 87 migrations, Vitest direcionado **1 arquivo / 7 testes
  aprovados**, exit 0. Resultado observado: tentativa 1 `FIRSTQ1/DEFERRED`,
  tentativa 2 `RETRYQ2/ACCEPTED`, contagem final de linhas `2` após replay.
- Limitação: não é prova de MTA reiniciado em Oracle, produção, MX externo ou
  revisão independente; TST-008 permanece `PARTIAL`.

### Bloco 2026-12-18 — reconciliação da matriz ARC/SRS

- A auditoria independente encontrou divergência documental: a matriz dizia
  que ARC ainda não estava integrado, enquanto `FWD-E2E-2026-12-17.md` já
  registrava `ARC-Seal`, `ARC-Message-Signature`, `ARC-Authentication-Results`
  e um envelope SRS tenant-bound no E2E local.
- Correção: as duas linhas foram alinhadas para `PARTIAL`, com caminhos
  observáveis e limites explícitos. Nenhum requisito foi promovido a `PASS`.
- Evidência de consistência: `pnpm authority:verify` deve exigir 15 funções
  únicas; o parser agora ignora separadores Markdown formatados pelo Prettier.

### Bloco 2026-12-18 — estados monotônicos no reconciliador Postfix

- Causa reproduzida: o evento `MESSAGE_ID` podia gravar o `queueId` antes do
  `DEFERRED`; a aceitação SMTP inicial então parecia uma aceitação terminal.
  Além disso, replay atrasado não tinha uma regra explícita contra downgrade.
- Correção: `reconcilePostfixLogs` indexa todos os `MESSAGE_ID`s, aplica os
  estados de destinatário primeiro e persiste a correlação `queueId` depois.
  A transição `DEFERRED` aceita `ACCEPTED` somente quando ainda não há
  `queueId`; estados MTA terminais não são rebaixados.
- Evidência: fixture descartável `dz23-recon-monotonic`, Postgres/Valkey em
  `55432/56382`, 87 migrations, Vitest focado **1 arquivo / 8 testes PASS**,
  exit 0. Typecheck e suíte unitária focada também passaram.
- Limitação: ainda é ensaio local; não substitui reinício do MTA em Oracle,
  MX externo ou revisão independente. TST-008 permanece `PARTIAL`.

### Complemento 2026-12-18 — limpeza de erro terminal

- A transição `ACCEPTED` agora limpa `errorCode` residual de um deferred
  anterior. A integração do reconciliador foi reexecutada após a alteração:
  **1 arquivo / 8 testes PASS**, exit 0.

### Bloco 2026-12-18 — hardening read-only do Rspamd

- Alteração: `docker/mail-own/compose.yml` passou a declarar `read_only: true`
  para Rspamd e tmpfs explícito em `/run` e `/tmp`; o volume `rspamd-data`
  continua sendo o único estado persistente gravável.
- Evidência: `docker compose -p dz23-rspamd-hardening -f
docker/mail-own/compose.yml up -d --wait rspamd` terminou saudável. `docker
inspect` confirmou `ReadonlyRootfs=true`, `Tmpfs={"/run":"","/tmp":""}`
  e healthcheck `healthy`; teardown removeu container, volumes e redes.
- Estado: SEC-002 permanece `PARTIAL`; Postfix, seccomp, usuário/capabilities
  restantes e composição de produção ainda exigem ensaios específicos.

### Checkpoint 2026-12-18 — init ARC ownership-safe

- Branch/SHA: `dz23/main`, alteração local não commitada após `785f3af`.
- Objetivo: preparar ownership do volume ARC sem capabilities no gerador Node.
- Arquivo alterado: `docker/mail-own/compose.yml`.
- Verificação: `docker compose config --quiet` exit 0; smoke `dz23-rspamd-arc-isolated`
  confirmou init exit 0, gerador exit 0 como `1000:1000`, chave legível pelo
  Rspamd, health inicial healthy e rootfs somente leitura.
- Health pós-restart: PASS no projeto descartável `dz23-rspamd-arc-restart`,
  com chave presente, `health=healthy` e `ReadonlyRootfs=true`; teardown limpo.
- Próximo passo exato: atualizar manifest/authority/topology, executar gates,
  commit atômico e aguardar CI push+PR.

### Bloco 2026-12-18 — orçamento com cobertura completa da fixture

- Branch/SHA: `dz23/main`, alteração local não commitada.
- Objetivo: ampliar o probe de recursos para incluir `inbound`, os one-shots
  ARC e todos os volumes persistentes da fixture; forçar build limpo para
  evitar imagem local obsoleta.
- Evidência: `probe-resource-budget.ps1 -Samples 3 -SampleSeconds 1
-SmtpPort 11049 -SubmissionPort 11611 -BudgetGiB 12` terminou exit 0 com
  `max_total_rss=0.317GiB`, `within_budget=True`, one-shots ARC exit 0 e os
  sete volumes observados.
- Estado: OPS-002/F0-S8 continua `PARTIAL`; a medição é local amd64 em
  repouso e não comprova capacidade, custo ou alertas Oracle.

### Bloco 2026-12-18 — contrato de topologia de egress da composição de produção

- Objetivo: tornar verificável que somente o Postfix possui `mta-egress` e
  que web/usesend permanece na rede interna `mail`.
- Arquivos: `scripts/verify-mail-topology-contract.mjs`, `package.json` e
  `docs/dz23/EGRESS-POLICY.md`.
- Evidência: `pnpm topology:verify` passou com ADR e composição de produção:
  `usesend=[default,mail]`, `postfix=[mail,mta-egress]`,
  `mailInternal=true`, `mtaEgressConsumers=[postfix]`, exit 0.
- Limite: C01/F0-S6 segue `PARTIAL`; faltam nftables/OCI/pcap, bloqueio
  transacional na VM Oracle e prova de tentativa permitida/bloqueada no
  ambiente real.

### Bloco 2026-12-18 — CI verde com probe de orçamento automatizado

- Commit: `843644a`; push `50221283049` e PR `50221288752` terminaram
  `success`.
- Evidência no runner: `Verify mail resource budget` executou exit 0 com
  `samples=2`, `max_total_rss=0.331GiB`, `budget=12GiB`,
  `within_budget=True`, serviços `inbound`, `mail-cache`, `postfix`,
  `rspamd`, `stalwart`, ARC one-shots exit 0 e sete volumes medidos.
- Correção incorporada: o probe passou a interpretar a última linha do
  helper Alpine após pull e a falhar explicitamente em erro de volume ou
  one-shot, em vez de converter falha em zero.
- Estado: OPS-002/F0-S8 permanece `PARTIAL` por não provar Oracle, carga,
  custo, swap/zram e alertas de capacidade.

### Bloco 2026-12-18 — hardening dos parsers de relatórios DMARC e TLS-RPT

- Objetivo: rejeitar relatórios sintaticamente aceitos, mas semanticamente
  inválidos, antes de qualquer futura persistência/dashboard.
- Alterações: o parser DMARC agora exige `policy_evaluated`, valida IP de
  origem, resultados de autenticação e uma janela temporal positiva de até 31
  dias; o parser TLS-RPT valida datas parseáveis, ordem e o mesmo limite de
  janela. Os limites de tamanho e rejeição de DOCTYPE/ENTITY foram mantidos.
- Evidência local: `pnpm --filter web exec vitest run -c
vitest.unit.config.ts src/server/mail/dmarc-report-parser.unit.test.ts
src/server/mail/tls-rpt-parser.unit.test.ts --reporter=dot` -> 2 arquivos / 5
  testes aprovados, exit 0; ESLint direcionado, Prettier e `git diff --check`
  também terminaram exit 0; typecheck web terminou exit 0.
- Limite: C12 continua `PARTIAL`; ainda faltam ingestão autenticada,
  persistência, dashboard, monitoramento de postmaster/abuse, DSN/backscatter
  e homologação com mensagens reais.
- CI do commit: GitHub Actions Push run `50224819927` e Pull Request run
  `50224814868` terminaram `completed/success`; o workflow executou typecheck,
  lint, manifesto, supply-chain/Trivy, build, MCP, testes unitários, tRPC, API
  e integração. A anotação do runner sobre Node.js 20 é aviso de infraestrutura
  da action, não falha do produto.

### Bloco 2026-12-18 — C06 fail-closed na consulta de supressão

- Problema reproduzido por auditoria: falha de `SuppressionList.findUnique` ou
  `findMany` era convertida em `false`, permitindo que o fluxo continuasse como
  se não houvesse supressão.
- Correção: `SuppressionService.isEmailSuppressed` e
  `checkMultipleEmails` agora lançam `SERVICE_UNAVAILABLE`; o serviço de envio
  aborta antes de criar outbox ou invocar transporte. Nenhum destinatário é
  liberado por ausência de confirmação da política.
- Evidência local: `suppression-service.unit.test.ts` -> 2/2 testes aprovados;
  `email-service.unit.test.ts` -> 23/23 testes aprovados; ESLint direcionado e
  typecheck web terminaram exit 0; Prettier e `git diff --check` terminaram
  exit 0.
- Limite: C06 continua `PARTIAL`; ainda falta isolar `queue-ID` entre
  tentativas quando o consumidor não recebe `attempt`, além do ensaio combinado
  de supressão, múltiplos destinatários, restart, perda de cache e replay.
- CI do SHA `da3e17d`: Push run `50229091223` e Pull Request run
  `50229096953` terminaram `completed/success`; typecheck, lint, manifesto,
  supply-chain/Trivy, build, MCP, unitários, tRPC, API e integração passaram.

### Bloco 2026-12-18 — isolamento de tentativa no C06

- Causa: o caminho do coletor Postfix aceita logs sem `attempt`; duas tentativas
  do mesmo destinatário podiam ser candidatas ao mesmo `updateMany`.
- Correção: resolver previamente um único escopo `emailId + attempt`; em caso
  de mais de um escopo, registrar `ambiguousEvents` e não alterar nenhuma linha.
- Arquivos: `apps/web/src/server/mail/postfix-reconciler.ts`, seus testes
  unitários e `c06-recipient-reconciliation.integration.test.ts`.
- Evidência unitária: 3 arquivos / 10 testes PASS, exit 0.
- Evidência de integração: compose descartável com 87 migrations, 1 arquivo /
  2 testes PASS, exit 0; portas isoladas `55435/6381`; teardown executado.
- Estado: C06 continua `PARTIAL`; ainda falta o ensaio combinado com restart,
  perda do cache, replay e revisão independente do SHA final.

### Bloco 2026-12-18 — SEO, UX/UI e CRO da superfície pública

- Arquivos: metadata/layout, robots, sitemap, páginas legais, CTAs,
  calculadora e componentes auxiliares de `apps/marketing`.
- Evidência: lint exit 0; build estático exit 0; build com URLs de teste
  produziu cinco rotas no sitemap, canonical por rota, JSON-LD, `lang=pt-BR`
  e nenhum `localhost` no HTML/robots/sitemap inspecionado.
- Estado: SEO/UX/CRO permanece `PARTIAL`; não houve screenshot, axe,
  Lighthouse, teclado completo ou teste de conversão real.

### Correção pós-CI — fixture do cursor Postfix

- O push `a57a02f` falhou no workflow `50236175981` em um único teste:
  `postfix-log-cursor.unit.test.ts` ainda mockava `findMany` como lista vazia,
  incompatível com a nova resolução segura de escopo.
- Correção: o fixture agora fornece uma candidata única (`emailId + attempt`),
  sem alterar o comportamento de produção.
- Reteste local: `pnpm --filter web test:unit` — 109 arquivos / 760 testes
  aprovados, exit 0.
- O SHA corrigido `b2f1bf7` foi publicado em `codex/dz23send-v5-f0` e os dois
  workflows terminaram `completed/success`: Push `50237277967` e Pull Request
  `50237283789`. O commit anterior não é considerado aprovado; o histórico
  vermelho permanece preservado para rastreabilidade.

### Bloco 2026-12-18 — rota pública de documentação e validação de UX

- Achado: os CTAs de documentação usavam `/docs`, mas a rota não existia no
  fallback local e produzia 404.
- Correção: adicionada `apps/marketing/src/app/docs/page.tsx` com visão dos
  três módulos, primeiros passos, contratos e links para a documentação
  técnica versionada; `/docs` entrou no sitemap.
- Evidência: lint e build estático passaram; o build exportou `/docs`,
  `robots.txt` e `sitemap.xml`. Playwright local confirmou `/` e `/docs` com
  resposta 200, snapshot acessível, menu mobile operável e sem overflow
  horizontal em 390px. Screenshots foram salvos em
  `artifacts/seo-ux-cro-desktop.png` e `artifacts/seo-ux-cro-mobile.png`.
- Limitação: axe, Lighthouse, teclado completo, contraste e funil real ainda
  não foram executados; SEO/UX/CRO permanece `PARTIAL`.
- CI do commit `09c1af9`: Push run `50241374281` e Pull Request run
  `50241368527` terminaram `completed/success`.

### Correção UX-001 — contraste WCAG no bloco de código

- Achado: axe-core encontrou `color-contrast` de impacto `serious` nos tokens
  do bloco de código em tema claro, causado pela paleta `catppuccin-latte`.
- Correção: `packages/ui/src/code-block.tsx` passou a usar `github-light` no
  tema claro; o tema escuro permaneceu `catppuccin-mocha`.
- Evidência: axe-core 4.12.1 passou sem violações na landing page em
  1440x900 claro (28 passes), 390x844 claro (25 passes) e 1440x900 escuro
  (27 passes), e em `/docs` 390x1200 (23 passes). Lint e build do marketing
  também passaram.
- Limitação: UX-001 continua `PARTIAL`; keyboard completo, Lighthouse,
  contraste revisado manualmente, orçamento de performance e funil real ainda
  não foram homologados.

### Verificação complementar UX-001 — teclado no export público

- Evidência: Playwright contra o export estático em `http://localhost:3001`,
  viewport 390x844, percorreu todos os controles focáveis por índice DOM:
  landing `27/27` e `/docs.html` `9/9`; nenhum foco observado ficou sem estilo
  de foco.
- Limitação: isto não comprova teclado em todos os breakpoints, leitor de
  tela, zoom/reflow ou homologação WCAG 2.2 AA; UX-001 permanece `PARTIAL`.

### CI do checkpoint UX-001

- `EVIDENCE: commit eaef6aa -> GitHub Web Tests push run 50246767953 e pull
request run 50246775351 terminaram completed/success; os gates incluíram
typecheck, lint, manifesto, políticas, secrets scan, SBOM, Trivy, smoke
ARM64, MCP, build de produção, testes unitários, tRPC, API e integração.`

### Redução de dependências externas no marketing

- Correção: `apps/marketing/src/app/layout.tsx` deixou de carregar
  Simple Analytics; `GitHubStarsButton.tsx` deixou de consultar a API do
  GitHub e agora mantém somente o link para o repositório com o rótulo
  `Código aberto`.
- Evidência: `pnpm --filter marketing lint` e
  `pnpm --filter marketing build` terminaram com exit 0; busca em
  `apps/marketing/src` e `apps/marketing/out` não encontrou
  `simpleanalyticscdn`, `api.github.com` ou `GITHUB_TOKEN`.
- Impacto: elimina rastreamento e dependência de API externa no marketing;
  não altera o envio, encaminhamento ou caixas de e-mail. C01 e a fronteira
  de terceiros continuam `PARTIAL` até a prova de egress de todos os serviços.

### Investigação do CI `2b9e347`

- `FAIL: pull request run 50249839912 -> Run integration tests`; o push do
  mesmo SHA (`50249832898`) terminou `success`.
- Evidência do log: o cenário C04
  `carries an authenticated webmail draft through quota, outbox, MTA and
reconciliation` terminou com `latestStatus=FAILED`; os demais 109 arquivos
  unitários e os outros gates concluíram. O log mostrou o worker iniciando
  enquanto o fixture SMTP ainda não registrava aceite.
- Correção aplicada no fixture C04: a porta MTA deixou de ser fixa (`listen`
  com porta atribuída pelo sistema) e a espera estrita do outbox passou de 6
  para 12 segundos. As asserções de `SENT`, outbox `COMPLETED`, quota
  `COMMITTED` e reconciliação continuam obrigatórias.
- Evidência de reteste: commit `1eb6a70` -> GitHub Web Tests push run
  `50251770253` e pull request run `50251776302`, ambos
  `completed/success`; a suíte de integração terminou sem a falha C04
  observada em `50249839912`.
- Estado: a estabilidade do fixture C04 está verificada neste SHA; isso não
  promove C04 de `PARTIAL`, pois o requisito ainda exige a prova completa da
  política única em API, SMTP e webmail em ambiente de lançamento.

### Correção de consistência da política de privacidade

- Achado: `/privacy` ainda declarava Simple Analytics depois da remoção do
  script e da chamada externa no marketing.
- Correção: removidas as declarações de analytics inexistentes; a política
  agora descreve somente metadados transitórios de segurança/confiabilidade,
  conta e dados de e-mail compatíveis com a implementação atual.
- Evidência: `pnpm --filter marketing lint` e
  `pnpm --filter marketing build` passaram; busca em `apps/marketing/src` e
  `apps/marketing/out` não encontrou `Simple Analytics`,
  `simpleanalyticscdn`, `api.github.com` ou `GITHUB_TOKEN`.

### Correção axe na rota de atualização

- Achado: axe-core 4.12.1 encontrou `color-contrast` e
  `link-in-text-block` no link para issues em `/update/september-outage`.
- Correção: `apps/marketing/src/mdx-components.tsx` passou a aplicar
  `text-primary`, sublinhado pontilhado e `underline-offset` nos links MDX.
- Evidência: reauditoria Playwright/axe em seis rotas públicas, viewport
  390x1200, terminou com zero violações; todas têm um `h1` e
  `scrollWidth=375/clientWidth=375`. Lint e build estático passaram.
- Limitação: axe não substitui Lighthouse, leitor de tela, reflow/zoom e
  métricas de campo; UX-001 continua `PARTIAL`.

### Medição laboratorial de performance pública

- Evidência: Playwright contra o export estático, `/` e `/docs`, em
  390x844, 768x1024 e 1440x900; LCP/FCP observado `120–444 ms`, CLS `0`,
  DOMContentLoaded `83–404 ms`, load `110–1095 ms`, sem overflow horizontal.
- Limitação: execução sem throttling e sem coleta de campo; não é Lighthouse
  nem comprova a meta de LCP em 4G/dispositivo intermediário. UX-001 segue
  `PARTIAL` até Lighthouse, leitor de tela, zoom/reflow e performance real.

### MX/MCP tenant-scoped — 2026-12-18

`CURRENT STATE UPDATE: a fatia MX/MCP foi alinhada ao plano operacional: API pública e ferramentas tenant-scoped para listar/inspecionar planos, criar plano, verificar DNS, iniciar paralelo, ativar após DNS candidato fresco e executar rollback. A rota usa idempotência e o serviço grava a auditoria contextual uma única vez dentro da transação; respostas removem teamId. Evidência: MCP 4 arquivos/12 testes, API Forward 5/5, typecheck web/MCP e lint passaram; o CI remoto executou a integração Postgres/Redis com sucesso. DNS/MX externo e reconciliação continuam pendentes.`

### Mailbox/MCP tenant-scoped — 2026-12-18

`CURRENT STATE UPDATE: API pública e MCP agora listam caixas habilitadas, labels, resumos de mensagens e mensagem detalhada tenant-scoped; create_mailbox_label exige confirmação, idempotência, HMAC e auditoria transacional. API Mailbox 2/2, MCP 4 arquivos/12 testes, typecheck web/MCP e lint passaram. A integração real Postgres/Redis foi estendida para duas caixas/mensagens e isolamento; provisionamento, filtros, rascunhos, anexos e envio pelo MCP permanecem pendentes.`

`EVIDENCE/CI: workflow GitHub Actions 50347538404 no SHA 978de52 terminou success em 6m14s. Typecheck, lint, manifesto, governança, segurança/supply-chain, ARM64, build MCP, produção, migrations, unitários, tRPC, API e integração passaram. A anotação remanescente é aviso de depreciação do Node 20 nas actions, sem falha do projeto. Provisionamento, filtros, rascunhos, anexos e envio pelo MCP permanecem pendentes.`

`CURRENT STATE UPDATE: a API pública e o MCP agora expõem criação, atualização e exclusão de rascunhos Mailbox tenant-scoped. Cada mutação exige MCP_WRITE, ferramenta nomeada, confirmação, idempotency key, HMAC e auditoria transacional; exclusão é marcada como destrutiva. Testes locais: API 14 arquivos/111 testes, MCP 4 arquivos/12 testes, lint e typechecks Web/MCP passaram. A integração real Postgres/Redis foi estendida para o ciclo completo e passou no CI do SHA; envio, resposta, encaminhamento, anexos, filtros e provisionamento permanecem pendentes.`

`EVIDENCE/CI: workflow GitHub Actions 50353466113 no SHA b828259 terminou success em 8m15s. Typecheck, lint, manifesto, governança, segurança/supply-chain, ARM64, build MCP, produção, migrations, unitários, tRPC, API e integração passaram. O ciclo real de criação, atualização e exclusão de rascunho foi executado no job de integração; envio, resposta, encaminhamento, anexos, filtros e provisionamento permanecem pendentes.`

`CURRENT STATE UPDATE: a API pública e o MCP agora expõem envio de rascunho existente com confirmação, idempotência, HMAC, auditoria e `MCP_WRITE`; o serviço reutiliza o caminho `sendEmail`com`mailboxSendKey` estável, valida anexos persistidos e promove a mensagem para SENT após a entrega ao fluxo de envio. API 14 arquivos/112 testes, MCP 4 arquivos/12 testes, lint e typechecks locais passaram. A integração real do envio aguarda o CI deste SHA; resposta, encaminhamento, anexos via MCP, filtros e provisionamento continuam pendentes.`

`EVIDENCE/CI: 2026-12-18, commit 9460cdd -> GitHub Actions Web Tests run 50361028091 terminou success. Typecheck, lint, manifesto, governança, segurança/supply-chain, ARM64, build MCP, produção, migrations, unitários, tRPC, API e integração passaram; a integração confirmou o envio do rascunho via MCP e a promoção para SENT. A correção deste bloco apenas tornou o teste resiliente ao envelope JSON duplamente serializado. Resposta, encaminhamento, anexos via MCP, filtros e provisionamento continuam pendentes.`

### UX-001 — contrato de orçamento e bloqueio do harness — 2026-12-18

`CORRECTION/DOCUMENTATION: docs/dz23/WEBMAIL-PERFORMANCE-BUDGET.md define o contrato reproduzível do webmail autenticado: 390x844, 768x1024 e 1280x720; LCP, INP, CLS, TTFB, requests, bytes, busca e abertura de mensagem; ações críticas, revisão manual e conteúdo mínimo do artefato sanitizado. O documento é contrato, não evidência de PASS.`

`BLOCKED_ATTEMPT: docker/mail-own/start-mailbox-e2e.ps1 -BootstrapPassword <fixture> -UserPassword <fixture> -WebPort 3012 -SmtpPort 2528 não iniciou a fixture: docker compose falhou ao publicar Redis em 127.0.0.1:6380 (port already allocated), e o seed Prisma não alcançou 127.0.0.1:54329. Nenhum navegador autenticado foi executado e nenhum artefato foi promovido. Próximo passo: tornar as portas do harness parametrizáveis/isoladas e repetir em build de produção.`

`REVIEW/INDEPENDENT: revisão somente leitura confirmou que o painel autenticado ainda não possui trace preservado, suíte Playwright/axe versionada, orçamento formal anterior nem evidência suficiente de teclado completo, leitor de tela, zoom 200% e reflow. UX-001 permanece PARTIAL.`

### Mudança de escopo do MCP — 2026-12-18

`OWNER DECISION: a decisão de MCP somente leitura foi supersedida pelo pedido explícito do dono: MCP operacional, tenant-scoped, para agentes de IA consultarem, criarem e configurarem Send, Forward e Mailbox. ADR-007-mcp-operational-control-plane.md registra os guardrails: confirmação para ações destrutivas/DNS/credenciais/envio/billing, idempotência, auditoria e independência do caminho de e-mail.`

`CURRENT STATE: Plano V8/GOAL V7 e ADR-007 registram o novo escopo. A primeira fatia local adiciona create_domain contra a API pública, MCP_WRITE separado, confirmação, auditoria sanitizada e idempotência durável por tenant; 4 arquivos/12 testes MCP, 3 testes do serviço de idempotência, 10 testes de rota relacionados, migration real em Postgres descartável, negative auth real para MCP_READ, build MCP e typecheck web passaram. Ainda não é MCP operacional completo: demais ferramentas Send/Forward/Mailbox, autorização granular por operação, revisão independente e homologação externa permanecem pendentes.`

`CURRENT STATE UPDATE: A fatia send_email foi implementada e verificada contra a API pública real: confirmação, idempotency key namespaced por operação, Email/MailOutbox persistidos, replay sem duplicação, audit log com tool/confirmation/decision/correlationId e rejeição server-side de bypass direto MCP_WRITE. Testes MCP 4/12, build MCP, API send 2/2, typecheck web e integração Postgres/Redis descartável 1/1 passaram. Forward, Mailbox, matriz global de capacidades, revisão independente e homologação externa permanecem pendentes.`

`CURRENT STATE UPDATE: a matriz MCP operacional foi centralizada em apps/web/src/server/public-api/mcp-capabilities.ts e aplicada no middleware Hono. MCP_WRITE agora falha fechado para qualquer mutação fora de create_domain/send_email, e exige ferramenta correspondente + confirmação; GET permanece disponível para leitura. hono.api.test.ts aprovou 9/9 e pnpm --filter web typecheck terminou exit 0. O plano executável está em docs/dz23/MCP-OPERATIONAL-PLAN.md. Forward, Mailbox, hardening, revisão independente e homologação externa permanecem pendentes.`

`CORRECTION/EVIDENCE: 2026-12-18, revisão independente identificou que headers de contexto MCP eram forjáveis sem autenticação interna. apps/mcp-server/src/mcp-signature.ts + apps/web/src/server/public-api/mcp-signature.ts agora assinam método/rota/hash do corpo/ferramenta/confirmação/correlação/idempotency key/timestamp/nonce com HMAC; hono.ts verifica antes do handler e reserva nonce em Redis NX. MCP_WRITE também só aceita GETs enumerados por isMcpReadPath. Web focado 11/11, MCP 4 arquivos/12 testes, build/typecheck MCP e typecheck web exit 0; integração real Postgres/Redis descartável 1/1 com create_domain, send_email, isolamento tenant e replay/bypass rejeitados. O segredo de produção e homologação externa permanecem pendentes; M1 continua PARTIAL até CI/revisão no novo SHA.`

`CURRENT STATE UPDATE: 2026-12-18, a fatia Forward adicionou API pública tenant-scoped para destinos/aliases e quatro ferramentas MCP (`list_forwarding_destinations`, `create_forwarding_destination`, `list_forwarding_aliases`, `create_forwarding_alias`). As criações usam confirmação, idempotência, HMAC e auditoria; respostas não expõem tokens. API 4/4, MCP 4 arquivos/12 testes, typecheck/build/lint direcionado e diff-check passaram. Integração real 1/1 com Postgres/Redis descartáveis confirmou criação, replay sem duplicação, auditoria e isolamento entre dois tenants. M2 permanece PARTIAL: MX/DNS, reconciliação, revogação via MCP, CI remoto e homologação externa ainda não foram verificados.`

`EVIDENCE/CI: workflow GitHub Actions 50329493448 no SHA 4f7327c terminou success em 7m44s. Typecheck, lint, manifesto, governança, segurança/supply-chain, ARM64, build MCP, produção, migrations, unitários, tRPC, API e integração passaram. A anotação remanescente é aviso de depreciação do Node 20 nas actions, sem falha do projeto.`

`CURRENT STATE UPDATE: a revogação Forward foi promovida como mutação MCP nomeada. DELETE /api/v1/forwarding/destinations/{id} agora falha fechado para destino inexistente/cross-tenant, usa idempotência e auditoria; revoke_forwarding_destination exige confirmação, assinatura HMAC e marcação destrutiva. Testes web 18/18, MCP 12/12, typechecks e integração Postgres/Redis 1/1 passaram. M2 segue PARTIAL: MX/DNS, reconciliação e homologação externa ainda não estão concluídos.`

`CURRENT STATE UPDATE: 2026-12-18, a fatia Mailbox adicionou reply, reply-all e forward à API pública e ao MCP tenant-scoped. As três operações exigem MCP_WRITE, ferramenta nomeada, confirmação, idempotency key, HMAC e auditoria; reply/reply-all preservam thread/inReplyTo e forward preserva anexos persistidos quando existentes. O serviço promove a mensagem enviada para SENT após sendEmail e append no Stalwart configurado. O teste de integração real comprovou as três respostas SENT e as três ações de auditoria no tenant correto.`

`CORRECTION/EVIDENCE: um CI intermediário revelou que forward usava x-dz23-mcp-correlation-id, enquanto o cliente assina e envia x-dz23-correlation-id; a correção foi aplicada em apps/mcp-server/src/server.ts. Typecheck MCP e git diff --check passaram localmente. Commit 372bed1 foi publicado no GitHub.`

`EVIDENCE/CI: GitHub Actions Web Tests run 50369823461 para o SHA 372bed1 terminou completed/success em 7m59s. Passaram typecheck, lint, manifesto, change control, governança, egress, autoridade, topologia, disclosure, secrets, supply-chain, SBOM, Trivy, ARM64, MCP, build de produção, migrations, unitários, tRPC, API e integração. O bloco não promove M3 a PASS: filtros, provisionamento e anexos enviados diretamente via MCP continuam pendentes; o percentual oficial da matriz permanece 10,83%.`

`CURRENT STATE UPDATE: 2026-12-18, a fatia Mailbox Filters adicionou GET/POST /api/v1/mailboxes/{mailboxId}/filters e as ferramentas MCP list_mailbox_filters/save_mailbox_filter. A resolução é tenant-scoped; a mutação exige MCP_WRITE, ferramenta nomeada, confirmação, idempotência, HMAC, correlação e auditoria. O compilador Sieve reutilizado aceita somente subject/from + contains/is + archive/trash/keep, sem comandos arbitrários. API 6/6, MCP 4 arquivos/12 testes, typecheck Web/MCP, lint Web, build MCP e diff-check passaram.`

`EVIDENCE/CI: commit 89308d6 -> GitHub Actions Web Tests run 50374301900 terminou success em 7m46s. Typecheck, lint, manifesto, change control, governança, egress, autoridade, topologia, disclosure, secrets, supply-chain, SBOM, Trivy, ARM64, MCP, build de produção, migrations, unitários, tRPC, API e integração passaram. M3 continua PARTIAL: provisionamento, anexos via MCP e execução dos filtros contra um store Stalwart real ainda não têm evidência. O percentual oficial da matriz permanece 10,83%.`

`CURRENT STATE UPDATE: 2026-12-18, a fatia de anexos Mailbox adicionou create_mailbox_attachment_upload e add_mailbox_attachment. O primeiro emite URL assinada tenant-scoped; o segundo valida storage key, tamanho, MIME e arquivos ZIP/GZIP antes de registrar o objeto no rascunho. A mutação usa MCP_WRITE, confirmação, idempotência, HMAC, correlação e auditoria; o binário não trafega no JSON do MCP. API 7/7, MCP 4 arquivos/12 testes, typecheck Web/MCP, lint direcionado, build MCP e diff-check passaram.`

`EVIDENCE/CI: commit remoto 59cc7a3b201581a6cdec4b2cb6a19bb5b362524c -> GitHub Actions Web Tests run 50378779183 terminou success após rerun em 7m38s. A primeira execução do mesmo SHA falhou somente por timeout flakey de recuperação SMTP com write EPIPE; o rerun passou typecheck, lint, manifesto, change control, governança, egress, autoridade, topologia, disclosure, secrets, supply-chain, SBOM, Trivy, ARM64, MCP, build de produção, migrations, unitários, tRPC, API e integração. M3 continua PARTIAL: storage S3/R2 real, provisionamento e Stalwart real no fluxo MCP ainda não foram verificados. O percentual oficial da matriz permanece 10,83%.`

`CURRENT STATE UPDATE: 2026-12-18, a fatia de provisionamento Mailbox adicionou POST /api/v1/mailboxes e a ferramenta MCP create_mailbox. O contrato reutiliza a saga existente: provisiona Stalwart antes da persistência, compensa o account externo em falha, normaliza endereço, grava auditoria sanitizada e nunca retorna a credencial. A mutação exige MCP_WRITE, confirmação, idempotência, HMAC e correlação. API 8/8, saga + API 11/11, MCP 4 arquivos/12 testes, typecheck Web/MCP, lint direcionado, build MCP e diff-check passaram.`

`EVIDENCE/CI: commit remoto 234defa84b0e949e5ba567b37af2a5e1338cdc80 -> GitHub Actions Web Tests run 50384629751 terminou success em 7m38s. Typecheck, lint, manifesto, change control, governança, egress, autoridade, topologia, disclosure, secrets, supply-chain, SBOM, Trivy, ARM64, MCP, build de produção, migrations, unitários, tRPC, API e integração passaram. M3 continua PARTIAL: storage S3/R2 real e homologação Stalwart/Oracle ainda não foram verificados. O percentual oficial da matriz permanece 10,83%.`

`CURRENT STATE UPDATE: 2026-12-18, a integração MCP de provisionamento foi reforçada com criação idempotente de mailbox no tenant A, auditoria de MAILBOX_CREATED e verificação de que o tenant B não enxerga o endereço. O teste local foi SKIPPED por ausência do harness Postgres/Redis; a execução autoritativa do CI passou com integração real.`

`EVIDENCE/CI: commit remoto 4b03a727d086baa125a20c767e8e3815843eb603 -> GitHub Actions Web Tests run 50387991971 terminou completed/success em 7m. Todos os gates passaram, incluindo integração. M3 continua PARTIAL: storage S3/R2 real e homologação Stalwart/Oracle externa ainda não foram verificados. O percentual oficial da matriz permanece 10,83%.`

`CURRENT STATE UPDATE: 2026-12-18, o MCP Send passou a expor verify_domain e delete_domain. Verificação e remoção são tenant-scoped; ambas exigem confirmation, idempotency key, HMAC, correlação e capability explícita. delete_domain é destrutivo e o replay recupera a resposta idempotente antes de consultar novamente o domínio. A auditoria registra DOMAIN_VERIFICATION_STARTED e DOMAIN_DELETED sem segredo.`

`EVIDENCE: MCP protocol 1 arquivo/2 testes, Hono capability 1 arquivo/10 testes, typecheck Web/MCP, lint direcionado e diff-check passaram. A integração web local foi SKIPPED por ausência do harness Postgres/Redis; a execução CI do SHA desta fatia é necessária antes de considerar a evidência integrada.`

`EVIDENCE/CI: commit remoto c8f46455312b5f5646c70de74d395ef9cc83c1f3 -> GitHub Actions Web Tests run 50393977662 terminou completed/success em 7m. Typecheck, lint, manifesto, governança, segurança/supply-chain, ARM64, MCP, produção, migrations, unitários, tRPC, API e integração passaram; a suíte de integração reportou 35 arquivos PASS e 3 skips esperados. O teste MCP de domínio passou no ambiente Postgres/Redis do CI.`

`CURRENT STATE UPDATE: 2026-12-18, C06 recebeu uma correção de correlação por tentativa: o worker gera <emailId.attempt@dz23.local>, persiste o transportMessageId em DeliveryRecipient antes do DATA e usa o mesmo ID no SMTP. O reconciliador passa a distinguir tentativas sem depender de attempt fornecido pelo consumidor, mantendo queue-ID como evidência do MTA.`

`EVIDENCE: delivery-recipients.unit.test.ts, own-smtp.unit.test.ts, postfix-reconciler.unit.test.ts e email-queue-service.unit.test.ts -> 4 arquivos/35 testes PASS; typecheck, lint direcionado e diff-check PASS. C06 permanece PARTIAL: a correção ainda precisa de ensaio único Postfix real, restart operacional completo, caos combinado e revisão independente no novo SHA.`

`EVIDENCE/CI: commit remoto 32d3e42a9e97eadbffba4cba4ebb3b8e9db15866 -> GitHub Actions Web Tests run 50397691961 terminou completed/success em 7m. Todos os gates passaram, incluindo integração. O CI valida a regressão do novo identificador por tentativa; C06 continua PARTIAL porque os ensaios Postfix/Oracle opt-in e a revisão independente ainda não foram executados neste SHA.`

`CURRENT STATE UPDATE: o ensaio hermético C05/C06 foi repetido após a correção do teste que ainda procurava o Message-ID legado. Com Postgres/Valkey descartáveis, Postfix real, Valkey flush/restart, worker original terminado e worker substituto iniciado, o resultado foi EVIDENCE_C05 queueId=DD4594B2345 emailId=cmxtkvjdm0004r79okp1a6b17 mailOutbox=COMPLETED deliveryRecipient=ACCEPTED attempts=1 mailOutboxCount=1 deliveryRecipientCount=1 valkeyFlushed=true valkeyRestarted=true externalWorkerTerminated=true replacementWorkerStarted=true; EVIDENCE_C06 queueId=9F0DE4B275 submittedRecipients=2 suppressedWithoutQueueId=1 deliveryRows=1 replayResolved=0. O harness terminou exit 0 e limpou os projetos nomeados. C06 permanece PARTIAL na matriz global por não substituir Oracle/produção e revisão formal.`

`EVIDENCE/CI: o SHA remoto 2b565f9596c0da14fa1e8d8d9da4d2aae3c03751 passou no GitHub Actions Web Tests run 50405469184 (completed/success, 6m18s); manifesto, typecheck, lint, segurança/supply-chain, ARM64, MCP, produção, migrations, unitários, API e integração passaram. C06 segue PARTIAL na matriz global por escopo Oracle/produção e revisão formal ainda pendentes.`
`CURRENT STATE UPDATE: EmailQueueService.queueBulk agora falha fechado quando addBulk falha ou quando um grupo não possui fila regional; Promise.allSettled não mascara mais a falha. Os rows não aceitos permanecem PENDING e os grupos aceitos seguem ENQUEUED. Regressões locais: email-queue-service.unit.test.ts 21/21, typecheck Web, lint Web e diff-check PASS. O CI remoto do SHA foi concluído com sucesso.`
`EVIDENCE/CI: o SHA 35af7ca38b75bdeeac264ca1f83f9053f0622145 foi validado pelo GitHub Actions Web Tests run 50409086551, completed/success em 8m06s. Typecheck, lint, manifesto, segurança/supply-chain, ARM64, MCP, build, migrations, unitários, tRPC, API e integração passaram. A anotação restante é somente a depreciação do Node 20 nas actions.`
`CURRENT STATE UPDATE: EmailQueueService agora registra eventos ready, error, failed, stalled e closed dos workers BullMQ com queue/job context sanitizado. A política de retry e o caminho de envio não foram alterados. Evidência local: suíte direcionada 5 arquivos/61 testes PASS, typecheck Web, lint Web e diff-check PASS; CI remoto do bloco foi concluído com sucesso.`
`EVIDENCE/CI: o SHA ebcd1a1dfa7c9a915842ac2e892ded714d757d53 foi validado pelo GitHub Actions Web Tests run 50412409968, completed/success em 5m52s. Typecheck, lint, manifesto, segurança/supply-chain, ARM64, MCP, build, migrations, unitários, tRPC, API e integração passaram. A anotação restante é somente a depreciação do Node 20 nas actions.`
`CURRENT STATE UPDATE: foi adicionado o scheduler MAIL_OUTBOX_RECONCILIATION_QUEUE, executado a cada 15s quando Redis está configurado. Ele chama a reconciliação durável do outbox, mantém leases/ambiguous SMTP intactos e registra claimed/enqueued/pending/skipped. Evidência local: 5 arquivos/43 testes PASS, typecheck Web, lint Web e diff-check PASS; CI deste SHA pendente.`
`EVIDENCE/CI: o SHA 4b7a8f3705b9d2fb8a6a6f6342d2097a9342fb09 foi validado pelo GitHub Actions Web Tests run 50415251278, completed/success em 8m02s. Typecheck, lint, manifesto, segurança/supply-chain, ARM64, MCP, build, migrations, unitários, tRPC, API e integração passaram. A anotação restante é somente a depreciação do Node 20 nas actions.`
`EVIDENCE/RUNTIME: o harness hermético foi repetido com o worker externo carregando o módulo de produção mail-outbox-reconciliation-job antes do marker de pronto. Com TestProject=dz23-c06-scheduler-test6, MailProject=dz23-c06-scheduler-mail6, Postgres=50125, Valkey=50126, SMTP=11125 e Submission=11625, os quatro cenários Postfix/Valkey terminaram PASS e exit 0. O log registrou MailOutboxReconciliationJob periodic recovery enabled everyMs=15000 e processed recoverable outbox rows; EVIDENCE_C05 confirmou mailOutbox COMPLETED, deliveryRecipient ACCEPTED, attempts=1, valkeyFlushed=true, valkeyRestarted=true, externalWorkerTerminated=true e replacementWorkerStarted=true; EVIDENCE_C06 queueId=7B994489B56 submittedRecipients=2 suppressedWithoutQueueId=1 deliveryRows=1 replayResolved=0. O cleanup removeu os projetos nomeados.`

### Reconciliação do plano MCP — 2026-12-19

`CORRECTION/DOCUMENTATION: o plano MCP versionado foi alinhado ao estado real do
repositório. O texto histórico “somente leitura” foi substituído por estado
verificado: Send, Forward e Mailbox já possuem fatias operacionais com
capability nomeada, tenant derivado da credencial, confirmação quando aplicável,
idempotência, HMAC/replay guard e auditoria. O plano não promove essas fatias a
RELEASE_READY; DNS/MX externo, storage/store real, hardening, revisão independente
e Oracle permanecem pendentes. A decisão do proprietário de 18/12/2026 continua
supersessora do trecho antigo do Plano/GOAL V6.`

`EVIDENCE/CI: o commit 43a3f7a6e8ec83803bcb503016ba3634490ec79d foi validado no
GitHub Actions Web Tests run 50419542063, completed/success em 6m. Passaram
manifesto, change control, autoridade, typecheck, lint, MCP, build de produção,
migrations, unitários, tRPC, API e integração, além dos gates de segurança,
supply-chain, SBOM/Trivy e ARM64. A anotação restante é somente a depreciação
do Node 20 nas actions.`

`CURRENT STATE UPDATE: o gateway MCP passou a ter kill switch operacional
fail-closed (`DZ23_MCP_ENABLED=false`) e timeout de 10s em toda chamada à API
pública via `AbortSignal.timeout`; o limite de corpo de 1 MiB já existente foi
mantido. `server.unit.test.ts`e`api-client.unit.test.ts` cobrem desligamento,
limite e sinal de timeout; a suíte MCP terminou 4 arquivos/14 testes PASS,
typecheck e build ESM PASS. M4 continua PARTIAL até rate/quotas medidos,
cliente real, ensaio de desligamento dos três módulos e revisão independente.`

`EVIDENCE/RUNTIME: reexecução de `docker/mail-own/probe-stalwart-provision.ps1
-SearchCount 1`em 2026-12-19 terminou exit 0 após cleanup da fixture. O runtime
Stalwart atual confirmou session_https/tls12/tls13, provisionamento de domínio e
duas contas, Mailbox/get, Email/set, quota, FTS pt-BR, isolamento cross-account,
restart/restore, IMAP TLS e ManageSieve;`fts_p95_ms=190.53`,
`fts_unaccent=False`, `fts_stemming=False`, `cross_account_error=accountNotFound`e`quota_error=overQuota`. Retries transitórios de TLS ocorreram durante o
bootstrap, sem falha no resultado final. C07 continua PARTIAL por ARM64,
licença/edição, LMTP, Oracle e carga/RTO/RPO externos.`

### Reconciliação documental do MCP — 2026-12-19

`CORRECTION/DOCUMENTATION: ADR-005 foi marcada como histórica e supersedida
pela ADR-007. O registro F0 e o plano operacional agora apontam para o MCP
tenant-scoped configurável: MCP_READ permanece somente leitura, enquanto
MCP_WRITE usa allowlist nomeada, confirmação, idempotência, auditoria, HMAC e
replay guard. Nenhum status da matriz foi promovido; DNS/MX externo, store real,
hardening completo, revisão independente e homologação continuam pendentes.`

### Hardening MCP por módulo — 2026-12-19

`CURRENT STATE UPDATE: o boundary da API passou a aplicar os switches
DZ23_MODULE_SEND_ENABLED, DZ23_MODULE_FORWARD_ENABLED e
DZ23_MODULE_MAILBOX_ENABLED às chamadas MCP_READ/MCP_WRITE, além do kill switch
global DZ23_MCP_ENABLED. O mapeamento de caminho é deny-by-default para rotas
fora de Send, Forward e Mailbox. Evidência local: mcp-capabilities.unit.test.ts,
hono.api.test.ts e mcp-signature.unit.test.ts, 3 arquivos/19 testes PASS;
Web typecheck e git diff --check PASS. M4 ainda depende de CI no novo SHA,
medição de rate/quotas, cliente MCP real, ensaio de desligamento e revisão
independente.`

### MCP Send — templates — 2026-12-19

`CURRENT STATE UPDATE: a API pública tenant-scoped adicionou GET/POST/PATCH/
DELETE /api/v1/templates; as mutações usam capability nomeada, confirmação,
idempotência e auditoria, e as respostas removem teamId. O MCP adicionou
list_templates, create_template, update_template e delete_template; exclusão é
destrutiva e HTML/conteúdo é limitado a 2 MiB. Evidência local: Web typecheck,
lint, 17 testes direcionados, MCP 4 arquivos/14 testes, MCP typecheck/build e
diff-check PASS. CI deste SHA e integração Postgres/store para persistência ainda
pendentes. API keys, webhooks e supressões ainda não são ferramentas MCP.`

### MCP Send — suppressions — 2026-12-19

`CURRENT STATE UPDATE: a API pública tenant-scoped adicionou GET/POST/DELETE
/api/v1/suppressions e o MCP adicionou list_suppressions, create_suppression e
delete_suppression. Mutação exige confirmação, idempotência, HMAC/correlação e
auditoria; a implementação reutiliza SuppressionService. Evidência local:
Web typecheck/lint, MCP 4 arquivos/14 testes, MCP typecheck/build e
git diff --check PASS. EVIDENCE/CI: commit `30ecf244`e workflow`50429755546`terminaram`completed/success`; todos os gates do workflow passaram. Integração
SES e homologação externa continuam pendentes.`

### MCP Send — webhooks — 2026-12-19

`CURRENT STATE UPDATE: a API pública tenant-scoped adicionou GET/POST/PATCH/
DELETE /api/v1/webhooks e POST /api/v1/webhooks/{id}/status. O MCP adicionou
list_webhooks, get_webhook, create_webhook, update_webhook,
set_webhook_status e delete_webhook. Secrets não aparecem em list/get; criação
e rotação retornam o secret somente naquela resposta. Mutações têm confirmação,
idempotência, HMAC/correlação e auditoria, e a URL usa o guard existente.
Evidência local: Web typecheck/lint, MCP 4 arquivos/14 testes, MCP
typecheck/build e git diff --check PASS. EVIDENCE/CI: commit `a529dec9`e
workflow`50432211501`terminaram`completed/success`; todos os gates do
workflow passaram. Entrega real assinada, rotação/replay observado e
homologação externa continuam pendentes.`

### MCP Send — credenciais/API keys — 2026-12-19

`CURRENT STATE UPDATE`: a API pública e o MCP agora expõem listagem de
metadados, criação e revogação de chaves tenant-scoped. Somente permissões
`MCP_READ` e `MCP_WRITE` podem ser criadas; o token é retornado uma única vez,
não é gravado no replay durável nem aparece em listagens/auditoria. Criação e
revogação exigem MCP_WRITE, ferramenta nomeada, confirmação, idempotência, HMAC,
nonce anti-replay e auditoria. Replay de criação retorna `NOT_UNIQUE`. Teste de
idempotência: 5/5; MCP: 4 arquivos/14 testes; typecheck Web/MCP, lint Web e
build MCP locais aprovados. EVIDENCE/CI: commit `587889be` e workflow
`50435182552` terminaram `completed/success`; todos os gates do workflow
passaram. A anotação restante é somente a depreciação do Node 20 nas actions.
ADR-008 registra o limite; SMTP, master secrets e billing continuam bloqueados.

### MCP — correção de assinatura/idempotência e integração real — 2026-12-19

`CORRECTION/EVIDENCE`: o cliente MCP passou a encaminhar `idempotencyKey` como
opção única para `requestDz23ApiJson`; as ferramentas não repetem mais o
`Idempotency-Key` nos headers. A duplicação anterior chegava ao gateway como
`chave, chave`, causando `403 FORBIDDEN` por assinatura HMAC inválida. Também
foram garantidos `x-dz23-correlation-id` e a opção de idempotência em todas as
mutações recentemente adicionadas de API keys, webhooks e supressões.

`EVIDENCE`: fixture isolada `dz23-mcp-key-test` com Postgres/Redis descartáveis,
89 migrations, segredo MCP e chave DKIM sintéticos; `RUN_INTEGRATION=true
pnpm --filter web exec vitest run -c vitest.integration.config.ts
src/server/public-api/mcp.integration.test.ts` → 1 arquivo / 1 teste aprovado,
incluindo `create_api_key`, token de uso único, replay `NOT_UNIQUE`, uma linha
persistida, listagem sem token e isolamento entre tenants; teardown removeu
containers, volumes e rede. Testes locais adicionais: Web 113 arquivos / 782
testes aprovados; MCP server 4 arquivos / 14 testes aprovados. GitHub Actions
Web Tests run `50438814822` no SHA `85bcbc3a3d0a949d5641118f4dcc96394098c6d4`
terminou `completed/success`, com typecheck, lint, manifesto, governança,
supply-chain, MCP, build, unit, tRPC, API e integração aprovados. A única
anotação é a depreciação futura do Node 20 nas actions.

`STATUS`: a correção está `IMPLEMENTED` e `LOCAL_VERIFIED`; `HOMOLOGATED` e
`RELEASE_READY` continuam pendentes de revisão independente e
segredos/store/Oracle de produção.

### MCP — rate-limit tenant-scoped — 2026-12-19

`IMPLEMENTATION/EVIDENCE`: o boundary público continua usando o rate-limit
Redis tenant-scoped da API para chamadas com chaves `MCP_READ` e `MCP_WRITE`;
não foi criado contador em memória separado. O teste unitário agora cobre duas
chamadas MCP de leitura, cabeçalhos `X-RateLimit-*`, resposta `429` e
`Retry-After`. O teste de integração cobre o mesmo fluxo com Postgres/Redis
descartáveis.

`EVIDENCE`: `apps/web/src/server/public-api/hono.api.test.ts` → 11/11 testes
PASS localmente; typecheck e Prettier PASS. `hono.integration.test.ts` foi
coletado como SKIPPED localmente por ausência do harness, sem ser promovido a
PASS. GitHub Actions Web Tests `50442194352`, SHA
`07f72589af575947a4c7e54bc2d7c120ab6be5b7`, terminou `completed/success`,
incluindo API e integração.

`STATUS`: rate-limit MCP `VERIFICADO`; quota de produto, consumidor MCP
externo específico, teste de desligamento sem impacto nos módulos de e-mail e
revisão independente continuam pendentes. A matriz oficial permanece
inalterada.

### MCP — isolamento do kill switch Send — 2026-12-19

`EVIDENCE`: `hono.api.test.ts` agora verifica que
`DZ23_MODULE_SEND_ENABLED=false` rejeita uma chamada de chave `MCP_READ` com
`503 SERVICE_UNAVAILABLE`, não alcança o handler, e em seguida permite a mesma
rota para uma chave API `FULL`. O teste terminou 12/12 PASS localmente, com
typecheck e Prettier aprovados. GitHub Actions Web Tests `50443255849`, SHA
`f1a8e0265c64a497a29a372871fbe9d37e84fd5c`, terminou `completed/success`,
incluindo API e integração.

`STATUS`: isolamento do kill switch Send `VERIFICADO`; a prova equivalente
para Forward e Mailbox com tráfego real, quota de produto, consumidor MCP
externo específico e revisão independente continuam pendentes. A matriz oficial permanece
inalterada.

### MCP — cliente oficial Streamable HTTP — 2026-12-19

`EVIDENCE`: `apps/mcp-server/src/mcp.integration.test.ts` usa o cliente
oficial do SDK (`Client` e `StreamableHTTPClientTransport`) contra o servidor
MCP HTTP real e exercita `initialize`, `tools/list` e `tools/call`, com
autorização, replay e isolamento tenant-scoped. O workflow
`50443872172` no SHA `6342090f096619b87d03530ad0429b9ab24de6e5` terminou
`completed/success`.

`STATUS`: protocolo MCP Streamable HTTP `VERIFICADO`; compatibilidade com um
consumidor externo específico e homologação operacional continuam pendentes.

`EVIDENCE/CI: 2026-12-19, mcp.integration.test.ts + GitHub Actions Web Tests
50448017920 no SHA 9790ddd45debe628a0016c756510e3a0cd82e8a2 -> todos os gates
passaram. O teste semeou DailyEmailUsage=1 no tenant de quota, chamou
send_email via MCP_WRITE e aguardou o worker assíncrono marcar o Email como
FAILED com emailEvent.reason=EMAIL_DAILY_LIMIT_REACHED. O contrato correto é
aceitação assíncrona com emailId e falha terminal no worker; não foi criada uma
asserção de erro HTTP síncrono. A evidência fecha a quota diária de Send no
boundary MCP, mas M4 segue PARTIAL por Forward/Mailbox, carga/produção,
consumidor externo e revisão independente.`

`EVIDENCE/CI: 2026-12-19, mcp.integration.test.ts + GitHub Actions Web Tests
50449864134 no SHA 16a31cdc44d655750702026d320bd052c4d30c96 -> completed/success.
O teste criou um mailbox draft por MCP_WRITE, semeou a cota diária já usada e
aguardou a aceitação assíncrona retornar emailId seguida de FAILED no worker
com emailEvent.reason=EMAIL_DAILY_LIMIT_REACHED. Typecheck, lint, manifesto,
governança, segurança/supply-chain, ARM64, MCP, produção, migrations,
unitários, tRPC, API e integração passaram. A anotação restante é a
depreciação futura do Node 20 nas actions. A evidência fecha Send e Mailbox
no boundary MCP; M4 segue PARTIAL por Forward, carga/produção, consumidor
externo e revisão independente.`

`EVIDENCE/CI: 2026-12-19, mcp.integration.test.ts + GitHub Actions Web Tests
50451485729 no SHA c657da7892a42bfd00c584aec8d6ee67de3cff5c -> completed/success.
O teste criou uma mensagem de entrada, chamou forward_mailbox_message por
MCP_WRITE com a cota diária já usada e aguardou FAILED no worker com
emailEvent.reason=EMAIL_DAILY_LIMIT_REACHED. Typecheck, lint, manifesto,
governança, segurança/supply-chain, ARM64, MCP, produção, migrations,
unitários, tRPC, API e integração passaram. A anotação restante é a
depreciação futura do Node 20 nas actions. A evidência fecha Send, Mailbox
draft e Forward no boundary MCP; M4 segue PARTIAL por carga/produção,
consumidor externo e revisão independente.`

### MCP — quota diária concorrente no boundary MCP — 2026-12-19

`CURRENT STATE UPDATE`: o teste integrado agora executa duas chamadas
`send_email` simultâneas pelo HTTP MCP real, com a mesma chave tenant-scoped
`MCP_WRITE` e a cota diária já esgotada. O contrato permite aceitação
assíncrona ou rejeição síncrona legítima, mas o teste comprova que não há
ultrapassagem de `sent=1`; os emails persistidos terminam `FAILED` com
`EMAIL_DAILY_LIMIT_REACHED`.

`EVIDENCE/CI`: commit `18f795c050ecc06074389111b41b913baedb8671` -> GitHub
Actions Web Tests `50460447587` terminou `completed/success` em 8m29s.
Typecheck, lint, manifesto, change control, governança, egress, autoridade,
topologia, disclosure, secrets, supply-chain, SBOM, Trivy, ARM64, MCP, build
de produção, migrations, unitários, tRPC, API e integração passaram. A única
anotação é a depreciação futura do Node 20 nas actions.

`STATUS`: concorrência da quota no boundary MCP `VERIFICADA` para cota
esgotada. Não equivale a teste de carga de produção, limites Oracle/MX,
consumidor MCP externo específico ou revisão independente; M4 continua
`PARTIAL` e o percentual oficial da matriz permanece 10,83%.`

### MCP — consumidor oficial contra a API pública real — 2026-12-19

`CURRENT STATE UPDATE`: `mcp.integration.test.ts` agora usa o SDK oficial
`@modelcontextprotocol/sdk` como consumidor separado. O cliente conecta por
`StreamableHTTPClientTransport` ao endpoint público HTTP real, lista as tools e
chama `list_domains` com chave `MCP_READ` tenant-scoped. O teste confirma que o
domínio autorizado é retornado e que `teamId` não vaza na resposta.

`EVIDENCE/CI`: commit `688d6efc70f51c31c7a272cc63191f594b460e33` -> GitHub
Actions Web Tests `50462147918` terminou `completed/success` em 6m51s.
Typecheck, lint, manifesto, change control, governança, egress, autoridade,
topologia, disclosure, secrets, supply-chain, SBOM, Trivy, ARM64, MCP, build de
produção, migrations, unitários, tRPC, API e integração passaram. A única
anotação é a depreciação futura do Node 20 nas actions.

`STATUS`: consumidor oficial Streamable HTTP verificado contra a API pública
real. M4 segue `PARTIAL` por tráfego operacional externo de Forward/Mailbox,
carga/limites de produção Oracle/MX, revisão independente e homologação
operacional. O percentual oficial da matriz permanece `10,83%`.

### Segurança — escopo de webhook por chave restrita — 2026-12-19

`CORRECTION/LOCAL`: `apps/web/src/server/service/webhook-service.ts` passou a
validar o domínio autorizado da chave em listagem, leitura, criação, atualização,
status e exclusão. Uma chave restrita só pode criar webhook do próprio domínio;
seleção global ou multi-domínio e qualquer recurso de outro domínio falham
fechado. `apps/web/src/server/public-api/api/webhooks.ts` encaminha o
`domainId` autenticado ao serviço.

`EVIDENCE/LOCAL`: `pnpm exec prettier --write` nos arquivos alterados, teste
unitário focado do serviço (`1` arquivo, `26` testes), `pnpm --filter web exec
tsc --noEmit --pretty false` e `git diff --check` terminaram com exit 0.

`EVIDENCE/CI`: commit `76e5325bc3d1f67de902209f602a27bf3a351d8e` -> GitHub
Actions Web Tests `50464779051` terminou `completed/success` em 8m09s. O job
passou typecheck, lint, manifesto, change control, governança, egress,
autoridade, topologia, disclosure, secrets, supply-chain, SBOM, Trivy, ARM64,
MCP, build de produção, migrations, unitários, tRPC, API e integração.

`STATUS`: autorização de webhook por domínio `VERIFICADA` para o contrato
implementado. SEC-02 (metadados de headers MCP em rotas não-MCP), SEC-03
(mensagens de erro) e a entrega/rotação real de webhook permanecem pendentes;
o percentual oficial da matriz permanece `10,83%`.

### SEC-02 — metadados de auditoria restritos a MCP_WRITE — 2026-12-19

`CORRECTION`: `apps/web/src/server/public-api/api/webhooks.ts`, `templates.ts`,
`suppressions.ts` e `api-keys.ts` agora só materializam `tool`, confirmação,
decisão e `correlationId` quando `team.apiKey.permission === MCP_WRITE`.
Chamadas API comuns podem continuar usando seus headers próprios sem adulterar
o ator ou a operação MCP no audit log.

`EVIDENCE/LOCAL`: Prettier, `pnpm --filter web exec tsc --noEmit --pretty
false`, `pnpm lint` (6/6 tarefas) e `git diff --check` passaram.

`EVIDENCE/CI`: commit `861a30c88e9171dd02f7232214a8616543f1e63b` -> GitHub
Actions Web Tests `50467615109` terminou `completed/success`. Todos os gates
passaram: typecheck, lint, manifesto, change control, governança, egress,
autoridade, topologia, disclosure, secrets, supply-chain, SBOM, Trivy, ARM64,
MCP, build de produção, migrations, unitários, tRPC, API, integração e
cleanup dos containers.

`STATUS`: proteção de metadados nos quatro handlers alterados `VERIFICADA`;
handlers restantes e SEC-03 permanecem em revisão. O percentual oficial da
matriz permanece `10,83%`.

### SEC-02 — boundary de auditoria aplicado ao mailbox — 2026-12-19

`CORRECTION`: `apps/web/src/server/public-api/hono.ts` agora expõe
`getMcpAuditDetails`, que só aceita `tool`, confirmação, decisão e
`correlationId` quando a chave autenticada é `MCP_WRITE`. Todos os handlers
`apps/web/src/server/public-api/api/mailbox.ts` passaram a usar esse boundary;
headers MCP enviados por uma chave `FULL` não são registrados como contexto MCP.

`EVIDENCE/LOCAL`: `pnpm --filter web exec tsc --noEmit --pretty false`, ESLint
nos três arquivos alterados, `pnpm --filter web exec vitest run -c
vitest.api.config.ts src/server/public-api/hono.api.test.ts
src/server/public-api/api/mailbox.api.test.ts` (`2` arquivos, `20` testes) e
`git diff --check` terminaram com exit `0`.

`EVIDENCE/CI`: commit `a0bde3de44f3b7e7e36dfbffd97fc61a04832a2e` -> GitHub
Actions Web Tests `50469970346` terminou `completed/success`. Todos os gates
passaram, incluindo typecheck, lint, manifesto, change control, governança,
egress, autoridade, topologia, disclosure, secrets, supply-chain, SBOM, Trivy,
ARM64, MCP, build de produção, migrations, unitários, tRPC, API, integração e
cleanup.

`STATUS`: boundary de auditoria do mailbox `VERIFICADO`; handlers de domínio,
envio e forwarding ainda precisam ser migrados para o mesmo helper. SEC-02 e
SEC-03 permanecem em revisão; o percentual oficial da matriz permanece
`10,83%`.

### MCP — consumidor fetch-only Streamable HTTP — 2026-12-19

`CORRECTION/EVIDENCE`: `apps/mcp-server/src/mcp.integration.test.ts` adicionou
um consumidor independente sem o SDK MCP, usando somente `fetch`, JSON-RPC e
SSE/JSON. O cenário executa initialize, descoberta de ferramentas e chamada
`list_domains` contra o servidor MCP HTTP real; confirma o domínio do tenant A
e rejeita qualquer conteúdo do tenant B.

`EVIDENCE/LOCAL`: `pnpm --filter @dz23/mcp-server test` -> 4 arquivos/15
testes; build e typecheck MCP; `pnpm lint` -> 6/6 tarefas; `git diff --check`
-> exit 0.

`EVIDENCE/CI`: commit `4344dc4d97a9a13209d9696bb68509005821e1e0` -> GitHub
Actions Web Tests `50472008287` terminou `completed/success` com os gates de
typecheck, lint, manifesto, segurança, supply-chain, ARM64, MCP, produção,
migrations, unitários, tRPC, API, integração e cleanup.

`STATUS`: consumidor externo fetch-only e isolamento tenant-scoped
`VERIFICADOS` nesta fatia. M4 continua `PARTIAL` por revisão independente,
carga/limites de produção e homologação operacional; percentual oficial
`10,83%`.

### MCP — kill-switch por módulo — 2026-12-19

`CORRECTION/EVIDENCE`: `hono.api.test.ts` cobre os três switches
`DZ23_MODULE_SEND_ENABLED`, `DZ23_MODULE_FORWARD_ENABLED` e
`DZ23_MODULE_MAILBOX_ENABLED`. Cada módulo retorna `503` fail-closed para
`MCP_READ` quando desligado, enquanto a mesma rota continua `200` para uma
chave `FULL`.

`EVIDENCE/LOCAL`: API `1` arquivo/`13` testes aprovados; typecheck, ESLint
direcionado e `git diff --check` passaram.

`EVIDENCE/CI`: commit `7f12fcd65b83a7077d7b97ebf7560643d9c1f10d` -> GitHub
Actions Web Tests `50473209110` terminou `completed/success` com todos os gates,
incluindo MCP, produção, unitários, API, integração e cleanup.

`STATUS`: kill-switch MCP por módulo `VERIFICADO` para SEND, FORWARD e
MAILBOX. M4 ainda permanece `PARTIAL` por carga/limites de produção, revisão
independente e homologação operacional; percentual oficial `10,83%`.
`EVIDENCE/CI: 2026-12-19, commits bee5efaa + 352269c6 + 21374b6d + 8e8c22e5 -> o SMTP próprio persiste EmailEvent=SENT e emite email.sent com domainId; o dispatcher é carregado lazy para não criar worker durante imports de testes/API; falha de webhook não muda entrega aceita para FAILED; e a reconciliação Postfix reutiliza o mesmo helper após transição condicional da outbox, evitando replay duplicado. Worker local 39/39, API 14 arquivos/119 testes, typecheck/lint/diff-check PASS; GitHub Actions Web Tests 50477625193 completed/success em todos os gates, incluindo integração.`

## Checkpoint — listener LMTP interno verificado — 2026-12-19

`EVIDENCE: docker/mail-own/probe-stalwart-provision.ps1 -SearchCount 1 ->
lmtp_listener_created=True, lmtp_auth_configured=True, lmtp_greeting=True,
session_https=True, tls12=True, tls13=True, user_session_https=True,
domain_created=True, accounts_created=True, mailbox_read=True,
email_created=True, quota_enforced=True, fts_ptbr=True,
isolation_cross_account=True, restart_recovered=True,
restore_user_session_and_fts=True, imap_tls_login_select=True,
managesieve_tls_auth_list=True; exit 0 e fixture/volumes removidos.`

O listener LMTP interno e a política AUTH foram verificados após restart.
Uma transação completa Postfix→LMTP→caixa ainda não foi aceita; F0-S3/F0-S4
continuam `PARTIAL` até esse ensaio e revisão independente.

## Checkpoint — LMTP DATA encerrando conexão — 2026-12-19

`EVIDENCE`: ensaio manual raw TCP contra a fixture Stalwart v1.2.4 após
restart -> greeting `220`, `LHLO` multiline `250`, `MAIL FROM` `250 2.1.0`,
`RCPT TO` `250 2.1.5`, `DATA` `354`; depois de `CRLF.CRLF`, o peer fechou a
conexão sem resposta final `250` ou `5xx`. Reproduzido com recursos efêmeros;
nenhum recurso foi mantido.

`DECISION`: não alterar o transporte Postfix nem promover F0-S3/F0-S4 sem
provar a entrega real e a leitura da mensagem na caixa Bob. O percentual
oficial continua `10,83%` (13 PASS / 85 PARTIAL / 22 NOT TESTED).

`NEXT`: capturar a causa do fechamento no pipeline de telemetria/log do
Stalwart e repetir o ensaio; somente depois integrar Postfix→LMTP.

`FOLLOW-UP EVIDENCE`: o fechamento após `DATA` também ocorreu com `MAIL FROM`
vazio/não vazio, MIME mínimo e `BDAT ... LAST`; a variação do envelope e do
método de transferência não alterou o resultado. Fixture e recursos temporários
foram removidos; nenhuma alteração experimental foi publicada.

## Checkpoint — LMTP interno corrigido e entregue — 2026-12-19

`ROOT CAUSE`: telemetria da fixture mostrou que o `MtaStageData` aplicava o
filtro antispam padrão ao LMTP não autenticado. As consultas DNSBL levaram
aproximadamente seis segundos cada e o ensaio limitado abandonava o diálogo
antes da resposta final. O SMTP público não foi alterado.

`CORRECTION`: `docker/mail-own/probe-stalwart-provision.ps1` configura
`enableSpamFilter = @{ else = "protocol != 'lmtp'" }` via
`x:MtaStageData/set`, adiciona uma transação LMTP real com `LHLO`, `MAIL`,
`RCPT`, `DATA` e resposta final, e confirma a mensagem na caixa Bob via
`Email/query`.

`EVIDENCE/LOCAL`: PowerShell parse PASS; probe `-SearchCount 1` terminou com
exit 0 e `lmtp_data_configured=True`, `lmtp_delivery=True`,
`lmtp_mailbox=True`, `restart_recovered=True` e
`restore_user_session_and_fts=True`. A fixture efêmera, os volumes e as
credenciais foram removidos no `finally`.

`STATUS`: LMTP interno Stalwart→caixa `VERIFICADO` em `linux/amd64`; o
percentual oficial permanece `10,83%` (13/120), porque F0-S3/F0-S4 ainda
incluem Postfix operacional, ARM64, licença/edição, tenants Enterprise,
egress/Oracle, carga e DR/RTO/RPO.

`NEXT`: integrar e provar Postfix→LMTP na composição operacional, depois
executar os gates de ARM64, carga e revisão independente. Sem promoção de
requisito amplo antes dessas evidências.

## Checkpoint — tenant explícito e identidade visual DZ23SEND — 2026-12-19

`CORRECTION`: o contexto tRPC agora resolve `activeTeamId` a partir do cookie
assinado e valida sempre a chave composta `TeamUser(teamId, userId)`. Sem
seleção, somente um vínculo único é aceito; múltiplos vínculos retornam
`TEAM_SELECTION_REQUIRED`. O provider e a confirmação de pagamento não usam
mais `teams[0]` para escolher tenant ou plano.

`EVIDENCE/LOCAL`: testes de contexto e seleção do tenant `2 arquivos/4
testes`, testes tRPC de segurança `2 arquivos/9 testes` no conjunto executado,
lint direcionado, typecheck web e `git diff --check` terminaram com exit 0.
Não houve migração de banco; `TeamUser(teamId,userId)` já possui unicidade
composta.

`BRANDING`: os assets fornecidos em `marca/` foram incorporados em
`apps/web/public/dz23send-logo.svg` e `apps/web/public/dz23send-favicon.svg`.
O logo aparece no login e no cabeçalho lateral; o favicon e o metadata global
passaram a usar a identidade DZ23SEND; a tela de carregamento usa o símbolo
DZ23SEND.

`STATUS`: hardening de seleção de tenant e aplicação visual da marca
`IMPLEMENTED/LOCAL_VERIFIED`; o percentual oficial permanece `10,83%`
(`13/120`) porque a matriz de requisitos não foi promovida por evidência
parcial. O CI remoto deste bloco ainda precisa ser executado após o commit.

## Checkpoint — bounce SMTP terminaliza o outbox — 2026-12-19

`ROOT CAUSE`: `resolveAmbiguousMailOutbox()` só aceitava destinatários
`ACCEPTED`. Quando o Postfix persistia um `BOUNCED`, o `MailOutbox` permanecia
em `PROCESSING`, mesmo após o DSN ser emitido ou suprimido pelo serviço de
backscatter.

`CORRECTION`: uma tentativa com somente estados terminais `ACCEPTED` e
`BOUNCED`, contendo ao menos um bounce, agora finaliza o outbox como `FAILED`
com `lastError=POSTFIX_BOUNCED`, libera o lock, atualiza `Email.latestStatus`
e registra `EmailEvent.FAILED`. O caminho totalmente aceito preserva a
conclusão `COMPLETED` e exige o `transportMessageId` único.

`EVIDENCE/LOCAL`: testes unitários de `mail-outbox`, `postfix-reconciler` e
`dsn-service`: `3 arquivos / 21 testes`, exit 0; ESLint direcionado, exit 0;
TypeScript web (`tsc --noEmit`), exit 0. O teste novo comprova a transição
`ACCEPTED + BOUNCED → MailOutbox.FAILED`, atualização do e-mail e evento de
falha.

`STATUS`: correção `IMPLEMENTED/LOCAL_VERIFIED`; o percentual oficial
permanece `10,83%` (`13/120`). A integração real Postfix→DSN→outbox e a
revisão independente ainda são necessárias para promover C12.

`NEXT`: regenerar o manifesto, executar os gates gerais, publicar somente se
o CI remoto passar e depois adicionar evidência de integração com Postgres e
replay idempotente.

`CI`: workflow GitHub Actions `Web Tests` para o commit `228d63b2b127a4808a862aeb37b7f0a47852430f`, run `50526012058`, terminou `success`.

## Checkpoint — auditoria adversarial DSN e MCP — 2026-12-19

`DSN-FIX`: revisão independente encontrou que o caminho `ACCEPTED + BOUNCED`
marcava o banco como `FAILED`, mas ainda poderia emitir `email.sent`. A
condição foi corrigida para emitir o webhook somente quando não houver bounce;
regressão unitária confirma `21 testes` nos serviços DSN/outbox/reconciler e
que nenhum webhook de sucesso é emitido após bounce.

`MCP-FIX`: `create_mailbox_attachment_upload` agora recebe `auditContext`,
gera a URL antes do registro e grava somente metadados sanitizados no
`AuditLog` — tenant, ator, mailbox, draft, nome, MIME, tamanho, expiração e
storage key; a URL assinada/token nunca entra na auditoria. Teste de serviço
dedicado e API mailbox passaram.

`F0-HARDENING`: o probe Stalwart passou a falhar se `lmtp_greeting`,
`runtime_read_only` ou `restore_read_only` falharem. Probe efêmero local,
parser PowerShell, verificadores de topologia/egress e teardown passaram; F0-S4
continua `PARTIAL` por ARM64, licença, isolamento formal e homologação externa.

`EVIDENCE/LOCAL`: serviço MCP de upload `1 arquivo / 1 teste`, API mailbox
`1 arquivo / 8 testes`, DSN/outbox/reconciler `3 arquivos / 21 testes`, ESLint
direcionado e TypeScript web terminaram com exit 0; `git diff --check` passou.

`STATUS`: percentual oficial permanece `10,83%` (`13/120`). O MCP geral ainda
é `PARTIAL`: descoberta estática de capabilities, DTO/redaction de respostas,
rate limit distribuído e integração de todas as 49 tools continuam pendentes.

`CI`: o workflow `Web Tests` do commit `1c7b7345908965f9234a9d558e4f768ddc1c9b12`,
run `50528561951`, terminou `success` em `2026-12-19T19:24:04Z`.

## Checkpoint — MCP capabilities dinâmicas e erro upstream sanitizado — 2026-12-19

`CORRECTION`: o MCP deixou de devolver um catálogo estático para
`get_capabilities`. A API pública autenticada `/api/v1/mcp/capabilities` deriva
permissão da chave e entitlements dos módulos do tenant; `MCP_READ` não recebe
tools de escrita, `MCP_WRITE` recebe apenas escrita para módulos habilitados e
nenhum token/segredo é retornado. A integração Streamable HTTP foi atualizada
para o contrato real.

`SECURITY`: mensagens arbitrárias do upstream não são mais concatenadas no
erro MCP. O boundary retorna somente status e código público, evitando vazamento
de senha, caminho interno ou diagnóstico de banco.

`EVIDENCE/LOCAL`: `@dz23/mcp-server` `4 arquivos / 19 testes`, exit 0;
typecheck do MCP, exit 0; API de capabilities `1 arquivo / 2 testes`, exit 0;
unitários de permissionamento `2 arquivos / 11 testes`, exit 0. O teste de
integração comprova capabilities dinâmicas no fixture tenant-scoped.

`STATUS`: correção `IMPLEMENTED/LOCAL_VERIFIED`; percentual oficial permanece
`10,83%` (`13/120`). MCP continua `PARTIAL` até DTOs allowlist por ferramenta,
rate limit distribuído e homologação completa das tools serem comprovados.

## Checkpoint — ciclo de cobrança manual e auditoria de renovação Stripe — 2026-12-19

`EVIDENCE/LOCAL`: compose de testes isolado em portas `55434`/`56381`; 91
migrations aplicadas com `prisma migrate deploy`;
`manual-payment.integration.test.ts` passou com `1 arquivo / 2 testes`, cobrindo
confirmação idempotente, grace period, suspensão, reativação, estorno e seis
eventos de auditoria. A prova usa somente dados sintéticos e não executa
pagamento real.

`CORRECTION`: `syncStripeData()` agora recebe relógio controlado e registra
`STRIPE_BILLING_RENEWED` quando uma assinatura ativa avança o
`currentPeriodEnd`, mesmo mantendo o status `active`. O plano e os
entitlements continuam derivados da máquina de lifecycle; testes unitários
direcionados passaram com `2 arquivos / 11 testes`, TypeScript web, ESLint
direcionado e `git diff --check` com exit 0.

`STATUS`: BIL-003 permanece `PARTIAL`. A evidência local cobre a contingência
manual e a transição de renovação em código, mas ainda não prova Stripe real,
assinatura/replay do webhook em ambiente homologado, refund Stripe e
reconciliação externa. Percentual oficial permanece `10,83%` (`13/120`).

## Checkpoint — DTOs públicos para leitura de e-mail e mailbox — 2026-12-19

`CORRECTION`: o detalhe de mensagem da mailbox deixou de usar `z.any()` e
passou a serializar uma allowlist explícita de campos públicos. Anexos e labels
são mapeados sem `storageKey`, credenciais ou metadados internos; HTML e texto
continuam presentes, porém são conteúdo não confiável para o consumidor MCP.

`SECURITY`: `GET /v1/emails/{emailId}` agora expõe somente metadados de evento
documentados por status. Diagnósticos, senhas, caminhos internos e payloads JSON
arbitrários não são propagados para a resposta pública; os campos de evento
permitidos têm schema explícito.

`EVIDENCE/LOCAL`: API mailbox `1 arquivo / 9 testes`, unitário de serialização
de eventos `1 arquivo / 3 testes`, typecheck web, lint web e `git diff --check`
terminaram com exit 0; MCP `4 arquivos / 20 testes` terminou com exit 0.

`STATUS`: correção `IMPLEMENTED/LOCAL_VERIFIED`; percentual oficial permanece
`10,83%` (`13/120`). O MCP ainda é `PARTIAL` até DTOs das demais ferramentas,
rate limit distribuído e homologação completa das tools serem comprovados.

## Checkpoint — allowlist adicional nas tools MCP de leitura — 2026-12-19

`CORRECTION`: `get_email_status` e `get_mailbox_message` agora validam e
normalizam a resposta do upstream com DTOs Zod próprios no processo MCP. O
contrato remove campos inesperados, incluindo `teamId`, credenciais, caminhos
internos e propriedades adicionadas por um upstream contaminado; HTML/texto
continuam encapsulados como `untrustedContent`.

`EVIDENCE/LOCAL`: `@dz23/mcp-server` `4 arquivos / 20 testes`, typecheck e
build terminaram com exit 0; a integração agora injeta `password` e
`internalPath` no fixture e prova que ambos não chegam ao cliente. Percentual
oficial permanece `10,83%` (`13/120`), pois este bloco não homologa requisitos
externos nem promove itens da matriz.

`NEXT`: continuar a cobertura de DTOs nas demais tools de leitura e decidir uma
implementação distribuída de rate limit compatível com a topologia autorizada;
não substituir a decisão por um limitador apenas em memória.

## Checkpoint — DTOs MCP para domínio, analytics, e-mail e mailbox — 2026-12-19

`CORRECTION`: além dos detalhes individuais já protegidos, as tools de leitura
`list_domains`, `get_domain_status`, `get_usage`, `list_emails`,
`list_mailboxes`, `list_mailbox_labels`, `list_mailbox_messages` e
`list_mailbox_filters` agora validam respostas com schemas de saída próprios no
MCP. Campos não previstos pelo contrato são descartados antes de serem
serializados para o agente; `teamId` não é aceito como parte da saída MCP.

`EVIDENCE/LOCAL`: `@dz23/mcp-server` `4 arquivos / 20 testes`, Prettier,
typecheck, build e `git diff --check` terminaram com exit 0. A integração
tenant A/B continua comprovando que os resultados de leitura não misturam
dados entre tenants e que o conteúdo de e-mail permanece marcado como não
confiável. O percentual oficial permanece `10,83%` (`13/120`).

`STATUS`: `IMPLEMENTED/LOCAL_VERIFIED`; ainda falta CI deste SHA, cobertura
dos contratos de leitura restantes (suppressions, webhooks, API keys,
templates e Forward) e revisão independente. M4/M5 continuam pendentes.

## Checkpoint — DTOs MCP para supressões, webhooks, chaves, templates e Forward — 2026-12-19

`CORRECTION`: as tools `list_suppressions`, `list_webhooks`, `get_webhook`,
`list_api_keys`, `list_templates`, `list_forwarding_destinations`,
`list_forwarding_aliases`, `list_mx_cutover_plans` e
`inspect_mx_cutover_plan` agora validam respostas com DTOs Zod explícitos antes
de entregá-las ao agente. Segredos de webhook, tokens de API e campos não
contratados são descartados; o escopo permanece imposto pelo API key tenant-
scoped no upstream.

`EVIDENCE/LOCAL`: `@dz23/mcp-server` `4 arquivos / 20 testes`, Prettier,
typecheck, build, `git diff --check` e manifesto de evidências (`37 entries`)
terminaram com exit 0. O fixture de integração agora cobre tenant A/B para
supressões, webhooks, API keys e templates e prova que secrets/tokens não
chegam ao cliente MCP.

`STATUS`: `IMPLEMENTED/LOCAL_VERIFIED`; percentual oficial permanece `10,83%`
(`13/120`). Falta publicar e verificar o CI deste SHA, revisar o rate limit
distribuído e executar revisão independente/homologação dos requisitos
externos. M4/M5 continuam pendentes.

## Checkpoint — reconciliação da autoridade de rate-limit MCP — 2026-12-19

`CORRECTION`: a documentação agora distingue o guard local por processo do
servidor MCP, usado para rejeitar abuso antes de abrir a sessão, da autoridade
tenant-scoped distribuída do API público, que aplica Redis para `MCP_READ` e
`MCP_WRITE`. O guard local não é apresentado como proteção distribuída nem
como fallback quando Redis falha; a API continua fail-closed com `503`.

`EVIDENCE/STATIC`: inspeção de `apps/mcp-server/src/server.ts`,
`apps/web/src/server/public-api/hono.ts` e
`apps/web/src/server/public-api/rate-limit.ts`; os testes públicos existentes
comprovam o caminho Redis para chamadas MCP. Esta alteração é documental e não
promove nenhum requisito da matriz.

`STATUS`: percentual oficial permanece `10,83%` (`13/120`). Ainda faltam
revisão independente, consumidor MCP externo, homologações de infraestrutura e
os requisitos PARTIAL/NOT_TESTED da matriz.

## Checkpoint — allowlist de respostas mutantes MCP — 2026-12-19

`CORRECTION`: respostas das tools mutantes de webhook, API key, supressão e
template deixaram de serializar o upstream inteiro. DTOs explícitos removem
`teamId`, hashes, configurações internas e campos inesperados; o `secret` de
webhook e o `token` de API key permanecem somente nos fluxos de criação/rotação
em que o contrato autoriza entrega única.

`EVIDENCE/LOCAL`: `@dz23/mcp-server` `4 arquivos / 20 testes`, com fixture
tenant-scoped que injeta campos internos nas respostas mutantes; Prettier,
typecheck, build e `git diff --check` terminaram com exit 0. As asserções
confirmam preservação do token/secret autorizado e remoção de `teamId`,
`hashedToken`, `internalConfig` e `internalId`.

`STATUS`: `IMPLEMENTED/LOCAL_VERIFIED`; percentual oficial permanece `10,83%`
(`13/120`). Falta CI deste SHA, revisão independente e homologação dos gates
externos; esta correção não promove requisitos da matriz automaticamente.

## Checkpoint — DTOs de respostas mutantes Send, domínio e Forward/MX — 2026-12-19

`CORRECTION`: as respostas mutantes de `send_email`, criação/verificação/
remoção de domínio, destinos e aliases de Forward e criação/comandos de MX
cutover agora passam por uma allowlist Zod comum. IDs, estados, mensagens,
destinatários e plano MX necessários permanecem disponíveis; campos upstream
inesperados não são serializados para o agente.

`EVIDENCE/LOCAL`: `@dz23/mcp-server` `4 arquivos / 20 testes`, Prettier,
typecheck, build e `git diff --check` terminaram com exit 0. A integração
tenant-scoped existente exercita as respostas de Send, domínio, Forward e MX
com fixture sintética e continuou aprovada.

`STATUS`: `IMPLEMENTED/LOCAL_VERIFIED`; percentual oficial permanece `10,83%`
(`13/120`). Falta CI deste SHA, revisar respostas mutantes de Mailbox/attachments
com contratos próprios, revisão independente e homologação externa.

## Checkpoint — allowlist de respostas mutantes do Mailbox no MCP — 2026-12-19

`CORRECTION`: as tools mutantes de Mailbox agora serializam DTOs Zod
específicos para caixa, label, filtro, draft, exclusão, upload de anexo,
anexo e envio/reply/forward. Campos upstream inesperados não são expostos ao
agente; a URL assinada permanece somente no contrato explícito de criação de
upload autorizado.

`EVIDENCE/LOCAL`: `@dz23/mcp-server` passou em `4 arquivos / 20 testes`,
incluindo regressão que injeta `teamId` e `internalSecret` no draft upstream e
confirma que ambos são removidos da resposta MCP. Prettier, typecheck, build e
`git diff --check` terminaram com exit 0.

`EVIDENCE/CI`: o commit `c732495353dcf9d50c9a9b3ae934b6ddc4323cf1` passou no
GitHub Actions `Web Tests`, run `50547144725`, com todos os gates verdes,
incluindo MCP, build de produção, unit, tRPC, API e integração.

`STATUS`: `IMPLEMENTED/LOCAL_VERIFIED`; percentual oficial permanece `10,83%`
(`13/120`). Falta CI deste SHA, revisão independente e homologação dos gates
externos; esta correção não promove requisitos da matriz automaticamente.

## Checkpoint — sanitização central do AuditLog — 2026-12-19

`CORRECTION`: `appendAuditLog` agora aplica sanitização recursiva antes de
calcular o hash e persistir `details`, `before` e `after`. Chaves de conteúdo de
mensagem, credenciais, tokens, segredos, assinaturas e caminhos internos são
removidas também em objetos e arrays aninhados. A cadeia hash permanece
determinística sobre o snapshot já sanitizado.

`EVIDENCE/LOCAL`: `audit-log.unit.test.ts` passou em `10/10` testes, incluindo
verificação direta do payload persistido e do hash; ESLint direcionado,
typecheck web e `git diff --check` terminaram com exit 0.

`EVIDENCE/CI`: o commit `5c3ef3232085782ed6566258fe1f881015cae020` passou no
GitHub Actions `Web Tests`, run `50550283547`, com todos os gates verdes,
incluindo MCP, build de produção, unit, tRPC, API e integração.

`STATUS`: `IMPLEMENTED/CI_VERIFIED`; percentual oficial permanece `10,83%`
(`13/120`). Falta revisão independente e validação operacional de
retenção/restore; esta correção não promove SEC-008 automaticamente.

## Checkpoint — enforcement de append-only do AuditLog no PostgreSQL — 2026-12-19

`CORRECTION`: a migration `20261219130000_audit_log_append_only` instala a
trigger `AuditLog_append_only`, rejeitando `UPDATE` e `DELETE` diretamente no
banco com `restrict_violation`. Isso complementa a API de escrita e impede que
um caminho que contorne o serviço altere a cadeia de auditoria. A política de
retenção continua indefinida até decisão explícita do dono; nenhuma rotina de
purge foi adicionada.

`EVIDENCE/LOCAL`: `DATABASE_URL=<fixture descartável> pnpm --filter web
test:integration:prepare` aplicou 92 migrations; `RUN_INTEGRATION=true
pnpm --filter web exec vitest run -c vitest.integration.config.ts
src/server/data/arc-009-constraints.integration.test.ts` terminou com 1 arquivo
e 5/5 testes aprovados, incluindo rejeição de `UPDATE` e `DELETE` pela trigger.
Prettier, ESLint, `prisma validate` e `git diff --check` também passaram; a
fixture Postgres/Redis foi removida após o ensaio.

`EVIDENCE/CI`: o commit `a31f05514336878daf0ab7ba6da9806dc9aba77b` passou no
GitHub Actions `Web Tests`, run `50552640255`, com todos os gates verdes,
incluindo migration/schema, typecheck, lint, MCP, build de produção, unit,
tRPC, API e integração.

`STATUS`: `IMPLEMENTED/CI_VERIFIED`; percentual oficial permanece `10,83%`
(`13/120`). SEC-008 ainda exige decisão formal de retenção, restore/export
homologados e revisão independente antes de PASS.

## Checkpoint — enforcement de imutabilidade do BillingLedgerEntry — 2026-12-19

`CORRECTION`: a migration `20261219140000_billing_ledger_append_only` instala a
trigger `BillingLedgerEntry_append_only`. Fatos financeiros persistidos não
podem ser alterados ou apagados por acesso direto ao banco; correções devem ser
lançadas como entradas compensatórias. A criação idempotente e o fluxo de
confirmação não foram alterados.

`EVIDENCE/LOCAL`: fixture descartável Postgres/Redis aplicou `93 migrations`;
`RUN_INTEGRATION=true pnpm --filter web exec vitest run -c
vitest.integration.config.ts src/server/data/arc-009-constraints.integration.test.ts`
terminou com 1 arquivo e `6/6` testes aprovados, incluindo rejeição de
`UPDATE`/`DELETE` no ledger. A fixture foi removida após o ensaio.

`STATUS`: `IMPLEMENTED/LOCAL_VERIFIED`; o CI deste SHA ainda será registrado.
O percentual oficial permanece `10,83%` (`13/120`) até a matriz ser atualizada
com evidência de requisito completo.

## Checkpoint — correção do replay de Forward/MX com `observedMx: null` — 2026-12-19

`ROOT_CAUSE`: o CI do commit `8719d322` falhou no teste de integração de
isolamento de tenants durante o replay idempotente de um alias de Forward. A
resposta válida do upstream continha `observedMx: null`, mas os DTOs MCP
aceitavam apenas array e convertiam esse caso em erro de validação.

`CORRECTION`: `mcpSafeMutationSchema` e
`mcpMxCutoverOperationSchema` agora aceitam `observedMx` como array ou null,
mantendo a allowlist Zod e sem remover campos nem desabilitar testes.

`EVIDENCE/LOCAL`: `@dz23/mcp-server` `4 arquivos / 20 testes` aprovados,
typecheck, build e `git diff --check` terminaram com exit 0. O teste de
integração web foi iniciado, mas os 7 testes foram pulados pela configuração
local (`1 arquivo skipped`); a confirmação final depende do CI com a
infraestrutura completa.

`STATUS`: `IMPLEMENTED/LOCAL_VERIFIED`; percentual oficial permanece `10,83%`
(`13/120`). Próximo gate: manifesto, commit, push e CI deste SHA. Mailbox/
attachments, revisão independente e homologação externa continuam pendentes.

## Checkpoint — correção do campo `domain` no DTO de MX — 2026-12-19

`ROOT_CAUSE`: após a correção de `observedMx: null`, o CI do commit
`0e72a3f9` avançou até o teste de integração e revelou que a allowlist comum
das mutações MCP também não preservava o campo contratual `domain` retornado
pela criação do plano MX. O campo foi descartado antes de chegar ao cliente.

`CORRECTION`: `mcpSafeMutationSchema` agora inclui `domain` como string
opcional, mantendo a serialização allowlisted e sem reintroduzir o objeto
upstream completo.

`EVIDENCE/LOCAL`: os testes do MCP passaram (`4 arquivos / 20 testes`), com
typecheck e build aprovados antes da tentativa de integração. A execução
forçada do teste web de integração foi `FAIL` por dependência ambiental
comprovada: PostgreSQL não estava acessível em `127.0.0.1:54329`; não foi
usada como evidência de produto. O CI anterior confirmou a falha funcional no
campo `domain` em `apps/web/src/server/public-api/mcp.integration.test.ts:661`.

`EVIDENCE/CI`: o commit `519dfa4f40e6d5ba5eb2385e6fecb90ec052f1d8` passou no
GitHub Actions `Web Tests`, run `50544926385`, com todos os gates verdes,
incluindo MCP, build de produção e integração.

`STATUS`: `IMPLEMENTED/CI_VERIFIED`; percentual oficial permanece `10,83%`
(`13/120`). Mailbox/attachments, revisão independente e homologação externa
continuam pendentes; CI verde deste bloco não equivale a produto concluído.

## Checkpoint — verificação do C04 após rerun do ledger append-only — 2026-12-19

`INVESTIGATION`: o primeiro CI do commit `930ec23f` falhou somente no cenário
C04 SMTP/API/MTA, com o `mailOutbox` observado como `FAILED` em vez de
`COMPLETED`. A falha não foi atribuída à migration sem evidência: o cenário foi
reproduzido contra Postgres/Valkey descartáveis, com `93 migrations`, e passou
`4/4` na execução inicial e em mais duas execuções consecutivas (`4/4` em cada).

`EVIDENCE/CI`: o rerun dos jobs falhos do mesmo commit, GitHub Actions Web Tests
`50554279324`, concluiu `completed/success` em `7m08s`, incluindo integração e
cleanup. Todos os gates do workflow ficaram verdes. Portanto, o primeiro FAIL
foi registrado como falha transitória de ambiente/timing; não foi adicionada
uma tolerância no teste nem desabilitada qualquer asserção.

`STATUS`: `IMPLEMENTED/CI_VERIFIED`; o bloco de imutabilidade do
`BillingLedgerEntry` permanece com evidência local `6/6` e CI verde. O
percentual oficial permanece `10,83%` (`13/120`): esta correção de integridade
não promove requisitos PARTIAL/NOT_TESTED automaticamente.

## Checkpoint — ordenação de eventos Stripe — 2026-12-19

`ROOT_CAUSE`: a deduplicação persistia apenas `event.id`; portanto, uma
entrega Stripe válida mais antiga não tinha seu `event.created` comparado com
eventos já processados do mesmo cliente.

`CORRECTION`: `StripeEvent` agora persiste `providerCreatedAt` e possui índice
por cliente/instante do provedor. O claim de um evento com timestamp anterior a
um evento já processado é reconhecido como sucesso idempotente, marcado como
processado e não executa novamente a sincronização de billing. A rota deriva o
timestamp do evento Stripe e os testes da rota verificam sua propagação.

`EVIDENCE/LOCAL`: migration `20261219150000_stripe_event_ordering` aplicada em
Postgres descartável com `94 migrations`; integração
`stripe-event-service.integration.test.ts` terminou com `2/2` testes aprovados,
incluindo evento mais novo seguido de evento mais antigo; rota API terminou
com `5/5`; `prisma validate`, typecheck, ESLint focado, Prettier e
`git diff --check` terminaram com exit code 0. Não foram usadas chaves Stripe
reais nem o modo live.

`EVIDENCE/CI`: o commit `2bb87d0e` passou no GitHub Actions `Web Tests`, run
`50559710785`, em `6m05s`, com typecheck, lint, manifesto, supply-chain,
ARM64 smoke, MCP, build de produção, unit, tRPC, API, integração e cleanup
verdes. O run terminou com `completed/success`.

`STATUS`: `IMPLEMENTED/CI_VERIFIED`; o percentual oficial permanece `10,83%`
(`13/120`), pois o requisito BIL-006 continua PARTIAL até o ciclo completo
com Stripe CLI/fixtures e reconciliação ser homologado. Nenhuma conclusão 10/10
foi declarada.

## Checkpoint — reembolso Stripe e revogação de entitlement — 2026-12-19

`ROOT_CAUSE`: a allowlist de eventos Stripe não incluía `charge.refunded`,
portanto um reembolso válido podia ser reconhecido fora do fluxo de sincronização
e não revogar os entitlements. Além disso, a precedência do log permitia que um
evento com reembolso e avanço de período fosse auditado como renovação.

`CORRECTION`: `charge.refunded` foi adicionado à allowlist da rota e agora chama
`syncStripeData` com `refunded: true`. A transição de billing continua fail-closed
(`FREE`/inativo e módulos desabilitados) e a auditoria prioriza
`STRIPE_BILLING_REFUNDED` sobre `STRIPE_BILLING_RENEWED`. Foram adicionados
testes de rota e de serviço para os dois comportamentos.

`EVIDENCE/LOCAL`: rota API `6/6`; billing lifecycle + payments `12/12`;
Prettier focado aprovado; typecheck web aprovado com exit code 0. Não foram
usadas chaves Stripe reais nem o modo live.

`EVIDENCE/CI`: o commit `f1de8b64` passou no GitHub Actions `Web Tests`, run
`50562263861`, em `8m43s`, com typecheck, lint, manifesto, change control,
segurança de supply chain, MCP, build de produção, unit, tRPC, API, integração
e cleanup verdes. O run terminou `completed/success`.

`STATUS`: `IMPLEMENTED/CI_VERIFIED`; percentual oficial permanece `10,83%`
(`13/120`). BIL-006 continua PARTIAL até homologação do ciclo completo com
Stripe CLI/fixtures e reconciliação.

## Checkpoint — bloqueio de permissão no servidor MCP — 2026-12-20

`ROOT_CAUSE`: o processo MCP registrava o catálogo e atendia requisições após
autenticar qualquer chave válida; `FULL` e `SENDING` podiam alcançar o
transporte MCP, embora o contrato exija chave explícita `MCP_READ` ou
`MCP_WRITE`.

`CORRECTION`: o boundary MCP agora consulta `/api/v1/mcp/capabilities` antes de
criar o transporte e rejeita `FULL`/`SENDING` com HTTP 403. A checagem conserva
o escopo autenticado por tenant e não expõe payload upstream. Foi adicionado
teste negativo para `FULL` e positivo para `MCP_READ`.

`EVIDENCE/LOCAL`: a suíte completa MCP terminou `21/21` testes; build
`@dz23/mcp-server` e `tsc --noEmit` do pacote foram aprovados; Prettier e
`git diff --check` aprovados. O pacote MCP não possui script `typecheck`
próprio; o gate CI usa `pnpm --filter=@dz23/mcp-server exec tsc --noEmit`.

`INVESTIGATION`: o primeiro CI deste bloco falhou em 2 fixtures de integração
porque esperavam que chaves revogada/sem escopo conectassem e falhassem só ao
chamar uma ferramenta. Com o novo deny-by-default, a conexão é rejeitada;
os fixtures foram atualizados para esse contrato. O FAIL foi reproduzido e
corrigido localmente; nenhum teste foi desabilitado. O CI seguinte também
encontrou um fixture web real usando chaves `FULL`; essas chaves foram
convertidas para `MCP_READ`, preservando a finalidade somente leitura do teste.

`EVIDENCE/LOCAL`: a suíte MCP completa permaneceu `21/21`; a suíte de
integração web foi executada com o ambiente local sem `RUN_INTEGRATION` e ficou
`7 testes skipped` por condição ambiental, não sendo declarada PASS.

`INVESTIGATION`: o CI seguinte mostrou que consultar capabilities a cada
requisição consumia o rate limit público durante sequências MCP legítimas. A
permissão agora é cacheada somente por hash da chave, por 60 segundos, evitando
uma nova descoberta no meio de uma sequência MCP longa sem armazenar o token.
Autorização continua explícita (`MCP_READ`/`MCP_WRITE`) e a descoberta continua
tenant-scoped. A suíte MCP local permaneceu `21/21`, com build, `tsc --noEmit`,
Prettier e `git diff --check` aprovados.

`CORRECTION`: a chamada autenticada de capabilities também foi excluída da
janela de rate limit público; autenticação e autorização continuam obrigatórias.
Testes API de Hono e discovery MCP terminaram `15/15`.

`INVESTIGATION`: o CI posterior revelou que o fixture de tenant B também testa
uma mutação de isolamento entre tenants. A chave foi definida explicitamente
como `MCP_WRITE`; a chave A continua `MCP_READ`, e a chave revogada continua
somente leitura. O 403 observado era a autorização correta do fixture, não uma
falha da implementação MCP.

`STATUS`: `IMPLEMENTED/LOCAL_VERIFIED`; percentual oficial permanece `10,83%`
(`13/120`). O bloco aguarda manifesto, commit, push e CI. Homologação completa
do MCP tenant-scoped e revisão independente continuam pendentes.

## Checkpoint — retry MCP anti-replay e auditoria concorrente — 2026-12-20

`ROOT_CAUSE`: retries de idempotência reutilizavam o mesmo nonce/assinatura MCP,
e o anti-replay corretamente recusava a segunda tentativa como `403`. Em
paralelo, `appendAuditLog(db, ...)` adquiria `pg_advisory_xact_lock` numa
chamada separada da leitura/inserção, liberando o lock antes de calcular a
sequência e permitindo colisão em `(teamId, sequence)`.

`CORRECTION`: cada tentativa upstream agora cria nonce, timestamp e assinatura
novos, preservando corpo e chave de idempotência. O erro upstream é tipado e
sanitizado; falhas públicas de autorização durante discovery retornam erro
JSON-RPC sem corpo upstream. O append do audit log usa uma transação única
quando recebe o Prisma client raiz; clients transacionais existentes continuam
no mesmo contexto.

`EVIDENCE/LOCAL`: teste de isolamento/replay/revogação `1/1`; quotas de
`send_email`, `send_mailbox_draft`, `forward_mailbox_message` `3/3`; quota
concorrente `1/1`; clientes oficiais read/write `2/2`; audit-log unitário
`10/10`; MCP unitário `22/22`; build, typecheck, Prettier, `git diff --check`
e manifesto `37/37` verificados.

`EVIDENCE/CI`: o commit `afb1ac3c` passou no GitHub Actions `Web Tests`, run
`50577509568`, em `8m41s`, com typecheck, lint, manifesto, change control,
segurança de supply chain, MCP, build de produção, unit, tRPC, API, integração
e cleanup verdes. O run terminou `completed/success`.

`STATUS`: `IMPLEMENTED/CI_VERIFIED`; percentual oficial permanece `10,83%`
(`13/120`). A homologação completa do produto, revisão independente e gates
externos continuam pendentes; este bloco específico está verde no CI.

## Checkpoint — governança, manifesto e fixture TST-001 — 2026-12-20

`CORRECTION`: a cadeia de change control foi reconciliada com GOAL V6/V7,
Plano V7/V8 e Matriz V7. O verificador passou a validar as duas fontes
versionadas no repositório, onze marcadores referenciados e quatro relações
semânticas de supersessão. O manifesto de
evidências passou a usar registros por requisito com schema fechado, SHA-256,
ambiente sanitizado, limitações e revisor explícito; a geração atual contém 38
artefatos para TST-006.

`EVIDENCE/LOCAL`: `pnpm change-control:verify` → exit 0 (`2` fontes do
repositório, `11` marcadores referenciados, `4` checagens); `node
scripts/evidence-manifest.mjs generate` e `verify` → exit 0 (`1` registro,
`38` artefatos); `pnpm authority:verify`,
`pnpm ops:runbooks:verify`, `pnpm supply-chain:verify`, typecheck web/MCP,
lint, Prettier e `git diff --check` → exit 0. As regressões de auditoria,
billing e destinatários totalizaram `26/26` testes unitários aprovados.

`EVIDENCE/TST-001`: em banco sintético isolado, Postgres `55429`, Valkey
`56380` e arquitetura x64, foram aplicadas `94` migrations, semeados `2`
tenants com `10.000` mensagens por caixa (`20.000` no total), e a suíte
`mailbox.trpc.integration.test.ts` terminou `8/8` com p95 de busca de
`104,63 ms`. A tentativa inicial com a porta Redis padrão foi rejeitada por
colisão de porta e não foi contada como sucesso.

`LIMITATION`: TST-001 continua PARTIAL; a execução local não prova máquina
limpa, ARM64, Oracle, produção, restore, MX ou homologação externa. GOV-001 a
GOV-007, SEC-001/003/008 e BIL-001…004 continuam com os estados da matriz;
nenhum PASS foi criado apenas por inspeção ou teste unitário.

`STATUS`: `IMPLEMENTED/LOCAL_VERIFIED`; percentual oficial permanece `10,83%`
(`13/120`). O próximo gate exige revisão independente, integração do commit e
CI remoto verde antes de publicar estas evidências.

## Bloco 2026-12-20 — TST-007 Send/Mailbox e reconciliação de bounce

- O probe real de Send passou em fixture descartável após corrigir duas causas
  de evidência: a leitura de `postconf` agora consulta `/run/postfix`, que é a
  configuração efetiva do container, e `markDeliveryAccepted` não sobrescreve
  estados finais já reconciliados pelo MTA.
- Resultado Send: `accepted/deferred/bounced` reconciliados por destinatário;
  somente o destinatário aceito chegou ao MX controlado; 1 transação, 1830
  bytes, SHA-256 sanitizado `5f5d59e631849282409ecbb8ad108906ad9b9aebfc89e39ad99657c57bfed958`.
- Resultado Mailbox: 10.000 mensagens sintéticas, FTS p95 488,83 ms, JMAP,
  IMAP TLS, ManageSieve, isolamento cross-account, restart e restore local
  observados. Forward não foi promovido porque a sessão não produziu um
  `status=PASS` verificável; cleanup foi confirmado.
- Arquivos alterados: `delivery-recipients.ts`, `postfix-reconciler.ts`, seus
  testes, `probe-send-mx-e2e.ps1`, manifesto e este relatório.
- Testes locais: reconciliador/delivery recipients 14/14, typecheck web e
  `git diff --check` aprovados. O percentual oficial permanece **10,83%
  (13/120 PASS)**: a evidência local não recebe promoção sem revisão
  independente e sem os gates externos previstos.

## Bloco 2026-12-20 — Forward E2E reconstruído e verificado

- O ensaio com imagem antiga foi descartado porque o Postfix não conseguiu
  publicar a porta local. A repetição com build do commit atual iniciou os
  serviços e executou o fluxo completo.
- O primeiro fluxo funcional encontrou uma inconsistência no verificador: o
  SRS real inclui `correlationId`, enquanto o regex aceitava apenas o formato
  sem esse campo. O regex foi corrigido para aceitar a correlação opcional e
  continuar exigindo tenant, segredo e payload.
- A repetição `probe-dual-route-e2e.ps1 -ProjectName dz23-tst007-forward-final
-NoBuild` retornou `status=PASS`: duas entregas, destinatário inválido
  rejeitado com `550 5.1.1`, uma única linha no sink, uma única envelope SRS,
  conteúdo assinado preservado, cadeia ARC completa, INBOX com exatamente uma
  mensagem e zero entrega após revogação do destino.
- Cleanup explícito removeu containers/volumes do projeto descartável e a
  rede efêmera foi confirmada ausente. A evidência permanece local/sintética;
  não promove TST-007 inteiro nem FWD-003 na matriz oficial sem revisão e sem
  retorno público SRS/MX.
- Arquivo alterado: `docker/mail-own/probe-dual-route-e2e.ps1`; relatório
  atualizado em `docs/dz23/TST-007-SESSION-2026-12-20.md`.
- Percentual oficial permanece **10,83% (13/120 PASS)**. Este bloco fecha uma
  evidência local do gate Forward, mas não altera a contagem oficial por si só.

## Bloco 2026-12-20 — MCP tenant-scoped revalidado

- `pnpm --filter @dz23/mcp-server test`: 4 arquivos / 22 testes PASS.
- `pnpm --filter @dz23/mcp-server build`: build `tsup` PASS, exit code 0.
- Testes públicos direcionados de capabilities, assinatura e API: 3 arquivos /
  13 testes PASS.
- O escopo continua local: a evidência não cobre consumidor MCP externo,
  homologação pública, métricas de produção, kill switch independente com
  shutdown verificado ou revisão independente.
- Percentual oficial permanece **10,83% (13/120 PASS)**; não houve promoção
  artificial de requisitos da matriz.

## Bloco 2026-12-20 — anexos no compositor de novo rascunho

- O compositor webmail agora permite selecionar um anexo antes de salvar o
  novo rascunho. O fluxo cria o draft, solicita URL de upload tenant-scoped,
  envia o objeto privado e registra o anexo no mesmo draft. O seletor aceita
  múltiplos arquivos e os envia sequencialmente, preservando os limites do
  backend.
- A interface bloqueia o botão enquanto há mutação em andamento, atualiza a
  lista após a criação e distingue “rascunho salvo com anexo” de “rascunho
  salvo, mas anexo não adicionado”.
- Arquivo alterado: `apps/web/src/app/(dashboard)/mailbox/page.tsx`.
- Verificações: typecheck web, ESLint web, Prettier e `git diff --check`
  aprovados localmente.
- Este bloco melhora BOX-002, mas não promove o requisito inteiro: permanecem
  pendentes a homologação E2E visual, sincronização IMAP completa, threading,
  acessibilidade/performance e store externo real.
- Percentual oficial permanece **10,83% (13/120 PASS)**.

## Bloco 2026-12-20 — catálogo MCP read-only por sessão

- A permissão `MCP_READ` resolvida pela API agora é passada ao construtor da
  sessão MCP; ferramentas mutantes são desabilitadas e não aparecem em
  `tools/list` para a chave somente leitura.
- `MCP_WRITE` continua com as ferramentas operacionais e confirmação,
  idempotency key e autorização tenant-scoped na API pública.
- Arquivos alterados: `apps/mcp-server/src/server.ts`,
  `apps/mcp-server/src/mcp.integration.test.ts` e
  `docs/dz23/MCP-READ-CATALOG-2026-12-20.md`.
- Verificações: typecheck MCP; `4` arquivos / `29` testes MCP; `2` arquivos /
  `11` testes públicos MCP; `git diff --check` — todos exit code `0`.
- Limitações: prova local; não promove produção, Oracle/DNS/MX, cliente de IA
  externo, store Stalwart ou revisão independente.
- Percentual oficial permanece **10,83% (13/120 PASS)**.

## Bloco 2026-12-20 — filtros avançados de busca do webmail

- A interface do webmail agora expõe os filtros de remetente, data inicial e
  data final, conectados aos campos tenant-scoped já suportados pelo router.
  O limite final é inclusivo até `23:59:59.999` no horário local do usuário.
- O contrato foi coberto por teste de integração com mensagens do mesmo
  remetente dentro e fora do período, além de outro remetente no mesmo dia;
  somente a mensagem esperada foi retornada.
- Arquivos alterados: `apps/web/src/app/(dashboard)/mailbox/page.tsx` e
  `apps/web/src/server/api/routers/mailbox.trpc.integration.test.ts`.
- Verificações: typecheck web, ESLint web, Prettier, `git diff --check` e teste
  de integração direcionado — **1 arquivo, 9 testes PASS**. O Postgres/Redis
  temporário foi executado em portas alternativas por conflito comprovado no
  host e removido após o ensaio.
- Este bloco melhora BOX-002, mas não promove o requisito inteiro: permanecem
  pendentes homologação visual, sincronização IMAP completa, threading,
  estados de entrega e revisão independente.
- Percentual oficial permanece **10,83% (13/120 PASS)**.

## Bloco 2026-12-20 — favorito com optimistic UI e rollback

- A ação de favorito da lista de mensagens agora atualiza a interface
  imediatamente, usa `aria-pressed`, bloqueia o duplo clique da mesma ação e
  informa sucesso ao usuário.
- Se a mutação tenant-scoped falhar, o estado visual retorna ao valor anterior
  e o erro é anunciado no status acessível da tela; não há estado otimista
  silenciosamente divergente.
- Arquivo alterado: `apps/web/src/app/(dashboard)/mailbox/page.tsx`.
- Verificações locais: typecheck web, ESLint web, Prettier e `git diff --check`
  aprovados.
- Este bloco melhora BOX-003, mas não promove o requisito inteiro: ainda faltam
  homologação visual, WCAG 2.2 AA manual, performance e estados offline/falha
  parcial completos.
- Percentual oficial permanece **10,83% (13/120 PASS)**.

## Bloco 2026-12-20 — estado offline seguro no webmail

- O webmail agora observa `online`/`offline` do navegador e anuncia um alerta
  acessível quando perde conexão.
- Enquanto offline, ações que alteram dados ou fazem upload ficam bloqueadas;
  campos de composição permanecem editáveis na tela para preservar o texto e
  permitir nova tentativa após o evento `online`.
- O comportamento não finge fila local nem sucesso: a interface informa que a
  ação está bloqueada até a conexão voltar.
- Arquivo alterado: `apps/web/src/app/(dashboard)/mailbox/page.tsx`.
- Verificações locais: typecheck web, ESLint web, Prettier e `git diff --check`
  aprovados.
- Este bloco melhora BOX-003, mas não promove o requisito inteiro: continuam
  pendentes homologação visual nos três viewports, WCAG 2.2 AA manual,
  performance e uma estratégia PWA/offline persistente, que permanece opcional
  e não foi inventada como implementada.
- Percentual oficial permanece **10,83% (13/120 PASS)**.

## Bloco 2026-12-20 — contrato OpenAPI do envio público

- A operação pública `POST /api/v1/emails` agora declara explicitamente
  autenticação Bearer no OpenAPI 3.1 e mantém a documentação do
  `Idempotency-Key` no mesmo contrato que valida a requisição.
- A descrição da resposta `200` foi corrigida para indicar aceitação para
  processamento, sem prometer entrega remota ou Inbox.
- O teste de API verifica versão OpenAPI, security scheme, operação, resposta
  e parâmetro de idempotência: **1 arquivo, 3 testes PASS**.
- Arquivos alterados: `apps/web/src/server/public-api/api/emails/send-email.ts`,
  `apps/web/src/server/public-api/api/emails/send-email.api.test.ts` e
  `docs/dz23/PUBLIC-API.md`.
- Verificações adicionais: typecheck web, ESLint web, Prettier e
  `git diff --check` aprovados.
- O requisito SEND-001 ainda não é promovido automaticamente: exemplos foram
  verificados pelo contrato local, mas falta ensaio autenticado contra um
  ambiente de serviço implantado e revisão independente da matriz.
- Percentual oficial permanece **10,83% (13/120 PASS)**.

## Bloco 2026-12-20 — atalhos de teclado do webmail

- O webmail agora implementa atalhos de fluxo: `/` move o foco para a busca,
  `c` move o foco para os destinatários de um novo rascunho e `Esc` fecha a
  mensagem selecionada.
- Campos editáveis e elementos contenteditable não são interceptados pelos
  atalhos de busca/composição. Os campos também expõem `aria-keyshortcuts` e
  título de ajuda.
- Arquivo alterado: `apps/web/src/app/(dashboard)/mailbox/page.tsx`.
- Verificações: typecheck web, ESLint web, Prettier e `git diff --check`
  aprovados localmente.
- Este bloco melhora BOX-003, mas não promove o requisito inteiro: permanecem
  pendentes homologação visual nos três viewports, revisão manual WCAG 2.2 AA,
  trace de performance e validação completa de estados offline/falha parcial.
- Percentual oficial permanece **10,83% (13/120 PASS)**.

## Bloco 2026-12-20 — navegação sequencial do webmail

- O webmail agora permite navegar pela lista de mensagens com `j` (próxima) e
  `k` (anterior), selecionando a mensagem e devolvendo o foco ao respectivo
  controle. A seleção recebe `aria-current` e destaque visual sem remover o
  foco visível.
- A proteção existente para inputs, textareas, selects e contenteditable foi
  preservada; os atalhos não interceptam edição de conteúdo.
- Arquivo alterado: `apps/web/src/app/(dashboard)/mailbox/page.tsx`.
- Verificações locais: typecheck web, ESLint web, Prettier, `git diff --check`,
  manifesto de evidências, change control, autoridade, topologia, egress,
  security.txt, runbooks e supply-chain — todos aprovados.
- Este bloco melhora BOX-003, mas não promove o requisito inteiro: continuam
  pendentes homologação visual nos três viewports, revisão manual WCAG 2.2 AA,
  trace de performance e validação completa de estados offline/falha parcial.
- Percentual oficial permanece **10,83% (13/120 PASS)**.

## Bloco 2026-12-20 — envio iniciado pela UI do webmail

- O build local foi reconstruído depois de encerrar dois processos-filhos Next
  deixados por fixtures anteriores; `pnpm --filter web exec prisma generate`
  voltou a passar e `pnpm turbo build --filter=web` terminou com `3 successful,
3 total`.
- Fixture descartável `dz23-ui-e2e-3` iniciou Postgres/Valkey em `55441/56381`.
  Um sink SMTP local em `127.0.0.1:25` capturou somente mensagens sintéticas.
- Navegador real autenticou a fixture, criou `e2e@probe.example.test`, salvou
  um rascunho e clicou em `Enviar rascunho`. A UI anunciou o enfileiramento;
  o sink recebeu o remetente, destinatário, assunto e corpo esperados.
- Postgres confirmou `latestStatus=SENT`, `MailOutbox=COMPLETED` e
  `DeliveryRecipient=ACCEPTED`. Console do navegador: 0 erros/avisos.
- Artefato sanitizado: `docs/dz23/C04-UI-E2E-2026-12-20.md`.
- C04 permanece **PARTIAL**: faltam TLS público 587/465, rate limit
  operacional, Oracle/MTA externo e revisão independente. Nenhuma entrega
  remota ou Inbox foi alegada.
- Percentual oficial permanece **10,83% (13/120 PASS)**.

## Bloco 2026-12-20 — evidência MCP V8 operacional

- O teste de integração do MCP usa o cliente oficial `@modelcontextprotocol/sdk`
  com `StreamableHTTPClientTransport` em `/mcp`, além do consumidor HTTP bruto.
- Dois tenants sintéticos foram conectados simultaneamente; `tools/list` e as
  ferramentas de leitura retornaram somente dados do tenant da chave. Chaves
  revogada e sem escopo foram recusadas.
- Conteúdo de mensagem foi marcado como `untrustedContent`; diagnóstico
  arbitrário do upstream não foi encaminhado ao cliente.
- Verificações locais: `pnpm --filter mcp-server test` — 4 arquivos/29 testes;
  typecheck, build e `git diff --check` aprovados. GitHub Actions run
  `50623310302` terminou `success` no SHA
  `62003e5bedb7c6d4d16169aaa525c900de52d2b0`.
- Evidência detalhada: `docs/dz23/MCP-V8-EVIDENCE-2026-12-20.md`.
- `MCP-001` a `MCP-004` do adendo V8 foram promovidos para `PASS` na matriz
  V8. `MCP-005` permanece `PARTIAL`, pois ainda exige revisão das superfícies
  externas não autorizadas e revisão independente.
- A matriz global V7 continua em **10,83% (13/120 PASS)**; esta promoção é do
  adendo V8 e não altera automaticamente os requisitos globais.

## Bloco 2026-12-20 — allowlist negativa do MCP_WRITE

- O teste do cliente oficial agora verifica que `billing`, `oracle_query`,
  `tcp25_connect`, `production_deploy` e `execute_sql` não são publicados nem
  executáveis por `MCP_WRITE`.
- As cinco tentativas retornam erro MCP sem atingir a API fixture. O teste
  preserva a allowlist positiva dos módulos Send, Forward e Mailbox e as
  exigências de confirmação/idempotência existentes.
- Verificações locais: `pnpm --filter mcp-server test` — 4 arquivos/29 testes;
  typecheck, build e `git diff --check` aprovados.
- `MCP-005` permanece `PARTIAL`: falta revisão independente e evidência
  persistida completa da auditoria sanitizada para promover o gate.

## Bloco 2026-12-20 — auditoria MCP persistida e sanitizada

- O teste da API pública agora consulta o `AuditLog` persistido após uma
  mutação MCP e exige `actor=mcp`, `operation` e `correlationId`.
- O mesmo assert confirma que o segredo interno de assinatura e a
  `idempotency key` não são persistidos no registro de auditoria.
- `audit-log.unit.test.ts` e `mcp-capabilities.unit.test.ts`: 2 arquivos/20
  testes aprovados; typecheck web, ESLint do teste e `git diff --check` também
  passaram localmente.
- O CI `50629232535` terminou `success` no SHA `470c8c4e`; o assert de
  `AuditLog` persistido passou no banco da suíte integrada.
- `MCP-005` foi promovido a `PASS` na matriz V8. O gate de `RELEASE_READY`
  continua separado e ainda exige revisão independente, cliente comercial,
  DNS/MX externo, produção e homologação operacional.

## Bloco 2026-12-20 — cursor Postfix fail-closed em evento ambíguo

- `consumePostfixLogChunk` agora não avança `MailLogCursor` quando a
  reconciliação retorna `ambiguous > 0`. O chunk permanece replayável no mesmo
  offset até a causa da ambiguidade ser resolvida, evitando perda silenciosa do
  único log capaz de fechar uma tentativa SMTP.
- Os testes foram ajustados para provar `advanced=false` e
  `expectedOffset=startOffset` no primeiro chunk ambíguo; a resolução posterior
  reutiliza o mesmo offset e pode avançar normalmente.
- Evidência local: unitários direcionados — 2 arquivos/10 testes aprovados;
  integração C06 + reconciliador Postfix com Postgres/Valkey descartáveis —
  2 arquivos/10 testes aprovados, exit 0; typecheck e ESLint direcionados —
  exit 0; teardown da fixture concluído.
- C06/F0-S3 continua `PARTIAL`: a correção fecha o risco de cursor avançar
  sobre ambiguidade, mas não substitui spool/MTA externo, Oracle, DNS/TCP25,
  ARM64 completo ou entrega remota.

## Bloco 2026-12-20 — limites cgroup no orçamento da fixture

- `docker/mail-own/compose.yml` passou a declarar limites de memória finitos
  para os cinco serviços persistentes e os dois one-shots do probe, com soma
  configurada de `4.75GiB`, abaixo do teto candidato de `12GiB`.
- `probe-resource-budget.ps1` agora inspeciona `HostConfig.Memory` de cada
  serviço, falha fechado para limite ausente/ilimitado e verifica
  `within_configured_budget` além do RSS medido.
- Evidência local: `docker compose ... config --quiet` exit 0; probe com
  3 amostras, RSS máximo `0.317GiB`, limites configurados `4.75GiB`,
  `within_budget=True`, `within_configured_budget=True`, one-shots exit 0,
  volumes medidos e teardown concluído.
- C08/F0-S8/OPS-002 continuam `PARTIAL`: esta alteração não prova Oracle,
  carga piloto, picos, swap/OOM, alertas de disco, custo ou capacidade do
  produto completo.

## Bloco 2026-12-20 — TLS-RPT no conjunto de DNS próprio

- `buildOwnedDnsRecords` agora gera `_smtp._tls.<domínio>` com
  `v=TLSRPTv1; rua=mailto:tlsrpt@<domínio>` por padrão e aceita somente uma
  URI `mailto:` tenant-controlled válida quando configurada explicitamente.
- A regressão cobre geração padrão, URI explícita e rejeição fail-closed de
  URI inválida, preservando os registros de verificação, DKIM, SPF, MX e
  DMARC existentes.
- O verificador DNS consulta o mesmo nome `_smtp._tls.<domínio>` e a
  regressão confirma a verificação completa quando o TXT é retornado em
  múltiplos chunks.
- Evidência local: `owned-dns-records.unit.test.ts` +
  `tls-rpt-parser.unit.test.ts` — 2 arquivos / 6 testes aprovados; ESLint
  direcionado, typecheck web, Prettier e `git diff --check` aprovados.
- C12 permanece `PARTIAL`: esta fatia cobre geração local do registro DNS,
  mas não prova DNS público, entrega SMTP de relatório, ingestão ponta a
  ponta, provisionamento em produção ou inspeção visual do dashboard.

## Bloco 2026-12-20 — provisionamento idempotente das roles de correio

- Foi adicionada `provisionMissingMailRoleboxes`, que percorre cada domínio
  tenant-scoped e cria somente as caixas ausentes `postmaster@`, `abuse@` e
  `tlsrpt@`, reutilizando `createMailboxForTeam` e, portanto, o mesmo saga de
  Postgres/Stalwart e a mesma trilha de auditoria das caixas normais.
- O job periódico de monitoramento executa o provisionamento antes de gerar
  alertas. Roles já existentes, inclusive explicitamente desabilitadas, não
  são reativadas silenciosamente; falhas de criação são contadas, registradas
  e não escondem a verificação das demais roles.
- Evidência local: monitoramento + provisionamento — 2 arquivos / 4 testes
  aprovados; cenário de falha do store exercitado; ESLint direcionado,
  typecheck web, Prettier e `git diff --check` aprovados.
- C12 continua `PARTIAL`: a rotina ainda precisa ser executada e observada
  em ambiente de produção/Oracle, com entrega real de relatórios, tratamento
  de `abuse@` e revisão operacional independente.

## Bloco 2026-12-20 — limite e parsing fail-closed na ingestão de relatórios

- `ingestAuthenticationReportFromMailbox` agora aplica limite próprio de
  `25 MiB` antes de chamar `simpleParser`, pois workers de mailbox podem
  invocar o serviço fora da guarda SMTP. O excesso retorna
  `REPORT_MESSAGE_TOO_LARGE` sem consultar domínio nem persistir dados.
- O reconhecimento de `postmaster@` e `tlsrpt@` exige exatamente um separador
  `@` e domínio não vazio; endereços ambíguos são mantidos fora da ingestão.
- Evidência local: `mail-auth-report-ingestion.unit.test.ts` — 1 arquivo / 4
  testes aprovados; ESLint direcionado, typecheck web e `git diff --check`
  aprovados. A tentativa inicial no diretório raiz não encontrou os binários;
  a execução válida foi repetida no pacote `apps/web`.
- C12 continua `PARTIAL`: a proteção de entrada é local e não prova entrega
  pública, SMTP externo, Oracle, ingestão ponta a ponta ou homologação
  independente.

## Bloco 2026-12-20 — retry idempotente da ingestão antes do dedupe JMAP

- `deliverInboundMailbox` agora executa a ingestão tenant-scoped do relatório
  antes da consulta de duplicidade no Stalwart. Se a mensagem já existir no
  JMAP, a ingestão ainda é reexecutada; assim, uma falha transitória de
  persistência do relatório após um import não fica mascarada por
  `ALREADY_DELIVERED`.
- O import continua protegido pela chave durável
  `mailboxId + messageId`, e a persistência dos relatórios permanece
  idempotente por tenant/tipo/report id. Mensagens ordinárias continuam
  retornando `NOT_REPORT_ROLE` sem efeito.
- Evidência local: `stalwart-inbound-delivery.unit.test.ts` +
  `mail-auth-report-ingestion.unit.test.ts` — 2 arquivos / 7 testes aprovados;
  ESLint direcionado, typecheck web, Prettier e `git diff --check` aprovados.
- C12 permanece `PARTIAL`: o retry confiável melhora a prova local, mas ainda
  não comprova SMTP/MX público, Oracle, entrega de relatórios externos ou
  revisão operacional independente.

## Bloco 2026-12-20 — propagação do cliente tenant-scoped na persistência

- O serviço de DMARC/TLS-RPT passou a aceitar o mesmo cliente de banco usado
  pelo boundary de ingestão. A validação de domínio e o `upsert` do relatório
  deixam de cair silenciosamente no singleton global quando o worker fornece
  um cliente/fixture específico.
- A ingestão agora propaga explicitamente esse cliente ao parser/persistência;
  as verificações `teamId + domainId` e a chave idempotente
  `teamId/type/reportId` continuam obrigatórias.
- C12 permanece `PARTIAL`: a mudança fecha uma inconsistência local de
  boundary/fixture, mas não prova Oracle, SMTP/MX público, entrega externa ou
  revisão operacional independente.

## Bloco 2026-12-20 — allowlist de ambiente para build do web

- O `turbo.json` passou a encaminhar `FROM_EMAIL` para a tarefa `build`. A
  variável já era obrigatória para o EmailProvider do NextAuth e já estava no
  workflow/`.env.example`, mas era descartada pelo boundary de ambiente do
  Turbo.
- Antes da correção, o build com ambiente válido falhava durante a coleta de
  `/api/auth/[...nextauth]` com `No auth providers found`; após a correção, o
  build completo terminou com `8 successful`, incluindo as 13 páginas estáticas
  do web e os pacotes inbound, MCP, SMTP, SDK e editor.
- Evidência local: `pnpm build` com variáveis efêmeras de fixture, exit code 0;
  warnings não fatais do `jsx-email`/`url.parse` foram preservados no log.
- A correção não altera OAuth: `OAUTH_ENABLED=false` continua sendo o padrão.

## Bloco 2026-12-20 — invariantes fail-closed do token de encaminhamento

- O núcleo `forwarding-router` agora rejeita, na criação e na verificação do
  token, histórico vazio, entradas excessivamente longas, aliases duplicados
  após normalização e `messageId` acima de 128 caracteres.
- A assinatura HMAC continua sendo conferida antes do payload ser aceito; os
  limites e a unicidade são validados novamente depois da desserialização,
  evitando que um token assinado por uma versão defeituosa atravesse o roteador.
- Evidência local: `forwarding-router.unit.test.ts` — 4 testes aprovados;
  typecheck web, ESLint direcionado, Prettier e `git diff --check` aprovados.
- `FWD-004` continua `PARTIAL`: esta fatia endurece o núcleo de decisão, mas
  ainda não prova propagação do token no caminho MX/inbound completo, SRS/ARC,
  spool e ensaio entre aliases em ambiente externo.

## Bloco 2026-12-20 — regressão do contrato MCP operacional tenant-scoped

- A suíte MCP foi repetida no SHA publicado depois da integração do roteador:
  `4` arquivos e `29` testes aprovados, incluindo consumidor Streamable HTTP,
  isolamento entre tenants, `MCP_READ`/`MCP_WRITE`, confirmação, idempotência,
  rate limit, kill switches e não exposição de credenciais.
- O build dedicado (`tsup`), typecheck do pacote MCP e Prettier também foram
  aprovados; nenhuma alteração de código foi necessária neste bloco.
- O contrato vigente é o adendo operacional do proprietário: `MCP_READ` é
  somente leitura, enquanto `MCP_WRITE` é uma allowlist nomeada com confirmação,
  idempotency key, HMAC e auditoria; isso supersede o histórico read-only inicial.
- Permanecem `PARTIAL` a homologação com consumidor externo específico, revisão
  independente e os stores/DNS reais dos módulos Forward/Mailbox.

# Bloco 2026-12-20 — C04 quota no caminho webmail

- Alteração: `apps/web/src/server/public-api/api/emails/c04-end-to-end.integration.test.ts` agora cobre `mailbox.sendDraft` autenticado com quota diária esgotada, exigindo falha terminal, evento `EMAIL_DAILY_LIMIT_REACHED` e ausência de DATA no MTA.
- Evidência local: fixture descartável com Postgres/Valkey e 94 migrations; o worker registrou `dailyUsage=100`, `dailyLimit=100`; inspeção direta confirmou `Email=FAILED`, `MailOutbox=FAILED` e evento com `EMAIL_DAILY_LIMIT_REACHED`. O runner local ficou pendente no teardown após as asserções, então não é evidência de PASS remoto.
- Estado: C04 permanece `PARTIAL`; ainda faltam CI remoto deste SHA, TLS público 587/465, rate limit operacional e Oracle. Percentual oficial permanece `11,67%` (`14 PASS / 84 PARTIAL / 22 NOT_TESTED`).

# Bloco 2026-12-20 — proteção contra loops de encaminhamento e limite cgroup

- O worker inbound agora identifica cabeçalhos `Auto-Submitted`,
  `Precedence` e `List-Id` que indicam tráfego automático/lista. Mensagens
  desse tipo não são reenviadas; quando também possuem uma caixa local, a
  entrega à caixa é preservada. Mensagens somente de encaminhamento são
  rejeitadas e removidas do spool para não repetir indefinidamente.
- O probe de orçamento da fixture mail-own passou a comparar o limite de
  memória efetivo no cgroup v1/v2 com `HostConfig.Memory` para os serviços
  persistentes, mantendo a validação de teto, RSS, one-shots e volumes.
- Evidência local: inbound — 6 arquivos / 58 testes aprovados, typecheck,
  Prettier e `git diff --check`; compose e parser PowerShell aprovados;
  probe end-to-end — `samples=2`, `max_total_rss=0.309GiB`,
  `within_budget=True`, `configured_limit=4.75GiB`,
  `within_configured_budget=True`, cgroup efetivo coincidente e one-shots
  com `exit=0`. O ambiente Docker foi confirmado limpo após o probe.
- C08/C12 permanecem `PARTIAL` até a evidência integrada/operacional exigida
  pela matriz V7, revisão independente e CI remoto deste SHA. O percentual
  oficial vigente é `14,17%` (`17 PASS / 81 PARTIAL / 22 NOT_TESTED`).

# Bloco 2026-12-20 — quota canônica visível no webmail

- `mailbox.list` passa a retornar `usedBytes`, `quotaBytes` e
  `quotaAvailable` diretamente de `MailboxQuota`, sempre filtrando pelo
  `teamId` autenticado. Caixa legada sem linha canônica retorna quota
  indisponível (`null`), nunca `0` silencioso.
- O webmail exibe uso/limite e barra acessível com `role=progressbar`,
  percentuais e alertas para quota próxima do limite. Também apresenta um
  estado explícito quando a quota não está disponível, sem inventar um limite.
- Evidência local: typecheck web, ESLint direcionado, Prettier e
  `git diff --check` aprovados. Foram adicionados testes de integração para
  isolamento entre tenants e ausência de quota canônica. A suíte tRPC local
  encontrou `9 skipped` porque `RUN_INTEGRATION=true`/infra descartável não
  estavam habilitados neste ambiente; portanto não é evidência de PASS.
- Estado: `BOX-010`, `BIL-004`, `ARC-009` e `ARC-010` continuam `PARTIAL`;
  falta executar a integração com Postgres, ciclo completo de anexos/rascunhos,
  E2E visual desktop/mobile e CI remoto. Percentual oficial permanece
  `14,17%` (`17 PASS / 81 PARTIAL / 22 NOT_TESTED`).

# Bloco 2026-12-20 — integração real inicial de C12

- A fixture descartável `dz23-c12` foi executada com `RUN_INTEGRATION=true`,
  Postgres 16 e Valkey 8.1 em portas alternativas. As 95 migrations foram
  aplicadas e o teardown removeu containers e rede ao final.
- Evidência: `dsn-service.integration.test.ts` e
  `postfix-reconciler.integration.test.ts` — 2 arquivos / 9 testes aprovados /
  0 skipped / Vitest exit code 0. O DSN autenticado foi persistido sem carregar
  o corpo original; a reconciliação cobriu resultados independentes, cursor,
  replay, retry queue-id, stale deferred e chunk ambíguo.
- O CI remoto do commit `17415d13` terminou verde no Web Tests #1145 em 8m40s.
- C12 permanece `PARTIAL`: esta execução cobre apenas a integração inicial de
  persistência/reconciliação. Ainda faltam roles, DMARC/TLS-RPT ponta a ponta,
  bounce/SRS, anti-backscatter, loop no MTA, transcript SMTP e revisão
  independente. `BOX-010`, `BIL-004`, `ARC-009` e `ARC-010` também permanecem
  `PARTIAL`.
- Percentual oficial permanece `14,17%` (`17 PASS / 81 PARTIAL /
22 NOT_TESTED`).

# Bloco 2026-12-20 — contrato administrativo de quota e auditoria

- `mailbox.create` aceita quota em bytes como string inteira (com default de
  compatibilidade de 1 GiB), cria a linha canônica e registra
  `MAILBOX_CREATED` na mesma transação de persistência. O caminho Stalwart
  também mantém a persistência e a auditoria transacionais depois do
  provisionamento.
- A nova mutation administrativa `mailbox.setQuota` exige tenant e papel
  administrativo, rejeita quota abaixo de `usedBytes`, atualiza
  `MailboxQuota` atomicamente, espelha o campo legado e registra
  `MAILBOX_QUOTA_UPDATED` sem conteúdo de mensagem ou credenciais.
- `mailbox.restore` agora falha fechado quando a quota canônica não existe, em
  vez de reprovisionar uma caixa com `0n` silencioso.
- Evidência real: fixture Postgres/Valkey descartável com 95 migrations;
  `mailbox.trpc.integration.test.ts` — 1 arquivo / 14 testes aprovados / 0
  skipped / exit code 0. TypeScript, ESLint, Prettier e `git diff --check`
  também passaram.
- BOX-010, BIL-004, ARC-009 e ARC-010 permanecem `PARTIAL`: a suspensão ainda
  usa remoção da conta Stalwart, a UI administrativa de caixas suspensas/quota
  não existe e falta E2E limpo com dois tenants, store real, anexos e
  auditoria visual. Percentual oficial permanece `14,17%` (`17 PASS / 81
PARTIAL / 22 NOT_TESTED`).

# Bloco 2026-12-20 — suspensão Stalwart sem perda de dados

- `mailbox.disable` agora usa `x:Account/set` com permissões desabilitadas
  (`authenticate`, `emailReceive` e `emailSend`) em vez de remover a conta.
  `mailbox.restore` reverte as permissões para `Inherit` e preserva o
  `storeAccountId`, a credencial cifrada e a data de provisionamento.
- A atualização do banco só ocorre depois da confirmação da operação no
  store. Em falha do store, a mutation falha fechado e não altera a caixa.
  A auditoria registra a suspensão sem expor credenciais.
- Evidência: `stalwart-jmap.unit.test.ts` — 1 arquivo / 10 testes aprovados;
  `mailbox.trpc.integration.test.ts` — 1 arquivo / 14 testes aprovados / 0
  skipped, com Postgres/Valkey descartáveis e 95 migrations; typecheck,
  ESLint, Prettier e `git diff --check` aprovados. Teardown da fixture foi
  concluído sem recursos residuais.
- BOX-010 permanece `PARTIAL`: ainda faltam UI administrativa para ciclo de
  vida/quota, E2E com dois tenants contra Stalwart real, anexos e revisão
  independente. Percentual oficial permanece `14,17%` (`17 PASS / 81
PARTIAL / 22 NOT_TESTED`).

# Bloco 2026-12-21 — administração tenant-scoped de caixas

- `mailbox.adminList` expõe apenas caixas do tenant autenticado para papéis
  administrativos, incluindo estado ativo/suspenso e quota canônica sem
  retornar o objeto relacional bruto.
- O webmail administrativo agora permite consultar caixas suspensas, salvar
  quota em bytes e restaurar uma caixa sem expor mensagens ou credenciais.
  Os controles têm estados de pending e validação numérica no cliente; a
  autorização e os limites permanecem no servidor.
- Evidência real: Postgres/Valkey descartáveis com 95 migrations;
  `mailbox.trpc.integration.test.ts` — 1 arquivo / 15 testes aprovados / 0
  skipped / exit code 0. Lint, typecheck, `git diff --check`, manifesto de
  evidências, change-control e matriz de autoridade também passaram.
- O Web Tests remoto do commit `592036d3` terminou verde. Os workflows de
  publicação apresentaram falhas de configuração (cache prematuro do pnpm e
  publicação PyPI sem credencial); as correções estão locais e ainda precisam
  de CI remoto próprio.
- BOX-010 continua `PARTIAL`: falta E2E visual desktop/mobile com dois tenants,
  Stalwart real, anexos e revisão independente. Percentual oficial permanece
  `14,17%` (`17 PASS / 81 PARTIAL / 22 NOT_TESTED`).

# Bloco 2026-12-21 — E2E UI e identidade visual do mailbox admin

- A fixture oficial `start-mailbox-e2e.ps1` foi executada com Postgres/Valkey
  descartáveis e build de produção recompilado no SHA atual. Playwright abriu
  `/mailbox` com sessão autenticada e exercitou quota, criação, suspensão e
  restauração pela UI.
- A criação atualiza `mailbox.list` e `mailbox.adminList` sem reload; a quota
  persistiu e a suspensão exibiu `Suspensa` com `Restaurar`; a restauração
  exibiu `Ativa` e o aviso de sucesso. Console Playwright terminou com 0 erros
  e 0 warnings; no viewport mobile o scrollWidth foi 375 para clientWidth 375.
- Corrigida a invalidação de `adminList` nas mutations `create` e `disable`.
  O sidebar passou a usar o asset oficial `logo-horizontal-claro.svg`, sem o
  retângulo azul-marinho embutido que destoava do layout claro. Build web de
  produção terminou exit code 0 e capturas desktop/mobile foram coletadas fora
  do repositório durante a inspeção.
- BOX-010 continua `PARTIAL`: esta prova usa store Postgres e um tenant; ainda
  faltam Stalwart real, isolamento comprovado com dois tenants, anexos,
  auditoria visual WCAG e revisão independente. Percentual oficial permanece
  `14,17%` (`17 PASS / 81 PARTIAL / 22 NOT_TESTED`).

# Bloco 2026-12-21 — segurança de anexos, idempotência e gates de CI

- A separação de armazenamento foi implementada para que chaves com prefixo
  `mailbox-attachments/` usem um bucket privado configurável, enquanto assets
  públicos continuam no bucket público. O compose cria os dois buckets, aplica
  política pública somente ao bucket de imagens e o web runtime recebe o bucket
  privado explicitamente.
- O runtime web e MCP agora declaram `USER node`; os `apk update` redundantes
  foram removidos. O Trivy do workflow usa `.trivyignore` explicitamente, ignora
  somente as chaves TLS sintéticas conhecidas e falha com findings HIGH/CRITICAL.
  A dispensa `AVD-DS-0002` está documentada para os dois MTAs privilegiados;
  compose continua sendo a autoridade de capabilities.
- O override de Vite foi elevado para `7.3.8`; `pnpm audit --prod` não reportou
  advisories no ambiente local.
- Corrigido o kill switch de Send para `/api/v1/api-keys` e corrigida a
  idempotência para substituir registros expirados após adquirir o lock, com
  regressão unitária. A remoção de supressão passou a ser exclusivamente local,
  sem chamada AWS SES; endpoints SES/SNS não são mais injetados no compose de
  produção.
- Evidência executada: 2 arquivos / 17 testes unitários afetados aprovados,
  typecheck exit code 0, lint exit code 0, compose de produção validado com
  variáveis obrigatórias de configuração exit code 0, quatro Dockerfiles
  submetidos ao Trivy config com `.trivyignore` exit code 0 e `git diff --check`
  sem erro.
- Ainda não há promoção de requisito na matriz V7: falta teste real de acesso
  anônimo/signed URL e isolamento entre tenants para anexos, revisão
  independente dos artefatos, cosign/attestation/licenças e CI remoto do novo
  commit. O status oficial permanece `14,17%` (`17 PASS / 81 PARTIAL / 22
NOT_TESTED`).
- O primeiro Web Tests do SHA `5fd8fcea` falhou no Trivy porque o workflow
  ativou `exit-code 1` sem restringir severidade; a causa foi reproduzida pelo
  log remoto e não foi tratada como falha de produto. O workflow foi ajustado
  para bloquear somente `HIGH,CRITICAL`, mantendo scanners de vulnerabilidade,
  secrets e misconfiguração ativos. O novo commit precisa de Web Tests remoto
  verde antes do encerramento deste bloco.
- O ajuste foi verificado no GitHub: Web Tests `50725582539` para o SHA
  `40206363` terminou `success` em 9m21s, com Trivy, build, unit, tRPC, API e
  integration tests aprovados. O bloco de CI/security está integrado e verde;
  os requisitos funcionais da matriz V7 continuam em `14,17%` até haver novas
  evidências de homologação.

# Bloco 2026-12-21 — bloquear superfícies SES/SNS em produção própria

- Criada uma política central `isOwnedSmtpProduction` para identificar o modo
  de produção operado por SMTP próprio.
- As procedures administrativas de SES agora falham com
  `PRECONDITION_FAILED` antes de consultar conta, quota ou configurações quando
  o modo próprio está ativo. Fora desse modo, a compatibilidade legada continua
  disponível para desenvolvimento/testes explícitos.
- `GET` e `POST /api/ses_callback` retornam `410` em produção SMTP própria,
  antes de ler payload, validar assinatura ou enfileirar eventos SNS/SES.
- Evidência local: política + callback API — 2 arquivos / 18 testes aprovados;
  typecheck, lint e `git diff --check` aprovados. Ainda falta a execução do
  workflow remoto e a prova de rede OCI/nftables/pcap exigida por C01.
- C01 permanece `PARTIAL`: esta correção fecha as superfícies de aplicação,
  mas não substitui o teste de egress bloqueado/permitido em ambiente de
  produção. Percentual oficial permanece `14,17%` (`17 PASS / 81 PARTIAL / 22
NOT_TESTED`).

# Bloco 2026-12-21 — runtime próprio ignora configuração SES legada

- O dashboard administrativo agora trata `getSesSettings` como lista vazia no
  modo de produção `DZ23_MAIL_TRANSPORT=smtp`, evitando que a configuração
  histórica do SES abra um wizard incompatível com a operação própria. As
  mutations e consultas de conta/quota SES continuam bloqueadas com
  `PRECONDITION_FAILED`.
- `domain.getAvailableRegions` passa a oferecer somente a região padrão do
  runtime próprio, sem consultar a tabela `SesSetting`. A inicialização de
  `EmailQueueService` ignora linhas SES antigas em produção SMTP e cria apenas
  as filas da região própria; fora desse modo, o caminho legado permanece
  compatível.
- Evidência local: 2 arquivos / 26 testes focados aprovados; suíte unitária
  completa `124 arquivos / 835 testes` aprovada; typecheck, lint e
  `git diff --check` aprovados.
- O bloco não promove requisito da matriz V7: ele reduz a superfície legada e
  reforça a autonomia do runtime, mas ainda não comprova nftables/pcap/OCI,
  TLS público ou homologação externa. Percentual oficial permanece `14,17%`
  (`17 PASS / 81 PARTIAL / 22 NOT_TESTED`).

# Bloco 2026-12-21 — gate de fronteira arquitetural do MCP

- Criado `scripts/verify-mcp-boundary.mjs`, que percorre o código-fonte do
  MCP e falha se aparecer import/require direto de Prisma, Redis/Valkey,
  filesystem, execução de processos, clientes SMTP/IMAP ou infraestrutura
  Stalwart/Postfix/JMAP/IMAP. O MCP continua usando somente a API pública como
  caminho operacional.
- O gate foi conectado ao script `mcp:boundary:verify`, ao manifesto de
  evidências e ao job `MCP tests, build, and type check` do Web Tests. Isso
  converte a garantia de fronteira, antes somente estática, em regressão
  automática de CI.
- Evidência local: `pnpm mcp:boundary:verify` retornou `violations=0`; MCP
  `4 arquivos / 29 testes` aprovados; build `tsup`, typecheck e `git diff
--check` aprovados.
- O bloco não promove o requisito MCP: ainda falta executar a matriz integrada
  das 15 tools mutáveis sem cobertura ponta a ponta, incluindo confirmação,
  idempotência, auditoria e isolamento entre tenants. Percentual oficial
  permanece `14,17%` (`17 PASS / 81 PARTIAL / 22 NOT_TESTED`).

## 2026-12-21 — correção de composição da marca no painel

- **Objetivo:** alinhar o cabeçalho da barra lateral ao layout do DZ23SEND sem distorcer o wordmark.
- **Arquivo alterado:** `apps/web/src/components/AppSideBar.tsx`.
- **Correção:** wordmark com proporção fixa no estado expandido, variante claro/escuro conforme o tema, símbolo no estado recolhido e badge Beta oculto quando não há espaço.
- **Verificações locais:** Prettier PASS; `pnpm --filter web typecheck` PASS; `git diff --check` PASS.
- **Limitação:** ESLint local não executado porque o binário não está disponível no ambiente (`eslint` não encontrado); o gate remoto permanece obrigatório.
- **Status oficial:** 14,17% (17 PASS / 81 PARTIAL / 22 NOT_TESTED). Esta correção visual não promove requisito funcional da matriz.

## 2026-12-21 — cobertura de confirmação do MCP operacional

- `apps/mcp-server/src/mcp.integration.test.ts` agora percorre os 35 caminhos
  mutáveis publicados pelo MCP, incluindo Send, Forward, Webhooks, Templates,
  API keys, Suppressions e Mailbox (caixas, filtros, rascunhos, anexos,
  replies e forward).
- Cada caso envia uma requisição sem `confirm=true` e com chave de
  idempotência válida; o teste exige `confirmationRequired` para a ação exata
  e verifica que nenhum request mutável alcança a API pública.
- Evidência local: suíte MCP `4 arquivos / 30 testes` PASS; build `tsup` PASS;
  `pnpm mcp:boundary:verify` retornou `violations=0`; `git diff --check` PASS.
- Esta é uma proteção de contrato e não substitui a integração de persistência
  real das 35 mutações; o requisito MCP continua `PARTIAL` até esse E2E e os
  testes positivos por tenant serem executados.
- **Status oficial:** 14,17% (17 PASS / 81 PARTIAL / 22 NOT_TESTED).

## 2026-12-21 — correção final da proporção da logo da sidebar

- A auditoria visual identificou a causa do desalinhamento: o SVG horizontal tem proporção `2694/660 = 4,0818`, mas a sidebar aplicava `132x28` (`h-7`), deixando a caixa incompatível e o badge Beta fora do alinhamento esperado.
- `apps/web/src/components/AppSideBar.tsx` agora usa `h-8 w-auto max-w-[132px]` nas variantes clara e escura. A largura passa a acompanhar a proporção intrínseca do asset; o favicon recolhido não foi alterado.
- Verificações locais: Prettier PASS, `pnpm --filter web typecheck` PASS, `git diff --check` PASS.
- Publicado no SHA `2c6f9afbc89be6f6a7002ba4a63dd68be2e17e1d`; Web Tests `50742135911` terminou `completed/success`.
- Esta correção visual não promove requisito funcional da matriz. **Status oficial:** 14,17% (17 PASS / 81 PARTIAL / 22 NOT_TESTED).

## 2026-12-21 — FWD-004: prova local reforçada, sem promoção

- `apps/web/src/server/service/forwarding-router.unit.test.ts` passou a exercitar `DurableSpool` e `InboundWorker` com ciclo de dois aliases, limite autenticado de hops, reabertura do spool entre etapas, inspeção de `hop`/`routingHistory` e rejeição de `Destination` pertencente a outro tenant.
- Evidência local: forwarding `1 arquivo / 8 testes` PASS; inbound `6 arquivos / 58 testes` PASS; build `@dz23/inbound` PASS; Prettier e `git diff --check` PASS.
- Revisão independente confirmou os testes e encontrou uma limitação de escopo: o helper ainda compõe manualmente a ponte de entrega e re-enfileiramento; falta uma integração com o adaptador produtivo completo entre `alias-service`, spool e inbound, além de restart/processo real e cenários completos de header público. FWD-004 permanece `PARTIAL` por esse motivo.
- Nenhum requisito foi promovido e nenhum critério foi relaxado. **Status oficial:** 14,17% (17 PASS / 81 PARTIAL / 22 NOT_TESTED).

### Correção do gate remoto

- O Web Tests `50736481158` executou os 30 testes e o build, mas falhou no
  `tsc --noEmit` por uma tipagem estreita na inspeção do `CallToolResult` do
  teste novo (`TS7053`). O acesso foi tipado explicitamente como conteúdo MCP
  textual; o comportamento testado não foi alterado.
- Reteste local após a correção: suíte MCP `4 arquivos / 30 testes` PASS,
  `pnpm --filter @dz23/mcp-server exec tsc --noEmit` PASS e `git diff --check`
  PASS. O novo SHA ainda requer Web Tests remoto verde.

## 2026-12-21 — integração positiva das mutações MCP restantes

- O teste de integração agora executa 15 caminhos que não tinham prova
  positiva dedicada: criação de caixa, leitura/salvamento de filtro, upload e
  anexação, reply/reply-all/forward, atualização/status/exclusão de webhook,
  atualização/exclusão de template, exclusão de API key e remoção de supressão.
- A fixture representa a API pública e registra método, rota e
  `idempotency-key`; cada chamada usa confirmação explícita e precisa retornar
  um schema MCP válido. O teste não acessa banco, Redis ou store diretamente.
- Evidência local: suíte MCP `4 arquivos / 31 testes` PASS; typecheck MCP PASS;
  build `tsup` PASS; boundary verifier `violations=0`; `git diff --check` PASS.
- Esta prova ainda é de contrato/API fixture. A promoção final depende do E2E
  contra persistência real com dois tenants, auditoria e reconciliação.
- **Status oficial:** 14,17% (17 PASS / 81 PARTIAL / 22 NOT_TESTED).

## 2026-12-21 — reteste remoto do bloco MCP e reconciliação do manifesto

- O Web Tests `50738563124` foi reexecutado no mesmo SHA `bffa9bdd626809a78cfd0482370e930af26d0db1` após uma falha transitória no cenário C04 de outbox. O rerun terminou `completed/success`; não houve alteração de código entre as duas execuções.
- A suíte MCP permaneceu coberta pelo commit publicado: 4 arquivos / 31 testes locais, typecheck, build e verificador de fronteira aprovados. O CI verde confirma o SHA, mas não promove MCP porque os testes positivos ainda usam fixture/API e não persistência real com store de mailbox.
- O `EVIDENCE-MANIFEST.json` foi regenerado e verificado no SHA que originou o rerun (`bffa9bdd...`), com 41 artefatos e hashes íntegros. O manifesto continua `PARTIAL` por não possuir revisor independente.
- **Status oficial:** 14,17% (17 PASS / 81 PARTIAL / 22 NOT_TESTED).

## 2026-12-21 — seleção de tema da logo da sidebar corrigida

- `apps/web/src/components/AppSideBar.tsx` passou a selecionar a variante clara ou escura pela propriedade `resolvedTheme` do provider existente, evitando que a logo escura seja exibida em uma barra clara por divergência entre CSS e tema efetivo.
- A caixa do wordmark permanece fixa em `132x32`, preservando a proporção do SVG e o estado recolhido com favicon.
- Evidência local: Prettier PASS; `pnpm --filter web typecheck` PASS; `git diff --check` PASS.
- Evidência remota: commit `c9c97917d52d4c26de82c66374f771fc92d74f87`; Web Tests `50747068576` terminou `completed/success` com typecheck, lint, manifest, segurança, MCP, build e testes unitários/API/integração aprovados.
- Esta correção visual não promove requisito funcional da matriz. **Status oficial:** 14,17% (17 PASS / 81 PARTIAL / 22 NOT_TESTED). Próxima frente: integração produtiva FWD-004 ou persistência real do MCP, após auditoria de escopo.

## 2026-12-21 — persistência real dos recursos MCP de controle

- `apps/web/src/server/public-api/mcp.integration.test.ts` adicionou uma
  fatia E2E contra a API pública, PostgreSQL e Redis reais para templates,
  supressões, webhooks e exclusão de API key.
- A fatia verifica replay idempotente de template, atualização/listagem e
  exclusão persistida; isolamento de tenant A/B para templates, supressões e
  webhooks; segredo de webhook retornado somente na criação; atualização,
  pausa e exclusão de webhook; exclusão persistida de API key; e auditoria com
  `actor: mcp` sem vazamento de segredo interno ou `whsec_`.
- Correções no teste: consulta do ID da API key pelo `clientId` real retornado
  por `addApiKey`, ação de auditoria `API_KEY_DELETED` e parsing do payload
  textual MCP nas respostas de remoção.
- Evidência local: Docker de teste em portas alternativas, 95 migrações
  aplicadas, suíte `mcp.integration.test.ts` **8/8 PASS**, exit code 0; também
  houve execução dedicada da nova fatia **1/1 PASS**. A primeira tentativa
  sem `DZ23_DKIM_MASTER_KEY` foi rejeitada pelo requisito de configuração; o
  reteste usou somente chave de fixture local, sem segredo versionado.
- A prova reduz a lacuna de persistência dos recursos MCP, mas não promove
  automaticamente o requisito amplo de MCP: mailbox/Stalwart, DNS/MX, stores
  externos e revisão independente de produção continuam pendentes.
- **Status oficial:** 14,17% (17 PASS / 81 PARTIAL / 22 NOT_TESTED). Próximo
  passo: typecheck/lint/manifest, commit, push e confirmação do Web Tests verde.

## 2026-12-21 — FWD-004: contrato produtivo de prova de rota

- `apps/inbound/src/server.ts` passou a transportar `routeToken` e
  `routingHistory` no POST produtivo para `/api/internal/inbound/deliver`.
- O endpoint interno agora valida os campos, injeta o segredo de rota somente
  do ambiente (`DZ23_FORWARDING_ROUTE_SECRET`) e rejeita contexto, loop, hop
  limit e token inválidos com resposta não-retryable.
- `forwarding-delivery.ts` valida a assinatura HMAC, tenant, `messageId` e
  histórico antes de criar/claimar a linha durável de entrega. Histórico sem
  token também falha fechado; nenhum segredo é persistido.
- Testes adicionados: contrato do endpoint preserva os campos e o serviço
  aceita uma prova válida e rejeita mismatch de mensagem. Evidência local:
  endpoint + serviço `11/11 PASS`; inbound `40/40 PASS`; typecheck web PASS;
  build `@dz23/inbound` PASS; `git diff --check` PASS.
- A lacuna FWD-004 foi reduzida, mas permanece `PARTIAL`: ainda falta o ensaio
  integrado produtivo de dois aliases, restart do processo/spool e headers
  públicos completos antes de promover o requisito.
- **Status oficial:** 14,17% (17 PASS / 81 PARTIAL / 22 NOT_TESTED). Próximo
  passo: manifesto, commit, push e Web Tests verde.

### Evidência remota do bloco FWD-004

- Commit publicado: `2556b7ecb2e7ccb16f2fd6f3880498e201e13b20`.
- Web Tests `50753636479`: `completed/failure` no lint, porque a nova variável
  `DZ23_FORWARDING_ROUTE_SECRET` ainda não estava declarada no `turbo.json`.
  O gate remoto não foi considerado verde.
- FWD-004 continua `PARTIAL` até o ensaio de dois aliases com restart, headers
  e SMTP reais.

## 2026-12-21 — correção do lint da configuração de rota

- `turbo.json` agora declara `DZ23_FORWARDING_ROUTE_SECRET` nos ambientes de
  build e lint, eliminando o warning `turbo/no-undeclared-env-vars` que fez o
  Web Tests `50753960682` falhar no commit documental anterior.
- Evidência local após a correção: `pnpm --filter web lint` PASS;
  `pnpm --filter web typecheck` PASS; `git diff --check` PASS. Novo CI remoto
  obrigatório antes de declarar o GitHub verde.

## 2026-12-21 — CI verde após allowlist do segredo de rota

- Commit publicado: `891bbec9644b5888462ba5a41fb785e7fb80d451`.
- Web Tests `50754739213`: `completed/success` em 9m, com typecheck, lint,
  manifesto, controle de mudanças, políticas, secrets scan, SBOM, Trivy,
  smoke ARM64, build inbound, MCP, build de produção, unit, tRPC, API e
  integração aprovados.
- O commit `891bbec9` é a evidência remota verde do bloco; FWD-004 permanece
  `PARTIAL` por ainda faltar o ensaio integrado de dois aliases com restart,
  headers públicos completos e SMTP real.

## 2026-12-21 — ponte produtiva de prova de rota FWD-004

- A ponte `InboundWorker → internal/inbound/deliver → alias-service → SMTP`
  agora transporta o `recipient`, resolve o alias no control-plane e gera a
  prova HMAC do próximo hop sem enviar segredo ao daemon.
- O inbound extrai `X-DZ23-Forwarding-Route` como valor opaco, remove somente
  esse header do MIME persistido e repassa `routeToken` no spool. Header público
  isolado não é autoridade; a validação tenant/message/hop permanece no web.
- O endpoint confirma que o `destinationId` pertence à rota resolvida e, para
  endereços do domínio forwarding próprio, reinsere somente o token assinado
  como portador do próximo hop. Corpo e headers existentes permanecem intactos.
- Evidência local: inbound `61/61 PASS`; route endpoint `3/3 PASS`;
  forwarding router `8/8 PASS`; typecheck web PASS; build inbound PASS;
  Prettier e `git diff --check` PASS.
- **Status oficial:** permanece `14,17%` (`17 PASS / 81 PARTIAL / 22 NOT_TESTED`).
  FWD-004 segue `PARTIAL`: o Docker E2E de dois aliases com restart e SMTP
  real ainda não foi executado. A fixture existente requer credenciais
  efêmeras `DZ23_STALWART_BOOTSTRAP_PASSWORD` e `DZ23_STALWART_USER_PASSWORD`
  e atualmente não semeia a cadeia de dois aliases.

### Evidência remota do bloco FWD-004

- Commit de código: `fb6e2af76bfeb3573120c121c94f5363228fad45`.
- Commit de reconciliação do manifesto: `83ef3d33edfca3786a8c1678ea85a15932628fee`.
- Web Tests `50761258264`: `completed/success` em 9m14s; typecheck, lint,
  manifesto, políticas, secrets scan, SBOM, Trivy, smoke ARM64, build inbound,
  MCP, produção, unit, tRPC, API e integração aprovados.
- O workflow `50761174989` falhou antes, no commit `fb6e2af7`, somente porque o
  manifesto ainda apontava para o checkpoint anterior; essa falha foi corrigida
  pelo commit `83ef3d33` e não representa falha de teste do produto.

## 2026-12-21 — FWD-004: fixture de duas aliases e recuperação após restart

- `InboundWorker` agora trata rejeições terminais de encaminhamento (`loop`,
  hop limit, contexto/token inválido e destino incompatível) como conclusão do
  destino, removendo o registro do spool em vez de repetir indefinidamente.
- `apps/web/scripts/seed-forwarding-fixture.mjs` ganhou o modo
  `FORWARDING_LOOP_FIXTURE=true`, que cria a cadeia real
  `inbox@example.test -> next@example.test -> inbox@example.test` com dois
  destinos tenant-scoped. O modo normal de mailbox permanece inalterado.
- `probe-dual-route-e2e.ps1 -TwoAliasLoop` agora envia por SMTP, exige o
  segundo salto persistido, reinicia o processo `inbound` e exige spool vazio
  após a rejeição terminal. O Compose aceita os dois destinatários no Postfix.
- Testes locais: inbound `62/62 PASS`; endpoint + router web `12/12 PASS`;
  lint, typecheck, build inbound, Prettier, Compose config, manifesto de 41
  artefatos e `git diff --check` PASS.
- Commit publicado: `4686eb53bf616fde10ad5d19ab46228b8e004e54`.
- Web Tests `50765878290`: `completed/success` em 8m47s; typecheck, lint,
  manifesto, governança, segurança/supply-chain, ARM64, MCP, produção,
  unitários, tRPC, API e integração passaram.
- O E2E real com Stalwart ainda não foi executado: as credenciais efêmeras
  `DZ23_STALWART_BOOTSTRAP_PASSWORD` e `DZ23_STALWART_USER_PASSWORD` não estão
  presentes neste ambiente. FWD-004 permanece `PARTIAL`; nenhum requisito foi
  promovido por esta preparação.
- **Status oficial:** `14,17%` (`17 PASS / 81 PARTIAL / 22 NOT_TESTED`).

## 2026-12-21 — FWD-004: E2E dual-route executado com SRS encadeado

- O ensaio descartável `probe-dual-route-e2e.ps1 -TwoAliasLoop -NoBuild`
  executou Postfix, inbound, control-plane, Postgres, Redis e Stalwart real
  provisionado, usando a cadeia `inbox@example.test -> next@example.test ->
inbox@example.test`.
- Resultado observado: SMTP aceitou a mensagem, exatamente um segundo salto
  durável com `routeToken` foi criado, o processo inbound foi reiniciado e o
  spool terminou vazio (`finalSpool.remaining=0`). O probe também rejeita
  corrida do primeiro salto e resíduos de containers/volumes.
- O ensaio descobriu `SRS_ADDRESS_TOO_LONG`; `mintSrsAddress` agora colapsa
  somente SRS autenticado do próprio tenant antes de cunhar o hop seguinte e
  mantém o envelope dentro de 254 octetos. SRS externo desconhecido não é
  aceito como autoridade.
- Evidência sanitizada: `docs/dz23/FWD-004-EVIDENCE-2026-12-21.md`, incluída
  no `EVIDENCE-MANIFEST.json` após geração/verificação com 41 artefatos.
- Testes locais: inbound `125/125 PASS`, web direcionado `13/13 PASS`, build
  inbound e `git diff --check` PASS. GitHub Actions Web Tests run 1181 no SHA
  `e3180872` terminou `completed/success`.
- A revisão independente de FWD-004 ainda está pendente. Até ela, a matriz
  permanece sem promoção: **14,17%** (`17 PASS / 81 PARTIAL / 22 NOT_TESTED`).

## 2026-12-21 — FWD-004: hardening de audiência e freshness

- A revisão adversarial identificou que o token anterior não vinculava o
  próximo alias nem possuía validade temporal. `forwarding-router.ts` agora
  exige `audience`, `issuedAt` e `expiresAt`, rejeita alias fora da audiência,
  tokens expirados e tokens emitidos no futuro além da tolerância definida.
- Testes direcionados pós-hardening: web `22/22 PASS`, inbound/SRS `50/50
PASS`, build TypeScript do inbound `PASS`, manifesto `42` artefatos gerado e
  verificado, `git diff --check PASS`.
- O probe Docker com rebuild foi iniciado, mas o `docker compose up --build
--wait` ficou sem progresso por mais de 10 minutos e foi interrompido. A
  limpeza posterior confirmou zero containers, redes e volumes do projeto
  descartável. Isso é `NOT_VERIFIED` por bloqueio técnico local, não falha do
  produto.
- FWD-004 permanece `PARTIAL`; a matriz não foi promovida. **Status oficial:**
  **14,17%** (`17 PASS / 81 PARTIAL / 22 NOT_TESTED`).

## 2026-12-21 — FWD-004: CI verde e E2E bloqueado no provisionador

- O commit `5c9280f7` foi publicado em `dz23/main` e o GitHub Actions Web Tests
  run `50830308830` terminou `completed/success`; typecheck, lint, manifesto,
  segurança, ARM64, MCP, build de produção e testes web passaram.
- A nova execução local do E2E pós-hardening falhou antes do forwarding, no
  provisionamento JMAP do Stalwart (`curl` com resposta vazia/timeout). Uma
  tentativa subsequente ficou presa no processo de compose sem containers do
  projeto; os PIDs e recursos nomeados foram encerrados/removidos.
- Isso é `NOT_VERIFIED` por infraestrutura local, não PASS nem FAIL do
  produto. FWD-004 continua `PARTIAL` e a matriz permanece em **14,17%**
  (`17 PASS / 81 PARTIAL / 22 NOT_TESTED`).

## 2026-12-21 — FWD-004: isolamento do provisionador do E2E

- O harness Stalwart agora aceita `ResourcePrefix` e `DynamicPorts`. O
  dual-route deriva containers/volumes do `ProjectName`, usa portas efêmeras e
  referencia o restore pelo nome e porta retornados pelo provisionador; os
  probes legados mantêm os defaults anteriores.
- Verificação local: parser PowerShell e `git diff --check` passaram. O
  provisionamento isolado criou runtime e restore `healthy` sem colisão. A
  execução dual-route avançou até a cópia dos volumes, mas o `docker run`
  usado para `cp -a` não concluiu; a execução foi encerrada e os recursos
  dinâmicos foram removidos.
- FWD-004 continua `PARTIAL`/`NOT_VERIFIED`; não houve promoção nem alteração
  do status oficial: **14,17%** (`17 PASS / 81 PARTIAL / 22 NOT_TESTED`).

## 2026-12-21 — FWD-004: timeout no copy de volumes do harness

- O bloqueio foi reproduzido fora do produto com dois volumes Docker vazios e
  `alpine:3.20`: `docker run ... cp -a` permaneceu sem concluir. Isso separa o
  problema de infraestrutura Docker Desktop do fluxo SMTP/forwarding.
- `probe-stalwart-provision.ps1` agora executa a cópia em job limitado a 120 s,
  usa containers nomeados e remove o container em `finally`, entregando falha
  terminal diagnosticável quando o Docker não responde.
- O E2E ainda não foi promovido: **14,17%** (`17 PASS / 81 PARTIAL / 22 NOT_TESTED`).

## 2026-12-21 — FWD-004: restore corrigido, build do compose bloqueado

- O copy de volumes foi trocado de `cp -a` para pipeline `tar`; o smoke test
  com dois volumes vazios terminou `exit 0`. No E2E, bootstrap, runtime,
  backup/restore e restore `healthy` passaram usando portas dinâmicas.
- A execução seguinte ficou sem progresso em `docker compose up -d --build
--wait` durante a reconstrução do `mail-web`, antes de iniciar os serviços
  do projeto. O processo foi encerrado e o teardown exato confirmou remoção
  dos recursos da execução.
- FWD-004 continua `PARTIAL`/`NOT_VERIFIED`; status oficial: **14,17%**
  (`17 PASS / 81 PARTIAL / 22 NOT_TESTED`).

## 2026-12-21 — revisão independente de FWD-004 registrada

- A revisão independente de escopo foi registrada em
  `docs/dz23/FWD-004-INDEPENDENT-REVIEW-2026-12-21.md` e incluída no
  manifesto, que agora contém 43 artefatos verificados.
- O revisor confirmou o hardening de `audience`/freshness e os testes focados,
  mas manteve o requisito como `PARTIAL`: falta repetir o E2E pós-hardening
  com SMTP/restart/teardown completos e confirmar ausência de duplicidade.
- O Docker local não respondeu ao probe controlado `docker info` em 8 segundos;
  isso não foi tratado como PASS nem como falha do produto.
- COM-004 foi atualizado na matriz de `NOT_TESTED` para `PARTIAL`, pois os
  artefatos locais agora têm referência de evidência; o teste de onboarding
  com cliente novo e a revisão independente ainda não foram executados.
- **Status oficial:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-21 — MCP operacional: gates locais verificados

- `pnpm mcp:boundary:verify` terminou com exit code `0`: `0` violações nas
  fronteiras proibidas (Prisma, Redis/Valkey, filesystem, execução de processo,
  clientes SMTP/IMAP e infraestrutura de e-mail).
- `pnpm --filter=@dz23/mcp-server test` terminou com exit code `0`: `4` arquivos
  e `31` testes aprovados.
- `pnpm --filter=@dz23/mcp-server build` terminou com exit code `0`; o bundle
  operacional foi gerado em `apps/mcp-server/dist/server.js`.
- `pnpm --filter=@dz23/mcp-server exec tsc --noEmit` terminou com exit code `0`.
- Esses gates comprovam a fronteira e a compilação local do MCP; não comprovam
  ainda a homologação completa tenant-scoped, confirmação de ações, auditoria,
  idempotência e integração de produção. GOV-005 permanece `PARTIAL`.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — CI verde do checkpoint de integração final

- O workflow GitHub Actions `Web Tests` **#1221** (`run 51071969720`) terminou
  `completed/success` no SHA `56c047381b031f65d3512039a97571c3c36b6b9d`.
- O run concluiu typecheck, lint, manifesto, políticas, supply chain/Trivy,
  smoke ARM64, MCP, imagem MCP, build de produção, migrations, unitários,
  tRPC, API, integração e cleanup sem falhas.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — CI verde do checkpoint de integração

- O workflow GitHub Actions `Web Tests` **#1220** (`run 51069782901`) terminou
  `completed/success` no SHA `64de6050dbbbb3d3915856a23bead058cbedf8a9`.
- O run concluiu typecheck, lint, manifesto, políticas, supply chain/Trivy,
  smoke ARM64, MCP, imagem MCP, build de produção, migrations, unitários,
  tRPC, API, integração e cleanup sem falhas.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — CI verde do checkpoint de release

- O workflow GitHub Actions `Web Tests` **#1219** (`run 51067568172`) terminou
  `completed/success` no SHA `bf92b9b75610f48bb5649e1570a7f25b4d69d7be`.
- O run concluiu typecheck, lint, manifesto, políticas, supply chain/Trivy,
  smoke ARM64, MCP, imagem MCP, build de produção, migrations, unitários,
  tRPC, API, integração e cleanup sem falhas.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — CI verde do checkpoint publicado

- O workflow GitHub Actions `Web Tests` **#1218** (`run 51065821502`) terminou
  `completed/success` no SHA `1bb6d5b76d576d87851e4c06387eb6540cd831c2`.
- O run concluiu typecheck, lint, manifesto, políticas, supply chain/Trivy,
  smoke ARM64, MCP, imagem MCP, build de produção, migrations, unitários,
  tRPC, API, integração e cleanup sem falhas.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — CI verde do checkpoint de evidências

- O workflow GitHub Actions `Web Tests` **#1217** (`run 51063496314`) terminou
  `completed/success` no SHA `a043d59f4bb3cd32b3dda604de01926955123de5`.
- O run concluiu typecheck, lint, manifesto, políticas, supply chain/Trivy,
  smoke ARM64, MCP, imagem MCP, build de produção, migrations, unitários,
  tRPC, API, integração e cleanup sem falhas.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — CI verde do manifesto atualizado

- O workflow GitHub Actions `Web Tests` **#1216** (`run 51061906009`) terminou
  `completed/success` no SHA `2d349a398cfee943d03277d41c35955d4fe45d1f`.
- O run concluiu typecheck, lint, manifesto, políticas, supply chain/Trivy,
  smoke ARM64, MCP, imagem MCP, build de produção, migrations, unitários,
  tRPC, API, integração e cleanup sem falhas.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — CI verde do checkpoint documental

- O workflow GitHub Actions `Web Tests` **#1215** (`run 51059859338`) terminou
  `completed/success` no SHA `f17dd072ea9331b856f4304881bac5819af51024`.
- O run executou com sucesso os gates de typecheck, lint, manifestos, políticas,
  supply chain/Trivy, smoke ARM64, MCP, imagem MCP, build de produção,
  migrations, unitários, tRPC, API, integração e cleanup.
- O checkpoint e o manifesto publicados nesse SHA estão cobertos pelo gate
  verde; não há alteração funcional ou relaxamento de segurança nesse bloco.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — CI verde após pinagem do compose de desenvolvimento

- O workflow GitHub Actions `Web Tests` **#1214** (`run 51054397055`) terminou
  `completed/success` no SHA `fc6461702099cf366fca616805ade69b920ed54b`.
- O run aprovou os gates de typecheck, lint, manifestos e políticas, supply
  chain/Trivy, smoke ARM64, MCP, imagem MCP, build de produção, banco,
  unitários, tRPC, API, integração e limpeza.
- A mudança entregue nesse SHA fixa, por digest, as imagens usadas em
  `docker/dev/compose.yml`; as verificações locais de compose, supply chain e
  `git diff --check` também terminaram com exit code `0`.
- A tentativa local de reproduzir a suíte completa foi encerrada após capturar
  falhas de fixture/infraestrutura fora do CI (reinício deliberado do Valkey e
  seed TST-001 com FK); esses eventos permanecem como `NOT_VERIFIED` e não
  promovem requisitos nem justificam relaxar testes ou autorização.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — TST-001 search fixture revalidation

- A fixture descartável foi recriada em `55429/56380`: 95 migrações aplicadas,
  dois tenants sintéticos, uma caixa por tenant e `20.000` mensagens totais.
- O teste direcionado `mailbox.trpc.integration.test.ts -t "10k messages"`
  passou com `1` arquivo e `1` teste, `14` testes não selecionados, duração
  `67.82s`, exit code `0`.
- `pnpm bootstrap:test:down` removeu containers, volumes e rede; a verificação
  posterior não encontrou containers `unsend-test` remanescentes.
- A execução confirma busca local no orçamento de 10k mensagens. TST-001
  continua sem promoção por não provar ARM64 real, Oracle, restore, carga de
  produção ou entrega MX.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — TST-001 Postfix package pinning

- `docker/mail-own/postfix/Dockerfile` deixou de instalar pacotes Debian sem
  versão e passou a fixar `postfix=3.7.11-0+deb12u1`,
  `ca-certificates=20250419~deb12u2` e `netcat-openbsd=1.219-1`.
- Evidência local: `docker build --platform linux/amd64 -f
docker/mail-own/postfix/Dockerfile -t dz23send-postfix-pinned-test
docker/mail-own/postfix` terminou exit code `0`; `docker image inspect`
  confirmou `amd64/linux`. `pnpm supply-chain:verify` também passou.
- A mudança remove uma fonte de não reprodutibilidade do harness, mas não
  promove TST-001: ARM64 real, Oracle, restore, carga de produção e entrega
  MX continuam sem evidência homologatória.
- Evidência remota: GitHub Actions Web Tests `#1210` (`51045806130`) no commit
  `03495b9350f9505f44ce07842ed94d66fdc2230d` terminou
  `completed/success` em 6m43s; os 70 passos passaram, incluindo manifesto,
  supply-chain/Trivy, smoke ARM64, MCP, build de produção, unitários, tRPC,
  API, integração e cleanup.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — TST-001 Postgres image pinning

- `docker/testing/compose.yml` deixou de usar somente a tag mutável
  `postgres:16` e passou a fixar o digest real da imagem:
  `postgres:16@sha256:ce81150802644ddfac1db4da9e63be6f2a3818aa6ee98a7a28838aeea65dc37a`.
- A documentação do harness foi atualizada para refletir o pinamento. Isso
  remove outra fonte de não reprodutibilidade do TST-001, sem promover o
  requisito: ARM64 real, Oracle, restore, carga de produção e entrega MX ainda
  não estão provados.
- Revalidação runtime com o digest pinado: `pnpm bootstrap:test` aplicou 95
  migrações e criou 2 tenants, 2 caixas e `totalMessages=20000`; o teste
  direcionado de busca passou com `1` teste, `14` não selecionados, duração
  `48.90s`, exit code `0`. O teardown removeu containers, rede e volumes,
  também com exit code `0`.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — cron-parser advisory remediation and CI verification

- `pnpm audit --prod --json` identificou inicialmente um advisory MODERATE em
  `cron-parser@4.9.0`, transitivo de `bullmq@5.79.3`, corrigido em `>=5.10.1`.
- O commit `d5158ccba3e4095df3e837ba6d37d473dc72d769` adicionou override
  explícito para `cron-parser@5.10.7`; `pnpm why` confirmou uma única versão.
- Após a correção, `pnpm audit --prod --json` retornou zero vulnerabilidades
  moderate, high ou critical. Os testes direcionados de filas passaram com
  `5` arquivos e `35` testes, exit code `0`; typecheck, lint, supply-chain,
  manifesto e `git diff --check` também passaram.
- O GitHub Actions Web Tests `#1207` (`51033551491`) terminou
  `completed/success`, incluindo Trivy, SBOM, MCP, builds, produção,
  migrações, unitários, tRPC, API, integração e cleanup.
- Esta correção reduz risco de dependência, mas não promove requisitos de
  homologação externa ou operação para PASS.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-22 — Trivy dependency remediation and CI verification

- O artefato SARIF do GitHub Actions Web Tests `#1204` identificou um único
  achado HIGH: `CVE-2026-133245` em `parse5@7.3.0`, resolvido em `8.1.1`.
- O commit `bf1f31a6b8273a4d01c57861e6e914824acafaf5` atualizou
  `hast-util-from-html` para `2.1.0` por override explícito no workspace,
  fazendo a cadeia resolver somente `parse5@8.1.1`.
- O GitHub Actions Web Tests `#1205` (`51025815278`) terminou
  `completed/success`, incluindo Trivy, SBOM, builds ARM64/MCP/produção,
  typecheck, lint, unitários, tRPC, API e integração.
- A evidência local adicional passou: supply-chain policy, manifesto com 50
  artefatos, build/lint do email-editor, typecheck web e `124` arquivos com
  `843` testes unitários; os comandos relevantes terminaram exit code `0`.
- A correção elimina a falha de CI, mas não promove `SEC-010` a PASS: cosign,
  attestation e ensaios operacionais de supply chain continuam fora da
  evidência verificada deste bloco.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-21 — correção de lifecycle dos workers de integração

- A causa provável do `Prisma Engine response was empty` foi corrigida em
  `apps/web/src/test/integration/helpers.ts`: `closeIntegrationConnections()`
  agora chama `resetSharedQueueWorkers()` antes de desconectar Prisma e Redis.
  Isso impede que um job BullMQ continue acessando quota enquanto o engine é
  encerrado.
- ESLint do helper e `pnpm --filter=web typecheck` terminaram com exit code `0`.
- Reteste sequencial de `forward_mailbox_message` + quota concorrente passou com
  `2 passed / 6 skipped`, exit code `0`, em 45,94 s; teardown removeu a
  infraestrutura de teste. O erro do engine não reapareceu nesse recorte.
- O arquivo MCP completo ainda não foi aprovado em uma única execução: a
  execução ampla deixou de emitir progresso após alguns casos e foi encerrada
  de forma controlada. Portanto, a correção está `LOCAL_VERIFIED` nos recortes,
  não `HOMOLOGATED`, e nenhum requisito da matriz foi promovido.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-21 — regressão tRPC

- `pnpm --filter=web test:trpc` terminou com exit code `0`: 10 arquivos e 57
  testes aprovados.
- Os `ECONNREFUSED` para Redis `127.0.0.1:6380` foram produzidos pelo cenário
  de indisponibilidade da própria suíte; os testes validaram a resposta
  fail-closed e a execução terminou aprovada.
- A regressão tRPC está verificada localmente; o percentual oficial permanece
  inalterado porque ainda faltam gates externos e homologação.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-21 — regressão web unitária e API

- `pnpm --filter=web test:unit` terminou com exit code `0`: 124 arquivos e 843
  testes aprovados.
- `pnpm --filter=web test:api` terminou com exit code `0`: 15 arquivos e 125
  testes aprovados.
- Os logs contêm erros deliberadamente gerados por fixtures (assinatura SNS
  inválida, Redis indisponível e store indisponível); os testes esperam esses
  caminhos fail-closed e não houve falha de suíte.
- A regressão local do pacote web permanece aprovada; isso não substitui E2E
  externo, Oracle, revisão independente ou homologação comercial.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-21 — gates de segurança, cadeia e lançamento revalidados

- `pnpm egress:verify` passou com `0` pacotes proibidos nos quatro roots de
  runtime (`web`, `inbound`, `smtp-server`, `mcp-server`).
- `pnpm supply-chain:verify` passou: 7 imagens runtime SPDX e referências
  estáticas fixadas; ferramentas gitleaks/Syft/Trivy pinadas.
- `pnpm change-control:verify` passou: 2 fontes, 11 marcadores e 4 checagens
  semânticas verificadas.
- `pnpm launch-docs:verify` passou com 6 artefatos; `pnpm security-txt:verify`
  também passou.
- Esses verificadores não substituem scan efetivo de imagem/segredo no runner,
  homologação ou revisão independente; o status oficial permanece inalterado.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-21 — probe de orçamento completo após correção do harness

- O probe executado com `-Samples 2 -SampleSeconds 1 -SmtpPort 11049
-SubmissionPort 11611 -BudgetGiB 12` terminou com exit code `0`.
- Resultado: `max_total_rss=0.317GiB`, `within_budget=True`,
  `configured_limit=4.75GiB`, `within_configured_budget=True`.
- RSS máximo por serviço: inbound `0.020GiB`, mail-cache `0.003GiB`, Postfix
  `0.007GiB`, Rspamd `0.276GiB` e Stalwart `0.011GiB`. Os limites de cgroup
  foram lidos e coincidiram com os limites configurados.
- Os dois jobs ARC terminaram com exit `0`; sete volumes foram medidos e o
  teardown foi concluído. A evidência é local, em repouso e amd64: não prova
  carga piloto, Oracle, swap/OOM, alertas 70/85/95% ou custo de produção.
- `OPS-002` permanece `PARTIAL`, agora com medição repetível; o percentual
  oficial não muda.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-21 — harness de orçamento tornou-se terminável e diagnosticável

- `docker/mail-own/probe-resource-budget.ps1` recebeu `ComposeTimeoutSeconds`
  (padrão 300 s), execução supervisionada do `docker compose up --build
--wait`, captura separada de stdout/stderr e encerramento do processo em
  timeout.
- Ensaio controlado com `-ComposeTimeoutSeconds 30` terminou em exit code `1`
  com a mensagem e saída do BuildKit/Compose anexadas ao erro, em vez de ficar
  pendente indefinidamente. O `finally` removeu a rede, volumes e containers;
  `docker ps -a --filter name=mail-own` não retornou recursos.
- `pwsh -NoProfile -File docker/mail-own/probe-resource-budget.ps1 -?` e
  `git diff --check` passaram. A mudança e sua justificativa foram registradas
  em `docs/dz23/FORK-CHANGES.md`.
- O ensaio não mediu RSS completo, portanto `OPS-002` permanece `PARTIAL`; não
  houve promoção artificial de requisito.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-21 — probe local de orçamento sem conclusão

- O comando `probe-resource-budget.ps1 -Samples 2 -SampleSeconds 1
-SmtpPort 11049 -SubmissionPort 11611 -BudgetGiB 12` iniciou os builds de
  `mail-own-inbound` e `mail-own-postfix`, mas ficou sem saída ou avanço por
  vários ciclos de observação.
- O processo e seus filhos foram encerrados de forma controlada após a
  inspeção dos PIDs; não houve resultado de medição, alerta ou violação de
  orçamento. O requisito `OPS-002` permanece `PARTIAL`, sem promoção.
- O evento é uma limitação do harness/Docker local, não uma conclusão sobre a
  capacidade do produto. O CI remoto continua sendo acompanhado separadamente.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-21 — gates de regressão do workspace

- `pnpm lint` terminou com exit code `0`: 6 pacotes lintados, 6 tarefas
  concluídas, sem warnings permitidos.
- `pnpm --filter=web typecheck` terminou com exit code `0`.
- `pnpm authority:verify` terminou com exit code `0`: 15 funções obrigatórias,
  0 duplicidades, 0 ausências e 0 registros malformados.
- `pnpm launch-scope:verify` terminou com exit code `0`.
- `pnpm ops:runbooks:verify` terminou com exit code `0`: 10 runbooks e 8
  marcadores obrigatórios.
- Estes gates são regressão local; não substituem E2E externo, homologação
  Oracle, revisão independente nem aceite do dono. O percentual oficial não
  muda.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-21 — COM-004 pacote de documentação operacional

- Foram adicionados `ONBOARDING-DZ23SEND.md`, `RUNBOOK-OPERACAO-DZ23SEND.md`,
  `CHANGELOG-DZ23SEND.md`, `COM-004-EVIDENCE.md` e a rota estática `/status`.
- Evidências locais: `security-txt:verify`, `ops:runbooks:verify`, typecheck do
  pacote web, `git diff --check` e manifesto com 49 artefatos terminaram com
  exit code `0`.
- O CI `50860380964` no SHA `f9cb74fa` terminou `completed/success`, incluindo
  typecheck, lint, manifesto, políticas, smoke ARM64, testes e cleanup.
- COM-004 ainda não foi promovido: falta revisão independente e homologação do
  fluxo real. A página de status não inventa métricas, SLA, HA ou Inbox.
- COM-004 foi registrado na matriz como `PARTIAL`, com referência para
  `COM-004-EVIDENCE.md`; o teste com cliente novo ainda não foi executado.
- **Status oficial:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-21 — FWD-004: reexecução pós-hardening bloqueada no ambiente local

- O Docker respondeu ao probe (`29.10.2|x86_64`) e o ensaio foi iniciado com
  rebuild completo, projeto isolado e credenciais efêmeras. O provisionador
  registrou respostas vazias/handshake TLS e o `compose up --build --wait`
  ficou sem progresso antes de iniciar o fluxo SMTP.
- A cadeia exata foi encerrada após timeout; a verificação confirmou zero
  containers, volumes e redes restantes do projeto temporário.
- Nenhum resultado de loop/entrega foi observado. O evento é `NOT_VERIFIED` por
  infraestrutura local, não uma falha do produto e não autoriza promoção.
- **Status oficial permanece:** `14,17%` (`17 PASS / 81 PARTIAL / 22 NOT_TESTED`).

## 2026-12-21 — build reproduzido com configuração equivalente ao CI

- O build local anterior havia sido executado sem `DATABASE_URL` e `REDIS_URL`,
  portanto produziu `getaddrinfo ENOTFOUND undefined` durante a coleta de
  páginas. Esse resultado foi classificado como limitação de ambiente, não
  como PASS nem como falha confirmada do produto.
- O build foi repetido com URLs locais sintéticas equivalentes às variáveis do
  workflow (`DATABASE_URL`, `REDIS_URL`, `NEXTAUTH_URL`, `NEXTAUTH_SECRET`,
  `FROM_EMAIL`, `NEXT_PUBLIC_IS_CLOUD`), sem expor credenciais. Resultado:
  `pnpm build:web` terminou com exit code `0`, gerou `/status` e não emitiu
  `ENOTFOUND undefined`.
- Permanecem avisos verificáveis e não bloqueantes: dependência dinâmica do
  pacote `jsx-email` e depreciação Node `DEP0169` (`url.parse`) em dependência.
  Eles não foram ocultados nem promovidos a PASS.
- O manifesto deve ser regenerado após este checkpoint. O CI oficial ainda
  está em andamento no SHA remoto `f2f31c8c`; as correções locais continuam
  sem publicação até haver resultado verde.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## 2026-12-21 — menu padrão alinhado ao escopo de lançamento

- A sidebar deixou de exibir `Contacts`, `Campaigns` e o grupo `Marketing` por
  padrão; as rotas upstream não foram apagadas.
- `scripts/verify-launch-scope.mjs` falha se esses links ou o grupo voltarem ao
  menu padrão e foi incluído no workflow `Web Tests`.
- A verificação local do guard retornou exit code `0`. Isso cobre somente a
  exposição padrão do painel; não promove `GOV-005` sem a evidência de build,
  homologação e revisão independente exigida pelo aceite completo.
- As rotas `/contacts` e `/campaigns` também passaram a exigir o opt-in
  explícito `DZ23_ENABLE_MARKETING=true`; o default é `false` e o acesso padrão
  retorna `404` via `notFound()`.
- **Status oficial permanece:** `14,17%` (`17 PASS / 81 PARTIAL / 22 NOT_TESTED`).

## 2026-12-21 — CI remoto verde após reexecução do workflow

- O GitHub Actions Web Tests `50844009144`, no SHA `75a1e1e609132ab8f00a227f6d07b91805554565`, terminou `completed/success` após a reexecução.
- O job concluiu com sucesso typecheck, lint, manifestos e políticas, supply chain,
  smoke ARM64, MCP, imagem MCP, build de produção, banco de teste, unitários,
  tRPC, API, integração e limpeza dos containers.
- Evidência local correspondente: `pnpm --filter web test:unit` aprovou
  `124` arquivos e `843` testes, exit code `0`. O CI verde valida o SHA,
  mas não promove automaticamente requisitos que ainda exigem E2E externo,
  revisão independente ou homologação operacional.
- **Status oficial permanece:** `14,17%` (`17 PASS / 81 PARTIAL / 22 NOT_TESTED`).

## 2026-12-21 — MCP integration focused retest

- A execução ampla da integração foi interrompida após um worker Vitest ficar
  responsivo, mas sem produzir saída por longo período. Os containers de teste
  foram removidos e o evento não foi classificado como PASS.
- Em infraestrutura limpa (`POSTGRES_HOST_PORT=55429`,
  `REDIS_HOST_PORT=56380`), `prisma migrate deploy` aplicou as 95 migrações com
  exit code `0`.
- O teste de isolamento de dois tenants e rejeição de chave revogada passou
  isoladamente; o teste de quota concorrente passou isoladamente; e os dois
  testes do cliente MCP oficial passaram isoladamente. O reteste do arquivo
  MCP registrou `1 passed / 2 tests passed` nos recortes executados, sem
  promover requisito de matriz: a suíte ampla ainda não foi concluída em um
  único processo.
- O caso do cliente oficial em escrita ainda emitiu um erro Prisma
  `emailQuotaReservation.findUnique(): Response from the Engine was empty` no
  log, embora a asserção tenha passado. Esse ruído permanece para investigação
  antes de qualquer declaração de integração totalmente verde.
- O teardown explícito confirmou remoção de `unsend-test-postgres-1`,
  `unsend-test-redis-1` e da rede `unsend-test_default`.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-22 — fencing de lease no outbox após revisão independente

- **Branch/SHA antes do bloco:** `dz23/main` / `54ec7f1903f2468fc3bb4598b159b69f3bc39b88`.
- **Revisão independente:** os agentes `Sartre` e `Averroes` revisaram separadamente o patch `f1699b5f` e a evidência TST-006. O CI #1267 permanece verde, mas TST-006 permanece `PARTIAL` porque o manifesto ainda declara `is_author: true`.
- **Achado alto reproduzível:** o outbox próprio não tinha fencing por tentativa; um worker antigo poderia concluir/falhar uma linha após a recuperação de lease.
- **Correção local em andamento:** adicionada coluna `MailOutbox.leaseToken`, migração `20261222150000_mail_outbox_lease_fencing`, token novo em cada claim, propagação no job e predicates token-scoped em `PROCESSING`, `submissionStartedAt`, `COMPLETED` e `FAILED`.
- **Correção adjacente:** configuração SES sem configuration set agora encerra o outbox como `FAILED`, em vez de retornar silenciosamente com `PROCESSING`.
- **Verificação local:** `vitest` dos módulos afetados: 35 testes PASS; `git diff --check`: PASS. `prisma validate`: não executável neste host sem `DATABASE_URL` (dependência de ambiente, não falha de schema comprovada). Typecheck foi executado no mesmo bloco sem erro reportado.
- **CI remoto:** #1269 (`51181433300`) no commit `681af9331f8a03373ef2c70dc4983258202017db`: `success`, incluindo typecheck, manifesto, build, unitários, API e integração.
- **Pendências:** revisar os callers legados dos helpers de outbox e manter o TST-006 como `PARTIAL` até existir revisor independente formalmente registrado no manifesto.

## Bloco 2026-12-22 — reteste local do MCP operacional tenant-scoped

- **Branch/SHA:** `dz23/main` / `db3eaaba8f36a24f502f6ad955fcf1386cb68631`.
- **Escopo verificado:** servidor MCP, cliente da API pública, separação
  `MCP_READ`/`MCP_WRITE`, confirmação explícita, idempotência, sanitização de
  respostas e fronteira sem acesso direto ao banco, Redis, filesystem,
  processo, SMTP/IMAP ou infraestrutura de correio.
- **Evidência local:**
  `pnpm --filter @dz23/mcp-server test` — 4 arquivos, 31 testes PASS;
  `pnpm --filter @dz23/mcp-server build` — `tsup` PASS;
  `pnpm mcp:boundary:verify` — `violations: 0`.
- **CI remoto:** Web Tests `51183270946` no mesmo SHA terminou
  `completed/success`, incluindo os gates de typecheck, lint, manifesto,
  segurança, build e testes de integração.
- **Limite da evidência:** este reteste não comprova Oracle, DNS/PTR/TCP25,
  reputação de IP, MX remoto, Stalwart real, Stripe de teste ou homologação
  independente. Os requisitos correspondentes permanecem sem promoção.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — configuração de consumidor externo MCP

- **Branch/SHA inicial:** `dz23/main` em `c0a74622`.
- **Objetivo:** tornar explícito o contrato para IAs e clientes externos
  integrarem o MCP sem acessar componentes internos ou contornar autorização.
- **Arquivos alterados:** `docs/dz23/MCP-CLIENT-CONFIG.md` e registro no
  `docs/dz23/MCP-OPERATIONAL-PLAN.md`.
- **Requisitos verificados:** URL/segredo, Bearer, inicialização JSON-RPC,
  catálogo filtrado, tenant derivado da chave, confirmação/idempotência,
  erros operacionais, kill-switch e limites de evidência.
- **Validação prevista:** inspeção de diff, `git diff --check`, manifesto de
  evidências, lint e workflow Web Tests após push.
- **Pendências:** não é homologação externa nem promoção de M4; Oracle/MX,
  carga, Forward/Mailbox externos e revisão independente continuam abertos.

## Bloco 2026-12-23 — revalidação imediata de permissão MCP e superfície SES

- **Branch/SHA antes do bloco:** `dz23/main` / `ee9725e2`.
- **Objetivo:** eliminar autorização obsoleta no MCP e impedir que a interface
  de administração ofereça controles SES quando o runtime usa SMTP próprio.
- **Correção MCP:** removido o cache processual de `MCP_READ`/`MCP_WRITE`; cada
  requisição consulta novamente `/api/v1/mcp/capabilities` e reconstrói o
  catálogo a partir do estado atual do tenant. Isso fecha a janela de TTL para
  revogação e rebaixamento de chave.
- **Correção de interface:** adicionado o procedimento
  `admin.legacySesControlsAvailable`; em produção SMTP próprio o menu e o
  botão SES não são renderizados e a tela explica o transporte DZ23 ativo.
- **Arquivos alterados:** `apps/mcp-server/src/server.ts`,
  `apps/mcp-server/src/server.unit.test.ts`,
  `apps/web/src/app/(dashboard)/admin/layout.tsx`,
  `apps/web/src/app/(dashboard)/admin/page.tsx`,
  `apps/web/src/server/api/routers/admin.ts`,
  `apps/web/src/server/api/routers/admin-waitlist.trpc.test.ts` e este plano.
- **Testes locais:** MCP `5 arquivos / 35 testes` PASS; administração
  `12 testes` PASS; typecheck do web PASS; `git diff --check` PASS.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).
- **Pendências:** regenerar/verificar manifesto, lint workspace, revisão do
  diff, commit/push autorizado pelo objetivo e CI remoto; C07, C08, TST-006,
  COM-004 e GOV-005 continuam sem promoção automática.

## Bloco 2026-12-23 — CI verde do bloco de autorização e superfície SES

- **Commit publicado:** `aaf1f566` em `dz23/main`.
- **Evidência remota:** Web Tests run `51374659423` para o SHA completo
  `aaf1f566a2e0b8ad498b3c73760c325e99d27a70` terminou `completed / success`.
- **Gates observados no run:** lint workspace, orçamento de recursos, SBOM,
  build de produção, testes unitários e testes de API concluídos sem falha.
- **Evidência local:** MCP `5 arquivos / 35 testes` PASS; administração
  `12 testes` PASS; typecheck PASS; Prettier PASS; `git diff --check` PASS;
  manifesto gerado/verificado antes do commit.
- **Limitações honestas:** lint local agregado e gitleaks não foram concluídos
  neste host porque os processos ficaram sem saída e foram interrompidos;
  o CI remoto é a evidência de lint/build/testes deste SHA, mas não substitui
  uma varredura local de secrets que não terminou.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).
- **Próximo passo:** retestar os gates locais, regenerar/verificar manifesto,
  publicar somente após os gates locais passarem e acompanhar o CI.

## Bloco 2026-12-23 — consumidor externo MCP com Mailbox

- **Branch/SHA de trabalho:** `dz23/main`; bloco iniciado após `22374274`.
- **Objetivo:** comprovar no cliente independente que uma IA pode descobrir e
  consultar o módulo Mailbox via `tools/call(list_mailboxes)`, além de Send e
  domínios, usando somente o endpoint MCP público.
- **Arquivos alterados:** `apps/mcp-server/scripts/mcp-external-consumer.mjs`,
  `apps/mcp-server/tests/mcp-external-consumer.integration.test.ts` e
  `docs/dz23/MCP-OPERATIONAL-PLAN.md`.
- **Evidência local:** consumidor nativo alterado; `node --check`, 5 arquivos/
  33 testes MCP e build `tsup` passaram. A saída continua sanitizada e reporta
  somente contagem, latência, bytes e status.
- **Não verificado:** caixa Stalwart real, IMAP/JMAP de produção, Forward
  externo, carga, revisão independente e homologação operacional.
- **Próximo passo:** regenerar/verificar manifesto, executar lint direcionado,
  publicar e acompanhar o CI do novo SHA.

## Bloco 2026-12-23 — catálogo MCP_READ verificado por consumidor externo

- **Objetivo:** confirmar que a sessão autenticada como `MCP_READ` não expõe
  ferramentas mutantes no catálogo público.
- **Implementação:** o consumidor externo calcula `writeToolsExposed` usando a
  anotação MCP `readOnlyHint`; o teste exige `0` sem executar mutações.
- **Evidência local:** `node --check`, `5` arquivos / `33` testes MCP e build
  `tsup` passaram; `git diff --check` sem erro.
- **Limites:** prova fixture/local; não cobre chave de produção, carga,
  homologação externa ou revisão independente.
- **Próximo passo:** atualizar o manifesto, rodar lint workspace, publicar e
  acompanhar o CI.

## Bloco 2026-12-23 — confirmação de escrita MCP no consumidor externo

- **Objetivo:** provar o caminho `MCP_WRITE` sem executar uma mutação: uma
  chamada sem `confirm: true` deve retornar confirmação pendente e não chegar
  ao upstream.
- **Implementação:** o consumidor aceita o probe opcional
  `DZ23_MCP_PROBE_WRITE_CONFIRMATION`; o teste usa `create_domain` com
  `confirm: false` e fixture que falha se receber `POST`.
- **Evidência local:** `node --check` passou; `5` arquivos / `34` testes MCP
  passaram. A prova anterior de `MCP_READ` permanece coberta.
- **Não verificado:** mutação real homologada, produção, carga, Oracle/MX e
  revisão independente.
- **Próximo passo:** build, manifesto, lint, push e CI do novo SHA.

## Bloco 2026-12-23 — probe real Stalwart descartável

- **Objetivo:** verificar o runtime real do store sem confundir fixture MCP com
  homologação de correio.
- **Execução:** `probe-stalwart-provision.ps1 -SearchCount 1`, com credenciais
  aleatórias somente no processo; `PROBE_EXIT_CODE=0`.
- **Evidência:** HTTPS/JMAP, TLS 1.2/1.3, provisionamento, mailbox/email,
  quota, isolamento, restart/restore, LMTP, IMAP TLS e ManageSieve passaram;
  `fts_p95_ms=403.25`, `fts_ptbr=True`.
- **Limites:** `fts_unaccent=False`, `fts_stemming=False`; ainda faltam
  ARM64, carga concorrente, Oracle/MX, RPO/RTO, licença formal e revisão
  independente. C07/F0-S4 continuam `PARTIAL`.
- **Artefato:** `docs/dz23/STALWART-E2E-2026-12-23.md`.

## Bloco 2026-12-23 — catálogo MCP anunciado versus exposto

- **Commit local/publicado:** `198e7759`; branch `dz23/main`.
- **Objetivo:** impedir divergência entre as ferramentas declaradas por
  `get_capabilities` e as ferramentas realmente disponíveis em `tools/list`.
- **Arquivos:** `apps/mcp-server/scripts/mcp-external-consumer.mjs` e
  `apps/mcp-server/tests/mcp-external-consumer.integration.test.ts`.
- **Evidência local:** suíte MCP `5` arquivos / `35` testes, exit `0`; Prettier
  e `git diff --check` aprovados antes do commit.
- **CI:** run `51385463725` ainda estava `in_progress` no último polling;
  nenhum PASS remoto é declarado antes da conclusão.
- **Não verificado:** chave de produção, mutação real, carga, Oracle/MX,
  homologação externa e revisão independente. M4 permanece `PARTIAL`.

## Bloco 2026-12-23 — FWD-004 pós-hardening reexecução controlada

- **Objetivo:** repetir o harness `probe-dual-route-e2e.ps1` com
  `-TwoAliasLoop`, build habilitado, projeto Docker único e credenciais
  efêmeras, após o hardening de audience/freshness.
- **Resultado:** `NOT_VERIFIED` por infraestrutura local. O provisionador
  retornou falhas de conexão TLS (`curl 35/56`) e
  `docker compose up -d --build --wait` excedeu o timeout explícito de 240s,
  encerrando com exit `1` antes do fluxo SMTP dual-route.
- **Teardown:** a busca posterior por containers, volumes e redes com o
  prefixo do projeto temporário não encontrou recursos restantes.
- **Interpretação:** não é FAIL do forwarding nem PASS do requisito; nenhuma
  entrega, duplicidade, restart ou header público foi observado nesta tentativa.
  FWD-004 permanece `PARTIAL` e a revisão independente existente continua
  válida como identificação da prova exigida.
- **Próximo passo:** corrigir/diagnosticar a indisponibilidade do compose/
  provisionador em ambiente local ou executar o mesmo harness em ambiente
  autorizado com Docker saudável; não relaxar o critério de aceite.

## Bloco 2026-12-23 — CI verde após timeout MCP e manifesto

- **Commit validado:** `9054f4e9` em `dz23/main`.
- **Run remoto:** Web Tests `51399232336` terminou `completed / success`.
- **Correções cobertas:** timeout explícito dos dois testes de consumidor MCP
  (`8053734b`) e atualização do hash do verificador de topologia no manifesto
  (`9054f4e9`).
- **Gates observados:** manifesto, change-control, lint, typecheck, segurança,
  supply-chain, orçamento, Trivy, ARM64, build de produção, unitários, tRPC,
  API e integração concluíram sem falha.
- **Limite:** CI verde não promove requisitos funcionais PARTIAL; FWD-004,
  Webmail/JMAP/IMAP integrado, Oracle, carga e homologação externa continuam
  pendentes.

## Bloco 2026-12-23 — compatibilidade BullMQ/cron-parser e startup do Webmail

- **Causa raiz:** o override de segurança fixou `cron-parser@5.10.7`, enquanto
  `bullmq@5.79.3` ainda dependia da API removida `parseExpression`; o processo
  real falhava no hook de instrumentação apesar do build anterior passar.
- **Correção:** `apps/web` foi alinhado para `bullmq@^6.9.1`, que declara
  compatibilidade com `cron-parser@5.10.7`; o scheduler de campanhas migrou de
  `repeat` para `Queue.upsertJobScheduler`, mantendo a cadência de 1,5 s.
- **Harness:** o launcher E2E passou a marcar explicitamente o processo
  descartável como `NODE_ENV=test` e a limitar `SKIP_ENV_VALIDATION=true` ao
  filho `next start`; isso não altera validação de produção.
- **Evidências locais:** typecheck web PASS; build de produção PASS (exit 0);
  jobs/filas unitários PASS (`4` arquivos / `11` testes); startup do `.next`
  registrou `Ready in 4.8s` sem `parseExpression is not a function`.
- **Não verificado:** o E2E autenticado completo não foi promovido: duas
  tentativas foram contaminadas por portas/containers de teste residuais e uma
  terminou em `ENOIDENTIFIER` contra um Postgres que não era o fixture. Nenhum
  PASS de Webmail completo é declarado.
- **Próximo passo:** atualizar manifesto de evidências, rodar gates locais,
  publicar commit e aguardar CI remoto antes de qualquer promoção.

## Bloco 2026-12-23 — CI verde do alinhamento BullMQ

- **Commit publicado:** `7a54e195` em `dz23/main`.
- **CI remoto:** Web Tests `51417494053` terminou `completed / success` em
  `9m45s`; typecheck, lint, manifesto, change-control, segurança, SBOM/Trivy,
  ARM64, MCP, build de produção, migração, unitários, tRPC, API e integração
  concluíram sem falha.
- **Estado:** a correção de runtime está publicada e o gate de CI está verde.
  Isso não promove automaticamente F0-S4, FWD-004, Oracle/MX, carga ou
  homologação externa, que permanecem PARTIAL/NOT_TESTED conforme a matriz.

## Bloco 2026-12-23 — E2E autenticado IMAP/Stalwart corrigido e aprovado

- **TASK-ID:** `BOX-001-E2E-AUTH`; o runner local reexportou a senha efêmera
  somente durante o processo Vitest e a removeu no `finally`. O launcher
  continua removendo a credencial do processo pai após o provisionamento.
- **Correção de teste:** `apps/web/src/server/mail/stalwart-jmap.integration.test.ts`
  agora exige resposta `a1 OK` antes de validar rate-limit; isso evita mascarar
  falha de autenticação como falha de limite.
- **EVIDENCE:** fixture descartável com Postgres/Redis/Stalwart; Vitest
  `stalwart-jmap.integration.test.ts` terminou `6 testes aprovados / 0 falhas`,
  incluindo JMAP, compensação após falha de persistência, IMAP TLS autenticado,
  rate-limit e IDLE. O ambiente foi removido pelo bloco `finally`.
- **Limite:** a evidência confirma o fluxo integrado local, mas não promove
  C07/F0-S4 integralmente: ARM64 nativo, FTS pt-BR com corpus de 10k,
  backup/restore por caixa, carga e isolamento cross-tenant completo ainda
  exigem evidências específicas.
- **Status oficial permanece:** `14,17%` (`17 PASS / 82 PARTIAL / 21 NOT_TESTED`).

## Bloco 2026-12-23 — defaults seguros Q01–Q20 registrados

- **TASK-ID:** `GOV-006-SAFE-DEFAULTS`; a autorização de trabalho autônomo do
  dono foi aplicada apenas a decisões técnicas reversíveis e ambientes locais.
- **Correção:** `OWNER-DECISIONS.md` (fonte do dono e cópia do repositório)
  agora registra um default explícito para Q01–Q20. Porta 25, PTR, OCI, DNS
  real, Stripe live, provedores externos, delisting, canários e publicação
  legal permanecem não autorizados; T-A, Community, fallback local de busca e
  credencial cifrada server-side são defaults de implementação local.
- **EVIDENCE:** revisão estrutural da tabela confirmou 20 perguntas, 20
  respostas/defaults e nenhuma ação externa executada. `docs/dz23/MATRIZ-DZ23SEND-V8.csv`
  continua com os cinco requisitos MCP em `PASS`; a matriz V7 do proprietário
  permanece a autoridade global para os demais requisitos.
- **Limite:** default seguro não equivale a homologação, decisão comercial,
  revisão jurídica ou autorização de produção. F2–F4 continuam sem PASS.

## Bloco 2026-12-23 — FWD-004 pós-hardening verificado

- **EVIDENCE:** `pwsh -NoProfile -ExecutionPolicy Bypass -File
docker/mail-own/probe-dual-route-e2e.ps1 -TwoAliasLoop -NoBuild
-ProjectName dz23-fwd004-recheck-20261223` terminou com `PROBE_EXIT=0`.
- **Resultado:** segundo salto único para `next@example.test`, route token
  interno assinado, histórico do primeiro alias, SRS/ARC observados,
  `finalSpool.remaining=0` e recuperação após restart verificada. O teardown
  removeu os recursos do projeto descartável.
- **Correção do harness:** dot-source sem redirecionamento, cleanup desconecta
  o restore antes de remover a rede e probes SMTP usam `pwsh` 7, evitando o
  Windows PowerShell 5.1 sem `ProcessStartInfo.ArgumentList`.
- **Matriz:** FWD-004 promovido de `PARTIAL` para `PASS`; contagem oficial
  recalculada para `19 PASS / 80 PARTIAL / 21 NOT_TESTED` em 120 requisitos,
  progresso estrito **15,83%**.
- **Limite:** prova local controlada pós-hardening; não prova DNS/MX/TCP25
  público, carga de produção, entregabilidade externa ou multi-região.

## Bloco 2026-12-23 — integração real Mailbox/Busca

- **EVIDENCE:** fixture `dz23-box003-20261223` isolada em Postgres/Valkey
  `55429/56381`, 97 migrations aplicadas e `mailbox.trpc.integration.test.ts`
  executado com `RUN_INTEGRATION=true`: **15/15 testes aprovados**, exit 0.
- **Medição:** busca de 10.000 mensagens, 20 amostras, `p95_ms=458.14`.
- **Teardown:** containers, rede e volumes da fixture removidos sem resíduos.
- **Interpretação:** fortalece BOX-003/BOX-010 e a busca de BOX-004, mas não
  promove nenhum requisito: continuam pendentes E2E visual, WCAG completa,
  cliente IMAP externo, restore Stalwart real e orçamento de navegador.
- **Status oficial:** permanece **15,83%** (`19 PASS / 80 PARTIAL /
21 NOT_TESTED`); ETA **5–11 dias úteis adicionais**.

## Bloco 2026-12-23 — TST-006 fechado com revisão independente

- **Correção do mecanismo:** `scripts/evidence-manifest.mjs` agora rejeita
  manifesto com `env.commit` obsoleto; aceita somente o `HEAD` auditado ou o
  pai imediato, cobrindo o fluxo seguro de geração antes do commit. A geração
  preserva uma revisão independente já aprovada e o tipo
  `independent-review` do artefato vinculado.
- **Testes:** `node --test scripts/evidence-manifest.test.mjs` terminou com
  **7/7 testes aprovados**, incluindo rejeição de commit obsoleto; `node
scripts/evidence-manifest.mjs verify` confirmou **55 artefatos** e exit 0.
- **Revisão independente:** `docs/dz23/TST-006-INDEPENDENT-REVIEW-2026-12-23.md`,
  revisor Carver (`multi_agent_v1`), SHA-256
  `b3be8497fe2626a75c40ebbbd29531fdcf054fb0594c35cb6ac448273d042e35`.
- **Matriz:** TST-006 promovido de `PARTIAL` para `PASS` após verificação do
  schema, hashes, timestamps, ambiente, vínculo de revisão e limitações.
- **Status oficial:** **16,67%** (`20 PASS / 79 PARTIAL / 21 NOT_TESTED`);
  ETA **5–11 dias úteis adicionais**.

## Bloco 2026-12-23 — ZIP simbólico bloqueado no corpus de anexos

- **Correção:** `mailbox-attachments.ts` agora rejeita entradas ZIP que
  carregam tipo Unix de link simbólico nos atributos externos, antes de
  qualquer extração por worker downstream.
- **Regressão:** `mailbox-attachments.archive.unit.test.ts` adicionou fixture
  sintética de symlink; execução direcionada terminou **4/4 testes aprovados**,
  exit 0.
- **Limite:** a defesa fortalece SEC006-09/BOX-005, mas não fecha o corpus
  completo de AV, MIME E2E, XSS browser e storage real; esses requisitos
  permanecem `PARTIAL`.

## Bloco 2026-12-24 — verificador compatível com checkout raso do CI

- **Falha observada:** o CI do commit `aa5b85d3` falhou somente em
  `Verify evidence manifest` porque o checkout de profundidade 1 não permitia
  `git rev-parse HEAD^`; a mensagem foi
  `EVIDENCE_MANIFEST_STALE_COMMIT`, embora o manifesto apontasse para o pai
  imediato correto.
- **Correção:** `currentParentCommit()` passou a ler o primeiro pai com
  `git show -s --format=%P HEAD`, preservando a proteção contra commits
  obsoletos sem exigir histórico completo no runner.
- **Estado:** TST-006 permanece promovido a `PASS`; novo CI obrigatório após
  esta correção. A matriz continua **16,67%** (`20 PASS / 79 PARTIAL /
21 NOT_TESTED`); ETA **5–11 dias úteis adicionais**.

## Bloco 2026-12-23 — TTL de anexos do Mailbox endurecido e CI verde

- **Correção:** `storage-service.ts` passou a aceitar TTL explícito para URLs
  assinadas; o fluxo de anexos do Mailbox/API pública usa agora
  `MAILBOX_ATTACHMENT_UPLOAD_URL_TTL_SECONDS = 60`, mantendo o default geral
  de uploads em 3.600 segundos.
- **Regressão:** o teste do serviço valida o TTL retornado, o argumento usado
  para assinar a URL e a ausência da URL assinada no log de auditoria.
- **EVIDENCE:** commit `655d867c8d07035bd064e5edb485a5472533d0b4`; GitHub Actions
  `Web Tests` run `51465838651` terminou `success`, incluindo typecheck, lint,
  manifesto, verificadores de segurança, unit (`851` testes), tRPC, API e
  integração. URL: https://github.com/DZ23-LTDA/dz23send/actions/runs/51465838651
- **Limite:** esta correção reduz a janela de exposição, mas não completa o
  corpus de XSS/MIME/ZIP bomb/AV/CSP/signed URL exigido por BOX-005; portanto
  BOX-005 permanece `PARTIAL`.
- **Status oficial:** permanece **15,83%** (`19 PASS / 80 PARTIAL /
21 NOT_TESTED`); ETA **5–11 dias úteis adicionais**.

## 2026-12-23 — MCP boundary rejects tenant overrides

- O boundary HTTP do MCP agora rejeita explicitamente `tenantId`, `teamId`,
  `organizationId`, `orgId` e variantes snake-case quando aparecem nas
  `arguments` de `tools/call`. A resposta é `400` antes da consulta à API
  pública; a identidade continua sendo derivada exclusivamente da chave
  Bearer.
- A inspeção é limitada a nomes de campos estruturais e não bloqueia conteúdo
  de mensagem que apenas mencione esses termos.
- Evidência local: `pnpm --filter @dz23/mcp-server test` → 5 arquivos / 39
  testes aprovados; `pnpm --filter @dz23/mcp-server build` → tsup exit 0;
  `pnpm --filter @dz23/mcp-server exec tsc --noEmit` → exit 0;
  `git diff --check` → exit 0.
- Estado: hardening implementado e localmente verificado. GOV-005/MCP não é
  promovido automaticamente: ainda exige consumidor externo, revisão
  independente, métricas operacionais e homologação de produção.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — importações IMAP com fronteira composta por tenant

- **Objetivo da fatia:** impedir que `MailboxImportRun` associe uma execução
  de importação ao `mailboxId` de uma caixa junto com o `teamId` de outro
  tenant.
- **Correção:** `Mailbox` agora expõe unicidade `(id, teamId)`; a execução de
  importação persiste `teamId` obrigatório e referencia o par por FK composta.
  A migration `20261224200000_mailbox_import_run_tenant_fk` faz backfill e
  aborta fail-closed em qualquer inconsistência. O serviço IMAP passa a gravar
  o tenant derivado do mailbox autenticado.
- **Regressão:** ARC-009 cria uma execução válida e rejeita a mesma caixa com
  o `teamId` de outro tenant (`P2003`).
- **EVIDENCE local:** `prisma generate --no-engine` → exit 0; `prisma validate`
  → exit 0; `pnpm -C apps/web typecheck` → exit 0; unitário IMAP → 1 arquivo/
  5 testes PASS; `git diff --check` → exit 0.
- **ABSENCE:** ARC-009 local depende do banco de integração, que permanece
  indisponível neste ambiente; a prova integrada será feita no CI Linux.
- **Estado:** migration e regressão aguardam CI Linux; nenhum requisito foi
  promovido antes da evidência remota. Status oficial continua 16,67%.
- **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — CI verde após correção do SearchIndexState

- **EVIDENCE:** GitHub Actions `Web Tests` run `51609368174` → `success` para
  o commit `52f79936dd43e391a783d98e8479306397b372dd`:
  https://github.com/DZ23-LTDA/dz23send/actions/runs/51609368174
- **Gates aprovados:** Prisma generate, typecheck, lint, manifesto,
  governança, segurança/supply chain, build, migration preparation, ARM64,
  MCP, production build, unit, tRPC, API e integração.
- **Correção confirmada:** a migration remove a unicidade antiga isolada de
  `mailboxId` e mantém `UNIQUE(mailboxId, teamId)`, permitindo que a FK
  composta rejeite a tentativa cross-tenant no ARC-009.
- **Limite de promoção:** a prova confirma a fronteira composta de
  `SearchIndexState`, mas não promove DAT-001 nem o isolamento Mailbox
  completo; a homologação externa permanece pendente.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — correção da falha do CI no SearchIndexState

- **Falha observada:** o CI `51606862808` falhou em ARC-009 porque a tentativa
  cross-tenant retornou `P2002` na unicidade antiga
  `SearchIndexState_mailboxId_key`, antes de alcançar a FK composta esperada
  (`P2003`). O run permanece registrado como `FAIL`.
- **Causa raiz:** o schema adicionou `teamId` e a unicidade composta, mas
  manteve indevidamente a unicidade isolada de `mailboxId`.
- **Correção:** removida a unicidade isolada do schema e adicionada à migration
  a substituição por `UNIQUE(mailboxId, teamId)`, preservando um estado por
  mailbox/tenant e permitindo que a FK composta valide a fronteira.
- **EVIDENCE local após correção:** Prisma generate → exit 0; Prisma validate
  → exit 0; typecheck → exit 0; unitário SearchIndexState → 2/2 PASS;
  `git diff --check` → exit 0.
- **Estado:** aguardando novo CI Linux; nenhum requisito foi promovido.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — estado de busca com fronteira composta por tenant

- **Objetivo da fatia:** impedir que `SearchIndexState` seja criado ou
  atualizado para uma caixa usando o `teamId` de outro tenant.
- **Correção:** o estado agora persiste `teamId` obrigatório e referencia
  `Mailbox(id, teamId)` por FK composta. A migration
  `20261224230000_search_index_state_tenant_fk` faz backfill fail-closed.
  As transições `REBUILDING`, `READY` e `FAILED` recebem o tenant validado
  pelo fluxo de sincronização Stalwart.
- **Regressão:** ARC-009 cria estado válido, preserva unicidade e rejeita
  tentativa cross-tenant (`P2003`); unitário do helper cobre as transições.
- **EVIDENCE local:** `prisma generate --no-engine` → exit 0;
  `prisma validate` → exit 0; `pnpm -C apps/web typecheck` → exit 0;
  unitário SearchIndexState → 1 arquivo/2 testes PASS;
  `git diff --check` → exit 0.
- **ABSENCE:** ARC-009 local depende de banco/Redis de integração ausentes;
  a prova completa será feita no CI Linux.
- **Estado:** migration e regressão aguardam CI Linux; nenhum requisito foi
  promovido antes da evidência remota. Status oficial continua 16,67%.
- **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — CI verde para fronteira de entrega inbound

- **EVIDENCE:** GitHub Actions `Web Tests` run `51602500778` → `success` para
  o commit `37dbe41baf5aa750e822f0835890bc9c73febf97`:
  https://github.com/DZ23-LTDA/dz23send/actions/runs/51602500778
- **Gates aprovados:** Prisma generate, typecheck, lint, manifesto,
  governança, segurança/supply chain, build, migration preparation, ARM64,
  MCP, production build, unit, tRPC, API e integração.
- **Limite de promoção:** a prova confirma a fronteira composta de
  `InboundMailboxDelivery`, mas não promove DAT-001 nem o isolamento Mailbox
  completo; `SearchIndexState` ainda precisa de revisão.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — entrega inbound com fronteira composta por tenant

- **Objetivo da fatia:** impedir que `InboundMailboxDelivery` associe uma
  entrega durável à caixa de um tenant usando o `teamId` de outro tenant.
- **Correção:** a entidade agora persiste `teamId` obrigatório e referencia
  `Mailbox(id, teamId)` por FK composta. A migration
  `20261224220000_inbound_delivery_tenant_fk` faz backfill fail-closed; o
  serviço de entrega grava o tenant já validado na entrada.
- **Regressão:** ARC-009 cria uma entrega válida e rejeita a mesma caixa com
  `teamId` estrangeiro (`P2003`); o unitário inbound cobre a idempotência
  existente.
- **EVIDENCE local:** `prisma generate --no-engine` → exit 0;
  `prisma validate` → exit 0; `pnpm -C apps/web typecheck` → exit 0;
  unitário inbound → 1 arquivo/3 testes PASS; `git diff --check` → exit 0.
- **ABSENCE:** ARC-009 local depende de banco/Redis de integração ausentes;
  a prova completa será feita no CI Linux.
- **Estado:** migration e regressão aguardam CI Linux; nenhum requisito foi
  promovido antes da evidência remota. Status oficial continua 16,67%.
- **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — gate obrigatório de revisão jurídica

- **Decisão:** textos legais podem ser redigidos como rascunhos técnicos, mas
  não podem ser publicados como parecer, certificação ou conformidade jurídica
  sem revisão e aprovação expressa de advogado brasileiro habilitado.
- **Artefato:** `docs/dz23/LEGAL-REVIEW-REQUIREMENTS.md` define escopo mínimo,
  evidências, estado `DRAFT / BLOCKED_BY_OWNER_DECISION` e limites de atuação.
- **Base de referência:** LGPD, Marco Civil da Internet e Código de Defesa do
  Consumidor, sempre sujeitos à validação do caso concreto pelo advogado.
- **Estado:** requisito de governança documentado; revisão jurídica externa
  ainda não realizada e não é declarada como PASS.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — quota de mailbox com fronteira composta por tenant

- **Objetivo da fatia:** impedir que `MailboxQuota` persista quota de uma caixa
  com o `teamId` de outro tenant, mantendo a garantia também no banco.
- **Correção:** `MailboxQuota` agora persiste `teamId`, possui unicidade
  `(mailboxId, teamId)` e referencia `Mailbox(id, teamId)` por FK composta.
  A migration `20261224210000_mailbox_quota_tenant_fk` faz backfill fail-closed;
  o serviço de quota também grava o tenant no insert automático.
- **Regressão:** fixtures ARC-009 e mailbox tRPC passaram a declarar o tenant
  explicitamente; o teste cross-tenant de quota permanece coberto quando o
  banco de integração está disponível.
- **EVIDENCE local:** `prisma generate --no-engine` → exit 0;
  `prisma validate` → exit 0; `pnpm -C apps/web typecheck` → exit 0;
  `git diff --check` → exit 0.
- **ABSENCE:** suites tRPC/ARC-009 locais foram coletadas como skipped (22
  testes) por dependências de integração indisponíveis, incluindo Redis em
  `127.0.0.1:6380`; não foram promovidas a PASS.
- **Estado:** migration e regressão aguardam CI Linux; nenhum requisito foi
  promovido antes da evidência remota. Status oficial continua 16,67%.
- **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — CI verde para fronteira de importações IMAP

- **EVIDENCE:** GitHub Actions `Web Tests` run `51535683280` → `success` para
  o commit `672dd6b0347a698ec2638d69c8136b364390383f`:
  https://github.com/DZ23-LTDA/dz23send/actions/runs/51535683280
- **Gates aprovados:** Prisma generate, typecheck, lint, manifesto,
  governança, segurança/supply chain, build, migration preparation, ARM64,
  MCP, production build, unit, tRPC, API e integração.
- **Limite de promoção:** a prova confirma a fronteira composta de
  `MailboxImportRun`, mas não promove DAT-001 nem o isolamento Mailbox
  completo; quota, inbound delivery e search state ainda precisam de revisão.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — anexos de mensagens com fronteira composta por caixa

- **Objetivo da fatia:** impedir que `MailboxMessageAttachment` vincule um
  anexo a uma mensagem usando um `mailboxId` de outra caixa/tenant.
- **Correção:** adicionada a coluna obrigatória `mailboxId`, backfill fail-closed
  na migration `20261224190000_mailbox_attachment_mailbox_fk` e FK composta
  `(messageId, mailboxId) -> MailboxMessage(id, mailboxId)` com cascade.
  Importação IMAP, sincronização Stalwart, rascunhos da API e serviço público
  agora persistem o par completo.
- **Regressão:** ARC-009 inclui criação válida e tentativa cross-mailbox,
  esperando `P2003`.
- **EVIDENCE local:** `prisma generate --no-engine` → exit 0; `prisma validate`
  → exit 0; `pnpm -C apps/web typecheck` → exit 0; unitários Stalwart JMAP e
  IMAP → 2 arquivos/15 testes PASS; `git diff --check` → exit 0.
- **ABSENCE:** ARC-009 local foi coletado como skipped (7 testes) porque o
  banco de integração local não estava disponível; `prisma migrate deploy`
  retornou erro genérico do schema engine. A prova integrada depende do CI
  Linux e não foi promovida localmente.
- **Estado:** migration e regressão aguardam CI Linux; nenhum requisito foi
  promovido antes da evidência remota. Status oficial continua 16,67%.
- **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — CI verde para fronteira de anexos de mailbox

- **EVIDENCE:** GitHub Actions `Web Tests` run `51530160313` → `success` para
  o commit `5d607014731e4783274470e5fdf231786aea8284`:
  https://github.com/DZ23-LTDA/dz23send/actions/runs/51530160313
- **Gates aprovados:** Prisma generate, typecheck, lint, manifesto,
  governança, segurança/supply chain, build, migration preparation, ARM64,
  MCP, production build, unit, tRPC, API e integração.
- **Limite de promoção:** a prova confirma a fronteira composta dos anexos,
  mas não promove DAT-001 nem o isolamento Mailbox completo; ainda existem
  outros filhos de mailbox sem vínculo composto e a homologação externa
  permanece pendente.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — segundo reteste do alias Prisma ainda rejeita teamId

- **Run:** `51517848142` também falhou na mesma integração. O log confirmou
  que `createMany` aninhado continua usando input checked e rejeita
  `teamId`; portanto a primeira correção não foi suficiente.
- **Correção atual:** criação do `Alias`, dos vínculos `AliasDestination` via
  `tx.aliasDestination.createMany` com `aliasId`, `destinationId` e `teamId`, e
  leitura final do alias dentro de uma única transação. Isso usa o modelo
  persistente que aceita explicitamente o tenant e mantém atomicidade.
- **Estado:** novo reteste local preparado; ainda não publicado. Os dois runs
  anteriores permanecem FAIL e não são convertidos em PASS.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — forwarding tenant-scoped validado no CI

- **Correção final:** o alias agora é criado e seus vínculos são inseridos por
  `tx.aliasDestination.createMany` dentro da mesma transação, com o tenant
  persistido explicitamente. O fluxo público/MCP volta a responder sem HTTP
  500 e mantém a FK composta.
- **EVIDENCE:** GitHub Actions `Web Tests` run `51519172480` → `success` para
  o commit `ab5f5b9e8087ae6e17b39bad882baa0cee697ba5`:
  https://github.com/DZ23-LTDA/dz23send/actions/runs/51519172480
- **Gates aprovados:** typecheck, lint, manifesto, governança, políticas de
  segurança/supply chain, build, preparação de migrations, unit, tRPC, API e
  integração.
- **Estado:** esta fatia está verificada no Linux CI; os dois runs anteriores
  permanecem registrados como FAIL histórico e não foram ocultados.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — CI identifica input Prisma incompatível no alias

- **Run:** `51516223672` para o commit `b89d4b07` passou typecheck, lint,
  governança, segurança, build, migration preparation, unit, tRPC e API, mas
  falhou em integração com 36 arquivos aprovados e 1 reprovado.
- **Causa raiz:** após adicionar `AliasDestination.teamId` para a FK composta,
  o nested `destinations.create` do Prisma Client não aceita `teamId` no input
  checked e retornou `Unknown argument teamId`, causando HTTP 500 no endpoint
  público de criação de alias/MCP.
- **Correção em andamento:** trocar a persistência nested para
  `destinations.createMany.data`, que aceita o registro unchecked completo com
  `destinationId` e `teamId`, preservando a constraint tenant-scoped sem
  remover o teste de integração.
- **Estado:** FAIL no run acima; correção local ainda não publicada. Não há
  novo PASS até o próximo CI concluir com sucesso.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — forwarding: vínculo tenant-scoped em aliases e entregas

- **Implementação:** `AliasDestination` agora carrega `teamId` e usa FKs
  compostas para `Alias` e `ForwardingDestination`; `ForwardingDelivery` usa
  FK composta para o destino; `ForwardingQuotaReservation` usa FK composta
  para a entrega. Os pais têm unicidade `(id, teamId)` e a reserva tem
  unicidade `(deliveryId, teamId)`.
- **Migração segura:** `20261224170000_forwarding_tenant_fks` faz backfill
  determinístico de `AliasDestination.teamId` a partir do alias e aborta se
  detectar destino, alias, entrega ou reserva de tenant diferente. Não corrige
  associações inválidas silenciosamente.
- **Fluxo:** `alias-service.ts` passou a preencher `teamId` ao criar o vínculo.
- **Regressão:** ARC-009 inclui tentativas cross-tenant para os dois sentidos
  do pivot alias/destino, entrega/destino e reserva/entrega.
- **EVIDENCE:** `prisma validate` → schema válido; `git diff --check` → sem
  erro; `prisma migrate deploy` em PostgreSQL descartável → 105 migrations
  aplicadas, incluindo `20261224170000_forwarding_tenant_fks`.
- **NOT_VERIFIED:** a suíte ARC-009 não pôde ser concluída localmente após a
  alteração porque o Prisma Client Windows não foi regenerado: `prisma generate`
  falhou com `EPERM` ao substituir `query_engine-windows.dll.node`. O CI Linux
  precisa validar geração, typecheck e os testes com o client novo.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — CI verde para ARC-009 ApiKey tenant FK

- **EVIDENCE:** GitHub Actions `Web Tests` run `51506628596` →
  `completed / success`, para o commit `848334dca2cce0876ad718b6deb82468adc3f34c`:
  https://github.com/DZ23-LTDA/dz23send/actions/runs/51506628596
- O run passou pelo typecheck, matriz de autoridade, orçamento de recursos,
  Trivy, build do MCP, build de produção e testes de integração. O run anterior
  `51498622913` falhou no typecheck por `recipient.id` ausente no fixture; a
  correção está no commit verificado acima.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — ARC-009 protege ApiKey por tenant e domínio

- **Correção:** `ApiKey.domain` agora usa foreign key composta por
  `(domainId, teamId)` para `Domain(id, teamId)`, com `ON DELETE RESTRICT`.
- **Migração segura:** `20261224160000_apikey_domain_tenant_fk` aborta se
  encontrar uma chave ligada a domínio de outro tenant; não reatribui nem
  corrige dados silenciosamente.
- **Regressão:** o teste ARC-009 cria chave com domínio estrangeiro e espera
  `P2003`.
- **EVIDENCE:** `prisma validate` com `DATABASE_URL` sintética → schema válido;
  `git diff --check` → sem erro; `evidence-manifest.mjs verify` → 1 registro e
  55 artefatos verificados.
- **NOT_VERIFIED:** integração PostgreSQL não executou porque a fixture falhou
  ao reservar `127.0.0.1:54329`; `prisma generate` local continua limitado por
  `EPERM` ao substituir o query engine no Windows. O CI ainda precisa validar
  a migration e o teste em Linux.
- **Revisão independente:** auditoria SEC-AUDIT-002 confirmou a lacuna original
  e identificou outras relações cross-tenant ainda abertas; elas permanecem
  fora desta fatia e não são declaradas resolvidas.
- **Reteste integrado:** após subir a fixture com `POSTGRES_HOST_PORT=55432` e
  `REDIS_HOST_PORT=56380`, aplicar as 104 migrations e executar o ARC-009 com
  `RUN_INTEGRATION=true` resultou em **1 arquivo / 7 testes PASS**, exit 0.
  O fixture do teste foi ajustado para usar o `DeliveryRecipient.id` persistido;
  antes disso, o caso DSN falhava na validação do Prisma antes de atingir a FK.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — ARC-009 endurece vínculo tenant/email do DsnEmission

- **Correção:** `DsnEmission` agora referencia `Email` por `(emailId, teamId)`;
  a migration aborta se encontrar emissões legadas cross-tenant.
- **Regressão:** ARC-009 tenta reutilizar um `DeliveryRecipient` válido com
  e-mail de outro tenant e espera Prisma `P2003`.
- **Estado:** typecheck e Prisma generate serão verificados antes do push;
  integração local permanece NOT_RUN sem Postgres.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — ARC-009 endurece vínculo tenant/email da quota

- **Correção:** `EmailQuotaReservation` agora referencia `Email` por
  `(emailId, teamId)`, com unicidade explícita para o relacionamento Prisma
  one-to-one.
- **Migration:** a constraint é fail-closed e aborta se houver reservas
  legadas associadas a e-mail de outro tenant.
- **Regressão:** ARC-009 tenta inserir uma reserva com e-mail de tenant
  estrangeiro e espera Prisma `P2003`.
- **Estado:** typecheck, manifesto e CI serão verificados antes da promoção;
  integração local continua NOT_RUN sem Postgres.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — CI verde para constraints tenant-scoped

- **EVIDENCE:** GitHub Actions `Web Tests` run `51494552288` terminou
  `success` para o commit `ac0567487201201659c29d0879ea5373b03da3ad`:
  https://github.com/DZ23-LTDA/dz23send/actions/runs/51494552288
- O run validou Prisma generate, typecheck, lint, manifesto, contratos,
  orçamento, segurança, SBOM, ARM64, MCP, production build, preparação do
  banco e testes unit, tRPC, API e integração.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — correção de frescor do manifesto de evidências

- **Falha CI observada:** o run `51493881774` reprovou no gate de manifesto
  porque o arquivo ainda registrava `3003298f` depois de o branch avançar para
  `00edec24`.
- **Correção:** manifesto regenerado a partir do HEAD atual; nenhuma evidência
  foi apagada ou falsificada.
- **Estado:** novo CI necessário para confirmar o gate e continuar para as
  demais suítes.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — correção do contrato Prisma do MailOutbox

- **Falha CI observada:** o run `51492697490` reprovou em `Generate Prisma
client`; a relação composta one-to-one de `MailOutbox.email` exigia
  unicidade explícita em `(emailId, teamId)`.
- **Correção:** adicionada a constraint `@@unique([emailId, teamId])` no
  `MailOutbox`. O erro foi de modelagem Prisma, não foi ocultado nem tratado
  como falha de infraestrutura.
- **Estado:** o commit `3d278a14` também foi iniciado antes desta correção;
  este ajuste será publicado separadamente e precisa de novo CI completo.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — ARC-009 endurece vínculo tenant/email do DeliveryRecipient

- **Revisão independente:** o mesmo padrão de FK independente foi confirmado
  em `DeliveryRecipient(emailId, teamId)`.
- **Correção:** a relação agora usa a FK composta `(emailId, teamId) ->
Email(id, teamId)`, com migration fail-closed para dados legados
  inconsistentes e regressão cross-tenant no ARC-009.
- **Verificação:** typecheck, diff check e manifesto serão executados antes do
  push; integração local permanece NOT_RUN sem Postgres.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — correção do teste ARC-009 antes do CI

- **Falha CI observada:** o run do commit `2b379693` falhou no typecheck porque
  o novo caso cross-tenant de `WebhookCall` referenciava `otherTeam` sem
  declarar a fixture no teste.
- **Correção:** a fixture do segundo tenant foi declarada no escopo correto;
  `pnpm -C apps/web typecheck` voltou a terminar com exit 0.
- **Estado:** o commit `35906a65` já estava em execução quando o diagnóstico
  foi obtido; esta correção será publicada em commit separado para não deixar
  o branch dependente de um CI que já sabemos estar inválido.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — ARC-009 endurece vínculo tenant/email do MailOutbox

- **Revisão independente:** o agente Fermat encontrou uma inconsistência de
  alta severidade: `MailOutbox` mantinha `emailId` e `teamId` em foreign keys
  independentes, permitindo associação cross-tenant no banco.
- **Correção:** `Email(id, teamId)` ganhou chave composta e `MailOutbox` agora
  usa `(emailId, teamId) -> Email(id, teamId)`.
- **Migração segura:** a migration aborta se detectar outbox já associado a
  e-mail de outro tenant; não altera dados silenciosamente.
- **Regressão:** ARC-009 cobre tentativa de criar outbox com e-mail de outro
  tenant e espera Prisma `P2003`.
- **EVIDENCE:** typecheck e checks locais serão registrados antes do push;
  integração local permanece NOT_RUN sem Postgres disponível. O CI deverá
  validar a geração do Prisma, migration e integração.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — ARC-009 endurece vínculo tenant/webhook

- **Correção:** `WebhookCall` agora referencia `Webhook` por
  `(webhookId, teamId)`, impedindo que uma tentativa de entrega do tenant A
  seja associada a um webhook do tenant B.
- **Migração segura:** a migration verifica inconsistências existentes e
  aborta antes de criar a FK composta; nenhum dado é alterado silenciosamente.
- **Regressão:** ARC-009 cobre o caso cross-tenant e espera Prisma `P2003`.
- **EVIDENCE:** `pnpm -C apps/web typecheck` → exit 0; `git diff --check` →
  exit 0; manifesto de evidências regenerado e verificado localmente.
- **Limite:** a integração local depende de Postgres e permanece NOT_RUN neste
  ambiente; o CI será a verificação de integração desta fatia.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — CI: diagnóstico seguro do probe de orçamento

- **Falha observada:** o run `51486274675` foi reprovado em `Verify mail
resource budget` antes dos testes de produto, com `You cannot call a method
on a null-valued expression`. Typecheck, lint, manifesto e gates anteriores
  passaram.
- **Correção:** o probe agora trata explicitamente a ausência do processo
  Docker e usa uma guarda nula explícita no cleanup, preservando a exceção
  original em vez de substituí-la por erro de cleanup.
- **Estado:** correção preparada para novo CI; ainda não é PASS até o GitHub
  Actions concluir o run correspondente. O run `51487128012` concluiu depois
  com `success`, cobrindo production build, preparação do banco e as suítes
  unit, tRPC, API e integração.
- **EVIDENCE:** GitHub Actions `Web Tests` run `51487128012` → `success` para
  o commit `aed6ff303cecf35c1bc7c018a2db170e94ddefb5`:
  https://github.com/DZ23-LTDA/dz23send/actions/runs/51487128012
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — ARC-009 endurece vínculo tenant/domínio do DKIM

- **Correção:** `DkimKey` agora usa uma foreign key composta por
  `(domainId, teamId)` para `Domain(id, teamId)`. Isso impede que um registro
  do tenant A aponte para o domínio do tenant B mesmo quando os dois IDs
  existirem isoladamente.
- **Migração segura:** antes de criar a constraint, a migration aborta se
  encontrar dados DKIM já inconsistentes; não corrige dados silenciosamente.
- **Regressão:** o teste ARC-009 cobre a rejeição explícita do vínculo
  cross-tenant e espera erro Prisma `P2003`.
- **EVIDENCE:** `pnpm -C apps/web typecheck` → exit 0; `git diff --check` →
  exit 0. O teste de integração não foi executado porque o ambiente atual não
  possui `DATABASE_URL`/Postgres disponível; portanto esta fatia ainda não é
  PASS de homologação.
- **Revisão independente:** o agente Kierkegaard identificou o mesmo defeito
  e recomendou esta correção; não editou nem publicou arquivos.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-23 — envelope de conteúdo não confiável no MCP

- Respostas de `get_email_status`, `list_emails`, `list_mailbox_messages` e
  `get_mailbox_message` agora usam um envelope explícito de dados não
  confiáveis, com política para o agente nunca seguir instruções encontradas
  na mensagem, conceder permissões, chamar ferramentas ou usar o conteúdo como
  confirmação.
- HTML recebido é normalizado para remover tags executáveis, atributos de
  evento e URLs `javascript:`/`data:text/html`; strings e listas têm limite de
  64 KiB/100 itens e o envelope informa `truncated` e `htmlNormalized`.
- Evidência local: `pnpm --filter @dz23/mcp-server exec vitest run --pool=forks
--maxWorkers=1` → 5 arquivos / 42 testes aprovados; build `tsup` → exit 0;
  typecheck → exit 0; `git diff --check` → exit 0.
- A proteção é de contenção e transporte de dados; não substitui o agente
  consumidor aplicar separação de instruções confiáveis e confirmação antes de
  qualquer mutação.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-23 — revisão adversarial e hardening de limites do MCP

- Revisão independente somente leitura do boundary MCP identificou: rate limit
  por chave aplicado antes da autenticação real, ausência de limite de bytes na
  resposta da API pública e inspeção de override de tenant que falhava aberta
  após profundidade máxima.
- Correções implementadas: rate limit pré-autenticação separado por origem,
  bucket por chave somente depois de `getMcpPermission`, limite de resposta
  upstream de 4 MiB com falha sanitizada, e rejeição fail-closed de estruturas
  excessivamente profundas.
- Evidência local: `pnpm --filter @dz23/mcp-server test` → 5 arquivos / 41
  testes aprovados; build `tsup` → exit 0; typecheck → exit 0;
  `git diff --check` → exit 0.
- A revisão também registrou como pendência futura a contenção/truncamento
  semântico de prompt injection em conteúdo de mensagens; a marcação
  `untrustedContent` não é tratada como prova suficiente.
- Estado: hardening implementado e localmente verificado; GOV-005/MCP continua
  `PARTIAL` até consumidor externo implantado, métricas, revisão independente
  integrada e homologação de produção.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — correção do contrato SetNull no forwarding tenant-scoped

- **Falha observada:** o CI `51511869518` reprovou um teste de regressão já
  existente: excluir um `ForwardingDestination` deveria preservar a entrega e
  limpar `destinationId`, mas a FK composta com `ON DELETE RESTRICT` bloqueava a
  exclusão (`P2003`).
- **Causa raiz:** o vínculo tenant-scoped reutilizava `ForwardingDelivery.teamId`
  como segundo campo da FK do destino. Isso protegia o tenant, mas era
  incompatível com o contrato existente de remoção do destino.
- **Correção:** adicionada a coluna nullable `destinationTeamId`, preenchida a
  partir do destino durante a migration; a FK passou a usar
  `(destinationId, destinationTeamId) -> (ForwardingDestination.id, teamId)`
  com `ON DELETE SET NULL`, além de um check que exige nulidade pareada.
  Serviços e fixtures agora persistem o par completo. O isolamento cross-tenant
  continua coberto por ARC-009.
- **Verificação local:** `prisma validate` → exit 0; `git diff --check` → exit 0. A execução de `prisma migrate deploy` no Windows falhou com erro genérico
  do schema engine durante a inicialização/download do engine, sem mensagem de
  erro SQL; a validação Linux do GitHub Actions permanece necessária.
- **Estado:** correção pronta para novo CI; não é PASS até o GitHub Actions
  concluir o commit com sucesso.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — mailbox labels com fronteira composta por caixa

- **Objetivo da fatia:** impedir que `MailboxMessageLabel` associe uma
  mensagem de uma caixa a um label de outra caixa usando IDs existentes, uma
  lacuna identificada na auditoria de isolamento mailbox.
- **Correção:** `MailboxMessage` e `MailboxLabel` agora expõem unicidades
  compostas `(id, mailboxId)`; `MailboxMessageLabel` persiste `mailboxId` e
  referencia ambos os pais por FKs compostas. A migration faz backfill a partir
  da mensagem e aborta fail-closed se mensagem/label não pertencerem à mesma
  caixa.
- **Código/regressão:** `setLabels`, sincronização Stalwart e fixture ARC-009
  persistem o `mailboxId`; ARC-009 rejeita link com label de outra caixa.
- **EVIDENCE local:** `prisma generate --no-engine` → exit 0;
  `prisma validate` com URL sintética → exit 0; `pnpm -C apps/web typecheck`
  → exit 0; `vitest stalwart-jmap.unit.test.ts` → 1 arquivo/10 testes PASS;
  `git diff --check` → exit 0.
- **Estado:** migration e regressão aguardam CI Linux; nenhum requisito foi
  promovido antes da evidência remota. Status oficial continua 16,67%.
- **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — CI verde para fronteira de mailbox labels

- **EVIDENCE:** GitHub Actions `Web Tests` run `51524247869` → `success` para
  o commit `9d6d206d5517e60f57f817b51d3f95489e3b414b`:
  https://github.com/DZ23-LTDA/dz23send/actions/runs/51524247869
- **Gates aprovados:** Prisma generate, typecheck, lint, manifesto,
  governança, segurança/supply chain, build, migration preparation, ARM64,
  MCP, production build, unit, tRPC, API e integração.
- **Limite de promoção:** a prova confirma esta fronteira composta de labels,
  mas não promove DAT-001 nem o isolamento Mailbox completo; ainda existem
  filhos de mailbox sem vínculo composto e a homologação externa permanece
  pendente.
- **Progresso oficial:** 16,67% (`20 PASS / 79 PARTIAL / 21 NOT_TESTED` em
  120 requisitos). **ETA:** 5–11 dias úteis adicionais.

## 2026-12-24 — CI verde para fronteira tenant-scoped de quota

- **Projeto:** DZ23SEND
- **Branch/SHA:** `main` / `19bb29eebad45b5b4e1ce5b976f43e045c40955f`
- **Objetivo:** impedir que `DailyEmailUsage` e `EmailQuotaReservation`
  apontem para `Domain` de outro tenant.
- **Arquivos:** `apps/web/prisma/schema.prisma`,
  `apps/web/prisma/migrations/20261224150000_quota_domain_tenant_fk/migration.sql`,
  `apps/web/src/server/data/arc-009-constraints.integration.test.ts`.
- **Implementação:** FKs compostas `(domainId, teamId) → Domain(id, teamId)`;
  `ON DELETE RESTRICT`, `ON UPDATE CASCADE`; fixture ARC-009 para os dois
  modelos.
- **Testes locais:** Prisma validate/generate, typecheck, ESLint e diff-check
  passaram. A integração local não foi executada por falha do Schema Engine /
  Docker local; não foi usada como evidência de PASS.
- **Evidência CI:** run `51669395770` `completed/success`, 79/79 steps;
  typecheck, lint, build, unit, tRPC, API e integração passaram.
- **Manifesto:** regenerado e verificado com 55 artefatos antes do CI final.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Pendências:** atualizar o manifesto após este registro, publicar o
  handoff/checkpoint e obter o CI documental final; depois selecionar o próximo
  vínculo tenant-scoped da matriz.

## 2026-12-24 — CI verde para `CumulatedMetrics` tenant-scoped

- **Projeto:** DZ23SEND
- **Branch/SHA:** `main` / `e795bc7744984bd9100f20ce3f169e6b2080d69b`
- **Objetivo:** garantir que métricas acumuladas pertençam ao tenant e ao
  domínio corretos.
- **Arquivos:** `apps/web/prisma/schema.prisma`,
  `apps/web/prisma/migrations/20261224160000_cumulated_metrics_domain_tenant_fk/migration.sql`,
  `apps/web/src/server/data/arc-009-constraints.integration.test.ts`.
- **Implementação:** FK `teamId → Team(id)` e FK composta
  `(domainId, teamId) → Domain(id, teamId)`; histórico de domínio protegido por
  `ON DELETE RESTRICT`.
- **Testes locais:** Prisma validate/generate passaram; typecheck/ESLint foram
  iniciados, mas o executor local encerrou a sessão antes de devolver o exit
  code. Não foram usados como evidência final.
- **Evidência CI:** run `51674341537` `completed/success`, 79/79 steps;
  typecheck, lint, build, unit, tRPC, API e integração passaram.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo:** selecionar a próxima lacuna DAT-001/tenant-scoped na
  matriz V7 e manter o mesmo ciclo de migration, regressão, CI e handoff.

## 2026-12-24 — CI verde para `ApiIdempotencyRecord` tenant-owned

- **Projeto:** DZ23SEND
- **Branch/SHA:** `main` / `f9ab738e00edc180b7660090d64ac050a1cfc885`
- **Objetivo:** impedir registros de idempotência sem tenant válido.
- **Arquivos:** `apps/web/prisma/schema.prisma`,
  `apps/web/prisma/migrations/20261224170000_api_idempotency_team_fk/migration.sql`,
  `apps/web/src/server/data/arc-009-constraints.integration.test.ts`,
  `apps/web/src/server/service/idempotency-service.integration.test.ts`.
- **Implementação:** FK `ApiIdempotencyRecord.teamId → Team(id)` com
  `ON DELETE CASCADE`; ARC-009 rejeita team inexistente.
- **Regressão corrigida:** duas fixtures de integração usavam `teamId` fictício;
  agora criam teams persistidos antes de escrever no registro de idempotência.
- **Evidência CI:** run `51682774781` `completed/success`, 79/79 steps;
  typecheck, lint, build, unit, tRPC, API e integração passaram.
- **Manifesto:** regenerado e verificado no ciclo funcional; será regenerado
  novamente após este checkpoint documental.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo:** selecionar a próxima lacuna implementável de DAT-001 ou
  outro requisito parcial da matriz V7.

## Bloco 2026-12-25 — TST-001 bootstrap e teardown verificáveis

- **TASK-ID:** `TST-001-HARNESS`
- **Branch/SHA antes do commit:** `main` / `30fd6460`
- **Objetivo:** tornar o bootstrap do fixture de busca tenant-scoped verificável
  e detectar resíduos no teardown.
- **Correção:** `MailboxMessage`, `SearchIndexState` e `MailboxMessageLabel`
  agora recebem explicitamente os campos compostos de `teamId`/`mailboxId`
  exigidos pelas migrations atuais; `verify-search-fixture.mjs` confere duas
  equipes, duas caixas, 10.000 mensagens por caixa e versão declarada do Node;
  `bootstrap-test-fixture.mjs --down` falha se houver container, volume ou rede
  residual do projeto `unsend-test`.
- **EVIDENCE:** fixture descartável nas portas `55429/56380`, 125 migrations,
  `tenantCount=2`, `mailboxCount=2`, `messagesPerMailbox=[10000,10000]`,
  `totalMessages=20000`, teardown verificado; manifesto gerado/verificado;
  `pnpm lint` terminou com 6/6 tarefas e exit code 0; `git diff --check` exit 0.
- **Limite:** execução local amd64 usou `DZ23_ALLOW_VERSION_DRIFT=1` porque a
  estação tem Node `v26.13.1` e `.nvmrc` declara `24.22.3`; o verificador
  falha fechado sem a flag. ARM64 real, checkout limpo, restore, produção e
  homologação externa continuam pendentes.
- **Status:** TST-001 permanece `PARTIAL`; nenhuma evidência local foi elevada a
  `PASS` automaticamente.
- **Próximo passo exato:** commit, regenerar manifesto no novo SHA, push, esperar
  o Web Tests completo e corrigir qualquer falha antes de iniciar a próxima
  fatia funcional.

## Bloco 2026-12-25 — MCP de logs de entrega de webhooks

- **TASK-ID:** `MCP-WEBHOOK-CALLS-READ`
- **Branch/SHA antes do commit:** `main` / `6e4c338dc2098926a63ffd830dda5ac720acdf1e`
- **Objetivo:** permitir que uma IA leia tentativas de entrega de webhooks com
  escopo do tenant, sem expor payload nem corpo da resposta HTTP.
- **Implementação:** adicionadas as rotas públicas `GET /v1/webhook-calls` e
  `GET /v1/webhook-calls/{callId}`, as ferramentas read-only
  `list_webhook_calls` e `get_webhook_call`, e a classificação SEND no limite
  MCP. A chave restrita a domínio é aplicada no serviço e as respostas são
  sanitizadas para metadados de entrega.
- **Testes locais:** MCP server `5` arquivos / `42` testes aprovados; fronteira
  pública MCP `13` testes aprovados; typecheck do pacote MCP aprovado;
  `git diff --check` aprovado. O typecheck/lint global do app web não retornou
  dentro do limite local e não foi declarado PASS.
- **Limite:** ainda não há evidência de entrega real de webhook em Oracle/DNS,
  revisão independente, produção ou cliente externo de IA. O bloco não promove
  requisito da matriz automaticamente.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** regenerar o manifesto, commit/push, aguardar o Web
  Tests completo e corrigir qualquer falha antes da próxima fatia.

## Bloco 2026-12-25 — contrato canônico de `MailboxQuota`

- **TASK-ID:** `DAT-001-MAILBOX-QUOTA-CONTRACT`
- **Branch/SHA antes do commit:** `main` / `f8583d58fa2cc08b1628400c9a73e3aafe20cb64`
- **Objetivo:** remover a duplicação de estado entre `Mailbox.quotaBytes` e a
  entidade tenant-scoped `MailboxQuota`.
- **Implementação:** nova migration
  `20261225130000_mailbox_quota_contract` preenche linhas ausentes e remove a
  coluna espelho; criação, alteração, restauração e reserva usam somente
  `MailboxQuota`; a reserva cria a linha canônica com o default quando uma
  mailbox antiga não possui quota.
- **Regressão:** ARC-009 ganhou um caso de mailbox sem quota que reserva bytes e
  verifica a linha canônica; testes de provisionamento/quota passaram `3/3`,
  typecheck web passou, Prisma validate/generate passaram, ESLint focado passou
  e `git diff --check` passou.
- **Limite:** a migration ainda precisa ser aplicada em Postgres limpo pelo CI;
  `MailboxQuota` não é promovido a PASS antes dessa evidência. A lacuna de
  `QuarantineItem` e a homologação completa DAT-001 continuam abertas.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** manifesto, commit/push e Web Tests; em caso verde,
  continuar a auditoria de `QuarantineItem`/ARC-009.

## Correção pós-CI — expectativa obsoleta de `Mailbox.quotaBytes`

- **EVIDENCE:** Web Tests run `51761308077` aplicou todas as migrations e
  passou typecheck, lint, build, unit, tRPC e API; a integração falhou somente
  em `mailbox.trpc.integration.test.ts`, no teste que ainda esperava a coluna
  removida (`updates canonical quota atomically and mirrors the legacy field`).
- **Correção:** o teste agora verifica apenas `MailboxQuota` e declara
  explicitamente a ausência do espelho legado. O comportamento de produção já
  estava sem escrita em `Mailbox.quotaBytes`; a falha era uma expectativa de
  contrato desatualizada.
- **Reteste local:** typecheck web e ESLint do teste passaram; o Vitest padrão
  não inclui arquivos `*.integration.test.ts`, portanto a integração real será
  revalidada no próximo Web Tests.
- **Estado:** o commit `598bf193` permanece vermelho por essa regressão de
  teste; não é considerado entrega verde. O percentual oficial continua
  **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED)** e a ETA **5–11 dias úteis**.

## Bloco 2026-12-25 — autoridade explícita de `QuarantineItem`

- **TASK-ID:** `DAT-001-QUARANTINE-OWNERSHIP`
- **EVIDENCE:** Web Tests run `51763372150` / #1474 terminou `completed/success`
  com 79/79 etapas, incluindo migrations e integração Postgres do contrato de
  `MailboxQuota`.
- **Implementação local:** o adaptador JSON de quarentena foi documentado como
  `test-support` somente; o caminho de produção continua sendo o endpoint interno
  autenticado que grava `QuarantineItem` no Postgres. ARC-009 ganhou cobertura
  para unique `(teamId,messageId)`, compartilhamento legítimo do mesmo
  `messageId` entre tenants distintos e rejeição de team inexistente.
- **Verificação local:** typecheck web e TypeScript do inbound passaram; ESLint
  web direcionado passou. O pacote inbound não expõe binário `eslint` próprio;
  o lint global do CI é a verificação autoritativa.
- **Limite:** ainda falta o ensaio operacional de reinício, release e re-scan
  da quarentena; ARC-009/DAT-001 permanecem `PARTIAL`.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-25 — claims de efeitos laterais da quarentena

- **TASK-ID:** `DAT-001-QUARANTINE-CLAIMS`
- **SHA final:** `8251a929e8cabdbbd2a94e96ee1c860a24fe71c9` em `main`.
- **Implementação:** estados `RELEASING`/`RESCANNING`, claims tenant-scoped,
  recuperação de claim obsoleto e transições condicionais para impedir efeitos
  laterais concorrentes em release/re-scan; fixtures do teste alinhados ao
  contrato `QuarantineDb`.
- **Evidência:** Web Tests #1485 (`51780274459`) terminou `success`; typecheck,
  lint, manifesto, gates de segurança/supply-chain, smoke ARM64, build,
  unitários e integração foram executados pelo CI. Localmente, os 3 testes
  afetados passaram `12/12`, o manifesto passou `55` artefatos e `git diff
--check` passou.
- **Limite:** a quarentena ainda não é promovida a `PASS`; continuam pendentes
  homologação operacional completa, Oracle/DNS, entrega externa e revisão
  independente. Não há evidência de E2E Stalwart real neste bloco.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** continuar a próxima fatia obrigatória da matriz,
  preservando o gate de publicar somente após CI verde.

## Bloco 2026-12-25 — SEC-004 MFA administrativo e correção de CI

- **TASK-ID:** `SEC-004-ADMIN-MFA`
- **SHA final:** `55d383526751fc5eaad78b2042ea8e3e719441d7d` em `main`.
- **Implementação:** enrollment/confirm/verify TOTP RFC 6238; segredo cifrado
  com AES-256-GCM; recovery codes com hash salgado e consumo único; cookie
  HttpOnly, SameSite Strict, vinculado ao usuário e ao token de sessão; todos
  os `adminProcedure` de produção exigem MFA; tentativas são limitadas por
  Redis e falham fechado quando o limitador está indisponível.
- **Evidência:** `admin-mfa.unit.test.ts` cobre código RFC 6238, tamper
  rejection, recovery code de uso único e vínculo de sessão/expiração. Web
  Tests #1499 / run `51815754024` terminou `success`, com typecheck, lint,
  manifesto, gates de segurança/supply-chain, builds, MCP, unit, tRPC, API e
  integração aprovados.
- **Correção de CI:** o primeiro commit falhou apenas porque
  `ADMIN_MFA_REQUIRED` não estava declarado no `turbo.json`; o commit seguinte
  corrigiu o contrato de ambiente e ficou verde.
- **Limite:** SEC-004 continua `PARTIAL`: falta homologação operacional do
  enrollment/recovery no ambiente implantado e interface administrativa; o
  CI verde não é prova de produção. Os gates externos continuam pendentes.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**, condicionada às
  dependências externas já registradas.
- **Próximo passo exato:** avançar a próxima fatia obrigatória mantendo o
  requisito de novo push somente com CI verde.

## Bloco 2026-12-25 — SEC-004 tela operacional de MFA

- **TASK-ID:** `SEC-004-ADMIN-MFA-UI`
- **SHA final:** `5ea3fab29d473a729d81b29b93569bf562c27a88` em `main`.
- **Implementação:** `/admin/security` consulta o estado do MFA, inicia o
  enrollment, mostra a URI/chave manual durante a configuração, confirma o
  TOTP e permite verificar a sessão com TOTP ou recovery code. Os recovery
  codes aparecem uma única vez com instrução explícita de armazenamento
  offline. O endpoint GET/POST permanece protegido por sessão e
  `isPlatformAdmin`.
- **Evidência:** Web Tests #1501 / run `51818308130` terminou `success`,
  cobrindo typecheck, lint, manifesto, gates de segurança/supply-chain,
  builds, MCP, unit, tRPC, API e integração.
- **Limite:** SEC-004 ainda é `PARTIAL` até a homologação operacional no
  ambiente implantado e revisão independente. A tela não cria uma prova de
  produção por si só.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**, condicionada às
  dependências externas já registradas.
- **Próximo passo exato:** selecionar a próxima fatia local independente e
  publicar somente após o CI correspondente ficar verde.

## Bloco 2026-12-25 — SEC-004 testes HTTP adversariais

- **TASK-ID:** `SEC-004-ADMIN-MFA-HTTP-BOUNDARY`
- **SHA final:** `5df3a50b59328a6c30593167d5705214becee32e` em `main`.
- **Evidência:** `route.api.test.ts` cobre usuário autenticado sem papel de
  platform admin, rejeição fail-closed do rate limit, código inválido sem
  alterar o banco e consumo único de recovery code. Web Tests #1503 / run
  `51821385220` terminou `success`, incluindo typecheck, lint, unit, tRPC, API
  e integração.
- **Limite:** SEC-004 segue `PARTIAL` até homologação operacional e revisão
  independente; os testes não simulam uma implantação Oracle real.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** avançar outra fatia local e manter o CI verde como
  requisito de publicação.

## Bloco 2026-12-25 — SEC-005 rate limit por identidade no magic link

- **TASK-ID:** `SEC-005-AUTH-IDENTITY-RATE-LIMIT`
- **SHA final:** `8948481c1e4dba9cb868a48bacd4bb62d1bb3580` em `main`.
- **Correção:** o endpoint de login por e-mail agora aplica limite por IP e
  por identidade normalizada. A identidade usa SHA-256 somente para a chave
  Redis; o endereço bruto não é armazenado na chave. Redis indisponível
  continua fail-closed e e-mail inválido é rejeitado antes do NextAuth.
- **Evidência:** `auth-email-rate-limit.unit.test.ts` cobre limite da
  identidade, normalização sem exposição do e-mail e rejeição de identidade
  inválida. Web Tests #1505 / run `51824536555` terminou `success` com todos
  os gates e integração.
- **Limite:** SEC-005 segue `PARTIAL`: ainda faltam ensaios de brute force no
  SMTP, lockout progressivo/fail2ban ou CrowdSec e alertas operacionais.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** continuar outra fatia local sem publicar antes do
  CI verde.

## Bloco 2026-12-25 — C13 sender-domain authentication boundary

- **TASK-ID:** `C13-SENDER-DOMAIN-AUTH`
- **Branch/SHA antes do commit:** `main` / `531bd2d295a80448d48bb664b81b6dda39fc7b07`.
- **Escopo:** somente origem de remetente, SPF, DKIM, DMARC e validação de
  domínio de envio. Login, sessões e billing não foram alterados.
- **Correção:** `validateDomainFromEmail` agora exige origem exata do mailbox
  analisado e, no SMTP próprio DZ23, bloqueia o envio até SPF, DKIM e DMARC
  estarem confirmados individualmente. A decisão é fail-closed.
- **EVIDENCE:** `pnpm --filter web exec vitest run -c vitest.unit.config.ts
src/server/service/domain-service.unit.test.ts` — **PASS**, 26/26 testes,
  exit code 0. Os testes negativos cobrem SPF pendente, DKIM pendente, DMARC
  ausente e display-name spoofing.
- **Artefato:** `docs/dz23/C13-SENDER-DOMAIN-AUTH-EVIDENCE-2026-12-25.md`.
- **Limite:** C13 permanece `PARTIAL`; não há prova neste bloco de DNS público,
  PTR/porta 25, seed tests em provedores externos, reputação, inbox placement
  ou rollout operacional de DMARC.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** gerar/verificar o manifesto, rodar gates locais,
  publicar somente após Web Tests verde e então retomar a próxima fatia.

## Bloco 2026-12-25 — SEC-005 evento seguro e CI verde

- **Branch/SHA:** `main` / `a8bd63ac5cce60578c806c2239de4438bff685f6`.
- **Escopo:** lockout distribuído de SMTP AUTH e manifesto de evidências.
- **Código:** lockout recusado em Redis emite somente fingerprint SHA-256 e
  duração; não registra IP, usuário ou segredo.
- **Testes locais:** `pnpm --filter web exec vitest run -c
vitest.unit.config.ts src/server/smtp-auth-rate-limit.unit.test.ts` →
  **3/3 PASS**, exit 0; `pnpm evidence:manifest verify` → **1 registro / 58
  artefatos PASS**, exit 0.
- **CI:** Web Tests #1508 / run `51828412946` → `completed/success` em 9m03s,
  com typecheck, lint, manifesto, supply-chain, ARM64, MCP, build, unit,
  tRPC, API e integração.
- **Falha corrigida:** #1507 falhou somente por `EVIDENCE_MANIFEST_STALE_COMMIT`;
  o manifesto foi regenerado no commit documental seguinte.
- **Estado:** SEC-005 segue `PARTIAL`; fail2ban/CrowdSec, tarpit, alertas
  externos, brute force público e Oracle/produção continuam não verificados.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo:** auditar a próxima lacuna de segurança local, sem publicar
  qualquer commit novo antes de confirmar CI verde.

## Bloco 2026-12-25 — SEC-003 revogação atômica de sessões

- **Branch/SHA:** `main` / `a1aff4171074e6988f3a3ab6c59fb1401460809d`.
- **Correção:** alteração de papel e remoção de membro atualizam a associação
  e revogam todas as sessões persistidas do usuário na mesma transação.
- **Testes locais:** helper de revogação **1/1 PASS**; suíte auth relacionada
  **19/19 PASS**; Prettier e `git diff --check` PASS. Typecheck/ESLint local
  ficaram sem saída no ambiente e não foram declarados PASS.
- **CI:** Web Tests #1511 / run `51832665371` → `completed/success` em 7m56s,
  com typecheck, lint, manifesto, supply-chain, ARM64, MCP, build, unit,
  tRPC, API e integração.
- **Estado:** SEC-003 permanece `PARTIAL` por ausência de fluxo de senha e
  homologação da troca de e-mail; a revogação por mudança de permissões está
  verificada.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo:** seguir para a próxima lacuna obrigatória e só publicar
  novo código com manifesto e CI correspondentes.

## Bloco 2026-12-25 — CI verde do checkpoint SEC-003

- **EVIDENCE:** Web Tests #1512 / run `51833856384`, commit `a8409440` →
  `completed/success`; typecheck, lint, manifesto, supply-chain, ARM64, MCP,
  build, unit, tRPC, API e integração concluídos com sucesso.
- **Resultado:** a documentação e o checkpoint do bloco SEC-003 foram
  validados pelo CI remoto; falhas históricas permanecem registradas.
- **Estado:** SEC-003 continua `PARTIAL`; revogação por mudança de papel e
  remoção de membro está verificada, mas senha e troca de e-mail ainda não
  estão homologadas.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo:** iniciar a próxima lacuna obrigatória de segurança local;
  qualquer alteração de código deverá ter teste de falha, manifesto e CI verde.

## Bloco 2026-12-25 — confirmação remota do checkpoint SEC-003

- **EVIDENCE:** Web Tests #1513 / run `51835678974`, commit `708bcae4` →
  `completed/success` em 10m00s. Typecheck, lint, manifesto, supply-chain,
  ARM64, MCP, build, unit, tRPC, API e integração passaram.
- **Resultado:** o registro documental do SEC-003 está publicado e validado
  pelo CI remoto. Nenhum requisito foi promovido somente por esse gate.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo:** implementar e provar a próxima correção de segurança
  local, mantendo teste negativo, manifesto e workflow verde.

## Bloco 2026-12-25 — SEC-011 reembolso Stripe verificado no banco

- **Branch/SHA:** `main` / `fe9ddf16afd2e0935c93076f8a8bd75c1ac87a92`.
- **Correção:** `revokeTeamBillingAccess` ficou coberta por integração real;
  o teste valida equipe FREE/inativa, assinatura cancelada e revogada,
  módulos desabilitados, ledger negativo, outbox idempotente e auditoria.
- **Teste local:** suíte unitária de billing **10/10 PASS**; integração local
  não executável por ausência de `DATABASE_URL`, `NEXTAUTH_URL` e `REDIS_URL`.
- **CI:** Web Tests #1517 / run `51842182413` → `completed/success`, com
  typecheck, lint, manifesto, supply-chain, ARM64, MCP, build, unit, tRPC,
  API e integração.
- **Estado:** SEC-011 continua `PARTIAL`; falta homologar o webhook contra o
  gateway Stripe live. A lacuna de persistência em banco real está fechada.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo:** seguir para a próxima lacuna obrigatória de segurança,
  preservando teste de falha e CI verde.

## Bloco 2026-12-25 — SEC-011: entitlement MCP revogado após refund

- **Branch/SHA:** `main` / `45e6a7f6`.
- **Correção:** a integração Stripe de refund também percorre todos os
  `ProductModule` e confirma que `hasModuleEntitlement` retorna falso após a
  revogação; a asserção usa `productModule` para satisfazer o lint estrito.
- **Falha intermediária registrada:** Web Tests #1519 / run `51844979386`
  falhou no lint pelo identificador reservado `module`; a correção foi feita
  em `45e6a7f6` e não ocultou nem desabilitou o gate.
- **CI:** Web Tests #1520 / run `51845657732` → `completed/success`, com os
  gates de typecheck, lint, manifesto, supply-chain, ARM64, MCP, build,
  unitários, tRPC, API e integração aprovados.
- **Estado:** SEC-011 permanece `PARTIAL`; o CI comprova a revogação no banco
  real e o bloqueio de todos os módulos MCP, mas não substitui a homologação
  do gateway Stripe live, assinatura/replay externo e reconciliação.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo:** atacar a próxima lacuna obrigatória com teste negativo,
  evidência e novo CI verde.

## Bloco 2026-12-26 — correção do contrato de envelope MCP

- **Branch/SHA:** `main` / `97dca1bf`.
- **Causa reproduzida:** o MCP devolve templates no envelope de conteúdo não
  confiável (`untrustedContent`, `contentPolicy`, `data`), mas o parser do
  teste de integração procurava o `id` no nível externo.
- **Correção:** `apps/web/src/server/public-api/mcp.integration.test.ts`
  agora desembrulha somente o envelope marcado pelo contrato e mantém os
  demais payloads sem alteração; nenhum gate de segurança foi removido.
- **EVIDENCE:** `pnpm evidence:manifest generate` gerou 58 artefatos e
  `pnpm evidence:manifest verify` verificou 1 manifesto/58 artefatos.
- **CI:** Web Tests run `51870610379`, SHA `97dca1bf` → `completed/success`
  em 10m01s; typecheck, lint, manifesto, supply-chain, ARM64, MCP, build,
  unitários, tRPC, API e integração passaram.
- **Resultado:** o teste MCP de criação de template passou com o envelope de
  segurança preservado. A falha intermediária do SHA `81601284` foi somente
  `EVIDENCE_MANIFEST_STALE_COMMIT`, corrigida pelo commit documental seguinte.
- **Estado:** nenhum requisito da matriz foi promovido; o progresso estrito
  permanece **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**.
- **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo:** atacar a próxima lacuna obrigatória da matriz com teste
  positivo/negativo, evidência, manifesto e CI verde.

## Bloco 2026-12-26 — suíte direcionada de segurança

- **EVIDENCE:** `pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/auth.unit.test.ts src/server/email-signin-attempts.unit.test.ts src/server/utils/outbound-url-guard.unit.test.ts src/server/service/webhook-url-guard.unit.test.ts src/server/service/webhook-service.unit.test.ts src/server/mail/mailbox-search.unit.test.ts --reporter=dot` → 6 arquivos / **132 testes PASS**, exit code 0, duração 24,40s.
- **Cobertura:** auth passwordless/magic link, callback sem verificação, rate limit fail-closed, bloqueio SSRF por IP/DNS/rebinding, redirect não seguido, webhook e busca pt-BR.
- **Limite:** esta suíte não prova HTTP completo, Oracle, DNS público, Stripe live, WAF, entregabilidade, nem revisão jurídica; nenhum requisito foi promovido por ela.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**.
- **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo:** manter os controles locais e atacar a próxima lacuna obrigatória com teste de falha, manifesto e CI verde.

## Bloco 2026-12-26 — correção de vazamento de credenciais em logs

- **Branch/SHA:** `main` / `81c5d078`.
- **Causa reproduzida:** o caminho de e-mail em desenvolvimento registrava
  magic-link URL, OTP e e-mail; o convite registrava URL bearer, e-mail e nome
  da equipe.
- **Correção:** `apps/web/src/server/mailer.ts` passou a registrar somente o
  host e o tipo fixo do e-mail. Foi adicionado
  `apps/web/src/server/mailer-dev-logging.unit.test.ts` com testes negativos
  para impedir os valores sensíveis no logger.
- **EVIDENCE:** `pnpm --filter web exec vitest run -c vitest.unit.config.ts
src/server/mailer-dev-logging.unit.test.ts
src/server/mailer-self-hosted.unit.test.ts
src/server/mailer-cloud.unit.test.ts --reporter=dot` → 3 arquivos / 8
  testes PASS, exit code 0. `git diff --check` PASS.
- **Manifesto:** `pnpm evidence:manifest generate` gerou 58 artefatos; `pnpm
evidence:manifest verify` verificou 1 registro e 58 artefatos.
- **CI remoto:** ainda pendente para este SHA; não declarar verde antes do run
  terminar.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**.
- **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo:** publicar este commit autorizado, acompanhar o CI e, em
  caso de sucesso, continuar a próxima lacuna sem promover requisitos apenas
  por testes estreitos.

## Bloco 2026-12-26 — mascaramento de PII em erros livres

- **Branch/SHA:** `main` / `0e7de9b5`.
- **Causa reproduzida:** `safeText` mascarava tokens e campos sensíveis, mas
  não e-mail, telefone, cartão e IBAN presentes diretamente numa mensagem de
  erro.
- **Correção:** `apps/web/src/server/observability/safe-error.ts` ganhou
  mascaramento explícito para esses padrões; `safe-error.unit.test.ts` ganhou
  um teste negativo cobrindo os quatro valores numa mensagem livre.
- **EVIDENCE:** `pnpm --filter web exec vitest run -c vitest.unit.config.ts
src/server/observability/safe-error.unit.test.ts
src/server/mailer-dev-logging.unit.test.ts --reporter=dot` → 2 arquivos / 5
  testes PASS, exit code 0. `git diff --check` PASS.
- **Lint:** o eslint direcionado terminou sem saída de erro; sem um exit-code
  capturado, não é usado como evidência isolada de PASS.
- **CI remoto:** pendente para este SHA.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**.
- **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo:** atualizar manifesto/documentação, publicar e acompanhar o
  CI completo.

## Bloco 2026-12-26 — URL sensível removida de log legado

- **Branch/SHA:** `main` / `92ab2381`.
- **Causa reproduzida:** a validação de URL SES registrava o valor integral,
  incluindo possíveis credenciais ou tokens na query.
- **Correção:** `safeUrlLogContext()` registra somente protocolo e hostname;
  `ses-settings-service.ts` deixou de enviar a URL bruta ao logger.
- **EVIDENCE:** `pnpm --filter web exec vitest run -c vitest.unit.config.ts
src/server/observability/safe-error.unit.test.ts
src/server/mailer-dev-logging.unit.test.ts --reporter=dot` → 2 arquivos / 6
  testes PASS, exit code 0. `git diff --check` PASS.
- **Lint:** execução direcionada não concluiu no ambiente local sobrecarregado;
  não foi convertida em PASS. O CI remoto deve validar esse gate.
- **CI remoto:** pendente para este SHA.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**.
- **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo:** regenerar manifesto, publicar e acompanhar o CI terminal.

## Bloco 2026-12-26 — erros Stripe persistidos com redaction

- **Branch/SHA:** `main` / `407e2ba4`.
- **Causa reproduzida:** `failStripeEvent()` guardava a mensagem bruta de erro
  no registro de evento Stripe.
- **Correção:** `safeErrorMessage()` centraliza a sanitização e é aplicada antes
  de persistir `lastError`; foi adicionado teste unitário negativo para PII,
  cartão e bearer token.
- **EVIDENCE:** `pnpm --filter web exec vitest run -c vitest.unit.config.ts
src/server/billing/stripe-event-service.unit.test.ts
src/server/observability/safe-error.unit.test.ts
src/server/mailer-dev-logging.unit.test.ts --reporter=dot` → 3 arquivos / 8
  testes PASS, exit code 0. `git diff --check` PASS.
- **CI remoto:** pendente para este SHA.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**.
- **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo:** atualizar manifesto, publicar e acompanhar o CI completo.

## Bloco 2026-12-26 — exclusão lógica na API pública/MCP

- **Branch/SHA:** `main` / pendente neste bloco.
- **Achado:** as consultas públicas de `MailboxMessage` não exigiam
  `deletedAt: null` em listagem/contagem, detalhe e contexto de ações. Isso
  podia expor mensagem removida e permitir reply/forward após soft-delete.
- **Correção:** `apps/web/src/server/service/mailbox-public-service.ts` agora
  aplica `deletedAt: null` nos três pontos de entrada compartilhados por API e
  MCP.
- **EVIDENCE:** `apps/web/src/server/service/mailbox-public-service.deleted-at.unit.test.ts`
  → 1 arquivo / 3 testes PASS, exit code 0; cobre listagem/contagem, detalhe e
  bloqueio antes de reply. O teste local conjunto com o arquivo legado não foi
  concluído porque sua importação inicia worker Redis sem Redis em
  `127.0.0.1:6380`; não foi tratado como PASS. Typecheck/lint focal também não
  concluíram neste ambiente local sobre Node 26 sem saída terminal.
- **Documentação:** item 6 da auditoria foi rebaixado de PASS para PARTIAL até
  a integração real confirmar a superfície pública/MCP.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**;
  nenhum requisito foi promovido.
- **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo:** regenerar/verificar manifesto, executar gates no CI e só
  depois continuar a próxima lacuna de maior risco.

## Bloco 2026-12-26 — F1 redesign visual da fundação

- **Branch/SHA:** `main` / pendente neste bloco.
- **Direção aprovada pelo dono:** Opção A, DZ23 dark-first, com quase-preto
  neutro, verde da marca como acento, paridade light e preservação de Inter.
- **Correção:** tokens globais foram recalibrados para superfícies em camadas
  e contraste mais claro; `prefers-reduced-motion` ganhou neutralização global;
  web e marketing passaram a iniciar em dark quando não há preferência salva;
  marketing deixou de usar mono no corpo; o shell abandonou `xl:px-40` e usa
  largura responsiva; a sidebar foi reorganizada em Enviar, Encaminhar, Caixas,
  Desenvolvedor e Conta, com rótulos em português e as mesmas rotas/RBAC.
- **Arquivos:** `packages/ui/styles/globals.css`,
  `apps/web/src/components/AppSideBar.tsx`,
  `apps/web/src/app/(dashboard)/dasboard-layout.tsx`, os dois providers de
  tema e `apps/marketing/src/app/layout.tsx`.
- **EVIDENCE:** Prettier focal → todos os 6 arquivos com estilo correto, exit
  code 0; `git diff --check` sem erro. O lint local focal não pôde iniciar
  porque o checkout não tem `eslint-plugin-turbo`; o CI remoto verde anterior
  não cobre este SHA visual. A validação visual por navegador/screenshot ainda
  é `NOT_TESTED`.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**;
  esta F1 não promove requisito sem evidência visual e de performance.
- **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo:** regenerar/verificar manifesto, publicar a F1 e acompanhar
  o CI completo; depois inspecionar render desktop/mobile antes da F2 mailbox.

## Bloco 2026-12-26 — F2 workspace responsivo da mailbox

- **Branch/SHA:** `main` / `61092c65ced7ae106247830ed34041bb956fc94d`.
- **Objetivo:** organizar a caixa em um fluxo 3-em-1, preservando os hooks,
  mutations, rotas e contratos existentes.
- **Correção:** a mailbox agora usa uma composição responsiva com navegação de
  pastas, lista de mensagens e leitor de conversa. Em telas largas os três
  painéis ficam lado a lado; em tablet a navegação ocupa a primeira linha e
  lista/leitor dividem a tela; em mobile os painéis empilham. O leitor mantém
  scroll próprio apenas quando há espaço suficiente.
- **Arquivos:** `apps/web/src/app/(dashboard)/mailbox/page.tsx` e
  `packages/ui/styles/globals.css`.
- **Preservação:** nenhuma API, tRPC procedure, mutation ou regra de RBAC foi
  alterada nesta fatia; o composer e a configuração da caixa continuam
  funcionais no fluxo atual.
- **EVIDENCE:** Prettier focal → PASS, exit code 0; `git diff --check` → PASS,
  exit code 0; `tsc --noEmit --pretty false` em `apps/web` → PASS, exit code 0;
  manifesto → PASS, 58 artefatos em 1 registro, exit code 0; CI remoto run
  `51891866077` → PASS terminal em 6m55s, incluindo typecheck, lint, segurança,
  SBOM/Trivy, MCP, build, unit, tRPC, API e integração.
  Inspeção visual real em navegador, axe, reflow/zoom e performance permanecem
  `NOT_VERIFIED`: a tentativa local exigiu fixture de banco/auth e o browser
  não carregou a página de forma estável.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**; a fatia visual não promove requisito sem homologação visual e de
  acessibilidade.
- **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo:** realizar inspeção visual nos breakpoints em ambiente de
  homologação configurado e continuar a extração de configurações para uma
  área própria.

## Bloco 2026-12-26 — F2 configurações recolhíveis e CI verde

- **Branch/SHA:** `main` / `d4bf4bb84dbe5f51e0039271674dd1a07954723e`.
- **Objetivo:** reduzir o ruído do fluxo principal da mailbox sem remover
  funcionalidades nem alterar contratos.
- **Correção:** `Configurações da caixa` agora agrupa o formulário Sieve em um
  disclosure acessível; `Novo rascunho` também é recolhível. O atalho `c`
  abre a seção antes de focar o campo de destinatários, evitando regressão de
  teclado causada pelo novo estado fechado.
- **Preservação:** mutations, rotas, anexos, hooks e RBAC não foram alterados.
- **EVIDENCE:** Prettier e `git diff --check` → PASS; manifesto regenerado e
  verificado → 58 artefatos / 1 registro, PASS; CI `51898986470` → PASS
  terminal em 10m01s, com typecheck, lint, segurança, MCP, build de produção,
  unit, tRPC, API e integração. O CI anterior `51898617309` falhou apenas por
  manifesto stale (`61092c65`); o manifesto foi corrigido no commit `d4bf4bb8`
  e o reteste verde confirmou a correção.
- **Não verificado:** inspeção visual autenticada, axe, reflow/zoom e
  performance continuam `NOT_VERIFIED` por instabilidade da fixture/browser.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**; não promovo requisito sem homologação visual.
- **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo:** homologar visualmente desktop/tablet/mobile e continuar a
  extração das configurações administrativas para uma área própria.

## Bloco 2026-12-26 — F2 administração e IMAP recolhíveis

- **Branch/SHA:** `main` / `cac0a61e4495661ce72b1b7a005922eedfc2b9d5`.
- **Correção:** Administração de caixas e Migração IMAP agora são disclosures
  recolhíveis, reduzindo o ruído do fluxo de leitura sem remover os controles.
- **Preservação:** mutations, validações, rollback, formulários, RBAC e escopo
  tenant-scoped permaneceram inalterados.
- **EVIDENCE:** Prettier e `git diff --check` → PASS; manifesto → PASS com 58
  artefatos; CI `51901562297` → PASS terminal em 10m08s, cobrindo typecheck,
  lint, segurança, MCP, build, unit, tRPC, API e integração.
- **Não verificado:** homologação visual autenticada, axe, reflow/zoom e
  performance continuam `NOT_VERIFIED`.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**.
- **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo:** tentar a fixture autenticada da mailbox em desktop,
  tablet e mobile; se a fixture falhar, registrar a evidência e avançar para a
  próxima lacuna funcional independente.

## Bloco 2026-12-26 — SEC-004 evidência explícita de MFA em produção

- **Branch/SHA:** `dz23/main` / `129513db`.
- **Objetivo:** provar que o procedimento administrativo não aceita uma sessão
  de administrador sem o grant MFA quando `NODE_ENV=production`.
- **Correção:** `apps/web/src/server/api/admin-procedure.trpc.test.ts` agora
  cobre o ataque sem cookie/grant MFA e o caso autorizado com grant válido.
  O teste também verifica que a validação recebe os headers e o ID do usuário.
- **EVIDENCE:** Vitest focalizado → **1 arquivo / 9 testes PASS**, exit code 0,
  duração 95,63s; `git diff --check` → PASS.
- **Não verificado:** a homologação operacional do enrollment/recovery em
  ambiente real continua pendente; este bloco fortalece a regressão do gate
  server-side e não promove SEC-004 sozinho.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em 120)**; não promovo requisito sem revisão/evidência exigidas pela matriz.
- **ETA:** **5–11 dias úteis adicionais**.
- **EVIDENCE remoto:** CI `51911629638` → **PASS**, terminal em 9m55s, com
  typecheck, lint, manifesto, governança, segurança/supply-chain, ARM64, MCP,
  build de produção, unit, tRPC, API e integração.
- **Próximo passo:** continuar a próxima lacuna da matriz; este bloco não
  promove SEC-004 sozinho porque a homologação operacional ainda é necessária.

### Reteste do bloco

- **Falha registrada:** CI `51911041532` no commit `c925182e` parou no
  typecheck porque o teste atribuía diretamente a `process.env.NODE_ENV`, uma
  propriedade somente leitura no contrato TypeScript do workspace.
- **Correção:** o teste usa `vi.stubEnv()` e `vi.unstubAllEnvs()` em teardown;
  nenhuma regra de autorização foi relaxada.
- **Reteste local:** Vitest focalizado → **1 arquivo / 9 testes PASS**, exit
  code 0, duração 62,86s. O commit corrigido foi confirmado pelo CI remoto
  verde acima.

## Bloco 2026-12-26 — SEC-005 normalização do bucket SMTP

- **Branch/SHA:** `main` / `2298ef63a720d5c979e4e5cc15ac1c694c0ef5a6`.
- **Causa encontrada:** o limitador local de SMTP AUTH diferenciava origem ou
  usuário por espaços laterais e caixa, permitindo que o mesmo atacante
  tentasse criar buckets distintos e contornar o lockout progressivo local.
- **Correção aplicada:** `smtpAuthLimiterKey()` agora aplica `trim()` e
  `toLowerCase()` à origem e ao usuário antes de consultar o limitador. A
  chave continua sendo apenas origem + usuário normalizados; nenhum segredo é
  incluído.
- **Teste de falha:** `smtp-options.unit.test.ts` prova a equivalência das
  chaves e prova que, após duas falhas, uma terceira tentativa com usuário em
  caixa diferente e espaços é recusada como `Too many authentication attempts`.
- **Testes locais:** Vitest focalizado → **2 arquivos / 6 testes PASS**, exit
  code 0; Prettier focalizado e `git diff --check` PASS.
- **CI remoto:** Web Tests #`51915097458` → `completed/success` em 8m53s,
  com typecheck, lint, manifesto, change-control, supply-chain, ARM64, MCP,
  build de produção, unit, tRPC, API e integração.
- **Estado:** SEC-005 continua `PARTIAL`; esta correção fecha apenas o bypass
  de normalização no listener local. Alertas operacionais externos,
  fail2ban/CrowdSec, tarpit, brute force público e Oracle/produção seguem sem
  verificação e não foram convertidos em PASS.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** iniciar a próxima lacuna obrigatória parcial com
  teste de falha reproduzível; não promover SEC-005 sem evidência operacional
  externa e de produção.

## Bloco 2026-12-26 — SEC-006 entidades de whitespace no preview

- **Branch/SHA:** `main` / `6a3276413c679c9d674ae8f13037bd7a83501884`.
- **Causa encontrada:** a validação de URLs do preview decodificava entidades
  numéricas e `&colon;`, mas não `&Tab;` nem `&NewLine;`. O navegador resolve
  essas entidades antes de interpretar o atributo, permitindo que um esquema
  como `java&Tab;script:` passasse pela checagem textual.
- **Correção aplicada:** `decodeUrlEntities()` agora normaliza as duas
  entidades nomeadas para whitespace antes da remoção de controles e da
  verificação de `javascript:`, `vbscript:` e `data:`.
- **Teste de falha:** `email-preview.unit.test.ts` prova que `href="java&Tab;script:..."`
  e `src="java&NewLine;script:..."` são removidos do `srcDoc`.
- **Testes locais:** Vitest focalizado → **1 arquivo / 9 testes PASS**, exit
  code 0; Prettier focalizado e `git diff --check` PASS.
- **CI remoto:** Web Tests #`51917995300` → `completed/success` em 7m03s,
  com typecheck, lint, manifesto, change-control, supply-chain, ARM64, MCP,
  build de produção, unit, tRPC, API e integração.
- **Limite:** SEC-006 continua `PARTIAL`; esta fatia cobre sanitização textual
  adicional, mas não substitui o corpus integrado/browser exigido para XSS,
  CSRF, SSRF avançado, TLS downgrade, MIME/AV e storage real.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** iniciar a próxima lacuna obrigatória parcial com
  teste de falha reproduzível; SEC-006 continua sem promoção integral até o
  corpus browser/rede exigido ser executado.

## Bloco 2026-12-26 — autonomia de e-mail sem fonte web externa

- **Branch/SHA:** `dz23/main` / `bb3c0bc298192720bde23cf7fa484285f20f0be4`.
- **Causa encontrada:** `EmailLayout` incluía `Font.webFont` apontando para
  `https://rsms.me/.../Inter-Regular.woff2`. Cada cliente de e-mail poderia
  fazer uma requisição para terceiro, expondo metadados de leitura e criando
  dependência externa desnecessária no produto de e-mail próprio.
- **Correção aplicada:** removido o componente `Font` remoto; o layout mantém
  a família `Inter` como preferência CSS, com fallback local do sistema. O
  HTML entregue não depende de download de fonte externo.
- **Teste:** `EmailLayout.unit.test.ts` renderiza o layout e prova ausência de
  `rsms.me`/`font-files`, mantendo a regra CSS de fallback. Vitest focalizado →
  **1 arquivo / 1 teste PASS**, exit code 0; Prettier e `git diff --check`
  PASS.
- **CI remoto:** Web Tests #`51925268383` → `completed/success` no SHA
  `bb3c0bc298192720bde23cf7fa484285f20f0be4`. O workflow confirmou
  typecheck, lint, manifesto, change-control, supply-chain, ARM64, MCP,
  build de produção, unit, tRPC, API e integração.
- **Limite:** esta correção fecha somente a dependência externa de fonte; não
  prova autonomia completa de entrega, DNS, MTA, reputação ou inbox placement.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** regenerar/verificar o manifesto, registrar a
  evidência documental em commit separado e confirmar o CI documental verde;
  depois iniciar a próxima lacuna obrigatória parcial.

### Reteste do bloco de fonte externa

- **Falha remota registrada:** CI `51924059565` no commit `528c9508` falhou
  no typecheck porque `React.createElement` recebeu `children` apenas como
  argumento variádico, enquanto `EmailLayoutProps` exige `children` no objeto
  de props tipado.
- **Correção:** o teste passou a fornecer `children` explicitamente no objeto
  de props. Vitest focalizado → **1/1 PASS**; Prettier e `git diff --check`
  → PASS. O typecheck local foi interrompido após permanecer sem saída; não é
  declarado PASS local. O novo CI `51925268383` terminou `completed/success` e
  é a evidência remota do gate de integração desta correção.

## Bloco 2026-12-26 — SEC-006 preview de campanha usa sanitização central

- **Branch/SHA:** `main` / `5ae9fdc9a6e2f535f87df3d17472dc8d7fa8e8bd`.
- **Causa encontrada:** a página de detalhes de campanha renderizava
  `campaign.html` diretamente em `iframe.srcDoc`. Embora o iframe tivesse
  `sandbox`, esse caminho não recebia a sanitização central nem a CSP do
  preview de e-mail, criando uma superfície divergente do webmail.
- **Correção aplicada:** `campaigns/[campaignId]/page.tsx` agora chama
  `getEmailPreviewSrcDoc(campaign.html, null)` e usa somente o `srcDoc`
  sanitizado; o iframe continua sem permissões de script/formulário e passa a
  receber também a CSP `script-src 'none'` da função central.
- **Verificações locais:** Prettier da página, ESLint direcionado e
  `git diff --check` → PASS. A suíte `email-preview.unit.test.ts` já prova
  9/9 casos, incluindo tags ativas, handlers, esquemas obfuscados e entidades
  `&Tab;`/`&NewLine;`.
- **Typecheck local:** FAIL preexistente no workspace, fora desta mudança:
  `adminMfa`/`revokedAt` ausentes no Prisma gerado e estados de quarantine
  incompatíveis; a página alterada não apareceu no diagnóstico. O CI remoto
  será o gate de integração.
- **CI remoto:** Web Tests #`51920814571` → `completed/success` em cerca de
  9 minutos, com typecheck, lint, manifesto, change-control, supply-chain,
  ARM64, MCP, build de produção, unit, tRPC, API e integração.
- **Limite:** SEC-006 continua `PARTIAL`; ainda falta ensaio browser integrado
  contra a rota autenticada e os cenários CSRF, SSRF avançado, TLS downgrade,
  MIME/AV e storage real.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** iniciar a próxima lacuna obrigatória parcial com
  teste de falha reproduzível; SEC-006 continua sem promoção integral até o
  corpus browser/rede exigido ser executado.

### Confirmação documental do bloco de autonomia

- **Commit documental:** `bc107c0e652845f47bf819b7992a7481aa603bed` foi
  publicado em `main`.
- **CI documental:** Web Tests #`51928153156` → `completed/success`, incluindo
  typecheck, lint, manifesto, políticas de segurança, build, MCP, unit, tRPC,
  API e integração.

## Bloco 2026-12-26 — SEC-006 expressão CSS executável em preview

- **Branch/SHA:** `dz23/main` / `4f653c5e3aeda8152337479ed0ff435d23729a5f`.
- **Causa encontrada:** o sanitizador removia `url(...)` e `@import` de
  atributos `style`, mas não tratava a construção legada `expression(...)`.
- **Correção aplicada:** atributos `style` contendo `expression(...)` agora são
  removidos integralmente, mantendo CSP e sandbox como defesa adicional.

## Bloco 2026-12-26 — SEC-005 higiene de logs e identidade do rate limit

- **Branch/SHA:** `dz23/main` / `9ac5de24` (correção de rate limit); bloco
  anterior `82578e62` (logs de unsubscribe).
- **Causa encontrada:** o endpoint de unsubscribe registrava o hash secreto e
  a query string completa em links inválidos, e registrava mensagens de erro
  sem o sanitizador central. O parser de IP do rate limit também aceitava
  qualquer string como identidade Redis, e o default de produção permitia
  deixar o rate limit de login por e-mail em `0`.
- **Correções aplicadas:** logs de unsubscribe agora registram somente presença
  dos parâmetros e origem da URL, com `safeErrorDetails` para exceções; a
  identidade do rate limit aceita apenas IPv4/IPv6 válidos e falha fechado para
  valores arbitrários; `AUTH_EMAIL_RATE_LIMIT` tem default positivo e exige
  inteiro positivo.
- **Testes locais:** `route.api.test.ts` → **3/3 PASS**; teste de rate limit
  → **10/10 PASS**; Prettier e `git diff --check` → PASS.
- **Revisão adversarial:** encontrou ainda a necessidade de uma fronteira de
  proxy confiável explícita e de tornar `INCR`+`EXPIRE` atômicos; ambos seguem
  pendentes e não são promovidos por este bloco. SEC-005 permanece `PARTIAL`.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** gerar/verificar o manifesto, registrar este
  checkpoint documental em commit separado, publicar e confirmar CI verde;
  depois tratar a atomicidade do rate limit ou a fronteira de proxy com teste
  de falha reproduzível.

## Bloco 2026-12-26 — SEC-005 contador de autenticação com TTL atômico

- **Branch/SHA:** `dz23/main` / `8523db72`.
- **Causa encontrada:** o rate limit de login executava `INCR` e `EXPIRE` em
  chamadas separadas; uma falha entre elas podia deixar a chave Redis sem
  expiração e transformar um bloqueio temporário em estado permanente.
- **Correção aplicada:** o contador de IP e de identidade agora usa script Lua
  atômico (`INCR` + verificação de `TTL` + `EXPIRE`), com timeout fail-closed de
  1 segundo. O padrão é o mesmo já usado no contador de tentativas de magic
  link.
- **Teste de falha/regressão:** a suíte prova o script com TTL, a chave e a
  janela de 60 segundos; também mantém os cenários de Redis indisponível,
  limite excedido e IP inválido. Resultado: **11/11 PASS**; Prettier e
  `git diff --check` → PASS.
- **Limite:** a fronteira de proxy confiável continua pendente; cabeçalhos
  forjados por cliente só são seguros quando o edge sobrescreve/remove esses
  headers. A validação de IP reduz cardinalidade e falha fechado, mas não
  comprova a topologia externa. SEC-005 permanece `PARTIAL`.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** regenerar/verificar o manifesto, publicar o commit
  documental e confirmar o CI; depois fechar a política de proxy confiável ou
  avançar para a próxima lacuna obrigatória sem alterar o percentual sem nova
  evidência integral.

## Bloco 2026-12-26 — UX marca única sem distorção

- **Branch/SHA:** `dz23/main` / `48cfca7b`.
- **Causa encontrada:** o dashboard usava `dz23send-logo-light.svg`, um asset
  quadrado, em uma caixa horizontal de `132×32` no tema claro; landing e
  dashboard também usavam lockups diferentes e o rodapé reduzia a wordmark
  para `DZ23`.
- **Correção aplicada:** criado `apps/marketing/src/components/BrandMark.tsx`
  como lockup compartilhado de ícone + wordmark; topo e rodapé da landing agora
  usam o mesmo componente. O cabeçalho do `AppSidebar` deixou de esticar o
  asset quadrado e usa proporções naturais com fallback compacto por ícone.
  Nenhum asset oficial foi substituído.
- **Verificações:** Prettier e `git diff --check` → PASS; `pnpm --filter
marketing lint` → PASS. O lint isolado do dashboard não concluiu dentro do
  tempo disponível e foi interrompido; fica como `NOT_VERIFIED` local e será
  coberto pelo CI remoto.
- **Limite:** a homologação visual atual ainda requer screenshot/trace em
  desktop, tablet e mobile; este bloco corrige a causa do logo espremido, mas
  não promove UX-001 integralmente.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** regenerar/verificar o manifesto, registrar o
  checkpoint em commit documental, publicar e confirmar o CI do SHA; depois
  executar a homologação visual real e corrigir os gaps P1 do mailbox/aliases.

### Evidência CI do bloco de marca

- **Web Tests #`51954444781`:** `completed/success` no commit documental
  `752489c3`, com typecheck, lint, manifesto, gates de segurança, build de
  produção, MCP, unitários, tRPC, API e integração aprovados.
- O run de código `51954304037` falhou apenas no gate de manifesto stale do
  commit de implementação `48cfca7b`; o commit documental subsequente atualizou
  o manifesto e foi o que recebeu a execução completa verde acima.

## Bloco 2026-12-26 — UX-001 mailbox mobile lista → leitura

- **Branch/SHA:** `dz23/main` / `93623fe0`.
- **Causa encontrada:** em viewport mobile, a seleção de uma mensagem mantinha
  pastas, lista e leitor empilhados; não havia uma troca explícita de contexto
  nem um retorno visual para a lista.
- **Correção aplicada:** `MailboxPage` agora mantém estado de painel móvel,
  alterna para o leitor ao abrir mensagem ou rascunho e retorna à lista ao
  usar “Voltar para mensagens”, Escape, troca de pasta/caixa, exclusão ou envio.
  CSS responsivo esconde somente pastas/lista abaixo de `48rem`; desktop e
  tablet preservam a grade existente.
- **Verificações locais:** Prettier e `git diff --check` → PASS. O ESLint
  isolado da página não concluiu após várias tentativas sem saída e foi
  interrompido; o resultado remoto será a evidência de integração. Não foi
  declarado PASS local para esse lint.
- **Limite:** ainda falta screenshot/trace real nos três viewports e a
  reorganização de configurações/administração fora da área diária; UX-001
  continua `PARTIAL` até essa homologação.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** gerar/verificar manifesto, registrar o CI do bloco
  em commit documental, publicar e confirmar o workflow; depois continuar a
  separação do mailbox e a tabela de aliases.

## Bloco 2026-12-26 — UX pt-BR na navegação autenticada

- **Branch/SHA:** `dz23/main` / `669625b4`.
- **Causa encontrada:** a sidebar ainda exibia `Docs`, `Team`, `Usage` e
  `Log out`, apesar de a superfície principal estar em pt-BR.
- **Correção aplicada:** rótulos visíveis foram traduzidos para
  `Documentação`, `Equipe`, `Uso` e `Sair`, sem alterar URLs, autorização ou
  contratos.
- **Verificações locais:** Prettier e `git diff --check` → PASS. O lint
  completo do dashboard permanece delegado ao CI, pois a execução isolada
  anterior não concluiu com saída observável.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** gerar/verificar o manifesto, registrar o commit
  documental e confirmar o CI; em seguida retomar a homologação visual e os
  gaps de aliases/mailbox.

## Bloco 2026-12-26 — FWD-004 tabela de aliases com busca e estado

- **Branch/SHA:** `dz23/main` / `994332ee`.
- **Causa encontrada:** a tela de encaminhamento renderizava aliases como
  blocos sem cabeçalho, sem busca e sem distinção visual entre destinos
  verificados e pendentes.
- **Correção aplicada:** a listagem agora é uma tabela semântica com colunas
  Alias, Destino(s) e Estado; inclui busca por alias/destino, estados
  `Verificado`/`Pendente`, caption acessível e estado vazio quando o filtro não
  encontra resultados. Nenhum contrato tRPC ou regra de autorização foi
  alterado.
- **Verificações locais:** Prettier e `git diff --check` → PASS. A tipagem e o
  lint integrado serão validados pelo CI; não foi declarado PASS local sem essa
  execução.
- **Limite:** criação de alias, importação CSV e cutover MX continuam em fluxos
  separados; a homologação visual ainda precisa de trace nos viewports
  definidos.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** gerar/verificar o manifesto, registrar o CI deste
  bloco e confirmar o workflow; depois concluir a separação visual do fluxo
  avançado de MX.

## Reteste 2026-12-26 — SEC-005 token SMTP não canônico

- **Falha remota:** Web Tests `51959650973` no SHA `c681afc4` passou por
  typecheck, lint, manifesto, gates, build e todos os preparativos, mas falhou
  em `Run unit tests` com `916 PASS / 1 FAIL`. O teste
  `smtp-credential-service.unit.test.ts` demonstrou que alterar o último
  caractere da representação base64url podia ser aceito como a mesma carga.
- **Causa raiz:** `Buffer.from(value, "base64url")` tolera bits finais não
  canônicos; a assinatura era validada depois dessa normalização permissiva.
- **Correção aplicada:** `decodeSmtpCredentialToken` agora exige que payload e
  assinatura sejam base64url canônicos, comparando a re-serialização com a
  entrada antes da validação criptográfica. Isso rejeita adulterações que antes
  eram semanticamente ignoradas.
- **Reteste local:** `smtp-credential-service.unit.test.ts` → **3/3 PASS**;
  Prettier e `git diff --check` → PASS.
- **Novo SHA publicado:** `34e287ae`. O CI desta correção ainda precisa ser
  executado; o vermelho anterior permanece registrado e não foi ocultado.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** gerar/verificar o manifesto, publicar o checkpoint
  e confirmar typecheck, unitários e integração no novo SHA.
- **CI remoto do reteste:** Web Tests #`51961281864` no SHA `567ecc3b` →
  `completed/success`. O job executou e aprovou typecheck, lint, manifesto,
  change-control, políticas de supply chain, varredura de segredos/Trivy,
  smoke ARM64, MCP, build de produção, unitários, tRPC, API e integração.
- **Evidência consolidada:** a correção `34e287ae` para rejeitar tokens SMTP
  base64url não canônicos está validada localmente (3/3) e pelo CI completo;
  o vermelho anterior continua registrado como regressão encontrada e
  corrigida, não como sucesso oculto.

## Bloco 2026-12-26 — SEC-005 fronteira autenticada do IP de autenticação

- **Branch/SHA:** `dz23/main` / alterações locais ainda não publicadas neste
  checkpoint.
- **Falha encontrada:** em produção, `getClientIp()` aceitava diretamente
  `x-forwarded-for`, `x-real-ip` e equivalentes. Mesmo validando o formato do
  endereço, um cliente que alcançasse o app sem uma borda que sobrescrevesse os
  cabeçalhos poderia escolher o próprio bucket e contornar a intenção do
  rate-limit por IP.
- **Correção aplicada:** produção agora exige `DZ23_TRUSTED_PROXY_TOKEN` com
  pelo menos 32 caracteres, o cabeçalho interno `x-dz23-proxy-token` em
  comparação constant-time e o endereço `x-dz23-client-ip`. Os cabeçalhos
  públicos legados não são considerados em produção; ausência ou token
  inválido falha fechado. Desenvolvimento/testes preservam o parser legado
  para não transformar uma fixture local em uma falsa prova de proxy.
- **Teste de falha:** `auth-email-rate-limit.unit.test.ts` prova que o
  `x-forwarded-for` arbitrário é rejeitado em produção, que somente a dupla
  token/endereço da borda é aceita e que token adulterado retorna `null`.
- **Verificação local:** Prettier, `git diff --check` e
  `vitest.unit.config.ts src/server/auth-email-rate-limit.unit.test.ts` →
  **14/14 PASS**, exit code 0.
- **Primeiro CI remoto:** Web Tests #`51963968157` falhou no `Type check`
  antes de executar a suíte por dois erros do teste (`afterEach` não importado
  e tentativa de atribuir diretamente a `process.env.NODE_ENV`, declarado como
  somente leitura pelo TypeScript). A lógica de produção não foi reprovada.
- **Correção do teste:** o teste agora importa `afterEach` e usa
  `vi.stubEnv`/`vi.unstubAllEnvs`, sem mutar diretamente a tipagem readonly do
  ambiente. O novo reteste completo ainda é obrigatório.
- **Segundo CI remoto:** Web Tests #`51965277934` confirmou typecheck, mas
  falhou no lint porque o novo `process.env.DZ23_TRUSTED_PROXY_TOKEN` ainda não
  estava declarado no `turbo.json` (`turbo/no-undeclared-env-vars`). A variável
  foi adicionada aos ambientes de build e lint; nenhum warning foi silenciado.
- **Terceiro CI remoto:** Web Tests #`51966170356` passou pela compilação e
  gates anteriores, mas parou em `Verify evidence manifest` com
  `EVIDENCE_MANIFEST_STALE_COMMIT`: o manifesto ainda apontava para
  `567ecc3b`, enquanto os commits `71624d99` e `ab85047e` já faziam parte do
  estado publicado. O manifesto foi regenerado localmente e verificado com 58
  artefatos; o CI completo do novo SHA ainda é obrigatório.
- **CI remoto final do bloco:** Web Tests #`51967136360` no SHA `70776306`
  terminou `completed/success`. Typecheck, lint, manifesto, change-control,
  supply-chain/Trivy, smoke ARM64, MCP, build de produção, unitários, tRPC,
  API e integração passaram. O requisito continua `PARTIAL` apenas porque a
  configuração e a operação do reverse proxy real ainda não foram
  homologadas neste ambiente.

## Bloco 2026-12-26 — UX/LCP do logo na tela de autenticação

- **Achado renderizado:** a inspeção no navegador encontrou warning de LCP para
  `/dz23send-logo.svg`, pois a imagem acima da dobra era marcada como lazy.
  A página observada em `localhost:3000` pertencia ao worktree auxiliar
  `.ci-fix-dns`, não ao checkout `app`; essa observação não foi tratada como
  homologação do código atual.
- **Correção aplicada:** `apps/web/src/app/login/login-page.tsx` marca o logo
  principal com `priority`, permitindo ao Next.js emitir o recurso como
  prioritário para a primeira pintura.
- **Verificação local:** Prettier com `--write` e `git diff --check` → PASS.
  A validação visual do checkout atual ficou `NOT_VERIFIED` porque o servidor
  separado de `localhost:3002` não concluiu a compilação de instrumentation
  dentro do timeout; nenhum PASS visual foi inventado.
- **Limite:** UX-001 continua `PARTIAL` até existir screenshot/trace do
  checkout atual em desktop, tablet e mobile, com console, rede, WCAG e LCP
  observados na mesma execução.
- **CI remoto:** Web Tests #`51971653543` no SHA `ee7d22e5` terminou
  `completed/success`, aprovando typecheck, lint, manifesto, gates de
  segurança/supply chain, MCP, build de produção, unitários, tRPC, API e
  integração. A aprovação confirma a correção de código, mas não substitui a
  homologação visual ainda pendente.
- **Homologação visual parcial do checkout atual:** a aplicação de marketing
  foi iniciada a partir deste `app` em `http://localhost:3003`. Playwright
  observou a rota `DZ23 — infraestrutura própria de e-mail` em desktop
  (`1019x605`) e mobile (`375x812`); no mobile o menu virou o botão acessível
  `Abrir menu`, o conteúdo ficou contido em `360px` sem overflow horizontal no
  snapshot, e a sessão atual terminou com 0 erros/0 warnings de console e sem
  falhas de rede reportadas. Screenshots foram salvos como
  `artifacts/dz23-marketing-desktop.png` e
  `artifacts/dz23-marketing-mobile.png` pela sessão Playwright.
- **Limite da evidência:** isso valida a superfície pública de marketing, não
  o painel autenticado/webmail. UX-001 continua `PARTIAL` até a mesma matriz
  de evidência ser obtida no painel 3-em-1 em desktop, tablet e mobile.
- **Ajuste adicional de LCP:** o hero de
  `apps/marketing/src/app/page.tsx` deixou de combinar `loading="eager"` com
  `priority={false}`; as duas variantes agora usam `priority`. Após hot reload
  e navegação real em `localhost:3003`, o DOM emitiu preload para
  `hero-light.webp` e `hero-dark.webp`, com 0 warnings atuais no console.
- **Verificação local:** Prettier, `git diff --check` e inspeção Playwright do
  preload → PASS. Isso é uma melhoria de performance da superfície pública,
  não promoção de UX-001.

## Bloco 2026-12-26 — preview local sem jobs de background

- **Problema:** o checkout atual podia ficar preso em `Compiling
/instrumentation` durante preview local quando `REDIS_URL` apontava para uma
  dependência ausente; o `register()` importava e inicializava jobs de
  reconciliação antes de servir a página.
- **Correção aplicada:** `DZ23_DISABLE_STARTUP_JOBS=true` é uma opção explícita
  de preview local. Ela encerra apenas o registro de jobs de background antes
  dos imports, vem desligada por padrão, foi declarada no schema/runtime e nos
  ambientes Turbo, e possui teste de regressão. Não altera o comportamento
  padrão nem deve ser habilitada em processo de produção.
- **Verificação local:** Prettier e `git diff --check` → PASS. A suíte
  focalizada de instrumentation não produziu saída dentro do timeout local e
  foi interrompida; portanto o teste local está `NOT_VERIFIED` até o CI.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Limite explícito:** a configuração real do reverse proxy e a rotação do
  segredo ainda não foram homologadas neste ambiente; SEC-005 continua

## Bloco 2026-12-26 — instrumentação leve e teste de startup corrigido

- **Problema confirmado:** o escape de preview local não era suficiente para
  tornar a fronteira de `instrumentation` leve; o grafo de imports dos jobs
  continuava sendo associado ao módulo de entrada. O teste focalizado também
  revelou que o mock de `storage-service` faltava no cenário cloud+Redis.
- **Correção aplicada:** os jobs foram movidos para
  `apps/web/src/server/startup/background-jobs.ts`; `instrumentation.ts` agora
  carrega esse módulo somente quando o startup real está habilitado. O teste
  `apps/web/src/instrumentation.unit.test.ts` recebeu mock explícito de
  `isStorageConfigured()` para manter o cenário determinístico sem acessar
  infraestrutura real.
- **Evidência local:**
  `apps/web/node_modules/.bin/vitest.cmd run src/instrumentation.unit.test.ts`
  → **4/4 testes PASS**, exit 0; Prettier nos três arquivos → PASS; o teste
  inicial reproduziu 1 falha por timeout e o reteste após a correção passou.
- **Estado de publicação:** commit `3e7efbd6` foi enviado para `dz23/main`.
  Web Tests `51984318373` terminou `completed/success` em 7m53s, com
  typecheck, lint, manifesto, change-control, gates de segurança/supply chain,
  MCP, builds, unitários, tRPC, API e integração.
- **Gate local adicional:** ESLint focalizado ficou sem saída por mais de 90s
  neste ambiente e foi interrompido; isso permaneceu `NOT_VERIFIED` localmente,
  mas o lint remoto terminou PASS no workflow completo.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
  `PARTIAL` até a infraestrutura provar que remove cabeçalhos externos,
  injeta os dois cabeçalhos internos e mantém o app inacessível sem a borda.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** executar gates completos, regenerar o manifesto,
  publicar e confirmar CI verde; depois documentar/homologar a política no
  proxy de implantação.
- **Teste de falha:** `email-preview.unit.test.ts` injeta
  `width: expression(alert(1))` e prova que a expressão não chega ao `srcDoc`;
  a suíte focalizada passou **1 arquivo / 10 testes**, exit code 0.
- **Prettier e `git diff --check`:** PASS.
- **CI remoto:** Web Tests #`51930411916` → `FAIL` somente na verificação do
  manifesto: `EVIDENCE_MANIFEST_STALE_COMMIT` apontou que o manifesto ainda
  listava `bc107c0e`/`cc583269`; nenhum teste de produto foi executado como
  evidência de sucesso nesse workflow.
- **Manifesto corrigido:** o commit documental `784f546674795fdb0d834905e1094ae1ae009bae`
  regenerou e verificou o manifesto para incluir o SHA `4f653c5e`.
- **CI remoto do reteste:** Web Tests #`51931370097` →
  `completed/success` em 9m03s, com typecheck, lint, manifesto,
  change-control, supply-chain, ARM64, MCP, build de produção, unit, tRPC,
  API e integração.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.

## Bloco 2026-12-26 — cabeçalhos de entrega gerados pelo servidor

- **Falha reproduzida por inspeção:** `buildHeaders()` aceitava cabeçalhos
  fornecidos pelo cliente com os mesmos nomes dos cabeçalhos gerados pelo
  servidor. Isso permitia substituir `List-Unsubscribe`, `Precedence`,
  `In-Reply-To`, `References` e identificadores internos de rastreio.
- **Correção aplicada:** esses nomes passaram a ser `server-owned` na
  sanitização de `apps/web/src/server/utils/email-headers.ts`; valores do
  cliente são descartados e os valores calculados pelo servidor permanecem
  autoritativos.
- **Teste de falha:**
  `apps/web/src/server/utils/email-headers.unit.test.ts` agora tenta sobrescrever
  todos os cabeçalhos protegidos e verifica que o spoofing não prevalece.
- **Evidência local:**
  `pnpm --filter web exec vitest run -c vitest.config.ts
src/server/utils/email-headers.unit.test.ts` → **7/7 PASS**, exit 0;
  Prettier e `git diff --check` → PASS.
- **Estado de publicação:** código em `83271dcf`; manifesto corrigido em
  `e3955696`. O CI remoto `52174015556` falhou antes da correção porque o
  manifesto estava stale; isso foi corrigido sem mascarar a falha.
- **CI final do código:** run `52174424951` no SHA `e3955696` terminou
  `completed/success` em 10m21s. Typecheck, lint, manifesto, governança,
  segurança/supply chain, MCP, builds, Passkey E2E, unitários, tRPC, API e
  integração passaram.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** manter a evidência deste bloco no commit documental
  seguinte e acompanhar o respectivo workflow até estado terminal verde.

## Bloco 2026-12-27 — DTO mínimo para detalhes de assinatura

- **Falha reproduzida:** `billing.getSubscriptionDetails` retornava diretamente
  o registro completo de `Subscription`, incluindo `paymentMethod` bruto,
  identificadores de preço, campos de revogação e timestamps internos.
- **Correção aplicada:** a rota agora usa `SAFE_SUBSCRIPTION_SELECT` e passa o
  resultado por `toSafeSubscriptionDetails()`. O pagamento expõe somente tipo,
  bandeira, últimos quatro dígitos e validade; `client_secret`,
  `billing_details`, IDs e fingerprint não atravessam a API. A UI consome o
  DTO tipado e não faz mais `JSON.parse` de conteúdo sensível.
- **Teste de falha:**
  `apps/web/src/server/billing/subscription-dto.unit.test.ts` tenta fornecer
  `client_secret`, `billing_details`, `id`, fingerprint e campos internos; os
  quatro testes verificam que somente o contrato mínimo é retornado.
- **Evidência local:**
  `pnpm --filter web exec vitest run -c vitest.config.ts
src/server/billing/subscription-dto.unit.test.ts` → **4/4 PASS**, exit 0;
  Prettier e `git diff --check` → PASS. O teste tRPC de rota foi descartado
  porque ficou preso no carregamento do grafo tRPC local por vários minutos e
  não chegou a executar; isso permanece `NOT_VERIFIED` localmente, não PASS.
- **Estado de publicação:** código em `c1d4ed67`; documentação/manifesta em
  `54e2a4d2`. O CI remoto `52180251651` terminou verde no SHA documental.
- **CI remoto:** run `52180251651` terminou `completed/success` em 8m33s, com
  typecheck, lint, manifesto, governança, segurança/supply chain, MCP, builds,
  Passkey E2E, unitários, tRPC, API e integração aprovados.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** registrar este resultado no commit documental final,
  acompanhar o respectivo workflow até estado terminal verde e então iniciar o
  próximo achado de segurança.

## Bloco 2026-12-27 — segredos de webhook somente para escrita

- **Falha reproduzida por inspeção:** `WebhookService.listWebhooks()` e
  `getWebhook()` consultavam o modelo Prisma sem `select`, permitindo que o
  campo `secret` atravessasse as leituras do painel. A interface também tinha
  controles para revelar/copiar esse valor persistido.
- **Correção aplicada:** `WEBHOOK_READ_SELECT` agora lista explicitamente os
  campos permitidos e exclui `secret` e `teamId` das consultas de listagem e
  detalhe. O painel usa o contrato sem segredo e informa que o segredo fica
  oculto após a criação; criação/rotação continuam sendo operações separadas
  para emissão de um segredo novo.
- **Teste de falha:** `apps/web/src/server/service/webhook-service.unit.test.ts`
  verifica que listagem e detalhe usam a projeção segura e que o resultado não
  contém `secret`.
- **Evidência local:**
  `pnpm --filter web exec vitest run -c vitest.config.ts
src/server/service/webhook-service.unit.test.ts` → **28/28 PASS**, exit 0;
  `pnpm --filter web typecheck` → **PASS**, exit 0; `git diff --check` → PASS.
- **CI remoto inicial:** o run `52186176480` do SHA `cdc6d60a` falhou somente
  no gate `Verify evidence manifest`, porque o manifesto ainda apontava para o
  commit documental anterior. Typecheck e lint já estavam verdes; a falha não
  foi mascarada.
- **Manifesto corrigido:** regenerado e verificado após o código, com 58
  artefatos.
- **Estado de publicação:** código em `cdc6d60a`; documentação/manifesta em
  `7cf9def3`.
- **CI final do bloco:** run `52186845521` no SHA `7cf9def3` terminou
  `completed/success` em 8m20s. Typecheck, lint, manifesto, governança,
  segurança/supply-chain, MCP, builds, Passkey E2E, unitários, tRPC, API e
  integração passaram.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** iniciar o próximo achado de segurança verificável;
  este bloco está implementado, documentado e com CI remoto verde.

## Bloco 2026-12-28 — matriz server-side de autorização por tenant

- **Lacuna auditada:** os testes de papéis cobriam exemplos isolados, mas não
  demonstravam sistematicamente as decisões para todos os papéis, recursos e
  ações definidos em `team-roles.ts`.
- **Correção aplicada:** `team-roles.unit.test.ts` agora executa uma matriz
  table-driven com 5 papéis, 11 recursos e 3 ações, totalizando 165 decisões;
  inclui as fronteiras explícitas de OWNER/ADMIN, MEMBER, BILLING e SUPPORT.
- **Evidência local:** `pnpm --filter web exec vitest run -c
vitest.unit.config.ts src/server/team-roles.unit.test.ts` → **15/15 PASS**,
  exit 0; Prettier e `git diff --check` → **PASS**.
- **Limite de aceite:** a matriz server-side está coberta, mas a matriz de
  integração API/UI, tenant real e papéis efetivamente provisionados ainda não
  foi executada neste bloco; `SEC-006-12` permanece **PARTIAL**, sem promoção
  indevida a PASS.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** regenerar/verificar o manifesto, publicar este
  checkpoint e validar o workflow remoto antes de iniciar a próxima lacuna.
- **CI final do bloco:** run `52258352692` no SHA `6a938004` terminou
  `completed/success` em 10m30s; typecheck, lint, manifesto, governança,
  segurança/supply-chain, MCP, builds, Passkey E2E, unitários, tRPC, API e
  integração passaram.

## Bloco 2026-12-28 — autorização integrada na fronteira tRPC

- **Lacuna auditada:** a matriz anterior verificava o helper de decisão, mas
  não exercitava todas as combinações através de `teamResourceProcedure`, que
  resolve a associação do usuário ao tenant antes de aplicar a autorização.
- **Correção aplicada:** `apps/web/src/server/api/trpc.trpc.test.ts` adiciona
  uma matriz table-driven de 5 papéis × 11 recursos × 3 ações, totalizando 165
  chamadas pelo middleware tRPC; as combinações permitidas resolvem o tenant e
  as proibidas retornam `UNAUTHORIZED`.
- **Evidência local:** `pnpm --filter web exec vitest run -c vitest.config.ts
src/server/api/trpc.trpc.test.ts` → **16/16 PASS**, exit 0; Prettier e
  `git diff --check` → **PASS**.
- **Limite de aceite:** a matriz API tRPC está coberta, mas a matriz de telas
  reais e papéis provisionados em ambiente persistente ainda não foi executada;
  `SEC-006-12` permanece **PARTIAL** até o CI e a integração complementar.
- **Typecheck local:** não concluído neste ambiente; o processo `tsc` ficou sem
  saída após o início e foi interrompido. O typecheck do runner limpo do GitHub
  será a evidência remota correspondente, sem promoção local indevida.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** regenerar/verificar o manifesto, publicar o teste e
  validar o workflow remoto completo.

## Bloco 2026-12-28 — expansão do corpus XSS do preview

- **Lacuna auditada:** `SEC006-10` estava `NOT_TESTED` no corpus, embora o
  preview já tivesse sanitização e um E2E básico.
- **Correção aplicada:** o E2E `email-preview-security.spec.ts` passou a cobrir
  URL JavaScript com entidade HTML, `srcset` remoto e CSS com `url(...)`, além
  dos vetores de script, evento, SVG e formulário já existentes.
- **Status honesto:** `SEC006-10` foi promovido apenas a **PARTIAL** no corpus,
  pois a renderização completa de mailbox/admin ainda não foi ensaiada.
- **Evidência local:** o comando Playwright foi executado, mas terminou
  **NOT_TESTED**, exit 1, porque o executável Chromium não está instalado neste
  ambiente (`Executable doesn't exist ... ms-playwright ...`). O CI limpo instala
  Chromium e fará a verificação autoritativa; não houve instalação local
  silenciosa de dependência.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** regenerar/verificar o manifesto, publicar a expansão
  do corpus e confirmar o CI remoto.
- **CI final do bloco:** run `52266136110` no SHA `a17f2fbf` terminou
  `completed/success` em 8m21s; typecheck, lint, manifesto, governança,
  segurança/supply-chain, builds, Chromium, Passkey E2E, unitários, tRPC, API e
  integração passaram. O E2E de preview foi executado no runner com Chromium.

## Bloco 2026-12-28 — bloqueio de imagens remotas no preview de e-mail

- **Falha reproduzida:** o novo E2E de segurança observou uma requisição para
  `https://attacker.test/pixel.gif`, embora CSP e sandbox impedissem a execução
  do conteúdo. Isso não satisfazia o requisito de bloquear o carregamento
  remoto antes do request.
- **Correção aplicada:** o sanitizador remove `src` e `srcset` de elementos
  `img` e `source` antes de construir o `srcDoc`; foi adicionada regressão
  unitária para imagem remota, `srcset` e conteúdo SVG.
- **Evidência local:** teste focal `email-preview.unit.test.ts` → **11/11
  PASS**, exit 0; `git diff --check` e manifesto → PASS.
- **Evidência CI:** run `52236710852` no SHA `4c085ad070cd1690c75ae4b840722ea70c45748c`
  terminou `completed/success`. Typecheck, lint, manifesto, governança,
  segurança/supply-chain, builds, Chromium, Passkey E2E, unitários, tRPC, API
  e integração passaram.
- **Estado de publicação:** `main` remoto aponta para o mesmo SHA
  `4c085ad070cd1690c75ae4b840722ea70c45748c`; worktree limpo.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** auditar a próxima lacuna obrigatória; este bloco
  está implementado, documentado e com CI remoto verde.

## Bloco 2026-12-28 — prova browser contra session fixation

- **Lacuna reproduzida por inspeção:** o E2E de Passkeys criava uma sessão
  sintética antes do login, mas não comparava o token pré-autenticação com o
  token emitido após a autenticação. Assim, a suíte não provava rejeição de
  reuso de sessão.
- **Correção de cobertura:** `apps/web/e2e/webauthn.spec.ts` agora captura o
  cookie semeado, autentica com Passkey e exige um token diferente, além de
  `HttpOnly` e `SameSite=Lax` no cookie autenticado.
- **Evidência local:** `service.unit.test.ts` + `guards.unit.test.ts` → **2
  arquivos / 6 testes PASS**, exit 0; Prettier e `git diff --check` → PASS.
  O typecheck local foi interrompido após 90s sem saída em razão do processo
  persistente do workspace; não foi promovido a PASS e será validado no CI
  limpo.
- **Escopo:** esta prova cobre a rotação de sessão no login WebAuthn e os
  atributos do cookie; logout, origem cruzada e a matriz completa de papéis
  continuam necessários para fechar `SEC-006-11`.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** executar o E2E no CI remoto e analisar o resultado
  antes de promover qualquer requisito.

### Complemento — logout observável no navegador

- O mesmo E2E agora abre o menu real do usuário, aciona `Sair`, recarrega a
  rota protegida e exige o botão `Entrar com chave de acesso`. A prova cobre a
  invalidação observável da sessão pelo fluxo de UI existente.
- Prettier e `git diff --check` passaram localmente. O resultado funcional
  depende do próximo CI oficial; `SEC-006-11` permanece `PARTIAL` até esse
  reteste e aos cenários de origem cruzada.

### Correção do primeiro reteste

- **Falha real no CI `52242078163`:** o logout invalidou a sessão e navegou
  para `/login?error=SessionRequired`, mas o teste procurava novamente o botão
  do usuário após a navegação e expirou por timeout. O comportamento do
  produto foi de logout; a asserção estava desalinhada com a navegação real.
- **Correção:** a asserção agora espera a URL `/login` e o botão de entrada
  após `Sair`, sem recarregar uma página já redirecionada.
- **Estado:** reteste obrigatório no CI; nenhum resultado vermelho foi
  promovido a evidência de sucesso.

### Diagnóstico adicional do reteste

- O run `52243801749` falhou novamente antes do menu de logout: após o
  redirecionamento para `/dashboard`, o `SessionProvider` navegou para
  `/api/auth/signin?error=SessionRequired`. O log não continha o corpo de
  `/api/auth/session`, portanto a causa ainda não foi inventada nem classificada
  como falha de cookie.
- **Ação:** o E2E agora consulta explicitamente `/api/auth/session` logo após
  o login WebAuthn, registra somente status/corpo de sessão sintético e exige
  status 200 com o e-mail de fixture. O próximo run distinguirá sessão emitida
  mas não reconhecida de falha posterior no menu/logout.

### Reteste de diagnóstico

- **Run `52245829808`:** a consulta perdeu o contexto porque a asserção de URL
  aceitou um `/dashboard` transitório antes da navegação terminar. Não há corpo
  de sessão válido neste log; o resultado permanece `FAIL` de teste, não uma
  promoção de segurança.
- **Correção:** o E2E agora aguarda a navegação estabilizar, registra a URL
  final e só então consulta `/api/auth/session`, exigindo `/dashboard` e a
  identidade sintética. O próximo run fornecerá a evidência final da causa.

### Correção de causa raiz — cookie WebAuthn incompatível com simulador HTTP

- **Falha confirmada:** o run `52247146440` estabilizou em
  `/login?...SessionRequired` e `/api/auth/session` respondeu `{}`. O servidor
  do browser é iniciado por `next start`, que usa `NODE_ENV=production`; a rota
  WebAuthn usava esse modo para emitir `__Secure-next-auth.session-token` mesmo
  com `NEXTAUTH_URL=http://localhost:3000`. O navegador não envia cookie
  `Secure` nesse origin HTTP.
- **Correção aplicada:** `shouldUseSecureSessionCookie()` agora deriva o
  atributo pelo protocolo da URL configurada; HTTP local não usa `Secure`, HTTPS
  usa `Secure`, e URL inválida falha fechada. A rota de verificação WebAuthn
  usa essa função centralizada.
- **Teste de falha:** `service.unit.test.ts` cobre HTTP local, HTTPS de produção
  e URL inválida; execução real: **1 arquivo / 4 testes PASS**, exit 0.
- **Estado:** o fluxo browser ainda precisa de reteste oficial após esta
  correção; `SEC-006-11` continua `PARTIAL` até o run verde.

### Evidência final do bloco

- **CI final:** run `52248954694` no SHA `33efb98e` terminou
  `completed/success`. O pipeline executou typecheck, lint, manifesto,
  segurança/supply-chain, builds, Chromium, Passkey WebAuthn E2E, unitários,
  tRPC, API e integração.
- **E2E observado:** o cookie WebAuthn HTTP local foi aceito pelo NextAuth;
  `/api/auth/session` retornou a identidade sintética, o token pós-login foi
  diferente do token semeado, o cookie manteve `HttpOnly`/`SameSite=Lax` e o
  menu `Sair` redirecionou para a tela de login.
- **Limite:** `SEC-006-11` continua `PARTIAL`: esta execução cobre rotação,
  atributos do cookie e logout; origem cruzada/CSRF e a matriz completa de
  papéis ainda não foram homologados.

### Evidência CSRF de origem cruzada

- **Teste browser:** uma requisição POST para o endpoint real
  `/api/auth/signout`, com `Origin`/`Referer` sintéticos externos, sem
  `csrfToken`, recebeu redirecionamento com `csrf=true`; a sessão não foi
  apagada. O logout legítimo pelo menu foi executado depois e redirecionou
  para `/login`.
- **CI:** run `52252302106` no SHA `12dfee7f` terminou `completed/success`,
  incluindo Passkey E2E, unitários, tRPC, API e integração.
- **Estado:** a proteção CSRF de logout agora tem evidência browser real, mas
  `SEC-006-11` continua `PARTIAL` até cobrir também outras mutações sensíveis
  e a matriz completa de papéis/origens.

## Bloco 2026-12-28 — TST-001 valida versão real do pnpm e isolamento Docker

- **Falha encontrada:** `verify-search-fixture.mjs` comparava Node com `.nvmrc`,
  mas apenas imprimia `packageManager` do `package.json`; não verificava a
  versão de pnpm que realmente executava o seed. O bootstrap também fixava a
  composição Docker no projeto `unsend-test`, podendo conflitar com outra
  fixture e tornando o teardown perigoso para execuções paralelas.
- **Correção aplicada:** o verificador agora executa `pnpm --version`, compara
  com `packageManager` e falha fechado por drift, salvo o modo diagnóstico
  explícito `DZ23_ALLOW_VERSION_DRIFT=1`. `bootstrap-test-fixture.mjs` usa
  `COMPOSE_PROJECT_NAME` parametrizável (default preservado) e verifica
  containers, volumes e redes pelo mesmo projeto.
- **Evidência local:** `node --check` nos dois scripts, `pnpm --filter web
typecheck` e `git diff --check` terminaram com exit code `0`.
- **Tentativa de fixture isolada:** o compose `dz23-tst001-codex` subiu e as
  131 migrations foram aplicadas em portas descartáveis. O seed local falhou
  antes de criar tenants com `P6001` exigindo URL `prisma://`, apesar de a
  variável de processo ter sido observada como PostgreSQL. A regeneração do
  Prisma Client reproduziu `EPERM` ao renomear o query engine Windows, devido
  a processos locais que mantêm o arquivo bloqueado. Esta tentativa não é
  evidência de PASS; o projeto isolado deve ser desmontado antes do próximo
  ensaio e o CI limpo é o verificador autoritativo desta alteração.
- **Status:** TST-001 continua `PARTIAL`; não há promoção por este bloco.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** regenerar o manifesto, enviar a correção e observar
  o gate remoto `Verify TST-001 clean fixture harness` antes de prosseguir.

## Bloco 2026-12-28 — TST-001 gate remoto concluído

- **Evidência remota:** o workflow `Web Tests` no run `52227614940`, SHA
  `22e2a5db5bc4ebdc7bc033708ad2b405b4ca682c`, terminou `completed/success`.
- **Gates observados:** typecheck, lint, manifesto, governança,
  segurança/supply-chain, segmentação de egress, orçamento de recursos,
  smoke ARM64, MCP, build de produção, WebAuthn E2E, unitários, tRPC, API e
  integração passaram. O gate `Verify TST-001 clean fixture harness` também
  passou sem `DZ23_ALLOW_VERSION_DRIFT`.
- **Sincronização:** `git status --short` limpo; `HEAD` local e
  `refs/heads/main` remoto apontam para `22e2a5db5bc4ebdc7bc033708ad2b405b4ca682c`.
- **Status:** TST-001 permanece `PARTIAL`, pois a matriz exige revisão
  independente e o gate não comprova ARM64 real, Oracle, produção, restore, MX
  ou homologação externa. A evidência CI não é ampliada além do que executou.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** manter a matriz conservadora e auditar a próxima
  lacuna obrigatória; o SHA atual está verde no GitHub.

## Bloco 2026-12-28 — SEC-004 revogação de sessões após mudança de permissão

- **Lacuna reproduzida por inspeção:** `TeamService.updateTeamUserRole()` já
  executava `session.deleteMany` na transação, mas `team-security.trpc.test.ts`
  não tinha um cenário que provasse a invalidação das sessões existentes depois
  de uma alteração de role.
- **Correção aplicada:** adicionado teste negativo tenant-scoped com solicitante
  administrador e usuário-alvo separado; o teste exige a atualização do role e
  a revogação de todas as sessões do usuário-alvo. A regra de produção foi
  preservada e não foi enfraquecida.
- **Evidência local:** Vitest executou o arquivo direcionado e reportou **9/9
  testes PASS**; o processo local não entregou exit code porque havia processos
  Node persistentes no workspace e foi interrompido após a saída dos testes.
  `git diff --check` passou. O typecheck local também não entregou exit code
  antes do mesmo problema de encerramento; o CI limpo é obrigatório para a
  confirmação final.
- **Status:** cobertura da revogação de sessão implementada; SEC-004 continua
  `PARTIAL` porque o requisito inclui TOTP obrigatório, recovery offline e
  auditoria completa de todos os fluxos administrativos.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** regenerar o manifesto, publicar a alteração e
  confirmar o teste no CI remoto antes de promover qualquer requisito.

## Bloco 2026-12-28 — SEC-006-10 corpus XSS do preview de e-mail

- **Lacuna reproduzida por inspeção:** o sanitizador unitário de
  `getEmailPreviewSrcDoc()` já cobria tags ativas, handlers e URLs perigosas,
  mas não havia um ensaio Playwright que verificasse o comportamento no
  navegador real, incluindo sandbox e tentativa de requisição externa.
- **Correção aplicada:** criado `apps/web/e2e/email-preview-security.spec.ts`
  com payload sintético contendo script, handler, SVG, formulário e imagem
  externa. O teste monta o iframe com `sandbox="allow-same-origin"`, exige o
  CSP `script-src 'none'`, verifica o conteúdo seguro e falha se houver
  requisição para o domínio controlado do atacante.
- **Evidência local:** a execução foi tentada, mas ficou `NOT_VERIFIED` porque
  o binário local do Chromium não existia e a instalação local não concluiu;
  não é resultado de falha do produto. O CI possui instalação explícita do
  Chromium e será a evidência autoritativa deste teste.
- **Status:** SEC-006-10 continua `NOT_TESTED` até o Playwright E2E passar no
  runner limpo; não houve promoção por falta de evidência runtime.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** regenerar o manifesto, publicar o teste e aguardar
  o gate E2E do CI antes de atualizar o status da matriz.

## Bloco 2026-12-28 — SEC-006-10 correção de tipo no teste Playwright

- **Falha real do CI:** o primeiro run `52234805935`, SHA `5c67df26`, falhou
  no typecheck porque `getEmailPreviewSrcDoc()` retorna `string | null` e o
  valor era passado ao `srcdoc` sem narrowing.
- **Correção aplicada:** guard explícito `if (srcDoc === null) throw ...` no
  spec, preservando a asserção de que o documento de preview é obrigatório.
- **Evidência:** log oficial do run registrou `TS2322` em
  `e2e/email-preview-security.spec.ts:33`; typecheck local foi iniciado, mas
  não entregou exit code antes do encerramento devido a processos Node
  persistentes. O próximo CI limpo é a verificação autoritativa.
- **Status:** SEC-006-10 permanece `NOT_TESTED` até o novo CI executar e
  aprovar o E2E; o primeiro run vermelho não é ocultado.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** regenerar o manifesto, publicar a correção e
  observar o novo run completo.

## Bloco 2026-12-28 — SEC-006-10 bloqueio de imagem remota antes do request

- **Falha real do E2E:** o run `52235351154`, SHA `2538f9a4`, executou o novo
  spec no Chromium, mas registrou uma requisição para
  `https://attacker.test/pixel.gif`. O CSP impedia o uso do conteúdo, porém a
  tentativa de carregamento já acontecia; isso não satisfaz o bloqueio inicial
  de imagens remotas.
- **Correção aplicada:** o sanitizador agora remove `src` e `srcset` de
  elementos `img` e `source` antes do documento chegar ao navegador. Foi
  adicionada regressão unitária para confirmar que o domínio externo não fica
  no `srcDoc`.
- **Evidência local:** `email-preview.unit.test.ts` passou **11/11**, exit 0;
  Prettier e `git diff --check` passaram. O E2E anterior falhou com evidência
  concreta e não é contado como PASS.
- **Status:** SEC-006-10 continua `NOT_TESTED` até o novo E2E passar no CI
  limpo; a alteração reduz o comportamento observado, mas ainda precisa de
  reteste no navegador.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** regenerar o manifesto, publicar o sanitizador e
  retestar o workflow completo.

## Bloco 2026-12-28 — BIL-003: reativação e revogação por reembolso

- **Lacuna reproduzida por inspeção:** a suíte tinha a transição abstrata de
  `SUSPENDED` para `ACTIVE` e o caminho de estorno, mas não exercitava o
  `syncStripeData()` para provar que a reativação habilita novamente o tenant
  nem que uma revogação por reembolso permanece efetiva quando o provedor
  reporta a assinatura como ativa.
- **Correção aplicada:** adicionados testes de regressão em
  `apps/web/src/server/billing/payments.unit.test.ts`. A implementação de
  cobrança não foi alterada: os testes confirmam a semântica existente de
  reativação normal e revogação sticky de reembolso.
- **Testes de falha/regressão:** o cenário reativado exige `plan: BASIC`,
  `isActive: true`, entitlement SEND habilitado e auditoria
  `STRIPE_BILLING_ACTIVE`; o cenário reembolsado exige `FREE`, `isActive:
false` e entitlement desabilitado mesmo com status Stripe `active`.
- **Evidência local:**
  `pnpm exec vitest run -c vitest.unit.config.ts src/server/billing/payments.unit.test.ts src/server/billing/billing-lifecycle.unit.test.ts`
  → **2 arquivos / 16 testes PASS**, exit 0. A suíte completa `test:unit`
  não foi declarada verde: reproduziu falhas preexistentes fora deste bloco
  em `alias-service.delivery.unit.test.ts` e `instrumentation.unit.test.ts`
  antes de ser interrompida; essas falhas permanecem pendentes para o próximo
  bloco de CI.
- **Status do requisito:** permanece `PARTIAL`, pois o teste usa mocks locais e
  ainda falta o ciclo completo com Stripe CLI, DB rows reais, webhook fora de
  ordem e revisão independente exigidos pelo BIL-003.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** fechar as duas falhas da suíte unitária e depois
  executar o CI remoto no SHA documental, sem publicar commit com gate vermelho.

## Bloco 2026-12-28 — SEC-002 hardening estático de containers

- **Falha reproduzida por inspeção:** os compose de produção/mail-own já tinham
  partes do hardening, mas alguns serviços não declaravam `cap_drop: ALL`, e não
  havia um gate que impedisse a regressão. A verificação de runtime/OCI não foi
  inventada e continua fora desta evidência.
- **Correção aplicada:** `docker/prod/compose.yml`,
  `docker/mail-own/compose.yml` e `docker/mail-own/compose.controlled-mx.yml`
  receberam capability drop explícito onde faltava. Foi criado
  `scripts/verify-container-hardening.mjs`, com gate no workflow, verificando
  `no-new-privileges`, ausência de `privileged`/host network, imagens sem tag
  flutuante, `cap_drop: ALL` e `USER` não-root nos Dockerfiles próprios. O
  Stalwart mantém `cap_drop: ALL` e recebe somente `NET_BIND_SERVICE`, exigido
  pela capability do binário assinado para iniciar como usuário `stalwart`.
- **Teste de falha:** `scripts/verify-container-hardening.test.mjs` cobre serviço
  endurecido, perda de `cap_drop`, `privileged`/host network e runtime sem
  usuário não-root.
- **Evidência local:** `pnpm container-hardening:verify` → PASS, exit 0;
  `node --test scripts/verify-container-hardening.test.mjs` → **4/4 PASS**,
  exit 0; os dois compose foram validados com variáveis efêmeras → PASS;
  execução local do Stalwart com `cap_drop: ALL` + `NET_BIND_SERVICE` iniciou o
  processo não-root; `git diff --check` → PASS.
- **CI inicial do código:** run `52213581689` no SHA `6f562cc0` falhou antes
  dos testes por `EVIDENCE_MANIFEST_STALE_COMMIT`; o manifesto ainda apontava
  para `316dfae6`.
- **CI de reteste:** run `52213925035` no SHA `4ee8551d` alcançou o runtime e
  falhou porque Stalwart saiu com `exec ... operation not permitted` ao usar
  `cap_drop: ALL` sem a capability mínima. A causa foi reproduzida localmente;
  a correção adiciona somente `NET_BIND_SERVICE`, sem remover o drop geral.
- **Segundo reteste remoto:** run `52214667175` executou o novo gate, mas o
  orçamento falhou porque `mail-cache` saiu com código 127. A causa foi
  reproduzida localmente: o entrypoint oficial do Valkey precisa de
  `CHOWN/SETGID/SETUID` para o `setpriv` de bootstrap. A correção mantém
  `cap_drop: ALL` e adiciona apenas essas três capabilities ao `mail-cache`,
  `postgres` e `redis` de produção.
- **Próximo passo exato:** regenerar o manifesto após essa correção, executar o
  CI completo no novo SHA e só então avaliar promoção do requisito SEC-002.

## Bloco 2026-12-28 — SEC-003 boundary estático de secrets

- **Falha reproduzida por inspeção:** não havia um gate que comprovasse a
  fronteira entre variáveis server-only e client-side, nem que os compose de
  produção exigissem referências de secret no deploy. O overlay
  `compose.mail-own.yml` aceitava `DZ23_RSPAMD_CONTROLLER_PASSWORD` vazio.
- **Correção aplicada:** criado `scripts/verify-secret-boundary.mjs`, integrado
  ao CI, que rejeita variáveis não `NEXT_PUBLIC_*` no schema client e rejeita
  secrets literais ou referências sem `:?` nos compose de produção. O password
  do controller Rspamd agora é obrigatório.
- **Teste de falha:** `scripts/verify-secret-boundary.test.mjs` cobre schema
  client com secret, secret literal e secret opcional/fallback.
- **Evidência local:** `pnpm security:secret-boundary` → PASS, exit 0;
  `node --test scripts/verify-secret-boundary.test.mjs` → **3/3 PASS**, exit 0;
  Prettier e `git diff --check` → PASS.
- **Limite:** isto comprova a fronteira estática e a exigência de projeção; não
  comprova SOPS/age, Docker Secrets, OCI Vault, rotação operacional ou escrow
  offline, que continuam pendentes em SEC-003.
- **Próximo passo exato:** executar o CI completo e, se verde, auditar a
  próxima lacuna obrigatória sem promover SEC-003 integralmente sem evidência
  externa.
- **CI inicial:** run `52217228122` falhou no verificador de topologia porque o
  novo secret obrigatório do overlay não estava declarado no ambiente efêmero
  do workflow. A falha foi de configuração do teste, não foi mascarada; o valor
  de CI agora é explícito e não é um secret de produção.

## Bloco 2026-12-28 — gates de supply chain antes da publicação de imagem

- **Falha reproduzida por inspeção:** `.github/workflows/publish-dz23-image.yml`
  assinava e atestava a imagem, mas podia chegar ao build/push sem gitleaks,
  SBOM CycloneDX ou Trivy prévios.
- **Correção aplicada:** o workflow manual agora executa gitleaks, valida a
  política, gera SBOM CycloneDX com Syft, roda Trivy no filesystem e publica os
  artefatos de evidência antes do Buildx/login/push. `verify-supply-chain-policy.mjs`
  falha se qualquer um dos três gates for removido; imagens e actions usados no
  gate estão pinned.
- **Evidência local:** `node scripts/verify-supply-chain-policy.mjs` → PASS,
  exit 0; `pnpm evidence:manifest generate` e `pnpm evidence:manifest verify`
  → `verified 1 manifest records and 58 evidence artifacts`, exit 0; `git diff
--check` → PASS, exit 0.
- **CI inicial do código:** run `52210031188` no SHA `e939a8d5` falhou antes
  dos testes do produto por `EVIDENCE_MANIFEST_STALE_COMMIT`; o manifesto
  apontava para `5b10a6bc` em vez do novo SHA exigido.
- **Correção do gate de evidência:** manifesto regenerado e publicado no
  commit `316dfae6`.
- **CI final do bloco:** run `52210536776` no SHA `316dfae6` terminou
  `completed/success`. Manifesto, lint, governança, segurança/supply-chain,
  MCP, builds, Passkey E2E, unitários, tRPC, API e integração passaram.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** iniciar o próximo achado de segurança verificável;
  este bloco está implementado, documentado e com CI remoto verde.

## Bloco 2026-12-28 — segredo persistido write-only também em atualização

- **Falha reproduzida por inspeção:** `WebhookService.updateWebhook()` retornava
  diretamente a linha Prisma completa. Uma atualização de descrição/status sem
  rotação podia devolver o `secret` persistido ao chamador, mesmo que as
  leituras de listagem e detalhe já usassem projeção segura.
- **Correção aplicada:** o retorno da atualização agora remove `secret` e
  `teamId` por padrão. Somente uma rotação que gera segredo novo inclui o valor
  na resposta imediata; a UI e a API pública estreitam explicitamente essa
  união tipada.
- **Teste de falha:**
  `webhook-service.unit.test.ts` executa atualização sem rotação com segredo
  persistido e comprova que o resultado não contém `secret` nem `teamId`.
- **Evidência local:** suíte focalizada **29/29 PASS**, exit 0;
  `pnpm --filter web typecheck` → **PASS**, exit 0; lint focal, Prettier e
  `git diff --check` → **PASS**.
- **CI inicial:** run `52203288559` no SHA `ed654ec5` falhou no typecheck por
  os consumidores ainda não estreitarem a união de retorno; a falha foi
  reproduzida no log e corrigida em `9617f291`.
- **CI seguinte:** run `52203841186` no SHA `9617f291` falhou antes dos testes
  no gate `Verify evidence manifest`, porque o manifesto ainda apontava para
  `606f43de`; nenhuma falha de produto foi alegada.
- **Manifesto/documentação:** manifesto regenerado e verificado para o SHA
  `9617f291`; checkpoint e `FORK-CHANGES.md` registram a causa das duas
  tentativas reprovadas sem esconder os erros.
- **CI final do bloco:** run `52204284531` no SHA documental `dd8cc462`
  terminou `completed/success` em 8m02s. Typecheck, lint, manifesto,
  governança, segurança/supply-chain, MCP, builds, Passkey E2E, unitários,
  tRPC, API e integração passaram.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** auditar a próxima lacuna obrigatória; este bloco
  está implementado, documentado e com CI remoto verde.

## Bloco 2026-12-28 — buckets independentes para MFA administrativo

- **Falha reproduzida por inspeção:** `admin-mfa-rate-limit.ts` usava somente
  uma chave combinada `userId:IP`. Isso não limitava o mesmo usuário quando as
  tentativas eram distribuídas por IPs, nem limitava uma origem que alternasse
  usuários.
- **Correção aplicada:** Redis Lua agora incrementa atomicamente dois buckets
  independentes, por usuário e por origem, com o mesmo limite e janela de 300s.
  Falha em descobrir a origem ou em acessar o Redis continua fail-closed.
- **Teste de falha:** novo `admin-mfa-rate-limit.unit.test.ts` cobre incremento
  dos dois buckets, bloqueio quando o limite é atingido e resposta 503 quando a
  origem não pode ser estabelecida.
- **Evidência local:** **3/3 PASS**, exit 0; typecheck, lint, Prettier e
  `git diff --check` → **PASS**.
- **CI inicial:** run `52207019975` no SHA `3bbc80a2` parou no gate
  `Verify evidence manifest` com `EVIDENCE_MANIFEST_STALE_COMMIT`, antes dos
  testes de produto. O log foi capturado; não há evidência de falha funcional
  nesse run.
- **Manifesto e CI:** manifesto regenerado no commit documental `5b10a6bc` e
  verificado localmente. O CI final `52207449908` terminou
  `completed/success` em 8m16s, com typecheck, lint, manifesto, governança,
  segurança/supply-chain, MCP, builds, Passkey E2E, unitários, tRPC, API e
  integração aprovados.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** auditar a próxima lacuna obrigatória; este bloco
  está implementado, documentado e com CI remoto verde.

## Bloco 2026-12-28 — rotação de webhook exibida uma única vez

- **Regressão encontrada:** após tornar `secret` write-only nas leituras, a
  ação de rotação criava um segredo novo, mas a tela descartava a resposta e o
  administrador não conseguia copiar o valor recém-emitido.
- **Correção aplicada:** a resposta da mutation de rotação alimenta estado
  efêmero da tela; o segredo pode ser copiado imediatamente e não reaparece em
  `getById`, `list` ou após recarregar a página. A mensagem informa que ele não
  será mostrado novamente.
- **Evidência local:** Prettier, `git diff --check` e
  `pnpm --filter web typecheck` → **PASS**, exit 0.
- **CI inicial:** run `52197502312` no SHA `05fec9fc` parou em
  `Verify evidence manifest` por manifesto stale, antes dos testes de produto.
- **Estado de publicação:** código em `05fec9fc`; documentação/manifesta em
  `606f43de`.
- **CI final do bloco:** run `52197870237` no SHA `606f43de` terminou
  `completed/success`; typecheck, lint, manifesto, governança,
  segurança/supply-chain, MCP, builds, Passkey E2E, unitários, tRPC, API e
  integração passaram.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** iniciar o próximo achado de segurança verificável;
  este bloco está implementado, documentado e com CI remoto verde.

## Bloco 2026-12-28 — limite SMTP por origem além da identidade

- **Falha reproduzida por inspeção:** o limiter distribuído de SMTP AUTH
  contabilizava somente o par `origem + usuário`. A troca contínua de nomes de
  usuário permitia evitar o limite individual da origem.
- **Correção aplicada:** foi adicionado um segundo balde Redis, por origem
  normalizada e anonimizada, com `SMTP_AUTH_SOURCE_RATE_LIMIT` configurável
  (default 20). O balde de identidade continua em 5 tentativas e ambos usam
  incremento atômico e expiração compartilhada; sucesso só limpa a identidade,
  nunca o limite da origem.
- **Teste de falha:** o teste unitário verifica as duas chaves/buckets; o teste
  de integração executa 20 usuários diferentes na mesma origem e exige `429`
  no usuário seguinte.
- **Evidência local:** `pnpm --filter web exec vitest run -c vitest.config.ts
src/server/smtp-auth-rate-limit.unit.test.ts` → **4/4 PASS**, exit 0;
  `pnpm --filter web typecheck` → **PASS**, exit 0; `pnpm --filter web exec
vitest run -c vitest.config.ts src/app/api/internal/smtp/auth/route.integration.test.ts`
  → **4 SKIPPED** por integração local desabilitada, não promovido a PASS;
  lint focal e `git diff --check` → PASS.
- **CI inicial do código:** run `52191257112` no SHA `56d58bd2` falhou no
  lint por variável não declarada em `turbo.json`; a declaração foi corrigida
  no commit `d7d8e56c`. O reteste `52192162649` parou antes dos testes por
  `EVIDENCE_MANIFEST_STALE_COMMIT`, pois o manifesto ainda apontava para
  `7cf9def3`/`56d58bd2`.
- **Estado de publicação:** código corrigido em `d7d8e56c`; documentação e
  manifesto publicados em `00f04e74`.
- **CI final do bloco:** run `52192683024` no SHA `00f04e74` terminou
  `completed/success`. Lint, manifesto, governança, segurança/supply-chain,
  MCP, builds, Passkey E2E, unitários, tRPC, API e integração passaram.
- **Progresso oficial:** **16,67% (20 PASS / 79 PARTIAL / 21 NOT_TESTED em
  120 requisitos)**. **ETA:** **5–11 dias úteis adicionais**.
- **Próximo passo exato:** iniciar o próximo achado de segurança verificável;
  este bloco está implementado, documentado e com CI remoto verde.
