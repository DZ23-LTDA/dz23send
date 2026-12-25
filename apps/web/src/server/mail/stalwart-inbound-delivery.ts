import { createHash } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { decryptMailboxCredential } from "./mailbox-store-crypto";
import { jmapMethodResult, StalwartJmapClient } from "./stalwart-jmap";
import { ingestAuthenticationReportFromMailbox } from "./mail-auth-report-ingestion";

export const MAX_INBOUND_MAILBOX_BYTES = 25 * 1024 * 1024;
const INBOUND_DELIVERY_LEASE_MS = 30_000;
const INBOUND_DELIVERY_WAIT_MS = 100;
const INBOUND_DELIVERY_WAIT_ATTEMPTS = 300;

export type InboundMailboxInput = {
  teamId: number;
  mailboxId: string;
  messageId: string;
  raw: string;
};

function stableMessageId(input: InboundMailboxInput) {
  const headerMessageId = input.raw
    .match(/^message-id\s*:\s*(<[^>\r\n]+>|[^\r\n]+)/im)?.[1]
    ?.trim();
  const normalized = headerMessageId || input.messageId.trim();
  if (normalized) return normalized;
  const digest = createHash("sha256").update(input.raw).digest("hex");
  return `<${digest}@dz23.local>`;
}

function waitForInboundDelivery(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

/** Imports one inbound RFC822 message into the provisioned mailbox account. */
export async function deliverInboundMailbox(
  db: PrismaClient,
  input: InboundMailboxInput,
  baseUrl?: string,
) {
  if (!Number.isSafeInteger(input.teamId) || !input.mailboxId || !input.raw) {
    throw new Error("INVALID_MAILBOX_DELIVERY");
  }
  if (Buffer.byteLength(input.raw, "utf8") > MAX_INBOUND_MAILBOX_BYTES) {
    throw new Error("MAILBOX_MESSAGE_TOO_LARGE");
  }

  const mailbox = await db.mailbox.findFirst({
    where: { id: input.mailboxId, teamId: input.teamId, enabled: true },
    select: {
      id: true,
      address: true,
      storeAccountId: true,
      storeCredentialCiphertext: true,
    },
  });
  if (!mailbox?.storeAccountId || !mailbox.storeCredentialCiphertext) {
    throw new Error("MAILBOX_STORE_NOT_CONFIGURED");
  }

  const messageId = stableMessageId(input);
  let delivery: {
    status: string;
    storeEmailId: string | null;
    updatedAt: Date;
  } | null = await db.inboundMailboxDelivery.upsert({
    where: {
      mailboxId_messageId: {
        mailboxId: mailbox.id,
        messageId,
      },
    },
    create: {
      mailboxId: mailbox.id,
      teamId: input.teamId,
      messageId,
      status: "PENDING",
    },
    update: {},
    select: { status: true, storeEmailId: true, updatedAt: true },
  });
  if (delivery.status === "COMPLETED" && delivery.storeEmailId) {
    return {
      status: "ALREADY_DELIVERED" as const,
      storeEmailId: delivery.storeEmailId,
    };
  }
  if (delivery.status === "REJECTED") {
    return { status: "ALREADY_REJECTED" as const };
  }

  let claimed = false;
  for (
    let attempt = 0;
    attempt < INBOUND_DELIVERY_WAIT_ATTEMPTS;
    attempt += 1
  ) {
    const staleBefore = new Date(Date.now() - INBOUND_DELIVERY_LEASE_MS);
    const claim = await db.inboundMailboxDelivery.updateMany({
      where: {
        mailboxId: mailbox.id,
        messageId,
        OR: [
          { status: "PENDING" },
          { status: "PROCESSING", updatedAt: { lt: staleBefore } },
        ],
      },
      data: { status: "PROCESSING" },
    });
    if (claim.count === 1) {
      claimed = true;
      break;
    }
    delivery = await db.inboundMailboxDelivery.findUnique({
      where: { mailboxId_messageId: { mailboxId: mailbox.id, messageId } },
      select: { status: true, storeEmailId: true, updatedAt: true },
    });
    if (delivery?.status === "COMPLETED" && delivery.storeEmailId) {
      return {
        status: "ALREADY_DELIVERED" as const,
        storeEmailId: delivery.storeEmailId,
      };
    }
    await waitForInboundDelivery(INBOUND_DELIVERY_WAIT_MS);
  }
  if (!claimed) throw new Error("MAILBOX_DELIVERY_IN_PROGRESS");

  try {
    const client = new StalwartJmapClient(
      decryptMailboxCredential(mailbox.storeCredentialCiphertext),
      baseUrl,
    );
    const session = await client.session();
    const accountId = session.primaryAccounts?.["urn:ietf:params:jmap:mail"] as
      string | undefined;
    if (!accountId || accountId !== mailbox.storeAccountId) {
      throw new Error("MAILBOX_STORE_IDENTITY_MISMATCH");
    }

    const mailboxes = jmapMethodResult(
      await client.call(
        ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"],
        [
          [
            "Mailbox/get",
            { accountId, ids: null, properties: ["id", "role"] },
            "inbound-mailboxes",
          ],
        ],
      ),
      "inbound-mailboxes",
    ).list as Array<{ id: string; role?: string }> | undefined;
    const inbox = mailboxes?.find((candidate) => candidate.role === "inbox");
    if (!inbox) throw new Error("MAILBOX_INBOX_NOT_FOUND");

    // Ingest before checking the JMAP duplicate. If report persistence fails
    // after a successful import, a retry must not lose the report merely
    // because the message already exists in Stalwart. The report service is
    // idempotent by tenant/type/report id, so retrying this step is safe.
    const reportIngestion = await ingestAuthenticationReportFromMailbox(
      {
        teamId: input.teamId,
        mailboxAddress: mailbox.address,
        raw: input.raw,
      },
      db,
    );

    // A report-role message that fails the bounded parser or ownership checks
    // must not be imported into the mailbox. Mark it terminally so retries do
    // not loop forever or turn malformed input into retained mailbox content.
    if (reportIngestion.status === "REJECTED") {
      await db.inboundMailboxDelivery.update({
        where: { mailboxId_messageId: { mailboxId: mailbox.id, messageId } },
        data: { status: "REJECTED" },
      });
      return {
        status: "REJECTED" as const,
        reason: reportIngestion.reason,
      };
    }

    const existing = await client.findEmailByMessageId(
      accountId,
      inbox.id,
      messageId,
    );
    if (existing) {
      await db.inboundMailboxDelivery.update({
        where: { mailboxId_messageId: { mailboxId: mailbox.id, messageId } },
        data: { status: "COMPLETED", storeEmailId: existing },
      });
      return { status: "ALREADY_DELIVERED" as const, storeEmailId: existing };
    }

    const blobId = await client.uploadBlob(
      accountId,
      Buffer.from(input.raw, "utf8"),
      "message/rfc822",
    );
    const imported = await client.importEmail(accountId, blobId, {
      [inbox.id]: true,
    });
    const created = (
      imported.created as Record<string, { id?: string }> | undefined
    )?.importedEmail;
    if (!created?.id) throw new Error("MAILBOX_STORE_IMPORT_MISSING_ID");
    await db.inboundMailboxDelivery.update({
      where: { mailboxId_messageId: { mailboxId: mailbox.id, messageId } },
      data: { status: "COMPLETED", storeEmailId: created.id },
    });
    return {
      status: "DELIVERED" as const,
      storeEmailId: created.id,
      mailboxId: mailbox.id,
      reportIngestion,
    };
  } catch (error) {
    await db.inboundMailboxDelivery.updateMany({
      where: {
        mailboxId: mailbox.id,
        messageId,
        status: "PROCESSING",
      },
      data: { status: "PENDING" },
    });
    throw error;
  }
}
