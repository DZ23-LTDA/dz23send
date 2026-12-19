import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  redis: { incr: vi.fn(), expire: vi.fn(), ttl: vi.fn(), set: vi.fn() },
  listPublicMailboxes: vi.fn(),
  listPublicMailboxLabels: vi.fn(),
  listPublicMailboxSieveScripts: vi.fn(),
  savePublicMailboxSieveFilter: vi.fn(),
  createPublicMailboxAttachmentUpload: vi.fn(),
  addPublicMailboxAttachment: vi.fn(),
  createMailboxForTeam: vi.fn(),
  createPublicMailboxLabel: vi.fn(),
  createPublicMailboxDraft: vi.fn(),
  updatePublicMailboxDraft: vi.fn(),
  deletePublicMailboxDraft: vi.fn(),
  sendPublicMailboxDraft: vi.fn(),
  replyPublicMailboxMessage: vi.fn(),
  replyAllPublicMailboxMessage: vi.fn(),
  forwardPublicMailboxMessage: vi.fn(),
  listPublicMailboxMessages: vi.fn(),
  getPublicMailboxMessage: vi.fn(),
  withResourceIdempotency: vi.fn(),
}));

vi.mock("~/server/public-api/auth", () => ({ getTeamFromToken: mocks.auth }));
vi.mock("~/server/redis", () => ({
  getRedis: () => mocks.redis,
  redisKey: (key: string) => key,
}));
vi.mock("~/server/service/idempotency-service", () => ({
  IdempotencyService: {
    withResourceIdempotency: mocks.withResourceIdempotency,
  },
}));
vi.mock("~/server/service/mailbox-public-service", () => ({
  listPublicMailboxes: mocks.listPublicMailboxes,
  listPublicMailboxLabels: mocks.listPublicMailboxLabels,
  listPublicMailboxSieveScripts: mocks.listPublicMailboxSieveScripts,
  savePublicMailboxSieveFilter: mocks.savePublicMailboxSieveFilter,
  createPublicMailboxAttachmentUpload:
    mocks.createPublicMailboxAttachmentUpload,
  addPublicMailboxAttachment: mocks.addPublicMailboxAttachment,
  createPublicMailboxLabel: mocks.createPublicMailboxLabel,
  createPublicMailboxDraft: mocks.createPublicMailboxDraft,
  updatePublicMailboxDraft: mocks.updatePublicMailboxDraft,
  deletePublicMailboxDraft: mocks.deletePublicMailboxDraft,
  sendPublicMailboxDraft: mocks.sendPublicMailboxDraft,
  replyPublicMailboxMessage: mocks.replyPublicMailboxMessage,
  replyAllPublicMailboxMessage: mocks.replyAllPublicMailboxMessage,
  forwardPublicMailboxMessage: mocks.forwardPublicMailboxMessage,
  listPublicMailboxMessages: mocks.listPublicMailboxMessages,
  getPublicMailboxMessage: mocks.getPublicMailboxMessage,
}));
vi.mock("~/server/service/mailbox-provisioning-service", () => ({
  createMailboxForTeam: mocks.createMailboxForTeam,
}));
vi.mock("~/utils/common", () => ({ isSelfHosted: () => false }));

import { getApp } from "~/server/public-api/hono";
import registerMailboxRoutes from "~/server/public-api/api/mailbox";

const mailboxId = "cjld2cyuq0000t3rmniod1fr";
const createdAt = new Date("2026-12-18T10:00:00.000Z");

