import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const { sendOwnedSmtpRawEmail } = vi.hoisted(() => ({
  sendOwnedSmtpRawEmail: vi.fn(),
}));

vi.mock("./owned-smtp", () => ({ sendOwnedSmtpRawEmail }));

import { db } from "~/server/db";
import { createTeam } from "~/test/factories/core";
import {
  closeIntegrationConnections,
  integrationEnabled,
  resetDatabase,
} from "~/test/integration/helpers";
import { stageDeliveryRecipients } from "./delivery-recipients";
import { emitAuthenticatedDsn } from "./dsn-service";

const describeIntegration = integrationEnabled ? describe : describe.skip;

describeIntegration("authenticated DSN persistence", () => {
  let teamId: number;
  let emailId: string;
  let recipientId: string;

  beforeEach(async () => {
    await resetDatabase();
    sendOwnedSmtpRawEmail.mockReset();
    sendOwnedSmtpRawEmail.mockResolvedValue("<dsn-recipient@dz23.local>");

    const team = await createTeam();
    teamId = team.id;
    const apiKey = await db.apiKey.create({
      data: {
        clientId: `dsn-client-${teamId}`,
        tokenHash: "dsn-token-hash",
        partialToken: "dsn-token",
        name: "dsn integration",
        teamId,
      },
    });
    const email = await db.email.create({
      data: {
        teamId,
        apiId: apiKey.id,
        from: "Authenticated Sender <sender@example.test>",
        to: ["failed@example.net"],
        subject: "DSN integration",
        text: "not loaded by the DSN service",
        latestStatus: "SENT",
      },
    });
    emailId = email.id;
    await stageDeliveryRecipients(db, {
      emailId,
      teamId,
      attempt: 1,
      recipients: { to: ["failed@example.net"], cc: [], bcc: [] },
    });
    await db.deliveryRecipient.updateMany({
      where: { emailId, attempt: 1 },
      data: { status: "BOUNCED", errorCode: "POSTFIX_BOUNCED" },
    });
    recipientId = (
      await db.deliveryRecipient.findUniqueOrThrow({
        where: {
          emailId_address_attempt: {
            emailId,
            address: "failed@example.net",
            attempt: 1,
          },
        },
        select: { id: true },
      })
    ).id;
  });

  afterAll(async () => {
    await closeIntegrationConnections();
  });

  it("persists one emission and never loads the original body", async () => {
    await emitAuthenticatedDsn(db, {
      emailId,
      address: "failed@example.net",
      attempt: 1,
    });
    await emitAuthenticatedDsn(db, {
      emailId,
      address: "failed@example.net",
      attempt: 1,
    });

    await expect(
      db.dsnEmission.findMany({
        where: { teamId },
        select: { deliveryRecipientId: true, decision: true, teamId: true },
      }),
    ).resolves.toEqual([
      { deliveryRecipientId: recipientId, decision: "EMITTED", teamId },
    ]);
    expect(sendOwnedSmtpRawEmail).toHaveBeenCalledOnce();
    expect(sendOwnedSmtpRawEmail.mock.calls[0]?.[0]).toEqual(
      expect.objectContaining({
        envelopeFrom: "",
        to: ["sender@example.test"],
      }),
    );
  });
});
