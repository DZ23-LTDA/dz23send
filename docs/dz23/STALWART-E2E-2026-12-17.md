# Stalwart provisioning E2E — 2026-12-17

Status: **PARTIAL**

## Scope

Local, disposable Stalwart `v1.2.4` probe with `SearchCount=10000`, synthetic credentials supplied only in the process environment, and automatic teardown. This is evidence for the Mailbox/FTS acceptance slice; it is not a production or external-provider homologation.

## Evidence

Command shape (credentials redacted):

```text
pwsh -NoProfile -ExecutionPolicy Bypass -File docker/mail-own/probe-stalwart-provision.ps1 -SearchCount 10000
```

Result: **exit code 0**

```text
search_count=10000
bulk_created=10000
bulk_elapsed_ms=54353
fts_elapsed_ms=443.77
fts_p95_ms=802.44
fts_samples=20
fts_unaccent=False
fts_stemming=False
fts_ptbr=True
session_https=True
tls12=True
tls13=True
user_session_https=True
domain_created=True
accounts_created=True
mailbox_read=True
email_created=True
quota_enforced=True
isolation_cross_account=True
runtime_read_only=true
restart_recovered=True
restore_read_only=true
restore_user_session_and_fts=True
imap_tls_login_select=True
managesieve_tls_auth_list=True
```

The probe also reported `cross_account_error=accountNotFound`, which is the expected denial for the cross-account read attempt. The teardown path completed without retaining the disposable resources.

## Interpretation

This proves the local amd64 disposable runtime can provision two accounts, create/search a 10,000-message synthetic corpus, enforce quota, deny cross-account access, survive restart, restore data, and accept IMAP TLS and ManageSieve probes. The measured FTS p95 is local sequential sampling, not a concurrent production-load SLO.

The result remains **PARTIAL** because accent normalization and stemming were both reported false, and the following acceptance evidence is still absent: ARM64 execution, edition/license decision, external Oracle deployment, independent review, browser-owner demo, and production load/RSS evidence.

No secrets, personal data, or external-provider credentials are stored in this artifact.
