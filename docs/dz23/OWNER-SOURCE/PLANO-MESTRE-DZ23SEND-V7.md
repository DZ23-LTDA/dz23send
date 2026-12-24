# DZ23SEND — Plano Mestre V7

> **Nota de supersessão:** o escopo do MCP foi alterado pela decisão do dono de
> 18/12/2026. Consulte `PLANO-MESTRE-DZ23SEND-V8.md` e
> `docs/dz23/MCP-OPERATIONAL-PLAN.md`; neste V7, qualquer menção a MCP fora do
> lançamento/somente leitura é histórica. O status de implementação continua
> sendo o da matriz, sem promoção automática.

| Campo | Valor |
|---|---|
| Data | 12/12/2026 (America/Sao_Paulo) |
| Dono | Leandro Prado, DZ23 |
| Estado | Especificação pronta para execução. Implementação parcial na branch `codex/dz23send-v5-f0`; nada homologado |
| Documentos vinculados | `GOAL-DZ23SEND-V6.txt` (objetivo colável), `MATRIZ-DZ23SEND-V7.csv` (requisito → teste → evidência → status), `OWNER-DECISIONS.md` |
| Substitui | Plano V6, GOAL V5 e Matriz V6 (arquivados em `historico/`) |

Este plano diz **o que** entregar e **como provar**. A matriz detalha cada requisito e é a fonte única de status. O GOAL é o texto que se cola para executar. Quando houver conflito, vale a decisão registrada do dono, depois este plano, depois a matriz.

---

## 1. Produto

O DZ23SEND é um SaaS de e-mail multi-tenant, em pt-BR e com marca própria. Ele é operado pela DZ23 na Oracle, sem serviço de e-mail de terceiros. O primeiro lançamento pago traz **três módulos obrigatórios**:

| Módulo | Referência de mercado | O que o cliente recebe | Unidade de franquia |
|---|---|---|---|
| Envio | Resend | API REST, SMTP autenticado, domínios verificados, eventos, supressões e webhooks | Destinatários aceitos para envio |
| Encaminhamento | ImprovMX | MX próprio, aliases, catch-all controlado, destinos verificados e SRS | Destinos de encaminhamento aceitos |
| Caixas | Gmail / Migadu | Caixas com webmail DZ23, IMAP, JMAP, busca, filtros e retenção | Caixas ativas e GB-mês |

Um endereço pode ser caixa, alias ou os dois, desde que configurado explicitamente. O painel único mostra os três módulos. A cobrança é pela Stripe (§7).

**Ofertas candidatas** (preço e franquia definidos em F3 a partir do custo medido):

| Oferta | Franquia inicial para orçamento |
|---|---|
| Envio | 1 domínio, 1.000 destinatários/mês |
| Encaminhamento | 1 domínio, 10 aliases, 3 destinos por alias, 1.000 encaminhamentos/mês |
| Caixas | 1 domínio, 3 caixas de 2 GiB |
| Completo | 2 domínios, 5 caixas de 2 GiB, 20 aliases, 2.000 unidades/mês por classe |

O encaminhamento conta uma unidade por destino lógico aceito, sem repetir para a mesma entrada, tenant e destino. Retentativa, rejeição antes do aceite e cópia para caixa interna não geram unidade nova.

**Fora do lançamento:** campanhas em massa, apps nativos, SSO/SAML, revenda white-label, IP dedicado por cliente, CardDAV/CalDAV e alta disponibilidade multirregião. O MCP foi retirado desta exclusão pela decisão do dono de 18/12/2026: ele é um módulo opcional, operacional e tenant-scoped do primeiro lançamento, conforme `PLANO-MESTRE-DZ23SEND-V8.md`, `GOAL-DZ23SEND-V7.txt` e `docs/dz23/MCP-OPERATIONAL-PLAN.md`. PWA/offline, EAI/SMTPUTF8 e DANE recebem decisão explícita em F0 (Q15). Qualquer mudança de escopo exige decisão do dono, ADR e nova versão deste plano e do GOAL.

---

## 2. Fronteira de terceiros

A DZ23 opera na Oracle a aplicação, autenticação, SMTP, MX, antispam, filas, caixas, busca, armazenamento, observabilidade e ledger. Projetos de software livre entram como código, nunca como serviço remoto. Gmail, Outlook e Yahoo são apenas interlocutores SMTP dos destinatários.

**Única exceção no runtime: a Stripe**, para cobrar os planos dos clientes (decisão do dono, 12/12/2026). Ela fica isolada no serviço de billing. O e-mail nunca depende dela.

