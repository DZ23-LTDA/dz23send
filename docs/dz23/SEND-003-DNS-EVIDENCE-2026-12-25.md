# SEND-003 — DNS fixture transcript

This is a sanitized local transcript for the authoritative CoreDNS fixture.
It contains no public domain, secret, PII, or external delivery result. The
artifact is hashed by `docs/dz23/EVIDENCE-MANIFEST.json`.

## Environment

- Checkout: `main` at the pre-documentation checkpoint SHA `74b0e96f6a17f56f69cc571bdea95241cc7100d2`
- Fixture image: `coredns/coredns:1.12.0`
- Fixture image digest: `sha256:40384aa1f5ea6bfdc77997d243aec73da05f27aed0c5e9d65bfa98933c519d97`
- Zone: synthetic `example.test`
- Resolver: Node `node:dns/promises.Resolver` → `127.0.0.1:10553`

## Command result

```text
container_id=52e59f9dafc5f7638ef4b1194eba206ac4529d15a5157a569cc25520d14972ca
container_exit=0
test_exit=0
test_scope=owned-dns-verification.dns-fixture.unit.test.ts
fixture_digest=sha256:40384aa1f5ea6bfdc77997d243aec73da05f27aed0c5e9d65bfa98933c519d97
teardown_exit=0

Test Files  1 passed (1)
Tests       1 passed (1)
```

The test verified the synthetic TXT/MX records through the real resolver. It
does not prove public DNS, Oracle networking, TCP/25, PTR/rDNS, reputation,
or inbox placement. The previously recorded controlled MX-priority drift
test remains a separate evidence item; no DNS zone was changed by this run.
