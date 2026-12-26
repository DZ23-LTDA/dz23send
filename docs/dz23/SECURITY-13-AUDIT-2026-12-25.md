---
tipo: auditoria-seguranca
agente: codex
projeto: DZ23SEND
data: 2026-12-25
tags: [seguranca, auth, tenant, mcp, billing, email]
---

# Auditoria dos 13 controles de segurança

Este documento registra a auditoria solicitada antes de uma eventual release. `PASS` significa que o teste correspondente foi executado nesta revisão; `PARTIAL` ou `NOT_VERIFIED` impede declarar o projeto 10/10.

| ID  | Onde a falha/lacuna existia                                                                                                        | Correção aplicada                                                                                                                                                             | Teste de falha                                                                                                                                                         | Estado                         |
| --- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| 1   | O login não tem senha, mas a proteção contra e-mail arbitrário não tinha teste específico de token ausente.                        | Mantidos somente EmailProvider com magic link e OAuth; nenhuma CredentialsProvider. Cadastro self-hosted continua exigindo convite após o bootstrap.                          | `auth.unit.test.ts` cobre e-mail sem convite; o fluxo HTTP completo sem token ainda precisa de homologação.                                                            | PARTIAL                        |
| 2   | Não existe autenticação por senha neste produto; portanto não há hash de senha para corrigir. Já havia rate limit para magic link. | Não foi criado um fluxo de senha artificial. O produto permanece passwordless; tentativas de senha não são um método de autenticação válido. MFA TOTP administrativo foi implementado com segredo cifrado, recovery codes de uso único e rate limit Redis. | `admin-mfa.unit.test.ts` prova RFC 6238, cifragem/tamper rejection, consumo único e vínculo à sessão/expiração; Web Tests #1499 passou typecheck, lint, unit, API e integração. Breach-check de senha continua N/A. | PARTIAL (MFA implementado; homologação operacional pendente) |
| 3   | Não havia revogação central de sessões após mudança de identidade/permissão.                                                       | `revokeUserSessions()` revoga todas as sessões Prisma; aceitação de convite (mudança de associação) chama a revogação.                                                        | `auth.unit.test.ts`: sessão do usuário é removida por `deleteMany({ userId })`. Troca de e-mail/senha não existe no produto atual.                                     | PARTIAL                        |
| 4   | `team.getTeamUsers` aceitava membro comum e retornava o modelo User inteiro.                                                       | Rota passou para `teamAdminProcedure`; `TeamService` usa DTO explícito e escopo do tenant.                                                                                    | `team-security.trpc.test.ts`: membro comum recebe UNAUTHORIZED e o `select` não inclui campos internos.                                                                | PASS local                     |
| 5   | MCP tratava conteúdo externo como dados, mas a política contra prompt injection e o limite por ferramenta não eram explícitos.     | Envelope de conteúdo não confiável, bloqueio de autorização/confirmação por conteúdo, mapeamento de ferramenta→módulo e fail-closed por entitlement server-side.              | `pnpm --filter @dz23/mcp-server test`: 5 arquivos, 47 testes; inclui prompt injection, exfiltração e entitlement desabilitado.                                         | PARTIAL                        |
| 6   | Algumas consultas de `MailboxMessage` não aplicavam `deletedAt: null`.                                                             | Filtro `activeMailboxMessage` aplicado nas leituras/mutações internas; a API pública/MCP agora também aplica `deletedAt: null` em listagem, detalhe e contexto de reply/reply-all/forward; purge/retenção continua separado e respeita legal hold. | Teste unitário negativo do service público cobre listagem/contagem, detalhe e bloqueio antes de reply; a validação com banco real da superfície pública/MCP ainda precisa ser executada. | PARTIAL |
| 7   | Não havia scanner local de higiene incorporado ao projeto.                                                                         | `.gitignore` reforçado sem esconder migrações Prisma; `scripts/verify-secret-hygiene.mjs` e `pnpm security:secrets` adicionados. Fixtures sintéticas são allowlist explícita. | `pnpm security:secrets` passou: 1313 arquivos inspecionados, sem segredo de alta confiança/artefato proibido.                                                          | PASS local                     |
| 8   | Regras críticas já eram server-side; cópia de frontend é inerentemente pública.                                                    | Validações permanecem nos routers/serviços; MCP e API têm rate limit. Não foi introduzido segredo no frontend. WAF/CDN externo não está no escopo local.                      | Testes de autorização tRPC/MCP e limites existentes passam; WAF/copy-resistance externo não verificado.                                                                | PARTIAL                        |
| 9   | Logs e respostas de erro tinham risco de carregar campos sensíveis em estruturas arbitrárias.                                      | Sanitização recursiva, redaction Pino e stack somente fora de produção; admin API usa `safeErrorDetails`.                                                                     | `safe-error.unit.test.ts` e `log.unit.test.ts` passam sem senha, bearer, conteúdo ou stack de produção.                                                                | PASS local                     |
| 10  | Não foi encontrado endpoint de trial comercial comprovado para integrar antifraude.                                                | Política server-side isolada criada: identidade verificada, domínio descartável, fingerprint HMAC, reuso e rate limit Redis são rejeitados.                                   | `trial-policy.unit.test.ts` cobre identidade não verificada, reuso, sinais ausentes e excesso. Integração em fluxo comercial não verificada porque o fluxo não existe. | PARTIAL / NOT_VERIFIED         |
| 11  | Refund/cancelamento não persistia revogação durável e poderia permitir reativação tardia.                                          | `Subscription.revokedAt/revocationReason`, migração expand-only, revogação de Team/entitlements/subscription e eventos Stripe idempotentes.                                   | `route.api.test.ts` + `payments.unit.test.ts`: 10 testes passam; `stripe-refund.integration.test.ts` no CI usa banco real e confirma Team/subscription/módulos/ledger/outbox/auditoria; gateway Stripe live ainda não homologado. | PARTIAL                        |
| 12  | MCP consultava permissão, mas o catálogo não falhava fechado integralmente por entitlement de módulo.                              | Capacidades e ferramentas são revalidadas pelo servidor; módulo/licença local do cliente não concede acesso.                                                                  | Suite MCP 47/47 cobre módulo sem entitlement, ferramenta desconhecida e permission boundary. Ciclo real de revogação de assinatura ainda não integrado.                | PARTIAL                        |
| 13  | `Domain.status=SUCCESS` agregado não garantia SPF, DKIM, DMARC atuais nem origem exata.                                            | `assertSenderDomainAuthenticationReady()` exige SPF/DKIM/DMARC no SMTP próprio e valida o domínio exato do From.                                                              | `domain-service.unit.test.ts` + `owned-dns-records.unit.test.ts`: 31 testes passam; DNS público, PTR e entregabilidade externa não verificados.                        | PARTIAL                        |

