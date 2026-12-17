# SEC-001 — Baseline OWASP ASVS

Status: `PARTIAL` — baseline rastreável criado; revisão e execução completa por controle ainda pendentes.

Escopo: baseline defensivo alinhado ao OWASP ASVS 4.0.3, com alvo L2. Este documento não declara conformidade jurídica, certificação ou aprovação de produção. Cada controle precisa de evidência executada no ambiente correspondente.

## Regra de evidência

- `PASS`: comando, teste ou revisão executada e registrada para o SHA indicado.
- `PARTIAL`: existe implementação ou evidência indireta, mas falta uma parte do critério.
- `NOT_TESTED`: o controle ainda não foi exercitado.
- `BLOCKED_BY_EXTERNAL_DEPENDENCY`: depende de OCI, DNS, provedor, credencial ou ambiente fora deste checkout.

## Checklist por categoria

| Categoria ASVS             | Controles priorizados                                | Estado  | Evidência atual / lacuna                                                                                                |
| -------------------------- | ---------------------------------------------------- | ------- | ----------------------------------------------------------------------------------------------------------------------- |
| V1 Architecture            | fronteiras web/API, módulos e dependências           | PARTIAL | `docs/dz23/ADR-001-topologia-f0.md`; revisão de ameaça e inventário completo ainda pendentes                            |
| V2 Authentication          | sessão, OAuth opt-in, lockout e secrets              | PARTIAL | testes de lockout/OAuth em `apps/web/src/server`; matriz completa de recuperação, MFA e sessão expirada ainda pendente  |
| V3 Session Management      | cookies, expiração, revogação e fixation             | PARTIAL | cobertura unitária existente; ensaio E2E de revogação/fixation ainda não executado                                      |
| V4 Access Control          | tenant isolation, roles, IDOR/BOLA e deny-by-default | PARTIAL | testes de isolamento existentes; corpus defensivo SEC-006 ainda não executado integralmente                             |
| V5 Validation/Sanitization | schemas, header injection, XSS, path traversal       | PARTIAL | validações e testes localizados existentes; corpus adversarial consolidado ainda pendente                               |
| V6 Stored Cryptography     | chaves DKIM, tokens, blobs e logs                    | PARTIAL | boundary DKIM em `docs/dz23/ADR-004-dkim-secret-boundary-proposal.md`; rotação/escrow real ainda pendente               |
| V7 Error/Logging           | erros seguros, correlation IDs e auditoria           | PARTIAL | logs e trilhas existentes; revisão de PII e correlação ponta a ponta ainda pendente                                     |
| V8 Data Protection         | minimização, retenção, exportação e exclusão         | PARTIAL | requisitos LGPD estão na matriz SEC-007; mapa de dados e ensaio de titular ainda pendentes                              |
| V9 Communication           | TLS, SMTP, SSRF e egress                             | PARTIAL | `docker/mail-own/probe-egress-policy.ps1` e políticas de rede existentes; execução completa depende do ambiente isolado |
| V10 Malicious Code         | uploads, MIME, dependências e supply chain           | PARTIAL | `pnpm supply-chain:verify` e política de dependências existentes; revisão completa de payloads ainda pendente           |
| V11 Business Logic         | quotas, rate limits, idempotência e replay           | PARTIAL | testes de quotas/rate limits/outbox existentes; matriz de concorrência completa ainda pendente                          |
| V12 Files/Resources        | anexos, paths, limites e recursos                    | PARTIAL | limites e armazenamento implementados; ensaio de path traversal e disco cheio ainda pendente                            |
| V13 API/Web Service        | auth server-side, webhooks, SSRF e contratos         | PARTIAL | contratos/assinaturas existentes; revisão adversarial e replay de webhook ainda pendentes                               |
| V14 Configuration          | headers, CORS, secrets e hardening                   | PARTIAL | `.env.example`, headers e verificadores existentes; validação por ambiente publicado ainda pendente                     |

## Execuções registradas

| Verificação                               | Resultado                                       | Estado                                 |
| ----------------------------------------- | ----------------------------------------------- | -------------------------------------- |
| `pnpm supply-chain:verify`                | deve ser executado no checkout/SHA da entrega   | NOT_TESTED neste bloco                 |
| testes unitários de auth, tenant e outbox | existem e foram executados em blocos anteriores | PARTIAL — não substituem o corpus ASVS |
| `docker/mail-own/probe-egress-policy.ps1` | probe disponível                                | NOT_TESTED neste bloco                 |
| revisão SEC-006                           | checklist ainda não executado integralmente     | NOT_TESTED                             |
| revisão SEC-007/LGPD                      | depende de decisão e documentos do proprietário | BLOCKED_BY_OWNER_DECISION              |

## Lacunas que impedem PASS

1. Executar o corpus ASVS/SEC-006 em ambiente autorizado e isolado.
2. Registrar comandos, exit codes, SHA, logs sanitizados e achados por controle.
3. Completar o mapa de dados, retenção e fluxo sintético de titular.
4. Executar probes de egress, TLS e recursos com as imagens fixadas.
5. Fazer revisão independente e corrigir achados altos/críticos antes de promover o requisito.

## Referências

- `MATRIZ-DZ23SEND-V7.csv`, requisito `SEC-001`.
- `docs/dz23/SECURITY-DEPENDENCY-REVIEW.md`.
- `docs/dz23/ADR-001-topologia-f0.md`.
- `docs/dz23/ADR-004-dkim-secret-boundary-proposal.md`.
- `docker/mail-own/probe-egress-policy.ps1`.
- `scripts/verify-supply-chain-policy.mjs`.
