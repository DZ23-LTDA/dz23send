import { afterAll, describe, expect, it } from "vitest";
import { Role } from "@prisma/client";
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

const describeIntegration = integrationEnabled ? describe : describe.skip;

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

    await db.forwardingDestination.create({
      data: { teamId: team.id, email: "destination@example.test" },
    });
    await expectUniqueViolation(
      db.forwardingDestination.create({
        data: { teamId: team.id, email: "destination@example.test" },
      }),
    );

    await db.alias.create({
      data: { teamId: team.id, address: "alias@arc009.example.test" },
    });
    await expectUniqueViolation(
      db.alias.create({
        data: { teamId: team.id, address: "alias@arc009.example.test" },
      }),
    );

    await db.mailbox.create({
      data: { teamId: team.id, address: "mailbox@arc009.example.test" },
    });
    await expectUniqueViolation(
      db.mailbox.create({
        data: { teamId: team.id, address: "mailbox@arc009.example.test" },
      }),
    );
  });

  it("enforces durable message and recipient idempotency keys", async () => {
    await resetDatabase();
    const team = await createTeam({ name: "ARC-009 Delivery Team" });
    const email = await db.email.create({
      data: {
        teamId: team.id,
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

    const recipient = {
      emailId: email.id,
      teamId: team.id,
      address: "recipient@example.test",
      kind: "TO",
      attempt: 1,
      dz23MessageId: "arc009-message-id",
    };
    await db.deliveryRecipient.create({ data: recipient });
    await expectUniqueViolation(
      db.deliveryRecipient.create({ data: recipient }),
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
    await expectUniqueViolation(
      db.auditLog.create({ data: { ...audit, hash: "hash-duplicate" } }),
    );
  });

  afterAll(async () => {
    await closeIntegrationConnections();
  });
});
