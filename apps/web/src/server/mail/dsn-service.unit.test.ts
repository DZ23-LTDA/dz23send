import { beforeEach, describe, expect, it, vi } from "vitest";

const { sendOwnedSmtpRawEmail } = vi.hoisted(() => ({
  sendOwnedSmtpRawEmail: vi.fn(),
}));

vi.mock("./owned-smtp", () => ({ sendOwnedSmtpRawEmail }));

import { emitAuthenticatedDsn } from "./dsn-service";

function recipient(overrides: Record<string, unknown> = {}) {
  return {
    id: "recipient-1",
    emailId: "email-1",
    teamId: 7,
    address: "failed@example.net",
    attempt: 1,
    status: "BOUNCED",
    errorCode: "POSTFIX_BOUNCED",
    ...overrides,
  };
}

function email(overrides: Record<string, unknown> = {}) {
  return {
    id: "email-1",
    teamId: 7,
    apiId: 11,
    from: "Sender <sender@example.test>",
    subject: "Invoice 42",
    headers: null,
    ...overrides,
  };
}

describe("authenticated DSN emission", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sendOwnedSmtpRawEmail.mockResolvedValue("<dsn-recipient-1@dz23.local>");
  });

  it("suppresses unauthenticated originals and records the tenant-scoped decision", async () => {
    const upsert = vi.fn().mockResolvedValue({ decision: "SUPPRESSED" });
    const db = {
      deliveryRecipient: { findUnique: vi.fn().mockResolvedValue(recipient()) },
      email: { findUnique: vi.fn().mockResolvedValue(email({ apiId: null })) },
      dsnEmission: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert,
      },
    } as any;

    await expect(
      emitAuthenticatedDsn(db, {
        emailId: "email-1",
        address: "failed@example.net",
        attempt: 1,
      }),
    ).resolves.toMatchObject({ decision: "SUPPRESSED" });
    expect(sendOwnedSmtpRawEmail).not.toHaveBeenCalled();
    expect(upsert).toHaveBeenCalledWith({
      where: { deliveryRecipientId: "recipient-1" },
      create: expect.objectContaining({
        teamId: 7,
        decision: "SUPPRESSED",
        reason: "ORIGINAL_SENDER_NOT_API_AUTHENTICATED",
      }),
      update: {},
    });
  });

  it("emits one null-envelope multipart/report and is idempotent on replay", async () => {
    const findEmission = vi.fn().mockResolvedValue(null);
    const create = vi.fn().mockResolvedValue({ id: "dsn-1" });
    const update = vi.fn().mockResolvedValue({
      decision: "EMITTED",
      transportMessageId: "<dsn-recipient-1@dz23.local>",
    });
    const db = {
      deliveryRecipient: { findUnique: vi.fn().mockResolvedValue(recipient()) },
      email: { findUnique: vi.fn().mockResolvedValue(email()) },
      dsnEmission: { findUnique: findEmission, create, update },
    } as any;

    await expect(
      emitAuthenticatedDsn(db, {
        emailId: "email-1",
        address: "failed@example.net",
        attempt: 1,
      }),
    ).resolves.toMatchObject({ decision: "EMITTED" });
    expect(sendOwnedSmtpRawEmail).toHaveBeenCalledOnce();
    expect(sendOwnedSmtpRawEmail).toHaveBeenCalledWith(
      expect.objectContaining({
        envelopeFrom: "",
        to: ["sender@example.test"],
        transportMessageId: "<dsn-recipient-1@dz23.local>",
        raw: expect.stringContaining("Content-Type: multipart/report"),
      }),
    );
    expect(sendOwnedSmtpRawEmail.mock.calls[0]?.[0].raw).toContain(
      "Final-Recipient: rfc822; failed@example.net",
    );

    findEmission.mockResolvedValue({
      decision: "EMITTED",
      updatedAt: new Date(),
    });
    await emitAuthenticatedDsn(db, {
      emailId: "email-1",
      address: "failed@example.net",
      attempt: 1,
    });
    expect(sendOwnedSmtpRawEmail).toHaveBeenCalledOnce();
  });

  it("suppresses list and auto-generated traffic even when the original used an API key", async () => {
    const upsert = vi.fn().mockResolvedValue({ decision: "SUPPRESSED" });
    const db = {
      deliveryRecipient: { findUnique: vi.fn().mockResolvedValue(recipient()) },
      email: {
        findUnique: vi.fn().mockResolvedValue(
          email({
            headers: JSON.stringify({ "Auto-Submitted": "auto-generated" }),
          }),
        ),
      },
      dsnEmission: {
        findUnique: vi.fn().mockResolvedValue(null),
        upsert,
      },
    } as any;

    await emitAuthenticatedDsn(db, {
      emailId: "email-1",
      address: "failed@example.net",
      attempt: 1,
    });
    expect(sendOwnedSmtpRawEmail).not.toHaveBeenCalled();
    expect(upsert.mock.calls[0]?.[0].create.reason).toBe(
      "AUTO_SUBMITTED_ORIGINAL",
    );
  });

  it("reclaims a stale pending claim without creating a second emission row", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const update = vi.fn().mockResolvedValue({ decision: "EMITTED" });
    const create = vi.fn();
    const db = {
      deliveryRecipient: { findUnique: vi.fn().mockResolvedValue(recipient()) },
      email: { findUnique: vi.fn().mockResolvedValue(email()) },
      dsnEmission: {
        findUnique: vi.fn().mockResolvedValue({
          id: "dsn-1",
          decision: "PENDING",
          updatedAt: new Date(Date.now() - 10 * 60 * 1000),
        }),
        updateMany,
        update,
        create,
      },
    } as any;

    await emitAuthenticatedDsn(db, {
      emailId: "email-1",
      address: "failed@example.net",
      attempt: 1,
    });
    expect(updateMany).toHaveBeenCalledOnce();
    expect(create).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: "dsn-1" } }),
    );
  });
});
