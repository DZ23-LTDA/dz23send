# DZ23SEND — AI Handoff Operacional

## Checkpoint 2026-12-25 — boundary de entradas DNS

- O gerador de registros próprios valida nomes DNS por label, limite de
  comprimento, material DKIM/token e SPF sem controle CR/LF antes de produzir
  TXT/MX.
- Evidência local: `owned-dns-records.unit.test.ts`, **5/5 PASS**; Prettier e
  `git diff --check` PASS.
- SEND-003 continua `PARTIAL` até ensaio com DNS de teste, leitura observada e
  detecção de drift em runtime.
- Percentual oficial: **16,67% (20/120 PASS, 79 PARTIAL, 21 NOT_TESTED)**.
  ETA: **5–11 dias úteis adicionais**.

## Checkpoint 2026-12-25 — BCC protegido no SMTP próprio

- Corrigido vazamento de BCC no MIME bruto: `sendOwnedSmtpEmail` não passa
  mais `bcc` ao `streamTransport`; os destinatários privados permanecem apenas
  no envelope `RCPT TO`.
- Evidência: fixture SMTP TCP `owned-smtp.data-failure.integration.test.ts`,
  **2/2 PASS**, cobrindo MIME, headers, BCC e interrupção durante DATA.
- SEND-008 continua `PARTIAL` até revisão independente e evidência dos demais
  caminhos de produção.
- Percentual oficial: **16,67% (20/120 PASS, 79 PARTIAL, 21 NOT_TESTED)**.
  ETA: **5–11 dias úteis adicionais**.

## Checkpoint 2026-12-25 — higiene de headers de unsubscribe

- `buildHeaders` não interpola mais unsubscribe URLs com CR/LF, espaços,
  delimitadores ou protocolos inseguros. `List-Unsubscribe-Post` exige HTTPS;
  `mailto:` não recebe alegação de one-click.
- Evidência local: `email-headers.unit.test.ts`, **6/6 PASS**; Prettier e
  `git diff --check` PASS.
- SEND-008 permanece `PARTIAL` até transcript SMTP e prova ponta a ponta dos
  headers gerados em todos os caminhos.
- Percentual oficial: **16,67% (20/120 PASS, 79 PARTIAL, 21 NOT_TESTED)**.
  ETA: **5–11 dias úteis adicionais**.

## Checkpoint 2026-12-25 — boundary de rejeição de relatórios

- A entrega JMAP agora trata uma rejeição de DMARC/TLS-RPT como estado
  terminal: não importa o MIME inválido na caixa, persiste `REJECTED` e evita
  reprocessamento infinito (`ALREADY_REJECTED`).
- Evidência local: `stalwart-inbound-delivery.unit.test.ts`, **4/4 PASS**;
  Prettier e `git diff --check` PASS. ESLint local não foi verificado porque o
  processo ficou sem resposta; o CI remoto será o verificador definitivo.
- C12 continua `PARTIAL`; a alteração não equivale a homologação externa nem
  a conclusão do fluxo de sistema.
- Percentual oficial: **16,67% (20/120 PASS, 79 PARTIAL, 21 NOT_TESTED)**.
  ETA: **5–11 dias úteis adicionais**.

## Checkpoint 2026-12-25 — CI documental concluído

- Commit publicado: `ceca3505`.
- GitHub Actions `Web Tests`: run `51717952346`, `completed/success`.
- O pipeline concluiu produção, unitários, tRPC, API e integração, além de
  typecheck, lint, governança, segurança, MCP e ARM64.
- Esta evidência valida o checkpoint publicado, mas não representa conclusão
  funcional do produto nem altera a contagem da matriz.
- Percentual oficial: **16,67% (20/120 PASS, 79 PARTIAL, 21 NOT_TESTED)**.
  ETA: **5–11 dias úteis adicionais**.

## Checkpoint 2026-12-25 — re-scan autenticado com CI verde

- Commit funcional: `4ac09b4e`; correção de lint/Turbo: `e51a3a49`;
  manifesto publicado em `e33bc610`.
