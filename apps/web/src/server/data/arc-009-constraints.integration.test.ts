import { afterAll, describe, expect, it } from "vitest";
import {
  ApiPermission,
  Plan,
  ProductModule,
  Role,
  SuppressionReason,
} from "@prisma/client";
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
import { reserveMailboxQuota } from "~/server/service/mailbox-quota-service";

const describeIntegration = integrationEnabled
  ? describe.sequential
  : describe.skip;

async function expectUniqueViolation(operation: Promise<unknown>) {
  await expect(operation).rejects.toMatchObject({ code: "P2002" });
}

describeIntegration("ARC-009 canonical database constraints", () => {
  it("enforces identity, tenant, domain, DKIM, alias, and mailbox uniqueness", async () => {
    await resetDatabase();
    const user = await createUser({ email: "arc009-owner@example.test" });
    const team = await createTeam({ name: "ARC-009 Team" });
    const otherTeam = await createTeam({ name: "ARC-009 Other Team" });
    await attachUserToTeam(user.id, team.id);

    await db.apiIdempotencyRecord.create({
      data: {
        teamId: team.id,
        idempotencyKey: "arc009-owned-idempotency",
        bodyHash: "arc009-body-hash",
        emailIds: [],
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    await expect(
      db.apiIdempotencyRecord.create({
        data: {
          teamId: 999_999_999,
          idempotencyKey: "arc009-orphan-idempotency",
          bodyHash: "arc009-orphan-body-hash",
          emailIds: [],
          expiresAt: new Date(Date.now() + 60_000),
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });

    await expectUniqueViolation(
      db.user.create({
        data: { email: user.email!, isBetaUser: true, isWaitlisted: false },
      }),
    );
    await expectUniqueViolation(
      db.teamUser.create({
        data: { userId: user.id, teamId: team.id, role: Role.ADMIN },
      }),
    );

    const domain = await db.domain.create({
      data: {
        name: "arc009.example.test",
        teamId: team.id,
        publicKey: "public-key",
      },
    });
    const otherDomain = await db.domain.create({
      data: {
        name: "foreign-domain.arc009.example.test",
        teamId: otherTeam.id,
        publicKey: "foreign-public-key",
      },
    });
    const verification = await db.domainVerification.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        tokenHash: "arc009-domain-token-hash",
      },
    });
    expect(verification.teamId).toBe(team.id);
    await expect(
      db.domainVerification.create({
        data: {
          teamId: team.id,
          domainId: otherDomain.id,
          tokenHash: "arc009-cross-tenant-domain-token-hash",
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expectUniqueViolation(
      db.domain.create({
        data: {
          name: domain.name,
          teamId: otherTeam.id,
          publicKey: "other-public-key",
        },
      }),
    );

    await db.dkimKey.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        selector: "arc009",
        version: 1,
        publicKey: "dkim-public",
        privateKeyCiphertext: "ciphertext",
      },
    });
    await expectUniqueViolation(
      db.dkimKey.create({
        data: {
          teamId: team.id,
          domainId: domain.id,
          selector: "arc009",
          version: 1,
          publicKey: "dkim-public-duplicate",
          privateKeyCiphertext: "ciphertext-duplicate",
        },
      }),
    );

    await db.cumulatedMetrics.create({
      data: { teamId: team.id, domainId: domain.id },
    });
    await expect(
      db.cumulatedMetrics.create({
        data: { teamId: team.id, domainId: otherDomain.id },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    const foreignApiKey = await db.apiKey.create({
      data: {
        teamId: otherTeam.id,
        clientId: "arc009-foreign-client",
        tokenHash: "foreign-argon2id-hash",
        partialToken: "foreign",
        name: "ARC-009 foreign key",
        permission: ApiPermission.MCP_READ,
      },
    });
    await db.campaign.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        name: "ARC-009 owned campaign",
        from: "sender@arc009.example.test",
        cc: [],
        bcc: [],
        replyTo: [],
        subject: "ARC-009 owned campaign",
      },
    });
    await expect(
      db.campaign.create({
        data: {
          teamId: team.id,
          domainId: otherDomain.id,
          name: "ARC-009 cross-tenant campaign",
          from: "sender@arc009.example.test",
          cc: [],
          bcc: [],
          replyTo: [],
          subject: "ARC-009 cross-tenant campaign",
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    await db.email.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        from: "sender@arc009.example.test",
        to: ["recipient@example.test"],
        replyTo: [],
        cc: [],
        bcc: [],
        subject: "ARC-009 owned email",
      },
    });
    await expect(
      db.email.create({
        data: {
          teamId: team.id,
          domainId: otherDomain.id,
          from: "cross-tenant@arc009.example.test",
          to: ["recipient@example.test"],
          replyTo: [],
          cc: [],
          bcc: [],
          subject: "ARC-009 cross-tenant email",
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      db.email.create({
        data: {
          teamId: team.id,
          domainId: domain.id,
          apiId: foreignApiKey.id,
          from: "foreign-api-key@arc009.example.test",
          to: ["recipient@example.test"],
          replyTo: [],
          cc: [],
          bcc: [],
          subject: "ARC-009 foreign API key",
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    await db.mailAuthReport.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        type: "DMARC",
        reportId: "arc009-mail-auth-report",
        organizationName: "ARC-009 report source",
        periodStart: new Date("2026-12-01T00:00:00.000Z"),
        periodEnd: new Date("2026-12-02T00:00:00.000Z"),
        summary: { resultCounts: { pass: 1 } },
      },
    });
    await expect(
      db.mailAuthReport.create({
        data: {
          teamId: team.id,
          domainId: otherDomain.id,
          type: "TLS_RPT",
          reportId: "arc009-cross-tenant-mail-auth-report",
          organizationName: "cross-tenant report source",
          periodStart: new Date("2026-12-01T00:00:00.000Z"),
          periodEnd: new Date("2026-12-02T00:00:00.000Z"),
          summary: { resultCounts: { fail: 1 } },
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      db.dkimKey.create({
        data: {
          teamId: team.id,
          domainId: otherDomain.id,
          selector: "foreign-selector",
          version: 1,
          publicKey: "foreign-dkim-public-key",
          privateKeyCiphertext: "foreign-dkim-ciphertext",
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });

    const destination = await db.forwardingDestination.create({
      data: { teamId: team.id, email: "destination@example.test" },
    });
    await db.destinationVerification.create({
      data: {
        teamId: team.id,
        destinationId: destination.id,
        tokenHash: "arc009-destination-token-hash",
      },
    });
    await expectUniqueViolation(
      db.forwardingDestination.create({
        data: { teamId: team.id, email: "destination@example.test" },
      }),
    );

    const alias = await db.alias.create({
      data: { teamId: team.id, address: "alias@arc009.example.test" },
    });
    await expectUniqueViolation(
      db.alias.create({
        data: { teamId: team.id, address: "alias@arc009.example.test" },
      }),
    );

    const foreignDestination = await db.forwardingDestination.create({
      data: { teamId: otherTeam.id, email: "foreign-destination@example.test" },
    });
    await expect(
      db.destinationVerification.create({
        data: {
          teamId: team.id,
          destinationId: foreignDestination.id,
          tokenHash: "arc009-cross-tenant-destination-token-hash",
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    const foreignAlias = await db.alias.create({
      data: {
        teamId: otherTeam.id,
        address: "foreign-alias@arc009.example.test",
      },
    });
    await db.routingRule.create({
      data: {
        teamId: team.id,
        aliasId: alias.id,
        destinationId: destination.id,
        precedence: 0,
      },
    });
    await expect(
      db.routingRule.create({
        data: {
          teamId: team.id,
          aliasId: alias.id,
          destinationId: foreignDestination.id,
          precedence: 1,
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      db.aliasDestination.create({
        data: {
          aliasId: alias.id,
          destinationId: foreignDestination.id,
          teamId: team.id,
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      db.aliasDestination.create({
        data: {
          aliasId: foreignAlias.id,
          destinationId: destination.id,
          teamId: otherTeam.id,
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    const foreignDelivery = await db.forwardingDelivery.create({
      data: {
        messageId: "arc009-foreign-forwarding-message",
        teamId: otherTeam.id,
        destinationId: foreignDestination.id,
        destinationTeamId: otherTeam.id,
      },
    });
    await expect(
      db.forwardingDelivery.create({
        data: {
          messageId: "arc009-cross-tenant-forwarding-message",
          teamId: team.id,
          destinationId: foreignDestination.id,
          destinationTeamId: team.id,
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      db.forwardingQuotaReservation.create({
        data: {
          deliveryId: foreignDelivery.id,
          teamId: team.id,
          messageId: "arc009-foreign-forwarding-message",
          destinationId: foreignDestination.id,
          date: "2026-12-24",
          units: 1,
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });

    const mailbox = await db.mailbox.create({
      data: { teamId: team.id, address: "mailbox@arc009.example.test" },
    });
    const otherMailbox = await db.mailbox.create({
      data: { teamId: otherTeam.id, address: mailbox.address },
    });
    expect(otherMailbox.teamId).not.toBe(mailbox.teamId);
    await db.mailboxImportRun.create({
      data: {
        mailboxId: mailbox.id,
        teamId: mailbox.teamId,
        sourceFingerprint: "arc009-mailbox-import",
        sourceFolder: "INBOX",
      },
    });
    await expect(
      db.mailboxImportRun.create({
        data: {
          mailboxId: mailbox.id,
          teamId: otherMailbox.teamId,
          sourceFingerprint: "arc009-cross-mailbox-import",
          sourceFolder: "INBOX",
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    await db.mailboxQuota.create({
      data: { mailboxId: mailbox.id, teamId: mailbox.teamId },
    });
    await expectUniqueViolation(
      db.mailboxQuota.create({
        data: { mailboxId: mailbox.id, teamId: mailbox.teamId },
      }),
    );
    await db.inboundMailboxDelivery.create({
      data: {
        mailboxId: mailbox.id,
        teamId: mailbox.teamId,
        messageId: "arc009-inbound-message",
      },
    });
    await expect(
      db.inboundMailboxDelivery.create({
        data: {
          mailboxId: mailbox.id,
          teamId: otherMailbox.teamId,
          messageId: "arc009-inbound-cross-tenant",
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      db.mailboxQuota.findUnique({ where: { mailboxId: mailbox.id } }),
    ).resolves.toMatchObject({
      quotaBytes: 1_073_741_824n,
      usedBytes: 0n,
    });
    await expectUniqueViolation(
      db.mailbox.create({
        data: { teamId: team.id, address: "mailbox@arc009.example.test" },
      }),
    );

    await db.searchIndexState.create({
      data: { mailboxId: mailbox.id, teamId: mailbox.teamId },
    });
    await expectUniqueViolation(
      db.searchIndexState.create({
        data: { mailboxId: mailbox.id, teamId: mailbox.teamId },
      }),
    );
    await expect(
      db.searchIndexState.create({
        data: { mailboxId: mailbox.id, teamId: otherMailbox.teamId },
      }),
    ).rejects.toMatchObject({ code: "P2003" });

    const message = await db.mailboxMessage.create({
      data: {
        mailboxId: mailbox.id,
        teamId: mailbox.teamId,
        messageId: "arc009-mailbox-message",
        threadId: "arc009-thread",
        from: "sender@example.test",
        to: [mailbox.address],
        cc: [],
        bcc: [],
        subject: "ARC-009 mailbox message",
      },
    });
    await expect(
      db.mailboxMessage.create({
        data: {
          mailboxId: mailbox.id,
          teamId: otherMailbox.teamId,
          messageId: "arc009-mailbox-message-cross-tenant",
          threadId: "arc009-cross-tenant-thread",
          from: "sender@example.test",
          to: [mailbox.address],
          cc: [],
          bcc: [],
          subject: "ARC-009 cross-tenant mailbox message",
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expectUniqueViolation(
      db.mailboxMessage.create({
        data: {
          mailboxId: mailbox.id,
          teamId: mailbox.teamId,
          messageId: message.messageId,
          threadId: "arc009-thread-duplicate",
          from: "sender@example.test",
          to: [mailbox.address],
          cc: [],
          bcc: [],
          subject: "duplicate message id",
        },
      }),
    );

    const otherLabel = await db.mailboxLabel.create({
      data: { mailboxId: otherMailbox.id, name: "foreign-label" },
    });
    const label = await db.mailboxLabel.create({
      data: { mailboxId: mailbox.id, name: "inbox-label" },
    });
    await db.mailboxMessageLabel.create({
      data: { messageId: message.id, labelId: label.id, mailboxId: mailbox.id },
    });
    await expect(
      db.mailboxMessageLabel.create({
        data: {
          messageId: message.id,
          labelId: otherLabel.id,
          mailboxId: mailbox.id,
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });

    await db.mailboxMessageAttachment.create({
      data: {
        messageId: message.id,
        mailboxId: mailbox.id,
        filename: "same-mailbox.txt",
        mimeType: "text/plain",
        sizeBytes: 1,
        storageKey: "arc009/same-mailbox.txt",
      },
    });
    await expect(
      db.mailboxMessageAttachment.create({
        data: {
          messageId: message.id,
          mailboxId: otherMailbox.id,
          filename: "cross-mailbox.txt",
          mimeType: "text/plain",
          sizeBytes: 1,
          storageKey: "arc009/cross-mailbox.txt",
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
  });

  it("enforces durable message and recipient idempotency keys", async () => {
    await resetDatabase();
    const team = await createTeam({ name: "ARC-009 Delivery Team" });
    const domain = await db.domain.create({
      data: {
        name: "delivery.arc009.example.test",
        teamId: team.id,
        publicKey: "delivery-domain-public-key",
      },
    });
    const email = await db.email.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        mailboxSendKey: "arc009-send-key",
        from: "sender@arc009.example.test",
        to: ["recipient@example.test"],
        replyTo: [],
        cc: [],
        bcc: [],
        subject: "ARC-009",
      },
    });
    await expectUniqueViolation(
      db.email.create({
        data: {
          teamId: team.id,
          mailboxSendKey: email.mailboxSendKey!,
          from: "sender@arc009.example.test",
          to: ["recipient@example.test"],
          replyTo: [],
          cc: [],
          bcc: [],
          subject: "duplicate",
        },
      }),
    );

    const recipientData = {
      emailId: email.id,
      teamId: team.id,
      address: "recipient@example.test",
      kind: "TO",
      attempt: 1,
      dz23MessageId: "arc009-message-id",
    };
    const recipient = await db.deliveryRecipient.create({
      data: recipientData,
    });
    await expectUniqueViolation(
      db.deliveryRecipient.create({ data: recipientData }),
    );

    await db.mailOutbox.create({
      data: {
        emailId: email.id,
        teamId: team.id,
        region: "local",
        transactional: true,
        payload: { test: true },
      },
    });
    await expectUniqueViolation(
      db.mailOutbox.create({
        data: {
          emailId: email.id,
          teamId: team.id,
          region: "local",
          transactional: true,
          payload: { duplicate: true },
        },
      }),
    );

    const otherTeam = await createTeam({ name: "ARC-009 Outbox Other Team" });
    const otherDomain = await db.domain.create({
      data: {
        name: "other.arc009.example.test",
        teamId: otherTeam.id,
        publicKey: "other-domain-public-key",
      },
    });
    const otherEmail = await db.email.create({
      data: {
        teamId: otherTeam.id,
        domainId: otherDomain.id,
        mailboxSendKey: "arc009-foreign-send-key",
        from: "foreign-sender@other.example.test",
        to: ["recipient@example.test"],
        replyTo: [],
        cc: [],
        bcc: [],
        subject: "foreign tenant email",
      },
    });
    const foreignRecipient = await db.deliveryRecipient.create({
      data: {
        emailId: otherEmail.id,
        teamId: otherTeam.id,
        address: "foreign-recipient@other.example.test",
        kind: "TO",
        attempt: 1,
        dz23MessageId: "arc009-foreign-recipient",
      },
    });
    await db.emailEvent.create({
      data: {
        emailId: email.id,
        teamId: team.id,
        status: "QUEUED",
      },
    });
    await expect(
      db.emailEvent.create({
        data: {
          emailId: otherEmail.id,
          teamId: team.id,
          status: "FAILED",
          data: { reason: "arc009-cross-tenant-event" },
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      db.deliveryRecipient.create({
        data: {
          emailId: otherEmail.id,
          teamId: team.id,
          address: "cross-tenant-recipient@other.example.test",
          kind: "TO",
          attempt: 1,
          dz23MessageId: "arc009-cross-tenant-recipient",
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      db.dsnEmission.create({
        data: {
          deliveryRecipientId: foreignRecipient.id,
          emailId: email.id,
          teamId: team.id,
          attempt: 1,
          decision: "BOUNCE",
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      db.emailQuotaReservation.create({
        data: {
          emailId: otherEmail.id,
          teamId: team.id,
          domainId: otherDomain.id,
          date: "2026-12-24",
          type: "TRANSACTIONAL",
          units: 1,
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    const quotaEmail = await db.email.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        mailboxSendKey: "arc009-quota-send-key",
        from: "quota-sender@example.test",
        to: ["recipient@example.test"],
        replyTo: [],
        cc: [],
        bcc: [],
        subject: "quota tenant boundary",
      },
    });
    await expect(
      db.emailQuotaReservation.create({
        data: {
          emailId: quotaEmail.id,
          teamId: team.id,
          domainId: otherDomain.id,
          date: "2026-12-24",
          type: "TRANSACTIONAL",
          units: 1,
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      db.dailyEmailUsage.create({
        data: {
          teamId: team.id,
          domainId: otherDomain.id,
          date: "2026-12-24",
          type: "TRANSACTIONAL",
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      db.dsnEmission.create({
        data: {
          deliveryRecipientId: recipient.id,
          emailId: otherEmail.id,
          teamId: team.id,
          attempt: 1,
          decision: "BOUNCE",
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      db.mailOutbox.create({
        data: {
          emailId: otherEmail.id,
          teamId: team.id,
          region: "local",
          transactional: true,
          payload: { crossTenant: true },
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
  });

  it("reserves mailbox quota atomically and remains tenant-scoped", async () => {
    await resetDatabase();
    const owner = await createUser({
      email: "arc009-quota-owner@example.test",
    });
    const team = await createTeam({ name: "ARC-009 Quota Team" });
    const otherTeam = await createTeam({ name: "ARC-009 Quota Other Team" });
    await attachUserToTeam(owner.id, team.id);
    const mailbox = await db.mailbox.create({
      data: { teamId: team.id, address: "quota@arc009.example.test" },
    });
    const otherMailbox = await db.mailbox.create({
      data: { teamId: otherTeam.id, address: "quota@other.example.test" },
    });
    await expect(
      db.mailboxQuota.create({
        data: {
          mailboxId: mailbox.id,
          teamId: otherTeam.id,
          quotaBytes: 100n,
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    await db.mailboxQuota.create({
      data: { mailboxId: mailbox.id, teamId: mailbox.teamId, quotaBytes: 100n },
    });
    await db.mailboxQuota.create({
      data: {
        mailboxId: otherMailbox.id,
        teamId: otherMailbox.teamId,
        quotaBytes: 100n,
      },
    });

    const results = await Promise.allSettled([
      reserveMailboxQuota(db, {
        teamId: team.id,
        mailboxId: mailbox.id,
        bytes: 80,
      }),
      reserveMailboxQuota(db, {
        teamId: team.id,
        mailboxId: mailbox.id,
        bytes: 80,
      }),
    ]);
    expect(
      results.filter((result) => result.status === "fulfilled"),
    ).toHaveLength(1);
    expect(
      results.filter((result) => result.status === "rejected"),
    ).toHaveLength(1);
    await expect(
      db.mailboxQuota.findUnique({ where: { mailboxId: mailbox.id } }),
    ).resolves.toMatchObject({ usedBytes: 80n, quotaBytes: 100n });

    await expect(
      reserveMailboxQuota(db, {
        teamId: team.id,
        mailboxId: otherMailbox.id,
        bytes: 1,
      }),
    ).rejects.toThrow("MAILBOX_QUOTA_EXCEEDED");
    await expect(
      db.mailboxQuota.findUnique({ where: { mailboxId: otherMailbox.id } }),
    ).resolves.toMatchObject({ usedBytes: 0n });

    const lazyMailbox = await db.mailbox.create({
      data: { teamId: team.id, address: "lazy-quota@arc009.example.test" },
    });
    await reserveMailboxQuota(db, {
      teamId: team.id,
      mailboxId: lazyMailbox.id,
      bytes: 1024,
    });
    await expect(
      db.mailboxQuota.findUnique({ where: { mailboxId: lazyMailbox.id } }),
    ).resolves.toMatchObject({
      quotaBytes: 1_073_741_824n,
      usedBytes: 1024n,
      teamId: team.id,
    });
  });

  it("keeps quarantine records tenant-owned and idempotent", async () => {
    await resetDatabase();
    const team = await createTeam({ name: "ARC-009 Quarantine Team" });
    const otherTeam = await createTeam({
      name: "ARC-009 Quarantine Other Team",
    });

    const item = await db.quarantineItem.create({
      data: {
        teamId: team.id,
        messageId: "arc009-quarantine-message",
        recipient: "review@arc009.example.test",
        remoteAddress: "192.0.2.10",
        mailFrom: "sender@example.test",
        raw: "Subject: quarantined\r\n\r\nbody",
        reason: "ARC-009 fixture review",
      },
    });
    await expect(
      db.quarantineItem.create({
        data: {
          teamId: team.id,
          messageId: item.messageId,
          recipient: item.recipient,
          remoteAddress: item.remoteAddress,
          raw: item.raw,
          reason: item.reason,
        },
      }),
    ).rejects.toMatchObject({ code: "P2002" });
    await expect(
      db.quarantineItem.create({
        data: {
          teamId: otherTeam.id,
          messageId: item.messageId,
          recipient: item.recipient,
          remoteAddress: item.remoteAddress,
          raw: item.raw,
          reason: item.reason,
        },
      }),
    ).resolves.toMatchObject({ teamId: otherTeam.id });
    await expect(
      db.quarantineItem.create({
        data: {
          teamId: 999_999_999,
          messageId: "arc009-quarantine-orphan",
          recipient: item.recipient,
          remoteAddress: item.remoteAddress,
          raw: item.raw,
          reason: item.reason,
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
  });

  it("rejects cross-tenant compound links in forwarding and mailbox projections", async () => {
    await resetDatabase();
    const team = await createTeam({ name: "ARC-009 Compound Team" });
    const otherTeam = await createTeam({ name: "ARC-009 Compound Other Team" });

    const foreignDestination = await db.forwardingDestination.create({
      data: { teamId: otherTeam.id, email: "foreign@compound.example.test" },
    });
    await expect(
      db.destinationVerification.create({
        data: {
          teamId: team.id,
          destinationId: foreignDestination.id,
          tokenHash: "compound-token-hash",
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });

    const foreignAlias = await db.alias.create({
      data: {
        teamId: otherTeam.id,
        address: "foreign-alias@compound.example.test",
      },
    });
    await expect(
      db.routingRule.create({
        data: {
          teamId: team.id,
          aliasId: foreignAlias.id,
          destinationId: foreignDestination.id,
          precedence: 1,
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });

    const foreignMailbox = await db.mailbox.create({
      data: {
        teamId: otherTeam.id,
        address: "foreign-mailbox@compound.example.test",
      },
    });
    await expect(
      db.mailboxImportRun.create({
        data: {
          teamId: team.id,
          mailboxId: foreignMailbox.id,
          sourceFingerprint: "foreign-source",
          sourceFolder: "INBOX",
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      db.searchIndexState.create({
        data: { teamId: team.id, mailboxId: foreignMailbox.id },
      }),
    ).rejects.toMatchObject({ code: "P2003" });

    const mailbox = await db.mailbox.create({
      data: { teamId: team.id, address: "owner@compound.example.test" },
    });
    const message = await db.mailboxMessage.create({
      data: {
        teamId: team.id,
        mailboxId: mailbox.id,
        messageId: "compound-message",
        threadId: "compound-thread",
        from: "sender@compound.example.test",
        to: [mailbox.address],
        cc: [],
        bcc: [],
        subject: "compound tenant boundary",
      },
    });
    const foreignLabel = await db.mailboxLabel.create({
      data: { mailboxId: foreignMailbox.id, name: "Foreign" },
    });
    await expect(
      db.mailboxMessageLabel.create({
        data: {
          messageId: message.id,
          labelId: foreignLabel.id,
          mailboxId: mailbox.id,
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
  });

  it("keeps audit sequence unique per tenant", async () => {
    await resetDatabase();
    const team = await createTeam({ name: "ARC-009 Audit Team" });
    const audit = {
      teamId: team.id,
      sequence: 1n,
      action: "CREATE",
      resourceType: "arc009",
      hash: "hash-1",
    };
    await db.auditLog.create({ data: audit });
    await expect(
      db.auditLog.create({ data: { ...audit, hash: "hash-duplicate" } }),
    ).rejects.toThrow(/Unique constraint failed|AuditLog is append-only/);
  });

  it("rejects direct audit updates and deletes at the database boundary", async () => {
    await resetDatabase();
    const team = await createTeam({ name: "ARC-009 Append-Only Team" });
    const row = await db.auditLog.create({
      data: {
        teamId: team.id,
        sequence: 1n,
        action: "CREATE",
        resourceType: "arc009",
        hash: "hash-append-only",
      },
    });

    await expect(
      db.auditLog.update({
        where: { id: row.id },
        data: { action: "TAMPERED" },
      }),
    ).rejects.toThrow("AuditLog is append-only");
    await expect(db.auditLog.delete({ where: { id: row.id } })).rejects.toThrow(
      "AuditLog is append-only",
    );
  });

  it("rejects direct billing ledger updates and deletes", async () => {
    await resetDatabase();
    const team = await createTeam({ name: "ARC-009 Ledger Team" });
    const row = await db.billingLedgerEntry.create({
      data: {
        teamId: team.id,
        source: "manual",
        sourceId: "arc009-payment",
        kind: "PAYMENT_CONFIRMED",
        idempotencyKey: "arc009-ledger-key",
        amountCents: 1000,
      },
    });

    await expect(
      db.billingLedgerEntry.update({
        where: { id: row.id },
        data: { amountCents: 1 },
      }),
    ).rejects.toThrow("BillingLedgerEntry is append-only");
    await expect(
      db.billingLedgerEntry.delete({ where: { id: row.id } }),
    ).rejects.toThrow("BillingLedgerEntry is append-only");
  });

  it("enforces API, SMTP, suppression, Stripe, and webhook delivery keys", async () => {
    await resetDatabase();
    const team = await createTeam({ name: "ARC-009 Security Team" });
    const otherTeam = await createTeam({ name: "ARC-009 Security Other Team" });
    const domain = await db.domain.create({
      data: {
        name: "security.arc009.example.test",
        teamId: team.id,
        publicKey: "security-domain-public-key",
      },
    });
    const otherDomain = await db.domain.create({
      data: {
        name: "foreign-security.arc009.example.test",
        teamId: otherTeam.id,
        publicKey: "foreign-security-domain-public-key",
      },
    });

    await db.apiKey.create({
      data: {
        teamId: team.id,
        domainId: domain.id,
        clientId: "arc009-client",
        tokenHash: "argon2id-hash",
        partialToken: "arc009",
        name: "ARC-009 key",
        permission: ApiPermission.MCP_READ,
      },
    });
    await expectUniqueViolation(
      db.apiKey.create({
        data: {
          teamId: team.id,
          clientId: "arc009-client",
          tokenHash: "different-hash",
          partialToken: "different",
          name: "duplicate",
        },
      }),
    );
    await expect(
      db.apiKey.create({
        data: {
          teamId: team.id,
          domainId: otherDomain.id,
          clientId: "arc009-cross-tenant-domain-client",
          tokenHash: "cross-tenant-hash",
          partialToken: "cross-tenant",
          name: "cross-tenant domain key",
          permission: ApiPermission.SENDING,
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });

    await db.smtpCredential.create({
      data: {
        teamId: team.id,
        name: "ARC-009 SMTP",
        username: "arc009-smtp",
        secretHash: "scrypt-hash",
        partialSecret: "arc009",
      },
    });
    await expectUniqueViolation(
      db.smtpCredential.create({
        data: {
          teamId: team.id,
          name: "duplicate",
          username: "arc009-smtp",
          secretHash: "different-hash",
          partialSecret: "different",
        },
      }),
    );

    await db.suppressionList.create({
      data: {
        teamId: team.id,
        email: "suppressed@example.test",
        reason: SuppressionReason.MANUAL,
      },
    });
    await expectUniqueViolation(
      db.suppressionList.create({
        data: {
          teamId: team.id,
          email: "suppressed@example.test",
          reason: SuppressionReason.COMPLAINT,
        },
      }),
    );

    await db.stripeEvent.create({
      data: { eventId: "arc009-stripe-event", eventType: "invoice.paid" },
    });
    await expectUniqueViolation(
      db.stripeEvent.create({
        data: { eventId: "arc009-stripe-event", eventType: "invoice.failed" },
      }),
    );

    const webhook = await db.webhook.create({
      data: {
        teamId: team.id,
        url: "https://webhook.example.test/dz23",
        secret: "test-secret",
        eventTypes: ["email.sent"],
      },
    });
    await db.webhookCall.create({
      data: {
        webhookId: webhook.id,
        teamId: team.id,
        eventId: "arc009-webhook-event",
        type: "email.sent",
        payload: "{}",
      },
    });
    await expectUniqueViolation(
      db.webhookCall.create({
        data: {
          webhookId: webhook.id,
          teamId: team.id,
          eventId: "arc009-webhook-event",
          type: "email.sent",
          payload: "{}",
        },
      }),
    );

    const foreignWebhook = await db.webhook.create({
      data: {
        teamId: otherTeam.id,
        url: "https://foreign-webhook.example.test/dz23",
        secret: "foreign-test-secret",
        eventTypes: ["email.sent"],
      },
    });
    await expect(
      db.webhookCall.create({
        data: {
          webhookId: foreignWebhook.id,
          teamId: team.id,
          eventId: "arc009-cross-tenant-webhook-event",
          type: "email.sent",
          payload: "{}",
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
  });

  it("enforces commercial catalog, entitlement, payment, and usage boundaries", async () => {
    await resetDatabase();
    const team = await createTeam({ name: "ARC-009 Billing Team" });
    const otherTeam = await createTeam({ name: "ARC-009 Billing Other Team" });
    const catalog = await db.planCatalogVersion.create({
      data: {
        version: 9009,
        effectiveFrom: new Date("2026-12-25T00:00:00.000Z"),
        entries: {
          create: {
            plan: Plan.BASIC,
            stripePriceId: "price_arc009_basic",
            monthlyPriceCents: 1900,
            includedUnits: 1000,
            unitPriceCents: 2,
          },
        },
      },
    });
    await expectUniqueViolation(
      db.planCatalogEntry.create({
        data: {
          catalogVersionId: catalog.id,
          plan: Plan.BASIC,
          stripePriceId: "price_arc009_duplicate",
          monthlyPriceCents: 2000,
          includedUnits: 1000,
          unitPriceCents: 2,
        },
      }),
    );

    // createTeam seeds one entitlement per module; update the canonical row
    // before asserting that a second row is rejected by the composite key.
    await db.teamModuleEntitlement.update({
      where: {
        teamId_module: { teamId: team.id, module: ProductModule.MAILBOX },
      },
      data: { enabled: true },
    });
    await db.teamModuleEntitlement.update({
      where: {
        teamId_module: {
          teamId: otherTeam.id,
          module: ProductModule.MAILBOX,
        },
      },
      data: { enabled: true },
    });
    await expectUniqueViolation(
      db.teamModuleEntitlement.create({
        data: {
          teamId: team.id,
          module: ProductModule.MAILBOX,
          enabled: false,
        },
      }),
    );
    await expect(
      db.teamModuleEntitlement.create({
        data: {
          teamId: 999_999_999,
          module: ProductModule.SEND,
          enabled: true,
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });

    await db.subscription.create({
      data: {
        id: "arc009-subscription",
        teamId: team.id,
        status: "active",
        priceId: "price_arc009_basic",
        priceIds: ["price_arc009_basic"],
        catalogVersionId: catalog.id,
      },
    });
    await expect(
      db.subscription.create({
        data: {
          id: "arc009-invalid-team-subscription",
          teamId: 999_999_999,
          status: "active",
          priceId: "price_arc009_basic",
          priceIds: ["price_arc009_basic"],
          catalogVersionId: catalog.id,
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
    await expect(
      db.subscription.create({
        data: {
          id: "arc009-invalid-catalog-subscription",
          teamId: team.id,
          status: "active",
          priceId: "price_arc009_basic",
          priceIds: ["price_arc009_basic"],
          catalogVersionId: "missing-catalog",
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });

    await db.manualPayment.create({
      data: {
        teamId: team.id,
        reference: "arc009-manual-payment",
        amountCents: 1900,
        plan: Plan.BASIC,
        modules: [ProductModule.SEND, ProductModule.MAILBOX],
        periodStart: new Date("2026-12-25T00:00:00.000Z"),
        periodEnd: new Date("2027-01-25T00:00:00.000Z"),
      },
    });
    await expectUniqueViolation(
      db.manualPayment.create({
        data: {
          teamId: otherTeam.id,
          reference: "arc009-manual-payment",
          amountCents: 1900,
          plan: Plan.BASIC,
          modules: [ProductModule.SEND],
          periodStart: new Date("2026-12-25T00:00:00.000Z"),
          periodEnd: new Date("2027-01-25T00:00:00.000Z"),
        },
      }),
    );
    await expect(
      db.manualPayment.create({
        data: {
          teamId: 999_999_999,
          reference: "arc009-invalid-manual-payment",
          amountCents: 1900,
          plan: Plan.BASIC,
          modules: [ProductModule.SEND],
          periodStart: new Date("2026-12-25T00:00:00.000Z"),
          periodEnd: new Date("2027-01-25T00:00:00.000Z"),
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });

    await db.usageEvent.create({
      data: {
        teamId: team.id,
        idempotencyKey: "arc009-usage-key",
        operation: "send",
        units: 1,
      },
    });
    await expectUniqueViolation(
      db.usageEvent.create({
        data: {
          teamId: team.id,
          idempotencyKey: "arc009-usage-key",
          operation: "send",
          units: 2,
        },
      }),
    );
    await db.usageEvent.create({
      data: {
        teamId: otherTeam.id,
        idempotencyKey: "arc009-usage-key",
        operation: "send",
        units: 1,
      },
    });
    await expect(
      db.usageEvent.create({
        data: {
          teamId: 999_999_999,
          idempotencyKey: "arc009-invalid-usage",
          operation: "send",
          units: 1,
        },
      }),
    ).rejects.toMatchObject({ code: "P2003" });
  });

  afterAll(async () => {
    await closeIntegrationConnections();
  });
});
