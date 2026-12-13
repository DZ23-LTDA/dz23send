import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { mockSendEmail, mockAppendStalwartSentMessage } = vi.hoisted(() => ({
  mockSendEmail: vi.fn(),
  mockAppendStalwartSentMessage: vi.fn(),
}));

vi.mock("~/server/service/email-service", () => ({
  sendEmail: mockSendEmail,
}));

vi.mock("~/server/mail/stalwart-message-sending", () => ({
  appendStalwartSentMessage: mockAppendStalwartSentMessage,
}));

import { createCallerFactory } from "~/server/api/trpc";
import { mailboxRouter } from "./mailbox";
import { db } from "~/server/db";
import { attachUserToTeam, createTeam, createUser } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
} from "~/test/integration/helpers";

const describeIntegration = integrationEnabled ? describe : describe.skip;
const createCaller = createCallerFactory(mailboxRouter);

describeIntegration("mailbox authenticated send retry", () => {
  let userId: number;
  let mailboxId: string;
  let draftId: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    await resetDatabase();
    const user = await createUser({ email: "mailbox-owner@example.test" });
    const team = await createTeam({ name: "Mailbox E2E Team" });
    await attachUserToTeam(user.id, team.id);
    userId = user.id;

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
});