- O control-plane chama o daemon por callback privado autenticado. O daemon
  reexecuta a cadeia configurada na ordem SPF, DKIM, DMARC, Rspamd e AV.
- `accept` persiste `RESCANNED`, `reject` persiste `REJECTED` e `quarantine`
  mantém o item retido com motivo. Callback ausente, política não configurada,
  timeout ou resposta inválida falham fechados.
- Evidência local: inbound build PASS; **49 testes PASS** no inbound; **11/11
  PASS** nas suítes web de quarentena/release/re-scan; manifesto **55 artefatos**.
- GitHub Actions `Web Tests`: run `51716598038`, `completed/success`; typecheck,
  lint, manifesto, governança, segurança, build, MCP, ARM64 e integração verdes.
- Percentual oficial: **16,67% (20/120 PASS, 79 PARTIAL, 21 NOT_TESTED)**.
  ETA: **5–11 dias úteis adicionais**. Permanecem pendentes homologação
  operacional das políticas externas, UI/moderação, revisão independente e
  demais requisitos parciais da matriz.

## Checkpoint 2026-12-25 — release de quarentena com CI verde

- Ultimo commit funcional: `bba0e2b518145625b20b67b599a85dc6ab4ba82d`.
- Ultimo checkpoint documental: `f6096b23f1b4a8d869100760dc98af0bbbfed8ba`.
- O endpoint interno autenticado de release busca sempre por `(id, teamId)`;
  entrega em mailbox tenant-scoped ou em destinos verificados do alias;
  prefere `RoutingRule` ativa; e só persiste `RELEASED` depois dos efeitos.
- Regressao local: **3 arquivos / 11 testes / 11 PASS**.
- GitHub Actions `Web Tests`: run `51711775432`, `completed/success`; typecheck,
  lint, manifesto, governanca, seguranca, build, MCP, ARM64, API e integracao
  passaram.
- O percentual oficial permanece **16,67% (20/120 PASS, 79 PARTIAL,
  21 NOT_TESTED)**. O re-scan ainda nao executa uma cadeia real de politicas;
  `ARC-009`/`FWD-001` permanecem `PARTIAL`.
- ETA: **5–11 dias uteis adicionais**. Proximo passo: contrato autenticado de
  re-scan entre control-plane e daemon, com resultado `accept/reject/quarantine`.

## Objetivo

Entregar o DZ23SEND como um produto comercial de e-mail completo, limpo,
tenant-scoped e verificável, alinhado às capacidades de envio do Resend,
encaminhamento/recebimento do ImprovMX e caixas próprias com webmail,
IMAP/JMAP e MCP read-only tenant-scoped. O objetivo permanece ativo até que
os requisitos obrigatórios da matriz estejam implementados, homologados e
com evidência suficiente para release.

## Repositório e estado atual

- Repositório: `https://github.com/DZ23-LTDA/dz23send`
- Branch de trabalho/publicação: `main` (`dz23/main` local)
- Último SHA funcional publicado: `f60f6697091e51112fce779fe9d26324ca51a95d`
- Diretório local: `C:\Users\lmpra\Documents\Codex\DZ23dz23send\app`
- Matriz obrigatória de progresso: `docs/dz23/OWNER-SOURCE/MATRIZ-DZ23SEND-V7.csv`
- Matriz MCP complementar: `docs/dz23/MATRIZ-DZ23SEND-V8.csv`
- Pacote de fontes do proprietário: `docs/dz23/OWNER-SOURCE/`
- Checkpoint principal: `docs/dz23/CHECKPOINT.md`
- Manifesto de evidências: `docs/dz23/EVIDENCE-MANIFEST.json`
- Requisito legal: `docs/dz23/LEGAL-REVIEW-REQUIREMENTS.md`

## Progresso oficial

`16,67% — 20/120 PASS, 79 PARTIAL, 21 NOT_TESTED`.

