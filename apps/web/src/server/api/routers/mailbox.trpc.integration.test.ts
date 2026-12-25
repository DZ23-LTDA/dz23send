import { Role } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const {
  mockSendEmail,
  mockAppendStalwartSentMessage,
  mockListMailboxSieveScripts,
  mockSaveMailboxSieveFilter,
} = vi.hoisted(() => ({
  mockSendEmail: vi.fn(),
  mockAppendStalwartSentMessage: vi.fn(),
  mockListMailboxSieveScripts: vi.fn(),
  mockSaveMailboxSieveFilter: vi.fn(),
}));

vi.mock("~/server/service/email-service", () => ({
  sendEmail: mockSendEmail,
}));

vi.mock("~/server/mail/stalwart-message-sending", () => ({
  appendStalwartSentMessage: mockAppendStalwartSentMessage,
}));

vi.mock("~/server/mail/stalwart-sieve", () => ({
  listMailboxSieveScripts: mockListMailboxSieveScripts,
  saveMailboxSieveFilter: mockSaveMailboxSieveFilter,
}));

import { createCallerFactory } from "~/server/api/trpc";
import { mailboxRouter } from "./mailbox";
import { db } from "~/server/db";
import {
  attachUserToTeam,
  createTeam,
  createUser,
} from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
} from "~/test/integration/helpers";
import { mailboxSearchText } from "~/server/mail/mailbox-search";

const describeIntegration = integrationEnabled ? describe : describe.skip;
const createCaller = createCallerFactory(mailboxRouter);

