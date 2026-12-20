import { describe, expect, it, vi } from "vitest";
import {
  auditLogCanonicalPayload,
  appendAuditLog,
  buildAuditLogExport,
  computeAuditLogHash,
  exportAuditLog,
  exportAuditLogPage,
  sanitizeAuditJson,
  verifyAuditLogChain,
} from "./audit-log";

describe("audit log hash-chain primitives", () => {
  it("removes message content, credentials, and internal paths recursively", () => {
    expect(
      sanitizeAuditJson({
        mailboxId: "mailbox-1",
        text: "private body",
        nested: {
          access_token: "secret-token",
          apiSecret: "secret-value",
          internalPath: "/srv/private",
          keep: "state",
        },
        attachments: [{ filename: "brief.pdf", raw: "bytes" }],
      }),
    ).toEqual({
      mailboxId: "mailbox-1",
      nested: { keep: "state" },
      attachments: [{ filename: "brief.pdf" }],
    });
  });

  it("sanitizes data before hashing and persisting an audit row", async () => {
    const create = vi.fn().mockResolvedValue({ id: "audit-1" });
    const store = {
      $executeRaw: vi.fn().mockResolvedValue(0),
      auditLog: {
        findFirst: vi.fn().mockResolvedValue(null),
        create,
      },
    };

    await appendAuditLog(store as never, {
      teamId: 7,
      action: "MAILBOX_DRAFT_CREATED",
      resourceType: "MailboxMessage",
      resourceId: "message-1",
      details: { text: "do not persist", mailboxId: "mailbox-1" },
      after: { id: "message-1", token: "do not persist", folder: "DRAFTS" },
      createdAt: new Date("2026-12-14T12:00:00.000Z"),
    });

    const persisted = create.mock.calls[0]?.[0]?.data;
    expect(persisted.details).toEqual({ mailboxId: "mailbox-1" });
    expect(persisted.after).toEqual({ id: "message-1", folder: "DRAFTS" });
    expect(persisted.hash).toMatch(/^[a-f0-9]{64}$/);
    expect(store.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it("redacts secret-like audit fields before they can enter a snapshot", () => {
    const sanitized = sanitizeAuditJson({
      signingSecret: "synthetic-signing-secret",
      SMTP_PASSWORD: "synthetic-smtp-password",
      private_key: "synthetic-private-key",
      nested: { api_token: "synthetic-api-token", safe: "state" },
    });

    expect(sanitized).toEqual({ nested: { safe: "state" } });
    expect(JSON.stringify(sanitized)).not.toMatch(
      /synthetic-(signing|smtp|private|api)/,
    );
  });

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
    expect(snapshot).toContain(
      '"before":{"enabled":true,"hasStoreCredential":true}',
    );
    expect(snapshot).toContain(
      '"after":{"enabled":false,"hasStoreCredential":false}',
    );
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
      {
        ...second,
        hash: computeAuditLogHash(auditLogCanonicalPayload(second)),
      },
    ];

    expect(verifyAuditLogChain(rows)).toEqual({ valid: true });
    expect(
      verifyAuditLogChain([
        rows[0]!,
        { ...rows[1]!, action: "SMTP_CREDENTIAL_CREATED" },
      ]),
    ).toEqual({ valid: false, index: 1, reason: "HASH_MISMATCH" });
    expect(verifyAuditLogChain([{ ...rows[0]!, sequence: 2n }])).toEqual({
      valid: false,
      index: 0,
      reason: "SEQUENCE_GAP",
    });
    expect(verifyAuditLogChain([rows[0]!, { ...rows[1]!, teamId: 8 }])).toEqual(
      { valid: false, index: 1, reason: "TEAM_MISMATCH" },
    );
    expect(
      verifyAuditLogChain([
        rows[0]!,
        { ...rows[1]!, previousHash: "wrong-predecessor" },
      ]),
    ).toEqual({
      valid: false,
      index: 1,
      reason: "PREVIOUS_HASH_MISMATCH",
    });
  });

  it("builds a tenant-scoped export with serialized audit values", () => {
    const first = {
      id: "audit-1",
      teamId: 7,
      actorUserId: 11,
      sequence: 1n,
      action: "SMTP_CREDENTIAL_CREATED",
      resourceType: "SmtpCredential",
      resourceId: "credential-1",
      details: { name: "production", username: "dz23_7_user" },
      before: null,
      after: { revokedAt: null },
      previousHash: null,
      createdAt: new Date("2026-12-14T12:00:00.000Z"),
    };
    const hash = computeAuditLogHash(auditLogCanonicalPayload(first));
    const result = buildAuditLogExport([{ ...first, hash }]);

    expect(result).toMatchObject({
      format: "dz23-audit-v1",
      teamId: 7,
      integrity: { valid: true },
    });
    expect(result.entries[0]).toMatchObject({
      id: "audit-1",
      sequence: "1",
      createdAt: "2026-12-14T12:00:00.000Z",
      after: { revokedAt: null },
    });
  });

  it("rejects export when the tenant chain is tampered", () => {
    const row = {
      id: "audit-1",
      teamId: 7,
      actorUserId: null,
      sequence: 1n,
      action: "MAILBOX_DISABLED",
      resourceType: "Mailbox",
      resourceId: "mailbox-1",
      details: null,
      before: null,
      after: { enabled: false },
      previousHash: null,
      createdAt: new Date("2026-12-14T12:00:00.000Z"),
      hash: "tampered",
    };

    expect(() => buildAuditLogExport([row])).toThrow(
      "AUDIT_LOG_INTEGRITY_FAILURE:HASH_MISMATCH",
    );
  });

  it("loads only the authenticated tenant and refuses oversized exports", async () => {
    const findMany = vi.fn().mockResolvedValue([]);
    const store = {
      auditLog: {
        count: vi.fn().mockResolvedValue(0),
        findMany,
      },
    };

    await expect(exportAuditLog(42, store)).resolves.toMatchObject({
      format: "dz23-audit-v1",
      teamId: null,
      entries: [],
    });
    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { teamId: 42 } }),
    );

    store.auditLog.count.mockResolvedValue(10_001);
    await expect(exportAuditLog(42, store)).rejects.toThrow(
      "AUDIT_LOG_EXPORT_TOO_LARGE",
    );
    expect(findMany).toHaveBeenCalledTimes(1);
  });

  it("exports large chains page by page with a verifiable boundary", async () => {
    const first = {
      id: "audit-page-1",
      teamId: 7,
      actorUserId: null,
      sequence: 1n,
      action: "MAILBOX_DISABLED",
      resourceType: "Mailbox",
      resourceId: "mailbox-1",
      details: null,
      before: null,
      after: { enabled: false },
      previousHash: null,
      createdAt: new Date("2026-12-14T12:00:00.000Z"),
    };
    const firstHash = computeAuditLogHash(auditLogCanonicalPayload(first));
    const second = {
      ...first,
      id: "audit-page-2",
      sequence: 2n,
      action: "SMTP_CREDENTIAL_REVOKED",
      resourceType: "SmtpCredential",
      resourceId: "credential-1",
      after: { revoked: true },
      previousHash: firstHash,
      createdAt: new Date("2026-12-14T12:01:00.000Z"),
    };
    const rows = [
      { ...first, hash: firstHash },
      {
        ...second,
        hash: computeAuditLogHash(auditLogCanonicalPayload(second)),
      },
    ];
    const findMany = vi.fn(
      async (args: { where: { sequence?: { gte: bigint } }; take?: number }) =>
        rows
          .filter((row) => row.sequence >= (args.where.sequence?.gte ?? 1n))
          .slice(0, args.take ?? 1),
    );
    const findFirst = vi.fn(
      async (args: { where: { sequence: bigint } }) =>
        rows.find((row) => row.sequence === args.where.sequence) ?? null,
    );
    const store = {
      auditLog: {
        count: vi.fn().mockResolvedValue(rows.length),
        findMany,
        findFirst,
      },
    };

    const page1 = await exportAuditLogPage(7, { limit: 1 }, store);
    const page2 = await exportAuditLogPage(
      7,
      { cursor: page1.nextCursor, limit: 1 },
      store,
    );

    expect(page1).toMatchObject({
      startSequence: "1",
      endSequence: "1",
      nextCursor: "2",
      previousHash: null,
      integrity: { valid: true },
    });
    expect(page2).toMatchObject({
      startSequence: "2",
      endSequence: "2",
      nextCursor: null,
      previousHash: firstHash,
      entries: [{ sequence: "2", id: "audit-page-2" }],
    });
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { teamId: 7, sequence: 1n },
      }),
    );
    expect(findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { teamId: 7, sequence: { gte: 2n } },
        take: 2,
      }),
    );
  });
});