ETA de engenharia restante: **5–11 dias úteis adicionais**, sujeita aos gates
de integração, homologação, segurança, runtime de e-mail e revisão independente.
Não aumentar o percentual por inferência: somente promover requisito quando a
matriz e a evidência correspondente justificarem a mudança.

## Checkpoint mais recente — fallback de rotas com CI verde

- Commit: `f60f6697091e51112fce779fe9d26324ca51a95d`.
- `RoutingRule` é preferencial quando há regras ativas; fixtures ou dados
  legados sem regra ativa usam `AliasDestination` como fallback de transição.
- Regressão unitária local: **8/8 PASS**.
- Manifesto: **1 registro / 55 artefatos verificados**.
- GitHub Actions `Web Tests`: run `51702791966`, `completed/success`.
- O CI completo passou por typecheck, lint, governança, segurança, build,
  MCP, ARM64, supply-chain, API e integração.
- O percentual oficial continua **16,67%** porque os requisitos ainda estão
  em `EXPAND` e não houve promoção adicional na matriz V7.

## Checkpoint adicional — autoridade persistida de `QuarantineItem`

- Commit funcional: `1c3410854505e390c1054c87c13dc6113807c3b4`;
  correção de fixture tipada: `afa04fe92aa5433cdad2630946148759f67e83ec`.
- `QuarantineItem` agora tem migration, FK tenant-scoped, unicidade por
  `(teamId,messageId)`, ingestão autenticada do daemon inbound e armazenamento
  do MIME no control-plane.
- Serviço unitário: **3/3 PASS**; pacote inbound: **63/63 PASS**.
- GitHub Actions `Web Tests`: run `51706824414`, `completed/success`.
- **Limite:** release ainda não reentrega o MIME e re-scan ainda não executa
  novamente a cadeia de política; por isso `ARC-009`/`FWD-001` permanecem
  `PARTIAL`.

## Pacote para troca de IA

O diretório `docs/dz23/OWNER-SOURCE/` contém cópias versionadas dos quatro
artefatos que definem o escopo desta execução: `GOAL-DZ23SEND-V6.txt`,
`MATRIZ-DZ23SEND-V7.csv`, `OWNER-DECISIONS.md` e
`PLANO-MESTRE-DZ23SEND-V7.md`. O agente sucessor deve comparar essas cópias
com os arquivos-fonte locais do proprietário antes de alterar requisitos.
O estado operacional e as evidências ficam neste repositório; não dependem do
histórico desta conversa.

## Blocos concluídos com CI verde

- `RoutingRule`: entidade versionada com precedência determinística,
  backfill de `AliasDestination`, constraints compostas de tenant/alias/
  destino e criação transacional para novos aliases. Migration
  `20261224200000_routing_rule_entity`; CI `51695480177`, 79/79 gates.

- Read-path de inbound: snapshot usa `RoutingRule` quando há regras ativas e
  preserva fallback explícito para `AliasDestination` durante o expand/contract.
  Regressão `inbound-route-snapshot.unit.test.ts`: 8/8; CI final `51702791966`,
  79/79 gates, `completed/success`.

- `QuarantineItem`: autoridade persistida e ingestão do daemon implementadas
  em expand/contract; release/re-scan efetivos ainda pendentes.

- `DestinationVerification`: entidade tenant-scoped com backfill dos destinos
  legados, FK composta `(destinationId, teamId)`, unicidade por versão e
  criação atômica junto do destino. Migration
  `20261224190000_destination_verification_entity`; CI `51692653660`, 79/79
  gates. As colunas legadas permanecem durante expand/contract.

- `DomainVerification`: entidade tenant-scoped com digest SHA-256 do desafio,
  FK composta `(domainId, teamId)`, backfill fail-closed dos domínios legados e
  regressão ARC-009 positiva/cross-tenant. Migration
  `20261224180000_domain_verification_entity`; CI `51689841283`, 79/79 gates.
  O contrato ainda está em expand/contract: a coluna legada de `Domain` foi
  preservada até os leitores de DNS migrarem para a entidade nova.

