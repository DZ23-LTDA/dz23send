import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockDb,
  mockClient,
  mockDecrypt,
  mockMethodResult,
  mockReportIngestion,
} = vi.hoisted(() => ({
  mockDb: {
    mailbox: { findFirst: vi.fn() },
    inboundMailboxDelivery: {
      upsert: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
      findUnique: vi.fn(),
    },
  },
  mockClient: {
    session: vi.fn(),
    call: vi.fn(),
    findEmailByMessageId: vi.fn(),
    uploadBlob: vi.fn(),
    importEmail: vi.fn(),
  },
  mockDecrypt: vi.fn(),
  mockMethodResult: vi.fn(),
  mockReportIngestion: vi.fn(),
}));

vi.mock("~/server/mail/mailbox-store-crypto", () => ({
  decryptMailboxCredential: mockDecrypt,
}));
vi.mock("~/server/mail/stalwart-jmap", () => ({
  StalwartJmapClient: class {
    constructor() {
      return mockClient;
    }
  },
  jmapMethodResult: mockMethodResult,
}));
vi.mock("./mail-auth-report-ingestion", () => ({
  ingestAuthenticationReportFromMailbox: mockReportIngestion,
}));

import {
  MAX_INBOUND_MAILBOX_BYTES,
  deliverInboundMailbox,
} from "./stalwart-inbound-delivery";

const input = {
  teamId: 7,
  mailboxId: "mailbox-7",
  messageId: "internal-inbound-id-7",
  raw: "Message-Id: <message-1@example.test>\r\nSubject: hello\r\n\r\nbody",
};

