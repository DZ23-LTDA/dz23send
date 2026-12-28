# SEC-006 — Corpus defensivo autorizado

Status: `PARTIAL` — corpus e mapa de evidências consolidados; execução adversarial completa em ambiente isolado ainda pendente.

Escopo: testes negativos somente em fixtures descartáveis, dados sintéticos e tenants de laboratório. Nenhum teste deste documento autoriza sondagem de terceiros, produção, domínios externos ou bypass de controles.

## Critério de evidência

Cada cenário precisa registrar pré-condição, request sanitizada, resposta/recusa, exit code, tenant/role sintéticos, logs redigidos e cleanup. Um teste unitário ou mock isolado não prova integração real.

| ID        | Controle defensivo                     | Evidência existente                                                                | Estado  | Lacuna para fechar                                                                                                                             |
| --------- | -------------------------------------- | ---------------------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| SEC006-01 | IDOR/BOLA cross-tenant em routers      | `mailbox.trpc.integration.test.ts`; `arc-009-constraints.integration.test.ts`      | PARTIAL | corpus por todas as entidades canônicas e leitura/escrita em fixture limpa                                                                     |
| SEC006-02 | SSRF em webhook/imagem                 | validações de URL e egress policy existentes                                       | PARTIAL | servidor de callback sintético, redirects, IPv4/IPv6, DNS rebinding e logs                                                                     |
| SEC006-03 | header injection/MIME                  | `email-headers.unit.test.ts`; `apps/smtp-server/src/email-headers.unit.test.ts`    | PARTIAL | transcript SMTP real com CRLF, folding, Unicode e múltiplos destinatários                                                                      |
| SEC006-04 | open relay                             | `probe-forwarding-e2e.ps1`; inbound policy tests                                   | PARTIAL | tentativa SMTP externa simulada em rede isolada, sem destinatário autorizado                                                                   |
| SEC006-05 | DKIM replay/identity mix-up            | testes de autoridade DKIM e materializer                                           | PARTIAL | replay com timestamp/tenant/domínio incompatível no milter real                                                                                |
| SEC006-06 | quota race/double spend                | `email-quota-reservation.integration.test.ts`; `limit-service.unit.test.ts`        | PARTIAL | concorrência multi-processo com Postgres/Valkey e retry/replay simultâneos                                                                     |
| SEC006-07 | webhook signature bypass/replay        | `hono.integration.test.ts`; API auth tests                                         | PARTIAL | assinatura real, timestamp, nonce, body alterado e replay em janela                                                                            |
| SEC006-08 | JMAP/IMAP cross-tenant                 | `stalwart-jmap.integration.test.ts`; `probe-stalwart-provision.ps1`                | PARTIAL | sessão real de duas contas, mailbox ID forjado e download de blob cruzado                                                                      |
| SEC006-09 | attachment path traversal/archive bomb | `mailbox-attachments*.unit.test.ts`                                                | PARTIAL | upload/sync real e corpus MIME com traversal, symlink, ratio e nested archive                                                                  |
| SEC006-10 | XSS corpus                             | `apps/web/e2e/email-preview-security.spec.ts`; `apps/web/src/lib/email-preview.ts` | PARTIAL | preview browser cobre script, evento, SVG, formulário, URL codificada, srcset e CSS URL; renderização completa de mailbox/admin ainda pendente |
| SEC006-11 | CSRF/session fixation                  | auth/session tests existentes                                                      | PARTIAL | browser E2E com cookie, rotação de sessão, logout e origem cruzada                                                                             |
| SEC006-12 | privilege escalation                   | `admin-procedure.trpc.test.ts`; role security tests                                | PARTIAL | matriz Owner/Admin/Member/Billing/Support por recurso/ação em API e UI                                                                         |
| SEC006-13 | open relay e downgrade TLS             | probes SMTP/Postfix e regras de rede                                               | PARTIAL | STARTTLS downgrade, AUTH fora da política e transcript completo em rede isolada                                                                |

## Ordem de execução

1. Subir fixture descartável com Postgres/Valkey e, quando necessário, Postfix/Rspamd/Stalwart.
2. Criar dois tenants, papéis sintéticos e endereços sem dados reais.
3. Executar primeiro os cenários de isolamento e autorização; interromper ao detectar vazamento.
4. Executar entradas malformadas em rede interna sem saída pública.
5. Coletar recusas, status HTTP/SMTP/JMAP, auditoria e cleanup.
6. Promover somente cenários reproduzidos com evidência suficiente; manter `PARTIAL` quando o teste cobrir apenas uma camada.

## Regras de segurança do corpus

- Não usar `curl`/SMTP contra hosts fora da fixture autorizada.
- Não testar bypass em conta, domínio, IP ou webhook de terceiros.
- Não armazenar payloads com segredo, PII ou malware real; usar marcadores sintéticos.
- Não desabilitar auth, RLS, assinatura, TLS ou rate limit para facilitar o teste.
- Não considerar HTTP 200 suficiente quando o corpo representa erro de contrato.

## Lacunas atuais

## Evidência local registrada

- Unitários defensivos direcionados: 8 arquivos / 43 testes, exit 0.
- Fixture descartável Postgres 16 + Valkey 8.1: 84 migrations aplicadas; `mailbox.trpc.integration.test.ts` passou 7/7 com `RUN_INTEGRATION=true`.
- Busca autenticada em 10.000 mensagens: `count=10000`, 20 amostras, `p95=487.78ms`.
- Teardown removeu containers, volumes e rede; esta evidência cobre somente a fixture autorizada e não os 13 cenários completos.

- SEC-006 ainda não tem uma execução única que cubra todos os 13 cenários.
- SEC006-10 agora tem corpus browser focal no preview de e-mail, incluindo
  entidades HTML em URL, `srcset` remoto e `style=url(...)`; a execução local
  ficou **NOT_TESTED** neste ambiente porque o executável Chromium do Playwright
  não está instalado. O CI limpo instala o navegador e é a evidência exigida.
- XSS, CSRF/session fixation, SSRF avançado e downgrade TLS precisam de ensaio browser/rede isolado.
- A ausência de um achado nesta matriz não equivale a ausência de vulnerabilidade.