describeIntegration("mailbox authenticated send retry", () => {
  let userId: number;
  let teamId: number;
  let mailboxId: string;
  let draftId: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    await resetDatabase();
    const user = await createUser({ email: "mailbox-owner@example.test" });
    const team = await createTeam({ name: "Mailbox E2E Team" });
    await attachUserToTeam(user.id, team.id);
    userId = user.id;
    teamId = team.id;

    const mailbox = await db.mailbox.create({
      data: {
        teamId: team.id,
        address: "owner@example.test",
        storeAccountId: "stalwart-account-1",
        storeCredentialCiphertext: "encrypted-credential",
      },
    });
    mailboxId = mailbox.id;
    const draft = await db.mailboxMessage.create({
      data: {
        mailboxId,
        teamId,
        messageId: "draft-authenticated-retry",
        threadId: "thread-authenticated-retry",
        folder: "DRAFTS",
        from: mailbox.address,
        to: ["recipient@example.test"],
        cc: [],
        bcc: [],
        subject: "Retryable draft",
        text: "body",
      },
    });
    draftId = draft.id;
    mockSendEmail.mockResolvedValue({ id: "email-authenticated-1" });
    mockListMailboxSieveScripts.mockResolvedValue([]);
    mockSaveMailboxSieveFilter.mockResolvedValue({
      id: "script-authenticated-1",
      name: "Invoices",
      isActive: true,
    });
  });

  afterAll(async () => {
    await closeIntegrationConnections();
  });

  function caller() {
    return createCaller({
      db,
      headers: new Headers(),
      session: {
        user: {
          id: userId,
          email: "mailbox-owner@example.test",
          isWaitlisted: false,
          isAdmin: false,
          isBetaUser: true,
        },
      },
    } as any);
  }

  it("keeps a failed JMAP publication pending and completes the retry", async () => {
    mockAppendStalwartSentMessage.mockRejectedValueOnce(
      new Error("Stalwart temporarily unavailable"),
    );
    await expect(
      caller().sendDraft({ mailboxId, messageId: draftId }),
    ).rejects.toThrow("Stalwart temporarily unavailable");

    await expect(
      db.mailboxMessage.findUniqueOrThrow({ where: { id: draftId } }),
    ).resolves.toMatchObject({
      folder: "DRAFTS",
      sendKey: `draft:${draftId}`,
      outboundEmailId: "email-authenticated-1",
    });

    mockAppendStalwartSentMessage.mockResolvedValueOnce({
      emailId: "store-email-authenticated-1",
    });
    const result = await caller().sendDraft({
      mailboxId,
      messageId: draftId,
    });

    expect(result.folder).toBe("SENT");
    expect(mockSendEmail).toHaveBeenCalledTimes(2);
    expect(mockSendEmail).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        mailboxSendKey: `draft:${draftId}`,
      }),
    );
    expect(mockSendEmail).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        mailboxSendKey: `draft:${draftId}`,
      }),
    );
    await expect(
      db.mailboxMessage.findUniqueOrThrow({ where: { id: draftId } }),
    ).resolves.toMatchObject({
      folder: "SENT",
      storeEmailId: "store-email-authenticated-1",
      outboundEmailId: "email-authenticated-1",
    });
  });

  it("scopes Sieve operations to the authenticated team mailbox", async () => {
    const foreignTeam = await createTeam({ name: "Foreign Mailbox Team" });
    const foreignMailbox = await db.mailbox.create({
      data: {
        teamId: foreignTeam.id,
        address: "foreign@example.test",
        storeAccountId: "stalwart-account-foreign",
        storeCredentialCiphertext: "encrypted-foreign-credential",
      },
    });

    await expect(
      caller().saveSieveFilter({
        mailboxId,
        name: "Invoices",
        field: "subject",
        operator: "contains",
        value: "invoice",
        action: "archive",
      }),
    ).resolves.toMatchObject({
      id: "script-authenticated-1",
      isActive: true,
    });

    await expect(
      caller().sieveScripts({ mailboxId: foreignMailbox.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    expect(mockSaveMailboxSieveFilter).toHaveBeenCalledWith(
      {
        storeAccountId: "stalwart-account-1",
        storeCredentialCiphertext: "encrypted-credential",
      },
      {
        name: "Invoices",
        filter: {
          field: "subject",
          operator: "contains",
          value: "invoice",
          action: "archive",
        },
      },
    );
    expect(mockListMailboxSieveScripts).not.toHaveBeenCalled();
  });

  it("returns canonical quota usage only for the authenticated team", async () => {
    await db.mailboxQuota.create({
      data: {
        mailboxId,
        teamId,
        quotaBytes: 1000n,
        usedBytes: 275n,
      },
    });
    const foreignTeam = await createTeam({ name: "Foreign Quota Team" });
    const foreignMailbox = await db.mailbox.create({
      data: {
        teamId: foreignTeam.id,
        address: "quota-foreign@example.test",
      },
    });
    await db.mailboxQuota.create({
      data: {
        mailboxId: foreignMailbox.id,
        teamId: foreignTeam.id,
        quotaBytes: 9000n,
        usedBytes: 8000n,
      },
    });

    await expect(caller().list()).resolves.toEqual([
      expect.objectContaining({
        id: mailboxId,
        quotaAvailable: true,
        quotaBytes: 1000n,
        usedBytes: 275n,
      }),
    ]);
  });

  it("lists active and suspended mailboxes only for the authenticated team admin", async () => {
    await db.mailboxQuota.create({
      data: { mailboxId, teamId, quotaBytes: 4000n, usedBytes: 500n },
    });
    const suspendedMailbox = await db.mailbox.create({
      data: {
        teamId,
        address: "suspended@example.test",
        enabled: false,
        quota: { create: { quotaBytes: 2000n } },
      },
    });
    const foreignTeam = await createTeam({ name: "Mailbox foreign admin" });
    const foreignMailbox = await db.mailbox.create({
      data: {
        teamId: foreignTeam.id,
        address: "foreign@example.test",
        quota: { create: { quotaBytes: 2000n } },
      },
    });

    await expect(caller().adminList()).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: mailboxId,
          address: "owner@example.test",
          enabled: true,
          quotaAvailable: true,
        }),
        expect.objectContaining({
          id: suspendedMailbox.id,
          address: "suspended@example.test",
          enabled: false,
          quotaAvailable: true,
        }),
      ]),
    );
    const rows = await caller().adminList();
    expect(rows.map((row) => row.id)).not.toContain(foreignMailbox.id);
  });

  it("does not report a missing canonical quota row as zero", async () => {
    await expect(caller().list()).resolves.toEqual([
      expect.objectContaining({
        id: mailboxId,
        quotaAvailable: false,
        quotaBytes: null,
        usedBytes: null,
      }),
    ]);
  });

  it("creates an audited mailbox with the requested canonical quota", async () => {
    const created = await caller().create({
      address: "created@example.test",
      displayName: "Created mailbox",
      quotaBytes: "2147483648",
    });

    await expect(
      db.mailboxQuota.findUniqueOrThrow({
        where: { mailboxId: created.id },
      }),
    ).resolves.toMatchObject({ quotaBytes: 2147483648n, usedBytes: 0n });
    await expect(
      db.auditLog.findFirst({
        where: { resourceId: created.id, action: "MAILBOX_CREATED" },
      }),
    ).resolves.toMatchObject({
      action: "MAILBOX_CREATED",
      resourceId: created.id,
    });
  });

  it("updates the canonical quota atomically without a legacy mirror", async () => {
    await db.mailboxQuota.create({
      data: { mailboxId, teamId, quotaBytes: 1000n, usedBytes: 275n },
    });

    await expect(
      caller().setQuota({ mailboxId, quotaBytes: "2000" }),
    ).resolves.toMatchObject({
      mailboxId,
      quotaBytes: 2000n,
      usedBytes: 275n,
    });
    await expect(
      db.mailboxQuota.findUniqueOrThrow({ where: { mailboxId } }),
    ).resolves.toMatchObject({ quotaBytes: 2000n, usedBytes: 275n });
    await expect(
      db.auditLog.findFirst({
        where: { resourceId: mailboxId, action: "MAILBOX_QUOTA_UPDATED" },
      }),
    ).resolves.toMatchObject({
      action: "MAILBOX_QUOTA_UPDATED",
      resourceId: mailboxId,
    });
  });

  it("rejects a quota below current usage without changing the quota", async () => {
    await db.mailboxQuota.create({
      data: { mailboxId, teamId, quotaBytes: 1000n, usedBytes: 275n },
    });

    await expect(
      caller().setQuota({ mailboxId, quotaBytes: "274" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      db.mailboxQuota.findUniqueOrThrow({ where: { mailboxId } }),
    ).resolves.toMatchObject({ quotaBytes: 1000n, usedBytes: 275n });
  });

  it("suspends without destroying the persisted mailbox identity", async () => {
    await expect(caller().disable({ mailboxId })).resolves.toEqual({
      disabled: true,
      mailboxId,
    });

    await expect(
      db.mailbox.findUniqueOrThrow({ where: { id: mailboxId } }),
    ).resolves.toMatchObject({
      enabled: false,
      storeAccountId: "stalwart-account-1",
      storeCredentialCiphertext: "encrypted-credential",
    });

    await expect(caller().list()).resolves.toEqual([]);
    await expect(
      caller().messages({
        mailboxId,
        folder: "INBOX",
        page: 1,
        limit: 25,
      }),
    ).resolves.toMatchObject({ data: [], count: 0 });
  });

  it("restores only the authenticated team's disabled mailbox and records the audit trail", async () => {
    const foreignTeam = await createTeam({ name: "Foreign Restore Team" });
    const foreignMailbox = await db.mailbox.create({
      data: {
        teamId: foreignTeam.id,
        address: "foreign-restore@example.test",
        enabled: false,
      },
    });

    await db.mailboxQuota.create({
      data: { mailboxId, teamId, quotaBytes: 1000n, usedBytes: 0n },
    });
    await caller().disable({ mailboxId });
    await expect(
      caller().restore({ mailboxId: foreignMailbox.id }),
    ).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    await expect(caller().restore({ mailboxId })).resolves.toMatchObject({
      id: mailboxId,
      address: "owner@example.test",
    });
    await expect(
      db.mailbox.findUniqueOrThrow({ where: { id: mailboxId } }),
    ).resolves.toMatchObject({
      enabled: true,
      storeAccountId: "stalwart-account-1",
      storeCredentialCiphertext: "encrypted-credential",
    });
    await expect(
      db.auditLog.findFirst({
        where: {
          resourceId: mailboxId,
          action: "MAILBOX_RESTORED",
        },
      }),
    ).resolves.toMatchObject({
      action: "MAILBOX_RESTORED",
      resourceId: mailboxId,
    });
  });

  it("allows only team admins to toggle audited legal holds", async () => {
    await expect(
      caller().setLegalHold({
        mailboxId,
        messageId: draftId,
        legalHold: true,
      }),
    ).resolves.toMatchObject({ id: draftId, legalHold: true });

    await expect(
      caller().message({ mailboxId, messageId: draftId }),
    ).resolves.toMatchObject({ id: draftId, legalHold: true });

    await expect(
      db.auditLog.findFirst({
        where: {
          resourceId: draftId,
          action: "MAILBOX_MESSAGE_LEGAL_HOLD_ENABLED",
        },
      }),
    ).resolves.toMatchObject({
      action: "MAILBOX_MESSAGE_LEGAL_HOLD_ENABLED",
      resourceId: draftId,
      before: { legalHold: false },
      after: { legalHold: true },
    });

    const foreignTeam = await createTeam({ name: "Foreign Legal Hold Team" });
    const foreignMailbox = await db.mailbox.create({
      data: {
        teamId: foreignTeam.id,
        address: "foreign-hold@example.test",
      },
    });
    const foreignMessage = await db.mailboxMessage.create({
      data: {
        mailboxId: foreignMailbox.id,
        teamId: foreignTeam.id,
        messageId: "foreign-legal-hold-message",
        threadId: "foreign-legal-hold-thread",
        folder: "INBOX",
        from: foreignMailbox.address,
        to: ["recipient@example.test"],
        cc: [],
        bcc: [],
        subject: "Foreign message",
        text: "body",
      },
    });
    await expect(
      caller().setLegalHold({
        mailboxId: foreignMailbox.id,
        messageId: foreignMessage.id,
        legalHold: true,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    const member = await createUser({ email: "mailbox-member@example.test" });
    await attachUserToTeam(member.id, teamId, Role.MEMBER);
    await expect(
      createCallerFactory(mailboxRouter)({
        db,
        headers: new Headers(),
        session: {
          user: {
            id: member.id,
            email: "mailbox-member@example.test",
            isWaitlisted: false,
            isAdmin: false,
            isBetaUser: true,
          },
        },
      } as any).setLegalHold({
        mailboxId,
        messageId: draftId,
        legalHold: false,
      }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("hides soft-deleted messages from list, detail, thread, and export", async () => {
    const deleted = await db.mailboxMessage.create({
      data: {
        mailboxId,
        teamId,
        messageId: "soft-deleted-message",
        threadId: "soft-deleted-thread",
        folder: "TRASH",
        deletedAt: new Date(),
        from: "sender@example.test",
        to: ["owner@example.test"],
        cc: [],
        bcc: [],
        subject: "Should never be returned",
        text: "private deleted content",
      },
    });

    await expect(
      caller().messages({
        mailboxId,
        folder: "TRASH",
        page: 1,
        limit: 25,
      }),
    ).resolves.toMatchObject({ data: [], count: 0 });
    await expect(
      caller().message({ mailboxId, messageId: deleted.id }),
    ).resolves.toBeNull();
    await expect(
      caller().thread({ mailboxId, threadId: deleted.threadId }),
    ).resolves.toEqual([]);
    await expect(
      caller().exportMessages({ mailboxId, format: "eml", folder: "TRASH" }),
    ).resolves.toMatchObject({ messageCount: 0, content: "" });

    const foreignTeam = await createTeam({ name: "Foreign Deleted Team" });
    const foreignMailbox = await db.mailbox.create({
      data: { teamId: foreignTeam.id, address: "foreign-deleted@example.test" },
    });
    const foreignMessage = await db.mailboxMessage.create({
      data: {
        mailboxId: foreignMailbox.id,
        teamId: foreignTeam.id,
        messageId: "foreign-active-message",
        threadId: "foreign-active-thread",
        folder: "INBOX",
        from: foreignMailbox.address,
        to: ["recipient@example.test"],
        cc: [],
        bcc: [],
        subject: "Foreign tenant message",
        text: "must not cross tenant boundary",
      },
    });
    await expect(
      caller().message({
        mailboxId: foreignMailbox.id,
        messageId: foreignMessage.id,
      }),
    ).resolves.toBeNull();
  });

  it("searches the mailbox projection without accents and across simple plurals", async () => {
    await db.mailboxMessage.update({
      where: { id: draftId },
      data: {
        folder: "INBOX",
        to: ["financeiro@example.test"],
        cc: ["juridico@example.test"],
        bcc: ["arquivo@example.test"],
        subject: "Ação confirmada: ações concluídas",
        text: "Mensagem recebida",
        searchText: mailboxSearchText({
          from: "owner@example.test",
          to: ["financeiro@example.test"],
          cc: ["juridico@example.test"],
          bcc: ["arquivo@example.test"],
          subject: "Ação confirmada: ações concluídas",
          text: "Mensagem recebida",
        }),
      },
    });

    const withoutAccent = await caller().messages({
      mailboxId,
      folder: "INBOX",
      search: "acao",
      page: 1,
      limit: 25,
    });
    expect(withoutAccent.data.map((message) => message.id)).toContain(draftId);

    const pluralAccentQuery = await caller().messages({
      mailboxId,
      folder: "INBOX",
      search: "acoes",
      page: 1,
      limit: 25,
    });
    expect(pluralAccentQuery.data.map((message) => message.id)).toContain(
      draftId,
    );

    const pluralQuery = await caller().messages({
      mailboxId,
      folder: "INBOX",
      search: "mensagens",
      page: 1,
      limit: 25,
    });
    expect(pluralQuery.data.map((message) => message.id)).toContain(draftId);

    const recipientQuery = await caller().messages({
      mailboxId,
      folder: "INBOX",
      search: "financeiro",
      page: 1,
      limit: 25,
    });
    expect(recipientQuery.data.map((message) => message.id)).toContain(draftId);

    const orderIndependentQuery = await caller().messages({
      mailboxId,
      folder: "INBOX",
      search: "recebida ação",
      page: 1,
      limit: 25,
    });
    expect(orderIndependentQuery.data.map((message) => message.id)).toContain(
      draftId,
    );
  });

  it("projects newly created drafts into normalized mailbox search", async () => {
    const created = await caller().createDraft({
      mailboxId,
      to: ["recipient@example.test"],
      subject: "Ação confirmada",
      text: "Mensagens úteis",
    });

    const result = await caller().messages({
      mailboxId,
      folder: "DRAFTS",
      search: "acao",
      page: 1,
      limit: 25,
    });

    expect(result.data.map((message) => message.id)).toContain(created.id);
  });

  it("filters mailbox messages by sender and an inclusive date range", async () => {
    const inRange = await db.mailboxMessage.create({
      data: {
        mailboxId,
        teamId,
        messageId: "advanced-filter-in-range",
        threadId: "advanced-filter-in-range-thread",
        folder: "INBOX",
        from: "billing@example.test",
        to: ["owner@example.test"],
        cc: [],
        bcc: [],
        subject: "Fatura de dezembro",
        text: "Documento fiscal",
        createdAt: new Date("2026-12-10T12:00:00.000Z"),
      },
    });
    await db.mailboxMessage.create({
      data: {
        mailboxId,
        teamId,
        messageId: "advanced-filter-out-of-range",
        threadId: "advanced-filter-out-of-range-thread",
        folder: "INBOX",
        from: "billing@example.test",
        to: ["owner@example.test"],
        cc: [],
        bcc: [],
        subject: "Fatura de janeiro",
        text: "Documento fiscal",
        createdAt: new Date("2027-01-10T12:00:00.000Z"),
      },
    });
    await db.mailboxMessage.create({
      data: {
        mailboxId,
        teamId,
        messageId: "advanced-filter-other-sender",
        threadId: "advanced-filter-other-sender-thread",
        folder: "INBOX",
        from: "support@example.test",
        to: ["owner@example.test"],
        cc: [],
        bcc: [],
        subject: "Atendimento de dezembro",
        text: "Documento fiscal",
        createdAt: new Date("2026-12-10T12:00:00.000Z"),
      },
    });

    const result = await caller().messages({
      mailboxId,
      folder: "INBOX",
      from: "billing@example.test",
      dateFrom: new Date("2026-12-01T00:00:00.000Z"),
      dateTo: new Date("2026-12-31T23:59:59.999Z"),
      page: 1,
      limit: 25,
    });

    expect(result.data.map((message) => message.id)).toEqual([inRange.id]);
  });

  it("keeps normalized search p95 below the candidate 800ms budget at 10k messages", async () => {
    const searchText = mailboxSearchText({
      from: "owner@example.test",
      subject: "Mensagem de teste",
      text: "Conteúdo de busca pt-BR",
    });
    await db.mailboxMessage.createMany({
      data: Array.from({ length: 10_000 }, (_, index) => ({
        mailboxId,
        teamId,
        messageId: `search-budget-${index}`,
        threadId: `search-budget-thread-${index}`,
        folder: "INBOX" as const,
        from: "owner@example.test",
        to: ["recipient@example.test"],
        cc: [],
        bcc: [],
        subject: `Mensagem de teste ${index}`,
        text: `Conteúdo de busca pt-BR ${index}`,
        searchText,
        sizeBytes: 64,
      })),
    });

    const input = {
      mailboxId,
      folder: "INBOX" as const,
      search: "mensagens",
      page: 1,
      limit: 25,
    };
    await caller().messages(input);
    const latencies: number[] = [];
    let result;
    for (let attempt = 0; attempt < 20; attempt += 1) {
      const startedAt = performance.now();
      result = await caller().messages(input);
      latencies.push(performance.now() - startedAt);
    }
    const sorted = [...latencies].sort((left, right) => left - right);
    const p95 = sorted[Math.ceil(sorted.length * 0.95) - 1] ?? 0;

    console.log(
      `search_budget_10k count=${result?.count ?? 0} samples=${latencies.length} p95_ms=${p95.toFixed(2)}`,
    );
    expect(result?.count).toBe(10_000);
    expect(p95).toBeLessThan(800);
  }, 120_000);
});