| Categoria | Permitido e onde | Restrição |
|---|---|---|
| DNS e hora | Resolver aprovado; NTP no host | Aplicações usam o resolver configurado; DNSBL só no filtro |
| Certificados | ACME/CA e OCSP/CRL no agente de certificados | Credencial DNS-01 só no agente; porta 80 só se necessária |
| Build | Registries e mirrors aprovados, só no build | Deploy por digest pinado; runtime não baixa dependências |
| SMTP | MTA da DZ23 na porta 25 para MX remotos | Sem smarthost ou relay externo; containers web sem SMTP de saída |
| Pagamentos | Serviço de billing: HTTPS para a API da Stripe e webhook da Stripe em endpoint dedicado | Chave restrita só nesse serviço; assinatura do webhook verificada |
| Backups | Destino privado da DZ23/OCI em outro domínio de falha | Identidade isolada, cifrado |
| Webhooks de clientes | Worker dedicado, só HTTPS | Bloqueio de rede privada, loopback, metadados e redirecionamento indevido |
| **Proibido** | Relay/API de envio ou caixa de terceiros, OAuth externo obrigatório, pagamento fora da Stripe, busca/antispam/observabilidade SaaS, metadados de nuvem a partir de containers | Default deny, inclusive em contingência |

Prova exigida: `EGRESS-POLICY.md`, regras nftables ou política de rede Docker, scan de dependências procurando SDKs proibidos e teste com tentativa permitida e bloqueada registrada em log e captura de rede (C01, TST-004).

---

## 3. Repositório e ponto de partida

