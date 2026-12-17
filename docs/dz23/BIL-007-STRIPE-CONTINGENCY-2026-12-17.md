# BIL-007 — Stripe contingency evidence — 2026-12-17

Status: **PARTIAL**

## Executed evidence

- Disposable Docker fixture with Postgres and Valkey on ports `55430` and
  `56381`; the fixture was removed after the run.
- `pnpm --filter web exec prisma migrate deploy` applied **84 migrations** and
  exited `0`.
- The two billing integration files passed **2 test files / 3 tests**, exit `0`.
- The tests verified manual-payment idempotency and reference conflict,
  exactly-once ledger/outbox/audit effects, independent Send/Forward/Mailbox
  entitlements, grace access, suspension, reactivation and compensating refund.
- Supporting unit corpus: **3 files / 14 tests**, exit `0`.

## Limitation

This is not a PASS for BIL-007. The run does not yet prove the complete
email-send, forwarding and mailbox flows while Stripe egress is actively
blocked, nor does it provide packet-capture evidence or Oracle/production
homologation. Stripe independence is therefore recorded as PARTIAL only.

## Cleanup

The disposable Compose project `dz23billingtest` was torn down with its
containers, volumes and network after the run. No payment secret or external
provider credential was used.
