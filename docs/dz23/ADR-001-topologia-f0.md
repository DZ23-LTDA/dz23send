# ADR-001 — Topologia de transporte próprio

Status: proposta para F0; decisão final pendente de F0-S3.

## Contexto

V5/V6 exige autonomia de transporte, forwarding e caixas, com Postgres como autoridade e sem relay SaaS. T-A (Postfix + Rspamd + política DZ23 + Stalwart), T-B (Stalwart all-in-one) e T-C (Postal + Stalwart) precisam ser confrontadas em ARM64, correlação por destinatário, memória, recuperação, segurança e licença.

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

EVIDENCE: `docker compose -f docker/mail-own/compose.yml up -d --wait` → T-A parcial saudável somente em linux/amd64.