describe("inbound mailbox delivery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockReportIngestion.mockResolvedValue({
      status: "IGNORED",
      reason: "NOT_REPORT_ROLE",
    });
  });

  it("uploads and imports into the mailbox inbox, then deduplicates", async () => {
    mockDb.mailbox.findFirst.mockResolvedValue({
      id: "mailbox-7",
      address: "box@example.test",
      storeAccountId: "account-7",
      storeCredentialCiphertext: "ciphertext",
    });
    mockDecrypt.mockReturnValue("box@example.test:password");
    mockClient.session.mockResolvedValue({
      primaryAccounts: { "urn:ietf:params:jmap:mail": "account-7" },
    });
    mockMethodResult.mockReturnValue({
      list: [{ id: "inbox-7", role: "inbox" }],
    });
    mockClient.findEmailByMessageId
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce("store-email-1");
    mockClient.uploadBlob.mockResolvedValue("blob-1");
    mockClient.importEmail.mockResolvedValue({
      created: { importedEmail: { id: "store-email-1" } },
    });
    mockDb.inboundMailboxDelivery.upsert
      .mockResolvedValueOnce({ status: "PENDING", storeEmailId: null })
      .mockResolvedValueOnce({
        status: "COMPLETED",
        storeEmailId: "store-email-1",
      });
    mockDb.inboundMailboxDelivery.update.mockResolvedValue({});
    mockDb.inboundMailboxDelivery.updateMany.mockResolvedValue({ count: 1 });

    await expect(
      deliverInboundMailbox(mockDb as never, input, "http://stalwart.test"),
    ).resolves.toMatchObject({
      status: "DELIVERED",
      storeEmailId: "store-email-1",
    });
    expect(mockClient.uploadBlob).toHaveBeenCalledWith(
      "account-7",
      Buffer.from(input.raw, "utf8"),
      "message/rfc822",
    );
    expect(mockClient.importEmail).toHaveBeenCalledWith("account-7", "blob-1", {
      "inbox-7": true,
    });
    expect(mockClient.findEmailByMessageId).toHaveBeenNthCalledWith(
      1,
      "account-7",
      "inbox-7",
      "<message-1@example.test>",
    );
    expect(mockReportIngestion).toHaveBeenCalledTimes(1);

    await expect(
      deliverInboundMailbox(mockDb as never, input, "http://stalwart.test"),
    ).resolves.toEqual({
      status: "ALREADY_DELIVERED",
      storeEmailId: "store-email-1",
    });
    expect(mockClient.uploadBlob).toHaveBeenCalledTimes(1);
    expect(mockDb.inboundMailboxDelivery.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { status: "COMPLETED", storeEmailId: "store-email-1" },
      }),
    );
  });

  it("retries report ingestion when the JMAP message already exists", async () => {
    const reportInput = {
      ...input,
      mailboxId: "report-mailbox-7",
    };
    mockDb.mailbox.findFirst.mockResolvedValue({
      id: reportInput.mailboxId,
      address: "postmaster@example.test",
      storeAccountId: "account-7",
      storeCredentialCiphertext: "ciphertext",
    });
    mockDecrypt.mockReturnValue("postmaster@example.test:password");
    mockClient.session.mockResolvedValue({
      primaryAccounts: { "urn:ietf:params:jmap:mail": "account-7" },
    });
    mockMethodResult.mockReturnValue({
      list: [{ id: "inbox-7", role: "inbox" }],
    });
    mockClient.findEmailByMessageId.mockResolvedValue("store-email-existing");
    mockReportIngestion.mockResolvedValue({
      status: "INGESTED",
      type: "DMARC",
      reportId: "report-7",
    });
    mockDb.inboundMailboxDelivery.upsert.mockResolvedValue({
      status: "PENDING",
      storeEmailId: null,
    });
    mockDb.inboundMailboxDelivery.update.mockResolvedValue({});
    mockDb.inboundMailboxDelivery.updateMany.mockResolvedValue({ count: 1 });

    await expect(
      deliverInboundMailbox(
        mockDb as never,
        reportInput,
        "http://stalwart.test",
      ),
    ).resolves.toEqual({
      status: "ALREADY_DELIVERED",
      storeEmailId: "store-email-existing",
    });
    expect(mockReportIngestion).toHaveBeenCalledWith(
      {
        teamId: 7,
        mailboxAddress: "postmaster@example.test",
        raw: reportInput.raw,
      },
      mockDb,
    );
    expect(mockClient.uploadBlob).not.toHaveBeenCalled();
  });

  it("rejects an invalid report without importing it or retrying forever", async () => {
    const reportInput = {
      ...input,
      mailboxId: "report-mailbox-rejected",
    };
    mockDb.mailbox.findFirst.mockResolvedValue({
      id: reportInput.mailboxId,
      address: "postmaster@example.test",
      storeAccountId: "account-7",
      storeCredentialCiphertext: "ciphertext",
    });
    mockDecrypt.mockReturnValue("postmaster@example.test:password");
    mockClient.session.mockResolvedValue({
      primaryAccounts: { "urn:ietf:params:jmap:mail": "account-7" },
    });
    mockMethodResult.mockReturnValue({
      list: [{ id: "inbox-7", role: "inbox" }],
    });
    mockReportIngestion.mockResolvedValue({
      status: "REJECTED",
      reason: "REPORT_MIME_INVALID",
    });
    mockDb.inboundMailboxDelivery.upsert
      .mockResolvedValueOnce({ status: "PENDING", storeEmailId: null })
      .mockResolvedValueOnce({ status: "REJECTED", storeEmailId: null });
    mockDb.inboundMailboxDelivery.update.mockResolvedValue({});
    mockDb.inboundMailboxDelivery.updateMany.mockResolvedValue({ count: 1 });

    await expect(
      deliverInboundMailbox(
        mockDb as never,
        reportInput,
        "http://stalwart.test",
      ),
    ).resolves.toEqual({
      status: "REJECTED",
      reason: "REPORT_MIME_INVALID",
    });
    expect(mockClient.uploadBlob).not.toHaveBeenCalled();
    expect(mockClient.importEmail).not.toHaveBeenCalled();
    expect(mockDb.inboundMailboxDelivery.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { status: "REJECTED" } }),
    );

    await expect(
      deliverInboundMailbox(
        mockDb as never,
        reportInput,
        "http://stalwart.test",
      ),
    ).resolves.toEqual({ status: "ALREADY_REJECTED" });
    expect(mockReportIngestion).toHaveBeenCalledTimes(1);
  });

  it("fails closed for an unprovisioned or oversized mailbox message", async () => {
    mockDb.mailbox.findFirst.mockResolvedValueOnce(null);
    await expect(deliverInboundMailbox(mockDb as never, input)).rejects.toThrow(
      "MAILBOX_STORE_NOT_CONFIGURED",
    );
    await expect(
      deliverInboundMailbox(mockDb as never, {
        ...input,
        raw: "x".repeat(MAX_INBOUND_MAILBOX_BYTES + 1),
      }),
    ).rejects.toThrow("MAILBOX_MESSAGE_TOO_LARGE");
  });
});
