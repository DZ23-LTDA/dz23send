import { describe, expect, it } from "vitest";
import {
  auditLogCanonicalPayload,
  computeAuditLogHash,
  verifyAuditLogChain,
} from "./audit-log";

describe("audit log hash-chain primitives", () => {
  it("canonicalizes sequence and timestamps deterministically", () => {
    const payload = auditLogCanonicalPayload({
      teamId: 7,
      actorUserId: 11,
      sequence: 3n,
      action: "MAILBOX_DISABLED",
      resourceType: "Mailbox",
      resourceId: "mailbox-1",
      details: { reason: "owner_request" },
      previousHash: "abc",
      createdAt: new Date("2026-12-14T12:00:00.000Z"),
    });

    expect(payload).toBe(
      '{"action":"MAILBOX_DISABLED","actorUserId":11,"createdAt":"2026-12-14T12:00:00.000Z","details":{"reason":"owner_request"},"previousHash":"abc","resourceId":"mailbox-1","resourceType":"Mailbox","sequence":"3","teamId":7}',
    );
    expect(computeAuditLogHash(payload)).toMatch(/^[a-f0-9]{64}$/);
  });

  it("changes the digest when the predecessor changes", () => {
    const base = auditLogCanonicalPayload({
      teamId: 7,
      actorUserId: null,
      sequence: 1n,
      action: "MAILBOX_DISABLED",
      resourceType: "Mailbox",
      resourceId: "mailbox-1",
      details: null,
      previousHash: null,
      createdAt: new Date("2026-12-14T12:00:00.000Z"),
    });
    const linked = auditLogCanonicalPayload({
      teamId: 7,
      actorUserId: null,
      sequence: 1n,
      action: "MAILBOX_DISABLED",
      resourceType: "Mailbox",
      resourceId: "mailbox-1",
      details: null,
      previousHash: "different-predecessor",
      createdAt: new Date("2026-12-14T12:00:00.000Z"),
    });

    expect(computeAuditLogHash(base)).not.toBe(computeAuditLogHash(linked));
  });

  it("commits non-secret before/after snapshots while preserving legacy payloads", () => {
    const legacy = auditLogCanonicalPayload({
      teamId: 7,
      actorUserId: null,
      sequence: 1n,
      action: "MAILBOX_DISABLED",
      resourceType: "Mailbox",
      resourceId: "mailbox-1",
      details: null,
      previousHash: null,
      createdAt: new Date("2026-12-14T12:00:00.000Z"),
    });
    const snapshot = auditLogCanonicalPayload({
      teamId: 7,
      actorUserId: null,
      sequence: 1n,
      action: "MAILBOX_DISABLED",
      resourceType: "Mailbox",
      resourceId: "mailbox-1",
      details: null,
      before: { enabled: true, hasStoreCredential: true },
      after: { enabled: false, hasStoreCredential: false },
      previousHash: null,
      createdAt: new Date("2026-12-14T12:00:00.000Z"),
    });

    expect(legacy).not.toContain('"before"');
    expect(snapshot).toContain('"before":{"enabled":true,"hasStoreCredential":true}');
    expect(snapshot).toContain('"after":{"enabled":false,"hasStoreCredential":false}');
    expect(computeAuditLogHash(legacy)).not.toBe(computeAuditLogHash(snapshot));
  });

  it("verifies a complete chain and reports tampering", () => {
    const first = {
      teamId: 7,
      actorUserId: null,
      sequence: 1n,
      action: "SMTP_CREDENTIAL_CREATED",
      resourceType: "SmtpCredential",
      resourceId: "credential-1",
      details: { name: "production", username: "dz23_7_user" },
      previousHash: null,
      createdAt: new Date("2026-12-14T12:00:00.000Z"),
    };
    const second = {
      ...first,
      sequence: 2n,
      action: "SMTP_CREDENTIAL_REVOKED",
      previousHash: computeAuditLogHash(auditLogCanonicalPayload(first)),
      createdAt: new Date("2026-12-14T12:01:00.000Z"),
    };
    const rows = [
      { ...first, hash: computeAuditLogHash(auditLogCanonicalPayload(first)) },
      { ...second, hash: computeAuditLogHash(auditLogCanonicalPayload(second)) },
    ];

    expect(verifyAuditLogChain(rows)).toEqual({ valid: true });
    expect(verifyAuditLogChain([
      rows[0]!,
      { ...rows[1]!, action: "SMTP_CREDENTIAL_CREATED" },
    ])).toEqual({ valid: false, index: 1, reason: "HASH_MISMATCH" });
    expect(verifyAuditLogChain([
      { ...rows[0]!, sequence: 2n },
    ])).toEqual({ valid: false, index: 0, reason: "SEQUENCE_GAP" });
  });
});