- `Email → Domain`: FK composta tenant-scoped, migração
  `20261224280000_email_domain_tenant_fk`, CI `51642394599`, 45/45.
- `Email → ApiKey`: FK composta tenant-scoped, migração
  `20261224290000_email_api_key_tenant_fk`, CI `51652408808`, 45/45.

## Bloco concluído — `DailyEmailUsage` e `EmailQuotaReservation → Domain`

- `DailyEmailUsage` e `EmailQuotaReservation` agora referenciam
  `Domain(id, teamId)` por FK composta, impedindo associação cross-tenant.
- A política é `ON DELETE RESTRICT`: histórico de quota não é apagado
  silenciosamente quando um domínio é removido.
- Migration: `20261224150000_quota_domain_tenant_fk`.
- ARC-009 cobre reserva e uso diário com `teamId` de um tenant e domínio de
  outro, esperando `P2003`.
- Verificação local: Prisma validate/generate, typecheck, ESLint e diff-check
  passaram. A integração local ficou bloqueada pelo Schema Engine/Docker; a
  mesma migration e regressão passaram no CI Linux.
- Commit funcional: `19bb29eebad45b5b4e1ce5b976f43e045c40955f`.
- CI final: run `51669395770`, `completed/success`, 79/79 steps.

O próximo agente deve iniciar pelo próximo requisito tenant-scoped da matriz,
sem repetir `Email → Domain`, `Email → ApiKey`, `Campaign → Domain` ou este
bloco de quota. Sempre consultar o SHA e o CI antes de assumir que o workspace
está atualizado.

## Bloco concluído — `CumulatedMetrics → Team/Domain`

- `CumulatedMetrics` agora possui FK para `Team(id)` e FK composta
  `(domainId, teamId) → Domain(id, teamId)`.
- A relação com domínio usa `ON DELETE RESTRICT` para preservar histórico
  agregado; a relação com tenant usa `ON DELETE CASCADE`.
- Migration: `20261224160000_cumulated_metrics_domain_tenant_fk`.
- ARC-009 cria uma métrica válida e rejeita `teamId` próprio com domínio de
  outro tenant (`P2003`).
- Commit funcional: `e795bc7744984bd9100f20ce3f169e6b2080d69b`.
- CI final: run `51674341537`, `completed/success`, 79/79 steps.
- Checkpoint/manifesto final publicado em `d3007345`; CI documental
  `51653990645`, 45/45.

## Bloco concluído — `ApiIdempotencyRecord → Team`

- `ApiIdempotencyRecord.teamId` agora tem FK para `Team(id)` com
  `ON DELETE CASCADE`, impedindo registros de idempotência órfãos.
- Migration: `20261224170000_api_idempotency_team_fk`.
- ARC-009 verifica uma gravação válida e rejeita `teamId` inexistente com
  `P2003`.
- A integração inicialmente encontrou duas fixtures antigas usando IDs de
  team fictícios (`1` e `25`); elas foram corrigidas para criar teams reais em
  `idempotency-service.integration.test.ts`.
- Commit funcional: `f9ab738e00edc180b7660090d64ac050a1cfc885`.
- CI final: run `51682774781`, `completed/success`, 79/79 steps.

Os runs vermelhos históricos não devem ser apagados nem reinterpretados:

- `51650342520`: migration rejeitada porque faltava a unique composta de
  `ApiKey`; corrigida em `ad38e306`.
- O resultado final após a correção é o run verde `51652408808`.

## Bloco concluído — `Campaign → Domain`

- `Campaign.domainId` recebe relação composta para `Domain(id, teamId)` com
  `ON DELETE RESTRICT` e `ON UPDATE CASCADE`.
- `Domain.campaigns` será a relação inversa.
- O worker de campanha deve consultar o domínio por `id_teamId`, nunca apenas
  por ID.
- ARC-009 foi ampliado para rejeitar campanha do tenant A usando domínio do
  tenant B com `P2003`.
