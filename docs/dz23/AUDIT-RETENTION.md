# DZ23 AuditLog retention policy

Status: implemented locally; owner/legal retention period still requires an explicit decision.

## Default policy

AuditLog records are retained indefinitely until the owner approves a documented
retention period and a reviewed purge/archive procedure. This is the safe default
for an append-only security trail: no application route performs deletion, and a
tenant deletion cannot cascade into the audit history.

The database foreign key from `AuditLog.teamId` to `Team.id` uses `ON DELETE
RESTRICT`. Any future purge must be an explicit, separately reviewed migration or
job that preserves verifiable chain continuity and an immutable export before
removing rows. It must not be implemented as a generic tenant cascade.

## Export boundary

`auditLog.export` is tenant-scoped and admin-only. It verifies the hash chain,
returns sanitized actor/target/action and `before`/`after` metadata, serializes
database-only values, and refuses exports over 10,000 rows. The size refusal is
intentional while a cursor/paged export is designed; therefore SEC-008 remains
`PARTIAL` until larger tenants can export the complete chain with equivalent
continuity evidence.

No raw SMTP secret, password, credential hash, message body, or attachment is
written by the current audit writers or returned by the export contract.
