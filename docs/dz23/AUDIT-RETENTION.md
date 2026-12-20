# DZ23 AuditLog retention policy

Status: approved default; a future owner/legal decision may replace the indefinite
period only with a reviewed archive/purge procedure and continuity evidence.

## Default policy

AuditLog records are retained indefinitely under the owner-approved default until
a later documented retention period and reviewed purge/archive procedure replace
it. This is the safe default
for an append-only security trail: no application route performs deletion, and a
tenant deletion cannot cascade into the audit history.

The database foreign key from `AuditLog.teamId` to `Team.id` uses `ON DELETE
RESTRICT`. Any future purge must be an explicit, separately reviewed migration or
job that preserves verifiable chain continuity and an immutable export before
removing rows. It must not be implemented as a generic tenant cascade.

The database also installs `AuditLog_append_only`, a trigger that rejects direct
`UPDATE` and `DELETE` statements. This protects the chain when a caller bypasses
the application service; a reviewed archive/purge change must explicitly replace
the trigger and provide its own continuity evidence.

## Export boundary

`auditLog.export` is tenant-scoped and admin-only. It verifies the hash chain,
returns sanitized actor/target/action and `before`/`after` metadata, and
serializes database-only values. The bounded export refuses more than 10,000
rows; `auditLog.exportPage` provides a cursor-based export for larger tenants.
Each page validates its sequence and hash boundary against the preceding row so
the consumer can verify the complete chain while streaming pages.

No raw SMTP secret, password, credential hash, message body, or attachment is
written by the current audit writers or returned by the export contract.
