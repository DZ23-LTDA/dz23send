import { DomainStatus } from "@prisma/client";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { mockAppendStalwartSentMessage } = vi.hoisted(() => ({
  mockAppendStalwartSentMessage: vi.fn(),
}));

vi.mock("~/server/mail/stalwart-message-sending", () => ({
  appendStalwartSentMessage: mockAppendStalwartSentMessage,
}));

import { createCallerFactory } from "~/server/api/trpc";
import { mailboxRouter } from "./mailbox";
import { db } from "~/server/db";
import { EmailQueueService } from "~/server/service/email-queue-service";
import { stageMailOutbox } from "~/server/mail/mail-outbox";
import {
  attachUserToTeam,
  createTeam,
  createUser,
} from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
  resetRedis,
} from "~/test/integration/helpers";

const describeIntegration = integrationEnabled ? describe : describe.skip;
const createCaller = createCallerFactory(mailboxRouter);

describeIntegration("webmail send policy convergence", () => {
  let userId: number;
  let teamId: number;
  let mailboxId: string;
  let draftId: string;
  let domainId: number;

  beforeEach(async () => {
    vi.clearAllMocks();
    await resetDatabase();
    await resetRedis();

    const user = await createUser({ email: "webmail-owner@example.test" });
    const team = await createTeam({
      name: "Webmail convergence fixture",
      freePlanAllowed: true,
    });
    await attachUserToTeam(user.id, team.id);
    userId = user.id;
    teamId = team.id;

    const domain = await db.domain.create({
      data: {
        name: "example.test",
        teamId,
        status: DomainStatus.SUCCESS,
        publicKey: "webmail-convergence-key",
        region: "us-east-1",
      },
    });
    domainId = domain.id;

    const mailbox = await db.mailbox.create({
      data: {
        teamId,
        address: "sender@example.test",
        storeAccountId: "webmail-convergence-account",
        storeCredentialCiphertext: "encrypted-webmail-credential",
      },
    });
    mailboxId = mailbox.id;
    const draft = await db.mailboxMessage.create({
      data: {
        mailboxId,
        teamId,
        messageId: "draft-webmail-convergence",
        threadId: "thread-webmail-convergence",
        folder: "DRAFTS",
        from: mailbox.address,
        to: ["recipient@example.test"],
        cc: [],
        bcc: [],
        subject: "C04 webmail path",
        text: "C04 webmail path",
      },
    });
    draftId = draft.id;

    vi.spyOn(EmailQueueService, "queueEmail").mockImplementation(
      async (
        emailId,
        queuedTeamId,
        region,
        transactional,
        unsubUrl,
        delay,
        content,
        inReplyToMessageId,
      ) => {
        await stageMailOutbox(db, {
          emailId,
          teamId: queuedTeamId,
          region,
          transactional,
          unsubUrl,
          delay,
          content,
          inReplyToMessageId,
        });
      },
    );
    mockAppendStalwartSentMessage.mockResolvedValue({
      emailId: "store-webmail-email-1",
    });
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await closeIntegrationConnections();
  });

  function caller() {
    return createCaller({
      db,
      headers: new Headers(),
      session: {
        user: {
          id: userId,
          email: "webmail-owner@example.test",
          isWaitlisted: false,
          isAdmin: false,
          isBetaUser: true,
        },
      },
    } as any);
  }

  it("routes the authenticated webmail draft through real sendEmail and one durable outbox", async () => {
    const result = await caller().sendDraft({ mailboxId, messageId: draftId });
    expect(result.folder).toBe("SENT");
    expect(mockAppendStalwartSentMessage).toHaveBeenCalledTimes(1);

    const email = await db.email.findFirstOrThrow({
      where: { teamId, mailboxSendKey: `draft:${draftId}` },
      include: { mailOutbox: true },
    });
    expect(email).toMatchObject({
      domainId,
      from: "sender@example.test",
      to: ["recipient@example.test"],
      mailboxSendKey: `draft:${draftId}`,
    });
    expect(email.mailOutbox).toMatchObject({
      emailId: email.id,
      teamId,
      status: "PENDING",
    });
    await expect(
      db.mailOutbox.count({ where: { emailId: email.id } }),
    ).resolves.toBe(1);
    await expect(
      db.mailboxMessage.findUniqueOrThrow({ where: { id: draftId } }),
    ).resolves.toMatchObject({
      folder: "SENT",
      outboundEmailId: email.id,
      storeEmailId: "store-webmail-email-1",
    });
  });

  it("rejects mailbox sending when SEND is disabled before creating an email or outbox", async () => {
    await db.teamModuleEntitlement.update({
      where: { teamId_module: { teamId, module: "SEND" } },
      data: { enabled: false },
    });

    await expect(
      caller().sendDraft({ mailboxId, messageId: draftId }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      caller().reply({ mailboxId, messageId: draftId, text: "reply" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      caller().replyAll({ mailboxId, messageId: draftId, text: "reply all" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      caller().forward({
        mailboxId,
        messageId: draftId,
        to: ["forward@example.test"],
        note: "forward",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    await expect(
      db.email.count({ where: { teamId, mailboxSendKey: `draft:${draftId}` } }),
    ).resolves.toBe(0);
    await expect(db.mailOutbox.count({ where: { teamId } })).resolves.toBe(0);
    await expect(
      db.mailboxMessage.findUniqueOrThrow({ where: { id: draftId } }),
    ).resolves.toMatchObject({ folder: "DRAFTS", outboundEmailId: null });
    expect(mockAppendStalwartSentMessage).not.toHaveBeenCalled();
  });
});