## Comandos/evidências desta revisão

- `pnpm --filter @dz23/mcp-server test` → 5 arquivos / 47 testes PASS.
- `pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/auth.unit.test.ts src/server/observability/safe-error.unit.test.ts src/server/trial/trial-policy.unit.test.ts src/server/logger/log.unit.test.ts src/server/service/domain-service.unit.test.ts src/server/mail/owned-dns-records.unit.test.ts` → 6 arquivos / 56 testes PASS.
- `pnpm --filter web exec vitest run -c vitest.trpc.config.ts src/server/api/routers/team-security.trpc.test.ts` → 1 arquivo / 4 testes PASS.
- `pnpm --filter web exec vitest run -c vitest.unit.config.ts src/app/api/webhook/stripe/route.api.test.ts src/server/billing/payments.unit.test.ts` → 1 arquivo / 10 testes PASS.
- `pnpm security:secrets` → 1313 arquivos inspecionados, PASS.
- Integração mailbox → `BLOCKED_BY_TECHNICAL`: PostgreSQL do compose ficou unhealthy; `prisma migrate deploy` não criou `User`, e os 16 testes falharam com tabela ausente. Não é evidência de PASS nem de falha funcional da correção.

## Evidência posterior

- Web Tests #1495 / run `51807353884`, commit `0d1c8e10`: typecheck, lint,
  secret scan, supply-chain, SBOM/Trivy, builds, MCP, unit, tRPC, API e
  integração terminaram com `success`. A suíte de integração fornece a
  verificação remota do cenário de mensagens soft-deleted descrito no item 6;
  o bloqueio local anterior não é mais a única evidência disponível.
