import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { mockAppend } = vi.hoisted(() => ({ mockAppend: vi.fn() }));

vi.mock("./stalwart-message-sending", () => ({
  appendStalwartSentMessage: mockAppend,
}));

import { db } from "~/server/db";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
} from "~/test/integration/helpers";
import { reconcilePendingMailboxSends } from "./mailbox-send-reconciler";

const describeIntegration = integrationEnabled ? describe : describe.skip;

describeIntegration("mailbox send reconciliation", () => {
  let teamId: number;
  let mailboxId: string;
  let messageId: string;

  beforeEach(async () => {
    vi.clearAllMocks();
    mockAppend.mockResolvedValue({ emailId: "store-email-1" });
    await resetDatabase();
    const team = await createTeam();
    teamId = team.id;
    const mailbox = await db.mailbox.create({
      data: {
        teamId,
        address: `reconcile-${teamId}@example.test`,
        storeAccountId: "account-1",
        storeCredentialCiphertext: "ciphertext",
      },
    });
    mailboxId = mailbox.id;
    const email = await db.email.create({
      data: {
        teamId,
        from: mailbox.address,
        to: ["recipient@example.test"],
        subject: "reconcile",
        text: "body",
        latestStatus: "SENT",
      },
    });
    const message = await db.mailboxMessage.create({
      data: {
        mailboxId,
        teamId,
        messageId: "pending-reconcile",
        sendKey: "draft:reconcile",
        outboundEmailId: email.id,
        threadId: "thread-reconcile",
        folder: "DRAFTS",
        from: mailbox.address,
        to: ["recipient@example.test"],
        cc: [],
        bcc: [],
        subject: "reconcile",
        text: "body",
      },
    });
    messageId = message.id;
  });

  afterAll(async () => {
    await closeIntegrationConnections();
  });

  it("claims one pending message when two workers race", async () => {
    const [first, second] = await Promise.all([
      reconcilePendingMailboxSends(db),
      reconcilePendingMailboxSends(db),
    ]);

    expect(first.reconciled + second.reconciled).toBe(1);
    // The second worker can either observe the row before the claim (skipped)
    // or query after the first worker moved it to SENT (inspected=0). Both
    // schedules prove the same safety invariant: only one append succeeds.
    expect(first.failed + second.failed).toBe(0);
    expect(mockAppend).toHaveBeenCalledTimes(1);
    const reconciled = await db.mailboxMessage.findUniqueOrThrow({
      where: { id: messageId },
    });
    expect(reconciled).toMatchObject({
      folder: "SENT",
      storeEmailId: "store-email-1",
      messageId: `sent-${reconciled.outboundEmailId}`,
    });
  });
});
