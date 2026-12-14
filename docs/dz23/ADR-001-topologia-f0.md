# ADR-001 — Topologia de transporte próprio

Status: comparação F0 parcial; T-A é a escolha provisória do laboratório. Decisão de produção continua pendente de F0-S3 completo.

## Contexto

V5/V6 exige autonomia de transporte, forwarding e caixas, com Postgres como autoridade e sem relay SaaS. T-A (Postfix + Rspamd + política DZ23 + Stalwart), T-B (Stalwart all-in-one) e T-C (Postal + Stalwart) precisam ser confrontadas em ARM64, correlação por destinatário, memória, recuperação, segurança e licença.

## Comparação das candidatas

| Candidata | Portas e autenticação | Autoridade de política/estado | Evidência observada | Lacunas que impedem PASS |
|---|---|---|---|---|
| T-A: Postfix + Rspamd + política DZ23 + Stalwart | Postfix 25 MX sem AUTH; submissão 587/465 com TLS/AUTH; JMAP/IMAP mediados pelo backend | DZ23/Postgres para autorização, outbox e eventos; Postfix para spool; Rspamd como milter único | Compose amd64 saudável; Rspamd milter e DKIM smoke local; worker→Postfix→collector com queue-ID; JMAP/IMAP/Sieve e dual-route locais | ARM64 runtime, FTS/carga/restore completos, headers SPF/DKIM/DMARC/ARC reais e restart no mesmo ensaio |
| T-B: Stalwart all-in-one + política externa DZ23 | SMTP/MX/submission e JMAP/IMAP concentrados no Stalwart; modo exato de AUTH/porta deve ser validado na edição escolhida | DZ23 ainda precisaria continuar autoridade de tenant/quota/billing; risco de duplicar política entre Stalwart e DZ23 | Stalwart v1.2.4 foi provisionado e exercitado para JMAP/IMAP/Sieve em fixture; não foi executado como borda SMTP completa | comparação de eventos por destinatário, delegação de quota/RCPT, licença/edição, ARM64 e restore operacional |
| T-C: Postal + Stalwart | Postal exigiria seu próprio caminho de SMTP/auth e MariaDB; Stalwart permanece store | autoridade dividida entre Postal, DZ23 e Stalwart até integração definida | somente referência arquitetural upstream registrada; nenhum boot/benchmark/reconciliação local aceito | licença/SHA, ARM64, eventos nativos, custo/memória, isolamento e integração completa não executados |

## Decisão provisória

Usar T-A como laboratório inicial porque separa a fronteira SMTP da autoridade de caixa e permite testar a política DZ23 sem assumir que os recursos de uma edição comercial estejam disponíveis. Isso não autoriza produção nem encerra a comparação.

## Critérios de saída

1. build/boot ARM64 real;
2. AUTH TLS-only, sem open relay, quota e rota única;
3. queue-ID + DZ23-ID + tentativa + estado por destinatário após restart;
4. provisionamento/revogação, JMAP/IMAP, Sieve, FTS e restore por caixa;
5. RSS/custo em budget 12 GiB;
6. SPDX/SHA e oferta de fonte aplicável.

Se qualquer critério crítico falhar, registrar bloqueador e comparar T-B/T-C antes de F1.

EVIDENCE: `docker compose -f docker/mail-own/compose.yml up -d --wait` → T-A parcial saudável somente em linux/amd64; `docker/mail-own/compose.dkim-smoke.yml` → Rspamd inseriu DKIM em smoke local; collector próprio → worker/API → Postfix → queue-ID/reconciliação. T-B tem prova parcial de store JMAP/IMAP/Sieve em Stalwart v1.2.4; T-C não tem execução local. A comparação não prova ARM64, produção, licença final ou entrega externa.