- O mesmo run não prova DNS público, entrega em Inbox, gateway Stripe live,
  Oracle, WAF ou revisão jurídica; esses limites permanecem explícitos.

- Web Tests #1499 / run `51815754024`, commit `55d38352`: passou com sucesso
  typecheck, lint, manifesto, gates de segurança/supply-chain, ARM64, MCP,
  build de produção, unit, tRPC, API e integração. A execução valida o bloco
  SEC-004 no CI, mas não substitui a homologação operacional do enrollment e
  recovery MFA.
- Web Tests #1503 / run `51821385220`, commit `5df3a50b`: a fronteira HTTP do
  MFA passou com testes de usuário não-admin, rate limit fail-closed, código
  inválido sem mutação e recovery code de uso único. A execução completa
  também terminou `success`.
- Web Tests #1505 / run `51824536555`, commit `8948481c`: o login por magic
  link passou a limitar simultaneamente por IP e por identidade de e-mail,
  usando hash SHA-256 na chave Redis e sem armazenar o endereço na chave.
  Testes cobrem normalização, rejeição de identidade inválida e limite 429;
  a execução completa terminou `success`.

- Web Tests #1508 / run `51828412946`, commit `a8bd63ac`: o limiter de SMTP
  passou a emitir evento estruturado de lockout usando somente fingerprint
  SHA-256 da origem/usuário e a duração da janela. O teste `smtp-auth-rate-
  limit.unit.test.ts` confirmou o bloqueio e comprovou que IP e usuário não
  aparecem no evento; a execução remota terminou `success` após typecheck,
  lint, manifesto, supply-chain, ARM64, MCP, build, unit, tRPC, API e
  integração.
- O #1507 / run `51827822416` falhou antes dos testes por manifesto stale
  (`EVIDENCE_MANIFEST_STALE_COMMIT`); o manifesto foi regenerado no commit
  `a8bd63ac` e o #1508 confirmou a correção. O histórico vermelho permanece
  registrado, sem ser tratado como PASS.
- SEC-005 continua `PARTIAL`: o evento estruturado é evidência local de
  observabilidade, não prova de alerta externo, fail2ban/CrowdSec, tarpit de
  dicionário, brute force em portas públicas ou homologação Oracle.

- Web Tests #1511 / run `51832665371`, commit `a1aff417`: mudanças de papel e
  remoção de membro passaram a atualizar a associação e apagar as sessões
  persistidas do usuário na mesma transação. O teste dedicado de revogação
  confirmou `deleteMany({ where: { userId } })`; o workflow completo terminou
  `success` em 7m56s, incluindo typecheck, lint, manifesto, supply-chain,
  ARM64, MCP, build, unit, tRPC, API e integração.
- O item 3 continua `PARTIAL`: a revogação de permissões está implementada e
  verificada, mas o produto não possui fluxo de troca de senha e o fluxo de
  troca de e-mail ainda não foi homologado.

- Web Tests #1512 / run `51833856384`, commit `a8409440`: terminou
  `completed/success` e confirmou o estado documental publicado, incluindo
  typecheck, lint, manifesto, supply-chain, ARM64, MCP, build, unit, tRPC, API
  e integração. A evidência confirma o checkpoint do SEC-003, sem promover o
  item além do escopo verificado.

- Web Tests #1513 / run `51835678974`, commit `708bcae4`: terminou
  `completed/success` em 10m00s, com typecheck, lint, manifesto, supply-chain,
  ARM64, MCP, build, unit, tRPC, API e integração. O CI confirma o registro
  documental; SEC-003 continua `PARTIAL` pelas lacunas de senha/e-mail.