| Item | Valor verificado em 12/12/2026 |
|---|---|
| Fork | `github.com/DZ23-LTDA/dz23send` (**público**, fork de `usesend/useSend`, AGPL-3.0) |
| Upstream | `usesend/useSend`, última release `v1.11.0` (11/12/2026); `main` tem 3 correções de segurança depois dela (#549, #550, #551) |
| Clone de trabalho | Servidor think-M920q: `C:\Users\lmpra\Documents\Codex\DZ23dz23send\app` (remotes `dz23` = fork, `upstream` = useSend) |
| Branch local | `dz23/main` em `ab76204` = `v1.11.0` + 1 commit "feat(dz23send): add own-mail foundation and v5/v6 gates" |
| Remoto | `codex/dz23send-v5-f0` aponta para o mesmo `ab76204`; `main` do fork = upstream |
| Trabalho existente | Esboço de caixas/aliases no schema Prisma (2 migrations), páginas `aliases` e `mailbox`, `docker/mail-own` (Postfix), `docs/dz23/` (ADR-001, AUTHORITY-MATRIX, BASELINE, EGRESS-POLICY, F0-MAIL-STACK) |
| Pendências locais | `apps/web/src/env.js` e `apps/web/src/server/aws/ses.ts` modificados sem commit; `apps/inbound/` e `apps/mcp-server/` sem rastreamento |
| Reaproveitável do UseSend | Billing com Stripe (`server/billing/payments.ts`, `usage.ts`, `api/webhook/stripe`), painel, API Hono, SMTP proxy, limites de remetente |
| A substituir | Envio e eventos por SES/SNS (`server/aws/ses.ts`, `sns.ts`, `api/ses_callback`, `ses-settings-service.ts`) |

**Regras do repositório:**
- O fork é público. Nada de segredo, `.env`, dado pessoal, mensagem real ou evidência bruta em commit. A varredura com gitleaks roda antes de qualquer push.
- O agente só faz commits locais. Push, PR, tag, release e deploy exigem pedido do dono.
- Toda mudança em arquivo do upstream entra em `docs/dz23/FORK-CHANGES.md`. Código novo fica preferencialmente em `apps/dz23-*` e `packages/dz23-*`.
- O servidor MCP operacional é opcional no lançamento e permanece separado do caminho de e-mail. `apps/mcp-server/` só pode acessar operações públicas nomeadas; não acessa banco, Redis, Stalwart, Postfix ou filesystem diretamente. A allowlist, os contratos de confirmação/idempotência/auditoria e o estado de cada fatia ficam em `docs/dz23/MCP-OPERATIONAL-PLAN.md`. Não estacionar nem remover o servidor enquanto o adendo V8 estiver vigente.
- As alterações locais em `ses.ts` e `env.js` são avaliadas no F0-S0: viram commit, branch estacionada ou descarte, com registro da decisão.
- As correções de segurança do upstream (#549–#551) entram por merge na `dz23/main` no F0-S0, com testes antes e depois.

---

## 4. Arquitetura

### 4.1 Topologias candidatas (decididas no F0-S3, por evidência)

| ID | Composição | O que precisa provar |
|---|---|---|
| **T-A (prioridade)** | Postfix na borda + Rspamd (milter) + serviço de política DZ23 + Stalwart como caixa via LMTP + SRS local | Política em RCPT/DATA, evento por destinatário vindo do log/spool, Sieve, restore, RSS |
| T-B | Stalwart para MX, submissão e caixa, com política e provisionamento DZ23 | Recursos da edição Community, eventos por destinatário, ausência de bypass de quota, licença |
| T-C | Postal para transporte e eventos + Stalwart como caixa | ARM64, eventos nativos, MariaDB, custo de RAM, licença |

Critério, nesta ordem: ausência de bloqueador (correlação por destinatário, licença, ARM64, 12 GiB) → menor adaptação → segurança → telemetria → custo → recuperação. Forward Email entra só como referência. A decisão é registrada em ADR. O `ADR-001-topologia-f0.md` existente é revisado contra esta lista.

### 4.2 Uma autoridade por função (rota T-A)

| Função | Autoridade | Prova |
|---|---|---|
| TLS SMTP, AUTH, RCPT, entrega na porta 25 | Postfix, aplicando a decisão da política DZ23; AUTH só em 587/465 com TLS | Logs de sessão, recusas, entrega direta |
| TLS HTTPS e IMAP | Proxy HTTPS; listener IMAP TLS do store | Certificado por hostname |
| SPF, verificação e assinatura DKIM, DMARC, ARC, spam | Rspamd, ponto único | Cabeçalhos antes e depois |
| SRS | Serviço SRS local chamado pelo MTA | Ida e retorno correlacionados |
| Antivírus (opcional, Q16) | Scanner local com quarentena | Quarentena e liberação auditadas |
| Autorização, reserva de quota e rota | Serviço de política DZ23 lendo Postgres | Mesma decisão em API, SMTP e webmail |
| Fila | Postgres (outbox) coordena; o MTA tem o único spool SMTP por rota | Reconciliação após reinício |
| Estados, supressões e eventos públicos | Worker DZ23 reconciliando sinais do MTA por destinatário | Eventos ordenados, DSN vinculado |
| Caixa, busca, flags e filtros | Store (Stalwart), Sieve como autoridade de filtro, JMAP mediado pelo backend DZ23 | Visibilidade consistente e isolamento |
| Planos, entitlements e ledger | Postgres + serviço de billing DZ23; a Stripe só processa o pagamento | Ativação, reconciliação e estorno auditados |

Se T-B ou T-C vencer, a tabela é refeita por ADR. Uma mesma remessa nunca tem duas filas SMTP nem assinatura DKIM duplicada.

### 4.3 Portas

| Porta | Uso |
|---|---|
| 25 entrada/saída | MX público e entrega direta; sem AUTH |
| 587 / 465 | Submissão autenticada, TLS obrigatório |
| 993 | IMAP TLS com limite de sessão e IDLE por caixa |
| 443 | Painel, API, JMAP mediado e webhook da Stripe |
| 80 | Redirecionamento ou ACME HTTP-01, se aprovado |
| 24 / 4190 | LMTP privado; ManageSieve só em rede interna |
| Postgres, Redis, JMAP e admin do store | Rede privada, sem porta pública |

### 4.4 Política única e durabilidade

- API, SMTP e webmail passam pelo mesmo serviço de política. Ele valida remetente em domínio verificado, faz a reserva atômica de quota e usa a idempotência por submissão. Reservas abortadas são liberadas. Sem estado confiável, o SMTP responde com erro temporário.
- Postgres guarda estado, jobs, tentativas, outbox e ledger. Redis é só acelerador; perder o Redis não perde nada.
- Entrega **pelo menos uma vez**, com idempotência por destinatário. Há uma política explícita para aceite ambíguo depois do DATA. Nunca se promete "exatamente uma vez".
- Para cada entrega são registrados o ID DZ23, o queue-ID do MTA, a tentativa e o estado por destinatário (aceito, adiado, devolvido, suprimido), inclusive após reinício. Sem essa correlação, o F0-S3 reprova.
- O provisionamento grava o estado desejado no Postgres e aplica no store e nos mapas do MTA, com compensação e detecção de divergência. Revogação e exclusão falham fechadas.
- O navegador nunca recebe credencial administrativa do store. O JMAP passa pelo backend com vínculo tenant/caixa.

---

## 5. Dados, isolamento e permissões

- **Entidades canônicas (ARC-009):** Organization, User, Membership, Domain, DomainVerification, DkimKey, ApiKey, SmtpCredential, Mailbox, MailboxQuota, Alias, AliasDestination, DestinationVerification, RoutingRule, Message, MessageRecipient, DeliveryEvent, Suppression, OutboxJob, QueueAttempt, WebhookEndpoint, WebhookDelivery, CatalogVersion, Subscription, Entitlement, UsageLedger, Payment (Stripe ou manual), StripeEvent, AuditLog, QuarantineItem, Attachment e SearchIndexState. As migrations existentes (`dz23_f1_mailboxes` e anterior) são revisadas contra esta lista.
- **Isolamento:** o tenant é derivado da credencial e verificado em API, banco, filas, store, busca, SMTP, suporte e exportações. A escolha entre RLS no Postgres e controle na aplicação é decidida por ADR, com teste negativo para cada recurso.

**Papéis:**

| Papel | Administra | Lê mensagens |
|---|---|---|
| Owner | Membros, papéis, domínios, planos, titularidade | Só as próprias caixas e compartilhamentos explícitos |
| Admin | Domínios, aliases, caixas, credenciais | Idem |
| Member | A própria caixa, identidade e credenciais | A própria caixa e acessos delegados |
| Billing | Plano, cobrança, recibos, consumo agregado | Nunca |
| Suporte DZ23 | Metadados por chamado, com acesso temporário aprovado | Bloqueado; exceção com justificativa, consentimento, 2FA e auditoria |
| Admin da plataforma | Reputação, suspensão e configuração global | Nunca automaticamente |

---

## 6. Requisitos

Os IDs são estáveis. O texto completo, o teste e o status estão na matriz. Aqui ficam o propósito e os pontos que bloqueiam.

**Controles bloqueantes (C01–C14):**
- C01: política de egress.
- C02: autoridade por função.
- C03: topologia por spike.
- C04: política única.
- C05: fila durável.
- C06: correlação por destinatário.
- C07: spike do Stalwart.
- C08: orçamento de recursos.
- C09: SLOs medidos.
- C10: licenças AGPL e oferta de fonte.
- C11: riscos de rede, PTR e reputação.
- C12: fluxos de sistema (postmaster, abuse, DMARC, DSN, sem backscatter).
- C13: entregabilidade.
- C14: cobrança via Stripe com contingência manual.

**Viabilidade (F0-S0 a F0-S10):**
- S0: reconciliação do repositório.
- S1: Oracle.
- S2: reputação do IP.
- S3: topologia.
- S4: Stalwart.
- S5: fila durável.
- S6: egress.
- S7: licenças.
- S8: capacidade e custo.
- S9: TLS/ACME.
- S10: busca em pt-BR.

**Por área:**

| Área | IDs | Essência |
|---|---|---|
| Arquitetura | ARC-001…012 | Autoridade, portas, Postgres como verdade, provisionamento saga, roteamento por envelope, threading, Sieve, blobs, entidades, isolamento, RBAC, idempotência |
| Envio | SEND-001…010 | API v1 + OpenAPI 3.1, SMTP 587/465, DNS (verificação, DKIM, SPF, return-path, DMARC gradual), outbox → MTA, retentativas, supressão, abuso, cabeçalhos, webhooks, warmup |
| Encaminhamento | FWD-001…008 | Pipeline de entrada, catch-all limitado, SRS/ARC sem quebrar DKIM, loop, destino verificado, matriz Gmail/Outlook/Yahoo, falha parcial, importação e troca de MX |
| Caixas | BOX-001…010 | Store mediado, webmail completo, UX acessível, desempenho, segurança do conteúdo, sincronização IMAP, conversas, retenção e exportação, migração de entrada, administração |
| Segurança | SEC-001…010 | ASVS L2, hardening de containers, segredos, autenticação com TOTP, força bruta, checklist defensivo, LGPD, auditoria encadeada, security.txt, cadeia de suprimentos |
| Operação | OPS-001…012 | Inventário, orçamento, backup 3-2-1, DR, SPOF declarado, observabilidade local, métricas, controle de custo, runbooks, suporte, feature flags, migrations reversíveis |
| Testes | TST-001…008 | Ambiente com um comando, tipos de teste, matriz de caos, prova de autonomia, taxonomia de evidência, manifest, roteiro de demo, cobertura |
| Comercial | COM-001…006 | Benchmark datado, modelo de custo, ToS/AUP/Privacidade/DPA/SLA, onboarding e documentação, fiscal, posicionamento |
| Cobrança | BIL-001…007 | Catálogo versionado, confirmação idempotente, ciclo de vida, quota atômica, fiscal, integração Stripe, independência da Stripe |
| Dados e UX | DAT-001, UX-001 | Constraints e integridade entre tenants; painel nos três tamanhos de tela com WCAG 2.2 AA |
| Lançamento | REL-001…003 | Gates aceitos, revisão independente, canário e rollback |
| Governança | GOV-001…007 | IDs, controle de mudança, ADRs, glossário, não-objetivos, perguntas ao dono, rubrica |

---

## 7. Cobrança (Stripe)

1. O catálogo versionado fica no Postgres e é espelhado em Products/Prices da Stripe.
2. O cliente escolhe o plano e paga no Stripe Checkout hospedado. Dados de cartão nunca passam pela DZ23.
3. O webhook da Stripe tem a assinatura verificada, é deduplicado por `event.id` e grava o pagamento no ledger. Entitlement e vigência são ativados na mesma transação.
4. A renovação é automática. Pagamento recusado leva à tolerância, depois à suspensão e, se pago, à reativação. Reembolso e estorno entram como lançamento compensatório, sem apagar histórico.
5. O Customer Portal cuida de cartão, fatura e cancelamento.
6. Toda chamada à Stripe leva Idempotency-Key. Eventos fora de ordem são resolvidos pelo estado no Postgres. A reconciliação periódica compara Stripe e ledger.
7. **Contingência:** pagamento manual (Pix ou transferência) com chave de idempotência, no mesmo ledger.
8. **Independência:** com a Stripe fora do ar ou a conta bloqueada, envio, encaminhamento e caixas continuam. As renovações entram em tolerância (BIL-007, R21).
9. **Métodos:** cartão e boleto. Pix pela Stripe só se estiver habilitado na conta na data de F3.
10. **Fiscal:** NFS-e e tributos dependem de decisão do dono (Q09). Não presumir que a Stripe emite nota fiscal brasileira. As taxas da Stripe entram no modelo de custo.
11. **Modos:** F1 roda só no modo de teste da Stripe, com o Stripe CLI para webhooks locais. O modo live só começa com autorização do dono, em F3/F4.
12. **Reaproveitamento:** a integração Stripe do UseSend é avaliada antes de escrever código novo.

Fórmula do preço mínimo por plano = (infra alocada + amortização + storage + egress + suporte + taxas Stripe + reserva) ÷ (1 − margem-alvo − impostos). O denominador precisa ser positivo. Tudo vai para `COST-MODEL.json/.md`.

---

## 8. Operação na Oracle

### 8.1 Capacidade (C08)

O teto de planejamento é **12 GiB de RAM**, a confirmar no inventário da tenancy (F0-S1). Os valores da tabela são limites candidatos, não medição.

| Serviço | Limite candidato (MiB) |
|---|---:|
| PostgreSQL | 2048 |
| Redis | 256 |
| Web (Next.js) | 768 |
| Workers + política + billing | 768 |
| Postfix | 256 |
| Rspamd | 768 |
| Antivírus (opcional) | 1536 |
| Stalwart | 1536 |
| Proxy + observabilidade | 1024 |
| **Total / reserva** | **8960 / 3328** |

Medir RSS p95 e pico por serviço, com e sem antivírus.

**Disco:** caixas × quota + índices + anexos + spool + WAL + logs + reserva ≤ disco medido. Alertas em 70%, 85% (pausa de ingestões opcionais) e 95% (recusa temporária antes do aceite).

### 8.2 SLOs candidatos (C09), publicados só depois de medidos

| Indicador | Meta do piloto |
|---|---|
| Carga | 5 mil envios/dia, 2 mil entradas/dia, 50 caixas, 10 IMAP e 20 webmails simultâneos |
| Aceite | API p95 < 300 ms; SMTP p95 < 500 ms |
| Fila | Idade p95 < 60 s |
| Caixa | Busca p95 < 800 ms com 10 mil mensagens; lista de 100 < 200 ms; LCP < 2,5 s em 4G |
| Recuperação | RPO de 15 min no banco e 5 min no spool; RTO de 4 h no sistema e 2 h por caixa |

Uma VM só é ponto único de falha. O plano não promete alta disponibilidade.

### 8.3 Entregabilidade (C11, C13, SEND-010)

- **Antes de F2:**
  - TCP 25 de saída liberado pela Oracle (Q01).
  - PTR/FCrDNS configurável (Q02).
  - IP fora de PBL/SBL/CSS/Barracuda (Q19).
  - HELO, TLS, SPF, DKIM e DMARC alinhados.
- **Se a porta 25 ou o PTR forem negados:** F2 e F4 ficam bloqueados e o trabalho local continua. Uma borda fora da Oracle só entra com decisão do dono e nova versão do plano. Relay SaaS nunca.
- **Warmup candidato:** 50 → 100 → 200 → 400 → 800 → 1.600 → 3.200/dia, ajustado por provedor.
- **Reclamação:** meta abaixo de 0,1%, pausa a partir de 0,3%. Vale a regra vigente mais rígida na data.
- **Reputação compartilhada:** as três classes de tráfego dividem um IP. Isso é mitigado com filas, limites e métricas separados, período de experiência para tenant novo e pausa automática.
- **Contas de sistema:** postmaster@ e abuse@ monitorados. Relatórios DMARC e TLS-RPT são processados por parser. Bounces com VERP/SRS. Sem backscatter.
- **Aceite ≠ caixa de entrada:** aceite pelo MX remoto não prova chegada na Inbox. As duas coisas são registradas separadamente.

### 8.4 Backup, DR e observabilidade

- **Backup 3-2-1 cifrado:** Postgres, spool, objetos, caixas, índice e chaves, guardados em outro domínio de falha. Cópia offline das chaves DKIM e mestra. O acesso de emergência não depende do próprio e-mail.
- **Restore por caixa e do sistema:** ensaiado em ambiente limpo, com RTO e RPO medidos.
- **Saída da Oracle:** exportar MBOX/EML, CSV de aliases, usuários e uso, e estado do DNS. Manter TTL baixo no canário.
- **Observabilidade local:** Prometheus, Grafana, Loki e Alertmanager, ou alternativa mais leve. Logs sanitizados, sem conteúdo de mensagem.
- **Status e controle de custo:** página de status própria, controle de custo e inventário de tudo que é pago.

---

## 9. Segurança e privacidade

- **Base de verificação:** OWASP ASVS L2. O nível L1 só é aceito com justificativa.
- **Containers:** sem root, filesystem só de leitura onde der, capabilities mínimas, imagens por digest.
- **Segredos:** SOPS+age, Docker secrets ou OCI Vault (decisão por ADR), com rotação de DKIM, chaves de API, credenciais SMTP, chave Stripe e chave mestra.
- **Painel:** login local com TOTP obrigatório para admin, códigos de recuperação offline e OAuth externo desligado. Rate limit, bloqueio progressivo e fail2ban/crowdsec no SMTP AUTH.
- **Conteúdo:**
  - HTML sanitizado no servidor e no cliente, com CSP e iframe isolado.
  - Imagens remotas bloqueadas por padrão, sem SVG inline.
  - Limites para anexos, aninhamento MIME e zip bomb.
  - Download por URL assinada válida por 60 s.
- **Checklist defensivo:** em ambiente isolado, cobrindo IDOR entre tenants, SSRF, header injection, open relay, corrida de quota, bypass de assinatura de webhook (cliente e Stripe), XSS, CSRF, sessão e escalonamento.
- **Cadeia de suprimentos:** SBOM CycloneDX, Trivy/Grype, gitleaks (obrigatório, já que o fork é público), verificação de licenças e cosign.
- **LGPD:**
  - Papéis de controlador e operador.
  - Subprocessadores: Oracle, Stripe, registrador, CA e banco.
  - Retenção por classe de dado e atendimento aos direitos do titular.
  - Processo de incidente com a ANPD e DPA.
- **Auditoria:** append-only com cadeia de hash, sem segredo nem conteúdo.

---

## 10. Evidência e qualidade

**Taxonomia:**
- Configuração prova intenção.
- Log, transcript e telemetria provam execução.
- Captura de tela prova interface.
- Captura de rede prova tráfego.
- Fixture local não vale como homologação na Oracle.
- Uma mensagem entregue não prova prontidão comercial.

**Estados:** `PASS`, `FAIL`, `PARTIAL`, `NOT_TESTED` e `BLOCKED_BY_EXTERNAL_DEPENDENCY`. Só é PASS com ambiente identificado, comando real, resultado esperado obtido, artefato sanitizado com SHA-256 e revisor diferente do autor.

**Ambiente de teste (TST-001):**
- Sobe com um comando: compose + seed + fixtures.
- Versões pinadas, dois tenants sintéticos e 10 mil mensagens por caixa.
- Sobe sem chave SaaS. A única chave é a de teste da Stripe, no serviço de billing.

**Tipos de teste (TST-002):**
- Lint, tipos, unidade, integração e API.
- SMTP (swaks), IMAP (imaptest) e JMAP.
- RBAC e tenants, migrations e build.
- E2E com Playwright em desktop, tablet e mobile.
- Carga com k6 e SMTP.
- Propriedades de quota e ledger.

**Matriz de caos (TST-003), só em fixture descartável:**
- Morte do processo durante o DATA, disco cheio e banco fora do ar.
- Perda do Redis, partição de rede, relógio fora e falha de DNS e TLS.
- Loop, falha parcial caixa+encaminhamento, replay e evento fora de ordem.
- Webhook da Stripe reentregue ou fora de ordem.
- Tentativa de open relay e downgrade de TLS.

**Manifest de evidências (TST-006):** um array JSON por requisito e ambiente. Contrato mínimo:

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "array",
  "items": {
    "type": "object",
    "required": ["req_id","gate","test_cmd","env","started_at","finished_at","status","evidence","limitations","reviewer","external_authorization"],
    "properties": {
      "req_id": {"type": "string"},
      "gate": {"enum": ["F0","F1","F2","F3","F4"]},
      "test_cmd": {"type": "string"},
      "env": {"type": "object", "required": ["host","arch","commit","versions"]},
      "started_at": {"type": ["string","null"], "format": "date-time"},
      "finished_at": {"type": ["string","null"], "format": "date-time"},
      "status": {"enum": ["PASS","FAIL","PARTIAL","NOT_TESTED","BLOCKED_BY_EXTERNAL_DEPENDENCY"]},
      "evidence": {"type": "array", "items": {"type": "object", "required": ["id","type","path","sha256","sanitized"],
        "properties": {"id": {"pattern": "^EVID-"}, "sha256": {"pattern": "^[0-9a-f]{64}$"}, "sanitized": {"const": true}}}},
      "limitations": {"type": "string"},
      "reviewer": {"type": "object", "required": ["name","provider","is_author"]},
      "external_authorization": {"type": "object", "required": ["required","ref"]}
    },
    "if": {"properties": {"status": {"const": "PASS"}}},
    "then": {"properties": {"evidence": {"minItems": 1}, "reviewer": {"properties": {"is_author": {"const": false}}}}}
  }
}
```

As evidências brutas ficam fora do Git, porque o fork é público. No repositório entram só o manifest e os hashes.

---

## 11. Gates

Cada gate tem critério de saída binário e um roteiro de demonstração (`DEMO-SCRIPTS/F0..F4`) que o dono consegue rodar ou assistir.

| Gate | Sai quando | Demonstração | Bloqueia se |
|---|---|---|---|
| **F0 — Base e viabilidade** | S0–S10 executados; ADRs de topologia, motor, auth, fila, busca, storage, segredos e licença; matriz de autoridade, portas e egress; baseline; orçamento e custo candidatos; manifest | Repo reconciliado e testes verdes; correlação por destinatário após reinício; fila intacta após perda do Redis; caixa provisionada, isolada e restaurada; egress bloqueando de verdade | Sem correlação por destinatário, perda de fila, licença incompatível ou falha de isolamento. S1/S2 dependem da OCI real: ficam BLOCKED e o resto avança |
| **F1 — Tudo local** | Os três módulos em dois tenants pelos fluxos normais; caos, quota, ledger e Stripe em modo de teste; E2E em três tamanhos de tela; carga piloto; prova de autonomia | Envio por API e SMTP a um MX controlado; recebimento como alias, caixa e ambos; leitura, resposta, filtro, busca, etiqueta, anexo, rascunho e IMAP; checkout e renovação em modo de teste da Stripe; Stripe derrubada sem afetar o e-mail | Qualquer requisito F1 crítico em FAIL |
| **F2 — Homologação na Oracle** | Porta 25 de entrada e saída, PTR/A/HELO, TLS e DNS no IP real; envio e encaminhamento para 3 provedores e 2 origens autorizadas; ida e volta no webmail dos dois tenants; restore medido | Mensagem real ida e volta na conversa, com busca, anexo e IMAP; bounce válido; diferença entre aceite no MX e Inbox registrada | Porta 25, PTR, domínio, reputação ou autorização pendente |
| **F3 — Comercial** | Catálogo, custo, preços e cotas aprovados; ciclo Stripe completo (teste, e live com autorização) e contingência manual; ToS/AUP/Privacidade/DPA/SLA; fiscal; suporte, status e runbooks; oferta de fonte AGPL | Assinatura, renovação, falha, suspensão, reativação e estorno; onboarding de um cliente novo | Decisão do dono ou documento legal pendente |
| **F4 — Lançamento** | F0–F3 aceitos nos três módulos; revisão independente de diffs críticos, segurança e licença; canário, kill switches por módulo e rollback ensaiado | Checklist assinado e ativação gradual monitorada | Qualquer item crítico ou alto aberto |

Aprovação em documento não muda estado operacional.

---

## 12. Riscos

| ID | Risco | Prob. | Impacto | Resposta |
|---|---|---|---|---|
| R01 | Oracle nega porta 25 de saída | Média | Crítico | F2/F4 bloqueados; trabalho local segue; borda alternativa só com decisão do dono e nova versão; relay SaaS nunca |
| R02 | PTR não configurável | Média | Crítico | Idem R01 |
| R03 | IP listado em PBL/SBL/CSS | Média | Alto | Delisting autorizado, warmup e monitoramento |
| R04 | Sem capacidade ARM na região | Média | Alto | Retentativa ou outra região; upgrade pago só com autorização |
| R05 | Reputação compartilhada no IP único | Alta | Alto | Filas e limites separados, período de experiência, pausa automática, risco declarado |
| R06 | Licença incompatível | Média | Crítico | F4 bloqueado até decisão e oferta de fonte |
| R07 | Recurso do Stalwart só na edição Enterprise | Média | Alto | Alternativa por evidência ou decisão do dono |
| R08 | Evento do MTA sem correlação | Média | Crítico | Trocar topologia; F1 não começa |
| R09 | Fila perde mensagem | Média | Crítico | Outbox no Postgres e reconciliação; não avança |
| R10 | Disco perto do limite | Média | Alto | Hard caps, ciclo de vida, alertas |
| R11 | VM única cai | Alta | Alto | SLO honesto, restore ensaiado, runbook |
| R12 | Oracle suspende ou recupera a instância | Média | Alto | Plano de saída, export, TTL baixo |
| R13 | Incidente de privacidade | Média | Crítico | Isolamento, auditoria, processo ANPD |
| R14 | Suporte de uma pessoa só | Média | Médio | SLA honesto, runbooks, automação |
| R15 | Custo surpresa | Média | Alto | Controle de custo e autorização prévia |
| R16 | Entregabilidade ruim em Microsoft ou Gmail | Média | Alto | Warmup, SNDS/JMRP, alinhamento, pausa |
| R17 | Busca em pt-BR insuficiente | Média | Médio | Meilisearch local ou limitação documentada |
| R18 | Fila ou assinatura duplicada | Média | Alto | Uma autoridade por função, testada |
| R19 | Backscatter ou loop | Média | Alto | SRS, recusa no SMTP, limite de saltos |
| R20 | XSS, SSRF ou IDOR | Média | Crítico | Sanitização, CSP, testes, revisão independente |
| R21 | Conta Stripe bloqueada ou API fora | Média | Alto | Serviço continua, tolerância, cobrança manual |
| R22 | Segredo ou dado vazado no fork público | Média | Crítico | gitleaks antes de push, evidência fora do Git, push só com pedido |

---

## 13. Decisões do dono

**Tomadas** (também em `OWNER-DECISIONS.md`):

| Data | Decisão |
|---|---|
| 12/12/2026 | Operação própria, sem depender de terceiros; referências: Resend e ImprovMX |
| 12/12/2026 | Caixas entram no primeiro lançamento, junto de Envio e Encaminhamento |
| 12/12/2026 | Stripe é o processador de pagamento dos planos; cobrança manual como contingência |
| 12/12/2026 | Repositório: fork público `DZ23-LTDA/dz23send` |

**Pendentes.** Sem resposta, vale o default seguro: trabalho local reversível segue, e ação externa, compra ou publicação espera. O silêncio do dono nunca conta como aprovação.

| ID | Pergunta | Impacta |
|---|---|---|
| Q01 | Pedir à Oracle a liberação da porta 25 de saída? | F2/F4 |
| Q02 | PTR configurável no IP reservado? | F2 |
| Q03 | Região da Oracle? (LGPD, latência, capacidade) | F0-S1 |
| Q04 | 12 GiB de RAM e disco confirmados? | C08 |
| Q05 | Domínio ou subdomínio do piloto e acesso ao DNS? | F2 |
| Q06 | Topologia após os spikes (T-A/T-B/T-C)? | F0-S3 |
| Q07 | Stalwart Community basta, ou autoriza recurso pago? | F0-S4 |
| Q08 | Estratégia AGPL e página de oferta de fonte | F4 |
| Q09 | Conta Stripe Brasil; métodos (cartão, boleto, Pix); Pix/banco para contingência; decisão fiscal (NFS-e) | F3 |
| Q10 | Preços, cotas, margem e hard cap | F3 |
| Q11 | IP extra para separar classes de tráfego, ou risco compartilhado aceito? | F2 |
| Q12 | Host alternativo se a Oracle negar porta 25 ou PTR? | F2 |
| Q13 | Textos ToS/AUP/Privacidade/DPA/SLA e revisão jurídica | F3 |
| Q14 | SLA de suporte, página de status e acesso de emergência | F3 |
| Q15 | EAI, DANE/DNSSEC e PWA/offline: lançamento ou expansão? | F0 |
| Q16 | Antivírus no lançamento? | C08 |
| Q17 | Busca pelo FTS do Stalwart ou Meilisearch local? | F0-S10 |
| Q18 | Migração/importação de caixas no lançamento? | BOX-009 |
| Q19 | Autoriza delisting e cadastro em SNDS/JMRP/FBL? | F2 |
| Q20 | Autoriza seed tests em Gmail, Outlook e Yahoo? | F2 |

---

## 14. Entregáveis da execução

Ficam em `docs/dz23/` no repositório, sem conteúdo sensível:
- Decisões e matrizes: ADRs; `AUTHORITY-MATRIX.md`; `PORT-MATRIX.md`; `EGRESS-POLICY.md` e regras; `LICENSES-SPDX.md`.
- Capacidade e custo: `RESOURCE-BUDGET.md`; `SLO-TARGETS.md`; `COST-MODEL.json/.md`; `BENCHMARK.md` datado.
- Riscos e decisões: `RISK-REGISTER.md`; `OWNER-DECISIONS.md`; `FORK-CHANGES.md`.
- Testes e evidência: `REQUIREMENTS-TRACEABILITY.csv` (vinda da matriz); `EVIDENCE-MANIFEST.json`; `CHAOS-MATRIX.md`; `SECURITY-CORPUS.md`.
- Operação: `RUNBOOKS/`; `DEMO-SCRIPTS/`.
- Documentação pública: OpenAPI 3.1; guias de DNS, SMTP, IMAP e JMAP.
- Legal: rascunhos de ToS, AUP, Privacidade, DPA e SLA; `security.txt`; página `/legal/source`; `CHANGELOG.md`.

As evidências brutas ficam fora do Git, em área controlada no M920q.

---

## 15. Glossário

| Termo | Significado |
|---|---|
| MTA | Servidor que transfere e-mail |
| MX | Registro DNS que aponta o servidor de entrada |
| LMTP | Protocolo de entrega local na caixa |
| JMAP e IMAP | Formas de acessar a caixa |
| Sieve | Regras de filtro executadas no servidor |
| SRS | Reescrita do envelope no encaminhamento |
| ARC | Cadeia que preserva o resultado de autenticação |
| DKIM | Assinatura da mensagem |
| SPF | Lista de servidores autorizados a enviar pelo domínio |
| DMARC | Política que junta SPF e DKIM |
| DSN | Aviso de entrega ou falha |
| FBL | Retorno de reclamações dos provedores |
| DNSBL | Lista de reputação consultada por DNS |
| PTR / FCrDNS | DNS reverso e sua confirmação |
| HELO | Nome com que o servidor se apresenta |
| MTA-STS e TLS-RPT | Política de TLS no transporte e relatórios |
| DANE | TLS ancorado em DNSSEC |
| Outbox | Fila transacional no banco |
| Spool | Fila em disco do MTA |
| SLO, RTO, RPO | Meta medida, tempo para restaurar, perda máxima aceitável |
| SPOF | Ponto único de falha |

---

## 16. Histórico

| Versão | Data | Mudança |
|---|---|---|
| V1 (Codex) | 11/12/2026 | Plano inicial com UseSend + SES |
| V2 (Claude) | 11/12/2026 | Fork na v1.11.0, SES, Stripe e MCP |
| V5/V6 (Codex) | 12/12/2026 | Operação própria na Oracle, três módulos, cobrança manual |
| **V7** | 12/12/2026 | Stripe como processador com contingência manual; caixas confirmadas no lançamento; fork público e estado real do repositório; F0-S0 de reconciliação; risco R21–R22; texto enxuto, sem repetição da matriz |
| **V7 + adendo V8** | 18/12/2026 | Decisão do dono supersede somente o escopo MCP: módulo operacional opcional, tenant-scoped, sobre a API pública, com confirmação, idempotência, auditoria e independência do caminho de e-mail; o status técnico continua governado pela matriz e pelas evidências do SHA |