describe("public Mailbox API", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.auth.mockResolvedValue({
      id: 42,
      apiRateLimit: 100,
      apiKeyId: 7,
      apiKey: { domainId: null, permission: "FULL" },
    });
    mocks.redis.incr.mockResolvedValue(1);
    mocks.redis.expire.mockResolvedValue(1);
    mocks.redis.ttl.mockResolvedValue(99);
    mocks.withResourceIdempotency.mockImplementation(
      async ({ operation }: { operation: () => Promise<unknown> }) =>
        operation(),
    );
  });

  it("lists only the authenticated tenant mailbox data", async () => {
    mocks.listPublicMailboxes.mockResolvedValue([
      {
        id: mailboxId,
        address: "inbox@example.test",
        displayName: "Inbox",
        quotaBytes: "2147483648",
        storeProvisionedAt: createdAt,
      },
    ]);
    const app = getApp();
    registerMailboxRoutes(app);

    const response = await app.request("http://localhost/api/v1/mailboxes", {
      headers: { Authorization: "Bearer full-key" },
    });

    expect(response.status).toBe(200);
    expect(mocks.listPublicMailboxes).toHaveBeenCalledWith(42);
    await expect(response.json()).resolves.toMatchObject([
      { id: mailboxId, quotaBytes: "2147483648" },
    ]);
  });

  it("creates a tenant mailbox through the confirmed public contract", async () => {
    mocks.createMailboxForTeam.mockResolvedValue({
      id: mailboxId,
      address: "new-inbox@example.test",
      displayName: "New inbox",
      quotaBytes: BigInt(1073741824),
      storeProvisionedAt: null,
    });
    const app = getApp();
    registerMailboxRoutes(app);
    const response = await app.request("http://localhost/api/v1/mailboxes", {
      method: "POST",
      headers: {
        Authorization: "Bearer full-key",
        "Content-Type": "application/json",
        "Idempotency-Key": "mailbox-create-001",
        "x-dz23-mcp-tool": "create_mailbox",
        "x-dz23-mcp-confirmed": "true",
      },
      body: JSON.stringify({
        address: "new-inbox@example.test",
        displayName: "New inbox",
      }),
    });

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      id: mailboxId,
      address: "new-inbox@example.test",
      storeProvisionedAt: null,
    });
    expect(mocks.createMailboxForTeam).toHaveBeenCalledWith(
      expect.objectContaining({
        teamId: 42,
        address: "new-inbox@example.test",
        displayName: "New inbox",
      }),
    );
  });

  it("creates a label through tenant-scoped idempotency", async () => {
    mocks.createPublicMailboxLabel.mockResolvedValue({
      id: "cjld2cyuq0000t3rmniod1fs",
      name: "Financeiro",
      color: "#123456",
    });
    const app = getApp();
    registerMailboxRoutes(app);
    const response = await app.request(
      `http://localhost/api/v1/mailboxes/${mailboxId}/labels`,
      {
        method: "POST",
        headers: {
          Authorization: "Bearer full-key",
          "Content-Type": "application/json",
          "Idempotency-Key": "mailbox-label-create-001",
        },
        body: JSON.stringify({ name: "Financeiro", color: "#123456" }),
      },
    );

    expect(response.status).toBe(200);
    expect(mocks.createPublicMailboxLabel).toHaveBeenCalledWith(
      42,
      { mailboxId, name: "Financeiro", color: "#123456" },
      expect.objectContaining({
        actor: "api",
        operation: "create_mailbox_label",
      }),
    );
  });

  it("lists and saves Sieve filters through tenant-scoped operations", async () => {
    mocks.listPublicMailboxSieveScripts.mockResolvedValue([
      { id: "sieve-1", name: "Finance", isActive: true },
    ]);
    mocks.savePublicMailboxSieveFilter.mockResolvedValue({
      id: "sieve-1",
      name: "Finance",
      isActive: true,
    });
    const app = getApp();
    registerMailboxRoutes(app);
    const base = `http://localhost/api/v1/mailboxes/${mailboxId}/filters`;
    const listed = await app.request(base, {
      headers: { Authorization: "Bearer full-key" },
    });
    expect(listed.status).toBe(200);
    await expect(listed.json()).resolves.toEqual([
      { id: "sieve-1", name: "Finance", isActive: true },
    ]);

    const saved = await app.request(base, {
      method: "POST",
      headers: {
        Authorization: "Bearer full-key",
        "Content-Type": "application/json",
        "Idempotency-Key": "mailbox-filter-save-001",
        "x-dz23-mcp-tool": "save_mailbox_filter",
        "x-dz23-mcp-confirmed": "true",
      },
      body: JSON.stringify({
        name: "Finance",
        field: "subject",
        operator: "contains",
        value: "invoice",
        action: "archive",
      }),
    });
    expect(saved.status).toBe(200);
    expect(mocks.savePublicMailboxSieveFilter).toHaveBeenCalledWith(
      42,
      {
        mailboxId,
        name: "Finance",
        field: "subject",
        operator: "contains",
        value: "invoice",
        action: "archive",
      },
      expect.objectContaining({ operation: "save_mailbox_filter" }),
    );
  });

  it("creates, updates, and deletes a draft through tenant-scoped idempotency", async () => {
    const messageId = "cjld2cyuq0000t3rmniod1ft";
    const draft = {
      id: messageId,
      messageId: "draft-1",
      subject: "Rascunho",
      folder: "DRAFTS",
      updatedAt: createdAt,
    };
    mocks.createPublicMailboxDraft.mockResolvedValue(draft);
    mocks.updatePublicMailboxDraft.mockResolvedValue({
      ...draft,
      subject: "Atualizado",
    });
    mocks.deletePublicMailboxDraft.mockResolvedValue({
      deleted: true,
      id: messageId,
    });
    const app = getApp();
    registerMailboxRoutes(app);
    const base = `http://localhost/api/v1/mailboxes/${mailboxId}`;
    const commonHeaders = {
      Authorization: "Bearer full-key",
      "Content-Type": "application/json",
      "Idempotency-Key": "mailbox-draft-operation-001",
    };

    const created = await app.request(`${base}/drafts`, {
      method: "POST",
      headers: commonHeaders,
      body: JSON.stringify({
        to: ["recipient@example.test"],
        subject: "Rascunho",
        text: "Conteúdo",
      }),
    });
    expect(created.status).toBe(200);
    expect(mocks.createPublicMailboxDraft).toHaveBeenCalledWith(
      42,
      {
        mailboxId,
        to: ["recipient@example.test"],
        subject: "Rascunho",
        text: "Conteúdo",
      },
      expect.objectContaining({ operation: "create_mailbox_draft" }),
    );

    const updated = await app.request(`${base}/drafts/${messageId}`, {
      method: "PATCH",
      headers: {
        ...commonHeaders,
        "Idempotency-Key": "mailbox-draft-update-001",
      },
      body: JSON.stringify({
        to: ["updated@example.test"],
        subject: "Atualizado",
        text: "Novo conteúdo",
      }),
    });
    expect(updated.status).toBe(200);
    expect(mocks.updatePublicMailboxDraft).toHaveBeenCalledWith(
      42,
      {
        mailboxId,
        messageId,
        to: ["updated@example.test"],
        subject: "Atualizado",
        text: "Novo conteúdo",
      },
      expect.objectContaining({ operation: "update_mailbox_draft" }),
    );

    const deleted = await app.request(`${base}/drafts/${messageId}`, {
      method: "DELETE",
      headers: {
        Authorization: "Bearer full-key",
        "Idempotency-Key": "mailbox-draft-delete-001",
      },
    });
    expect(deleted.status).toBe(200);
    await expect(deleted.json()).resolves.toEqual({
      deleted: true,
      id: messageId,
    });
  });

  it("sends a draft through the confirmed MCP/API route", async () => {
    const messageId = "cjld2cyuq0000t3rmniod1ft";
    mocks.sendPublicMailboxDraft.mockResolvedValue({
      emailId: "email-draft-1",
      message: {
        id: messageId,
        messageId: "sent-email-draft-1",
        threadId: "thread-1",
        folder: "SENT",
      },
    });
    const app = getApp();
    registerMailboxRoutes(app);
    const response = await app.request(
      `http://localhost/api/v1/mailboxes/${mailboxId}/drafts/${messageId}/send`,
      {
        method: "POST",
        headers: {
          Authorization: "Bearer full-key",
          "Idempotency-Key": "mailbox-draft-send-001",
          "x-dz23-mcp-tool": "send_mailbox_draft",
          "x-dz23-mcp-confirmed": "true",
        },
      },
    );

    expect(response.status).toBe(200);
    expect(mocks.sendPublicMailboxDraft).toHaveBeenCalledWith(
      42,
      { mailboxId, messageId },
      expect.objectContaining({ operation: "send_mailbox_draft" }),
    );
  });

  it("exposes reply, reply-all, and forward as confirmed tenant operations", async () => {
    const actionMessageId = "cjld2cyuq0000t3rmniod1fu";
    const sent = {
      emailId: "email-action-001",
      message: {
        id: actionMessageId,
        messageId: "sent-action-001",
        threadId: "thread-action-001",
        folder: "SENT",
      },
    };
    mocks.replyPublicMailboxMessage.mockResolvedValue(sent);
    mocks.replyAllPublicMailboxMessage.mockResolvedValue(sent);
    mocks.forwardPublicMailboxMessage.mockResolvedValue(sent);
    const app = getApp();
    registerMailboxRoutes(app);
    const base = `http://localhost/api/v1/mailboxes/${mailboxId}/messages/${actionMessageId}`;
    const commonHeaders = {
      Authorization: "Bearer full-key",
      "Content-Type": "application/json",
      "x-dz23-mcp-confirmed": "true",
    };

    const reply = await app.request(`${base}/reply`, {
      method: "POST",
      headers: {
        ...commonHeaders,
        "Idempotency-Key": "mailbox-message-action-001",
        "x-dz23-mcp-tool": "reply_mailbox_message",
      },
      body: JSON.stringify({ text: "Resposta" }),
    });
    const replyAll = await app.request(`${base}/reply-all`, {
      method: "POST",
      headers: {
        ...commonHeaders,
        "Idempotency-Key": "mailbox-message-action-002",
        "x-dz23-mcp-tool": "reply_all_mailbox_message",
      },
      body: JSON.stringify({ text: "Resposta a todos" }),
    });
    const forward = await app.request(`${base}/forward`, {
      method: "POST",
      headers: {
        ...commonHeaders,
        "Idempotency-Key": "mailbox-message-action-003",
        "x-dz23-mcp-tool": "forward_mailbox_message",
      },
      body: JSON.stringify({ to: ["dest@example.test"], note: "Nota" }),
    });

    expect(reply.status).toBe(200);
    expect(replyAll.status).toBe(200);
    expect(forward.status).toBe(200);
    expect(mocks.replyPublicMailboxMessage).toHaveBeenCalledWith(
      42,
      { mailboxId, messageId: actionMessageId, text: "Resposta" },
      expect.objectContaining({ operation: "reply_mailbox_message" }),
    );
    expect(mocks.replyAllPublicMailboxMessage).toHaveBeenCalledWith(
      42,
      { mailboxId, messageId: actionMessageId, text: "Resposta a todos" },
      expect.objectContaining({ operation: "reply_all_mailbox_message" }),
    );
    expect(mocks.forwardPublicMailboxMessage).toHaveBeenCalledWith(
      42,
      {
        mailboxId,
        messageId: actionMessageId,
        to: ["dest@example.test"],
        note: "Nota",
      },
      expect.objectContaining({ operation: "forward_mailbox_message" }),
    );
  });

  it("creates and registers tenant-scoped draft attachment uploads", async () => {
    const messageId = "cjld2cyuq0000t3rmniod1fw";
    mocks.createPublicMailboxAttachmentUpload.mockResolvedValue({
      uploadUrl: "https://storage.example.test/upload",
      storageKey: `mailbox-attachments/42/${mailboxId}/${messageId}/file.txt`,
      expiresIn: 3600,
    });
    mocks.addPublicMailboxAttachment.mockResolvedValue({
      id: "cjld2cyuq0000t3rmniod1fv",
      filename: "file.txt",
      mimeType: "text/plain",
      sizeBytes: 4,
    });
    const app = getApp();
    registerMailboxRoutes(app);
    const base = `http://localhost/api/v1/mailboxes/${mailboxId}/drafts/${messageId}/attachments`;
    const upload = await app.request(`${base}/upload-url`, {
      method: "POST",
      headers: {
        Authorization: "Bearer full-key",
        "Content-Type": "application/json",
        "Idempotency-Key": "mailbox-attachment-upload-001",
        "x-dz23-mcp-tool": "create_mailbox_attachment_upload",
        "x-dz23-mcp-confirmed": "true",
      },
      body: JSON.stringify({
        filename: "file.txt",
        mimeType: "text/plain",
        sizeBytes: 4,
      }),
    });
    const attach = await app.request(base, {
      method: "POST",
      headers: {
        Authorization: "Bearer full-key",
        "Content-Type": "application/json",
        "Idempotency-Key": "mailbox-attachment-add-001",
        "x-dz23-mcp-tool": "add_mailbox_attachment",
        "x-dz23-mcp-confirmed": "true",
      },
      body: JSON.stringify({
        filename: "file.txt",
        mimeType: "text/plain",
        sizeBytes: 4,
        storageKey: `mailbox-attachments/42/${mailboxId}/${messageId}/file.txt`,
      }),
    });

    expect(upload.status).toBe(200);
    expect(attach.status).toBe(200);
    expect(mocks.createPublicMailboxAttachmentUpload).toHaveBeenCalledWith(
      42,
      {
        mailboxId,
        messageId,
        filename: "file.txt",
        mimeType: "text/plain",
        sizeBytes: 4,
      },
      expect.objectContaining({
        operation: "create_mailbox_attachment_upload",
      }),
    );
    expect(mocks.addPublicMailboxAttachment).toHaveBeenCalledWith(
      42,
      expect.objectContaining({
        mailboxId,
        messageId,
        storageKey: expect.any(String),
      }),
      expect.objectContaining({ operation: "add_mailbox_attachment" }),
    );
  });

  it("serializes mailbox message details through the public allowlist", async () => {
    mocks.getPublicMailboxMessage.mockResolvedValue({
      id: "cjld2cyuq0000t3rmniod1fx",
      messageId: "provider-message-1",
      threadId: "thread-1",
      folder: "INBOX",
      from: "sender@example.test",
      to: ["inbox@example.test"],
      cc: [],
      bcc: [],
      subject: "Untrusted subject",
      text: "Untrusted text",
      html: "<p>Untrusted html</p>",
      isRead: false,
      isStarred: false,
      legalHold: false,
      createdAt,
      attachments: [
        {
          id: "attachment-1",
          filename: "invoice.pdf",
          mimeType: "application/pdf",
          sizeBytes: 12,
          storageKey: "must-not-leak",
        },
      ],
      labels: [
        {
          id: "label-1",
          name: "Finance",
          color: "#123456",
          internalPath: "must-not-leak",
        },
      ],
      storeCredential: "must-not-leak",
    });
    const app = getApp();
    registerMailboxRoutes(app);

    const response = await app.request(
      `http://localhost/api/v1/mailboxes/${mailboxId}/messages/cjld2cyuq0000t3rmniod1fx`,
      { headers: { Authorization: "Bearer full-key" } },
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body).toEqual({
      id: "cjld2cyuq0000t3rmniod1fx",
      messageId: "provider-message-1",
      threadId: "thread-1",
      folder: "INBOX",
      from: "sender@example.test",
      to: ["inbox@example.test"],
      cc: [],
      bcc: [],
      subject: "Untrusted subject",
      text: "Untrusted text",
      html: "<p>Untrusted html</p>",
      isRead: false,
      isStarred: false,
      legalHold: false,
      createdAt: createdAt.toISOString(),
      attachments: [
        {
          id: "attachment-1",
          filename: "invoice.pdf",
          mimeType: "application/pdf",
          sizeBytes: 12,
        },
      ],
      labels: [{ id: "label-1", name: "Finance", color: "#123456" }],
    });
    expect(JSON.stringify(body)).not.toContain("must-not-leak");
  });
});