- Web Tests #1515 / run `51839283461`, commit `5de20677`: falhou no teste de
  integração Stripe porque o fixture inseria entitlements já criadas por
  `createTeam()` (`P2002`). A falha foi reproduzida, corrigida em `b90c9cdb` e
  não foi tratada como PASS.
- Web Tests #1517 / run `51842182413`, commit `fe9ddf16`: terminou
  `completed/success` com todos os gates, incluindo a integração real
  `stripe-refund.integration.test.ts`. O teste confirmou revogação durável da
  equipe, assinatura e módulos, além de ledger, outbox e auditoria. O item 11
  permanece `PARTIAL` por ausência de homologação com gateway Stripe live.
- Web Tests #1519 / run `51844979386`, commit `1f3b9290`: falhou no lint por
  usar o identificador reservado `module` na asserção de entitlement MCP; a
  falha foi reproduzida e corrigida em `45e6a7f6`, renomeando-o para
  `productModule`.
- Web Tests #1520 / run `51845657732`, commit `45e6a7f6`: terminou
  `completed/success`. O workflow confirmou typecheck, lint, manifesto,
  supply-chain, ARM64, MCP, build, unit, tRPC, API e integração, incluindo a
  asserção de que todos os módulos MCP ficam sem entitlement após o refund.
  O item 11 permanece `PARTIAL` porque a homologação com gateway Stripe live
  e a reconciliação externa ainda não foram executadas.

## Regra de release

Os itens 1, 3, 5, 6, 8, 10, 11, 12 e 13 continuam impedindo uma declaração 10/10 por dependerem de integração, homologação ou evidência externa. Não há autorização para promover esses itens a PASS por inspeção estática.

## Evidência posterior — 2026-12-26

- `pnpm --filter web exec vitest run -c vitest.unit.config.ts src/server/auth.unit.test.ts src/server/email-signin-attempts.unit.test.ts src/server/utils/outbound-url-guard.unit.test.ts src/server/service/webhook-url-guard.unit.test.ts src/server/service/webhook-service.unit.test.ts src/server/mail/mailbox-search.unit.test.ts --reporter=dot` → **6 arquivos / 132 testes PASS**, exit code 0, duração 24,40s.
- A execução reforça os testes negativos de autenticação passwordless, callback sem verificação, rate limit fail-closed, SSRF por IP/DNS/rebinding, redirect não seguido, entrega de webhook e normalização pt-BR. Ela não substitui homologação HTTP completa, Oracle, DNS público, gateway Stripe live, WAF ou revisão jurídica.
- Nenhum dos 13 itens foi promovido somente por esta suíte; os estados e limitações da tabela permanecem inalterados.

## Correção posterior — logs de autenticação em desenvolvimento — 2026-12-26

- **Achado:** `apps/web/src/server/mailer.ts` registrava `url` e `token` do
  magic link no caminho `NODE_ENV=development`; o convite registrava também a
  URL bearer, destinatário e nome da equipe.
- **Correção:** os caminhos de desenvolvimento agora registram somente
  `host` e um `mailType` fixo. URLs, OTPs, destinatários e metadados do convite
  não são enviados ao logger.
- **Teste de falha:**
  `apps/web/src/server/mailer-dev-logging.unit.test.ts` prova que magic link,
  OTP, invite link, e-mail do destinatário e nome da equipe não aparecem nas
  chamadas do logger. Execução real: **3 arquivos / 8 testes PASS**, exit code
  0, junto com as regressões de mailer self-hosted e cloud.
- **Estado:** a superfície corrigida fica localmente verificada; o controle 9
  permanece `PARTIAL` porque `safeText` ainda precisa de uma política geral
  para PII inserida em texto livre e a observabilidade operacional não foi
  homologada.
- **Commit:** `81c5d078`; manifesto regenerado e verificado após o commit.

## Correção posterior — PII em texto livre de erro — 2026-12-26

- **Achado:** `safeText` removia tokens e campos sensíveis estruturados, mas
  uma mensagem de erro livre ainda podia conter e-mail, telefone, cartão ou
  IBAN sem mascaramento.
