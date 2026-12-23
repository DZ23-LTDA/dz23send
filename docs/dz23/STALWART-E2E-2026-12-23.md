# Stalwart E2E — 2026-12-23

## Execução

- **Comando:** `pwsh -NoProfile -ExecutionPolicy Bypass -File docker/mail-own/probe-stalwart-provision.ps1 -SearchCount 1`
- **Credenciais:** aleatórias, somente no ambiente do processo; não foram impressas nem persistidas.
- **Exit code:** `0`
- **Recursos:** fixture descartável; containers e volumes do probe removidos ao final.

## Resultado sanitizado

O probe real confirmou `session_https=True`, `tls12=True`, `tls13=True`,
`user_session_https=True`, `domain_created=True`, `accounts_created=True`,
`mailbox_read=True`, `email_created=True`, `quota_enforced=True`,
`isolation_cross_account=True`, `lmtp_listener_created=True`,
`lmtp_auth_configured=True`, `lmtp_data_configured=True`,
`lmtp_greeting=True`, `lmtp_delivery=True`, `lmtp_mailbox=True`,
`runtime_read_only=True`, `restart_recovered=True`, `restore_read_only=True`,
`restore_user_session_and_fts=True`, `imap_tls_login_select=True` e
`managesieve_tls_auth_list=True`.

Com `SearchCount=1`, o ensaio mediu `fts_p95_ms=403.25`,
`fts_ptbr=True`, `fts_unaccent=False` e `fts_stemming=False`. O resultado
`quota_error=overQuota` e `cross_account_error=accountNotFound` representa as
negações esperadas dos canários de quota e isolamento, não falha do probe.

## Interpretação

Esta é evidência de runtime local descartável, não homologação de produção,
ARM64, Oracle, carga concorrente, backup/restore operacional com RPO/RTO,
licença formal, DNS/MX ou revisão independente. C07/F0-S4 permanecem
`PARTIAL`; a busca pt-BR continua com fallback conservador enquanto acentos e
stemming nativos não estão comprovados no runtime.