- Migration publicada:
  `20261224300000_campaign_domain_tenant_fk`.
- O update tRPC usa `domain.connect.id_teamId` porque o Prisma tipado não aceita
  `domainId` direto em `CampaignUpdateInput` após a relação composta.
- Política de exclusão: `RESTRICT`, pois campanha precisa manter a origem do
  domínio para rastreabilidade; não desassociar silenciosamente.
- CI remoto final: run `51661734557`, `completed/success`, `45/45` steps.

Antes do commit, executar e registrar:

```powershell
$env:DATABASE_URL='postgresql://localhost:5432/dz23send_validate'
pnpm -C apps/web exec prisma validate --schema prisma/schema.prisma
pnpm -C apps/web exec prisma generate --no-engine --schema prisma/schema.prisma
pnpm -C apps/web exec vitest run -c vitest.unit.config.ts src/server/service/campaign-service.unit.test.ts
pnpm -C apps/web typecheck
pnpm lint
git diff --check
```

Integração Postgres local pode permanecer `NOT_VERIFIED` se a porta de teste
não estiver disponível. Nesse caso, não inventar PASS: o CI Linux precisa
provar migration e ARC-009.

## Protocolo obrigatório de publicação

1. Verificar `git status`, branch, diff e SHA.
2. Executar gates locais proporcionais.
3. Commit atômico e descritivo.
4. Push autorizado para `dz23/main`.
5. Regenerar o manifesto com `node scripts/evidence-manifest.mjs generate`.
6. Executar `node scripts/evidence-manifest.mjs verify`.
7. Publicar o manifesto/checkpoint em commit separado.
8. Consultar GitHub Actions pelo SHA completo.
9. Só chamar de verde quando o run estiver `completed/success` e o job tiver
   todos os 45 steps com `conclusion=success`.
10. Em falha, ler o log, corrigir causa raiz, repetir gates e registrar a
    falha no checkpoint.

Nunca desabilitar testes, relaxar constraints, mudar critérios de aceite ou
publicar uma migration não verificada para fazer o CI ficar verde.

## Requisitos de produto ainda no escopo

- Envio próprio por API/SMTP.
- Domínios verificados e DNS SPF/DKIM/DMARC.
- Templates, logs, webhooks, chaves, métricas e limites.
- Encaminhamento por MX, aliases, recebimento, SRS/ARC, revogação e
  reconciliação.
- Caixas próprias, webmail, IMAP/JMAP, busca, labels e rascunhos.
- MCP somente leitura, tenant-scoped, com autenticação, escopo mínimo,
  sanitização e auditoria.
- Segurança, multitenancy, acessibilidade, responsividade, performance,
  observabilidade, backup/restore, documentação e release readiness.

## Legal e continuidade

Textos legais podem ser preparados como rascunhos técnicos com referências à
LGPD, Marco Civil e CDC, mas permanecem `DRAFT / REVISÃO JURÍDICA OBRIGATÓRIA`.
Nenhuma IA deve declarar parecer, certificação, atestado ou aprovação jurídica.
A aprovação final exige advogado brasileiro habilitado e registro no formato
definido em `LEGAL-REVIEW-REQUIREMENTS.md`.

## Retomada por outra IA

Ao assumir este projeto:

1. Ler `AGENTS.md`, este arquivo, `CHECKPOINT.md`, `OWNER-DECISIONS.md` e
   `LEGAL-REVIEW-REQUIREMENTS.md`.
2. Confirmar `git status`, `git log -1`, branch e SHA remoto.
3. Não repetir blocos já comprovados; reusar os runs verdes acima.
4. Auditar o próximo vínculo tenant-scoped da matriz; não repetir os três
   blocos já fechados (`Email → Domain`, `Email → ApiKey`, `Campaign → Domain`).
5. Atualizar este handoff e `CHECKPOINT.md` no mesmo commit documental.
6. Informar em cada checkpoint: percentual oficial, ETA, SHA, CI, testes,
   pendências e próximo passo.