- **Correção:** `apps/web/src/server/observability/safe-error.ts` agora
  mascara esses quatro padrões antes de truncar a mensagem; a política de
  campos sensíveis existente foi preservada.
- **Teste de falha:** `safe-error.unit.test.ts` injeta todos os quatro valores
  numa única mensagem e prova que nenhum valor original aparece, enquanto os
  marcadores de redaction aparecem. Execução real: **2 arquivos / 5 testes
  PASS**, exit code 0. O lint direcionado terminou sem saída de erro; o CI
  completo é a validação final.
- **Estado:** melhora local verificável do controle 9; o controle permanece
  `PARTIAL` até a revisão de cobertura de PII, observabilidade operacional e
  homologação do ambiente de execução.
- **Commit:** `0e7de9b5`; manifesto e checkpoint serão atualizados antes do
  push.

## Correção posterior — URL sensível em log legado — 2026-12-26

- **Achado:** `apps/web/src/server/service/ses-settings-service.ts` registrava
  a URL inteira durante a validação de callback, permitindo que query string,
  userinfo ou token fossem parar no log.
- **Correção:** `safeUrlLogContext()` reduz a URL a `protocol` e `hostname`,
  retornando marcador seguro para URL inválida; o serviço usa esse contexto em
  vez da URL bruta.
- **Teste de falha:** URL com usuário, senha e `token` em query não retorna
  nenhum desses valores no contexto de log. A suíte direcionada passou com
  **2 arquivos / 6 testes**, exit code 0.
- **Limite:** o controle 9 permanece `PARTIAL`: ainda exige auditoria completa
  de fontes de log, ambiente operacional e revisão de PII não estruturada além
  dos padrões cobertos.
- **Commit:** `92ab2381`; manifesto será regenerado após este registro.

## Correção posterior — erro Stripe persistido sem dados sensíveis — 2026-12-26

- **Achado:** `failStripeEvent()` persistia `Error.message` bruto em
  `StripeEvent.lastError`; falhas de provedor podem conter PII, dados de cartão
  ou tokens.
- **Correção:** `safeErrorMessage()` aplica a sanitização central antes da
  persistência, mantendo o limite de tamanho e os marcadores de redaction.
- **Teste de falha:** `stripe-event-service.unit.test.ts` injeta e-mail, cartão
  e bearer token numa falha e prova que os valores não são persistidos. A
  execução passou com **3 arquivos / 8 testes**, exit code 0.
- **Limite:** o controle 9 segue `PARTIAL`; essa correção cobre o campo
  `lastError`, mas não substitui a auditoria completa de logs, bancos,
  exportações e observabilidade operacional.
- **Commit:** `407e2ba4`; manifesto e checkpoint serão regenerados antes do
  push.

## Correção posterior — exclusão lógica na API pública/MCP — 2026-12-26

- **Achado:** `apps/web/src/server/service/mailbox-public-service.ts` filtrava
  tenant e mailbox, mas os três `where` públicos não exigiam
  `deletedAt: null`. Isso deixava mensagem soft-deleted acessível por listagem,
  detalhe e pelo contexto usado em reply, reply-all e forward; os testes de
  rota não detectavam o defeito porque mockavam o service.
- **Correção:** `deletedAt: null` foi adicionado à consulta de listagem/contagem,
  à consulta de detalhe e a `findPublicMailboxActionContext`, que é a barreira
  compartilhada pelas ações públicas e pelos tools MCP correspondentes.
- **Teste de falha:**
  `apps/web/src/server/service/mailbox-public-service.deleted-at.unit.test.ts`
  prova os três predicados e que uma mensagem removida é rejeitada antes de
  reply. Execução real: **1 arquivo / 3 testes PASS**, exit code 0.
- **Limite:** o teste local valida a construção do predicado com Prisma mockado;
  a integração com banco real e o fluxo MCP end-to-end ainda precisam de
  homologação no CI/ambiente de integração. Por isso o item 6 foi rebaixado a
  `PARTIAL`, sem aumento do percentual oficial.
- **Commit:** pendente neste bloco; manifesto será regenerado antes do push.
