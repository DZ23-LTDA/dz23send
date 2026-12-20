import { Prisma } from "@prisma/client";
import { db } from "~/server/db";
import { env } from "~/env";
import { logger } from "~/server/logger/log";
import { appendAuditLog } from "~/server/service/audit-log";
import { encryptMailboxCredential } from "~/server/mail/mailbox-store-crypto";
import { runMailboxProvisioningSaga } from "~/server/mail/mailbox-provisioning-saga";
import { stalwartAdminClient } from "~/server/mail/stalwart-jmap";

const MAILBOX_QUOTA_BYTES = BigInt(1073741824);

export async function createMailboxForTeam(input: {
  teamId: number;
  address: string;
  displayName?: string;
  auditContext?: Prisma.InputJsonObject;
}) {
  const address = input.address.trim().toLowerCase();
  const displayName = input.displayName?.trim() || undefined;
  const store =
    env.DZ23_MAILBOX_STORE === "stalwart" ? stalwartAdminClient() : null;
  if (env.DZ23_MAILBOX_STORE === "stalwart" && !store) {
    throw new Error("STALWART_MAILBOX_STORE_NOT_CONFIGURED");
  }

  const persist = async (storeAccount?: {
    accountId: string;
    credential: string;
  }) =>
    db.$transaction(async (tx) => {
      const mailbox = await tx.mailbox.create({
        data: {
          teamId: input.teamId,
          address,
          displayName,
          quotaBytes: MAILBOX_QUOTA_BYTES,
          quota: { create: { quotaBytes: MAILBOX_QUOTA_BYTES } },
          ...(storeAccount
            ? {
                storeAccountId: storeAccount.accountId,
                storeCredentialCiphertext: encryptMailboxCredential(
                  storeAccount.credential,
                ),
                storeProvisionedAt: new Date(),
              }
            : {}),
        },
        select: {
          id: true,
          address: true,
          displayName: true,
          quota: { select: { quotaBytes: true } },
          storeProvisionedAt: true,
        },
      });
      await appendAuditLog(tx, {
        teamId: input.teamId,
        action: "MAILBOX_CREATED",
        resourceType: "Mailbox",
        resourceId: mailbox.id,
        details: {
          ...input.auditContext,
          mailboxId: mailbox.id,
          address: mailbox.address,
          provisionedInStore: Boolean(storeAccount),
        },
        after: {
          id: mailbox.id,
          address: mailbox.address,
          displayName: mailbox.displayName,
          quotaBytes: (mailbox.quota?.quotaBytes ?? 0n).toString(),
          storeProvisionedAt: mailbox.storeProvisionedAt?.toISOString() ?? null,
        },
      });
      return mailbox;
    });

  if (store) {
    try {
      return await runMailboxProvisioningSaga({
        store,
        address,
        quotaBytes: MAILBOX_QUOTA_BYTES,
        provisioningKey: `team:${input.teamId}:address:${address}`,
        persist: (storeAccount) => persist(storeAccount),
        onCompensationFailure: (error, storeAccount) => {
          logger.error(
            { err: error, accountId: storeAccount.accountId },
            "Mailbox provisioning compensation failed",
          );
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        throw new Error("MAILBOX_ALREADY_EXISTS");
      }
      throw new Error("MAILBOX_PROVISIONING_FAILED", { cause: error });
    }
  }

  try {
    return await persist();
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      throw new Error("MAILBOX_ALREADY_EXISTS");
    }
    throw error;
  }
}
