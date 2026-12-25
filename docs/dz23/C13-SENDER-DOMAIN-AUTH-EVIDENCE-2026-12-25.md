# C13 — sender-domain authentication boundary

## Scope

This slice covers only the DZ23-owned SMTP sender-domain boundary. It does
not change login, session, authentication, authorization outside sender-domain
validation, or billing.

## Finding and correction

Before this change, `validateDomainFromEmail` accepted a sender whenever the
domain aggregate was `DomainStatus.SUCCESS`. For an owned SMTP domain that
aggregate was not enough to prove that the current SPF, DKIM and DMARC records
were all present. The parsed address was used for lookup, but the policy was
not expressed as an explicit all-controls gate.

The correction is in:

- `apps/web/src/server/service/domain-service.ts`
- `apps/web/src/server/service/domain-service.unit.test.ts`

The service now:

1. parses the exact single mailbox that Nodemailer will place on the wire;
2. normalizes and looks up that address domain within the current tenant;
3. rejects an origin whose parsed domain does not exactly match the verified
   domain;
4. for DZ23-owned SMTP domains, requires `spfDetails=SUCCESS`,
   `dkimStatus=SUCCESS` and `dmarcAdded=true` at the same decision point;
5. fails closed with a safe API error naming only the missing DNS controls.

This is application-side sender-origin enforcement. It does not claim that
public DNS, remote-provider inbox placement, PTR, or port-25 reputation has
been verified.

## Attack tests

`pnpm --filter web exec vitest run -c vitest.unit.config.ts
src/server/service/domain-service.unit.test.ts`

Result: **PASS — 1 file, 26 tests passed, exit code 0**.

The test cases prove:

- a fully evidenced owned SMTP domain is accepted;
- SPF pending blocks the send;
- DKIM pending blocks the send;
- DMARC absent blocks the send;
- `Trusted <attacker@other.example.test>` is rejected before an unrelated
  domain can authorize the origin.

Existing DNS tests also remain required for the record contract and drift
behavior:

- `owned-dns-records.unit.test.ts` checks the generated SPF, DKIM, DMARC and
  return-path records plus control-character rejection;
- `owned-dns-verification.dns-fixture.unit.test.ts` verifies the full record
  set through Node's resolver against the CoreDNS fixture when
  `DZ23_DNS_FIXTURE=1`.

## Status

`C13` remains **PARTIAL**. This change closes the application sender-origin
gate, but it does not prove public DNS, external delivery, provider seed tests,
DMARC rollout progression, PTR/port-25 reputation, or remote inbox placement.
