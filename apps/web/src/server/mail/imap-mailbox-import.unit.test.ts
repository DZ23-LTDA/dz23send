import { beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockClient,
  mockParser,
  MockImapFlow,
  mockUploadUrl,
  mockDeleteObject,
  mockLookup,
} = vi.hoisted(() => {
  const client = {
    connect: vi.fn(),
    getMailboxLock: vi.fn(),
    fetch: vi.fn(),
    logout: vi.fn(),
    close: vi.fn(),
  };
  return {
    mockClient: client,
    mockParser: vi.fn(),
    MockImapFlow: vi.fn(function MockImapFlow() {
      return client;
    }),
    mockUploadUrl: vi.fn(),
    mockDeleteObject: vi.fn(),
    mockLookup: vi.fn(),
  };
});

vi.mock("imapflow", () => ({ ImapFlow: MockImapFlow }));
vi.mock("mailparser", () => ({ simpleParser: mockParser }));
vi.mock("node:dns/promises", () => ({ lookup: mockLookup }));
vi.mock("~/server/service/storage-service", () => ({
  getDocumentUploadUrl: mockUploadUrl,
  deleteDocumentObject: mockDeleteObject,
}));

import {
  importAuthorizedImapMailbox,
  rollbackImapMailboxImport,
} from "./imap-mailbox-import";

function database() {
  const message = {
    id: "cimportedmessage000000000001",
    mailboxId: "cmailbox000000000000000001",
  };
  const db = {
    mailbox: {
      findUnique: vi
        .fn()
        .mockResolvedValue({ id: message.mailboxId, enabled: true, teamId: 7 }),
      findUniqueOrThrow: vi.fn().mockResolvedValue({ teamId: 7 }),
    },
    mailboxImportRun: {
      create: vi.fn().mockResolvedValue({ id: "crun0000000000000000000001" }),
      update: vi.fn().mockResolvedValue({}),
      findFirst: vi.fn(),
    },
    mailboxMessage: {
      findUnique: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue(message),
      findMany: vi
        .fn()
        .mockResolvedValue([
          { id: message.id, sizeBytes: 100, attachments: [] },
        ]),
      delete: vi.fn().mockResolvedValue(message),
      deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
    },
    mailboxMessageAttachment: {
      create: vi.fn().mockResolvedValue({}),
    },
  } as any;
  db.$executeRaw = vi.fn().mockResolvedValue(1);
  db.$transaction = vi.fn(async (callback: (tx: typeof db) => unknown) =>
    callback(db),
  );
  return { message, db };
}

describe("authorized IMAP mailbox migration", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLookup.mockResolvedValue([{ address: "93.184.216.34" }]);
    mockClient.connect.mockResolvedValue(undefined);
    mockClient.logout.mockResolvedValue(undefined);
    mockClient.getMailboxLock.mockResolvedValue({ release: vi.fn() });
    mockClient.fetch.mockReturnValue(
      (async function* messages() {
        yield {
          uid: 7,
          source: Buffer.from("Subject: Imported\r\n\r\nHello\r\n"),
          internalDate: new Date("2026-12-17T12:00:00.000Z"),
        };
      })(),
    );
    mockParser.mockResolvedValue({
      from: { value: [{ address: "sender@example.test" }] },
      to: { value: [{ address: "target@example.test" }] },
      cc: undefined,
      bcc: undefined,
      subject: "Imported",
      text: "Hello",
      html: false,
      messageId: "<source-7@example.test>",
      attachments: [],
    });
  });

  it("imports an authorized source and records a rollbackable run without persisting the password", async () => {
    const { db } = database();
    const result = await importAuthorizedImapMailbox(
      db,
      "cmailbox000000000000000001",
      {
        host: "8.8.8.8",
        port: 993,
        secure: true,
        user: "source@example.test",
        password: "secret-not-for-storage",
        folder: "INBOX",
      },
    );

    expect(result).toMatchObject({ importedCount: 1, skippedCount: 0 });
    expect(mockClient.connect).toHaveBeenCalledOnce();
    expect(mockClient.logout).toHaveBeenCalledOnce();
    expect(db.mailboxImportRun.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        mailboxId: "cmailbox000000000000000001",
        sourceFolder: "INBOX",
      }),
      select: { id: true },
    });
    expect(db.mailboxMessage.create).toHaveBeenCalledWith({
      data: expect.not.objectContaining({ password: expect.anything() }),
      select: { id: true },
    });
  });

  it("rejects private IMAP destinations before opening a connection", async () => {
    const { db } = database();

    await expect(
      importAuthorizedImapMailbox(db, "cmailbox000000000000000001", {
        host: "127.0.0.1",
        port: 993,
        secure: true,
        user: "source@example.test",
        password: "secret",
        folder: "INBOX",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mockClient.connect).not.toHaveBeenCalled();
    expect(db.mailboxImportRun.create).not.toHaveBeenCalled();
  });

  it("connects to the validated public address while preserving TLS SNI", async () => {
    const { db } = database();

    await importAuthorizedImapMailbox(db, "cmailbox000000000000000001", {
      host: "imap.example.test",
      port: 993,
      secure: true,
      user: "source@example.test",
      password: "secret",
      folder: "INBOX",
    });

    expect(mockLookup).toHaveBeenCalledWith("imap.example.test", { all: true });
    expect(MockImapFlow).toHaveBeenCalledWith(
      expect.objectContaining({
        host: "93.184.216.34",
        tls: { rejectUnauthorized: true, servername: "imap.example.test" },
      }),
    );
  });

  it("rejects plaintext imports and invalid ports before opening a connection", async () => {
    const { db } = database();

    await expect(
      importAuthorizedImapMailbox(db, "cmailbox000000000000000001", {
        host: "8.8.8.8",
        port: 143,
        secure: false,
        user: "source@example.test",
        password: "secret",
        folder: "INBOX",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    await expect(
      importAuthorizedImapMailbox(db, "cmailbox000000000000000001", {
        host: "8.8.8.8",
        port: 70000,
        secure: true,
        user: "source@example.test",
        password: "secret",
        folder: "INBOX",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    expect(mockClient.connect).not.toHaveBeenCalled();
    expect(db.mailboxImportRun.create).not.toHaveBeenCalled();
  });

  it("deletes only messages owned by the selected import run", async () => {
    const { db, message } = database();
    db.mailboxImportRun.findFirst.mockResolvedValue({
      id: "crun0000000000000000000001",
      status: "COMPLETED",
      messageIds: [message.id],
    });

    const result = await rollbackImapMailboxImport(
      db,
      "cmailbox000000000000000001",
      "crun0000000000000000000001",
    );

    expect(result.deletedCount).toBe(1);
    expect(db.mailboxMessage.deleteMany).toHaveBeenCalledWith({
      where: {
        id: { in: [message.id] },
        mailboxId: "cmailbox000000000000000001",
      },
    });
    expect(db.mailboxImportRun.update).toHaveBeenCalledWith({
      where: { id: "crun0000000000000000000001" },
      data: expect.objectContaining({ status: "ROLLED_BACK" }),
    });
  });
});
