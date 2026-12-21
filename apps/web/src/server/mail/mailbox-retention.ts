import { MailboxFolder, PrismaClient } from "@prisma/client";
import { releaseMailboxQuota } from "~/server/service/mailbox-quota-service";

export const MAILBOX_TRASH_SPAM_RETENTION_DAYS = 30;

export type ExportableMailboxMessage = {
  messageId: string;
  from: string;
  to: string[];
  cc: string[];
  bcc: string[];
  subject: string;
  text: string | null;
  html: string | null;
  createdAt: Date;
  attachments?: Array<{
    filename: string;
    mimeType: string;
    bytes: Buffer;
  }>;
};

function headerValue(value: string) {
  return value.replace(/[\r\n]+/g, " ").trim();
}

function addressHeader(addresses: string[]) {
  return addresses.map(headerValue).join(", ");
}

export function mailboxMessageToEml(message: ExportableMailboxMessage) {
  const body = message.text ?? "";
  const attachments = message.attachments ?? [];
  if (attachments.length) {
    const boundary = `dz23-export-${message.messageId.replace(/[^a-z0-9]/gi, "")}`;
    const lines = [
      `Message-ID: <${headerValue(message.messageId).replace(/[<>]/g, "")}>`,
      `Date: ${message.createdAt.toUTCString()}`,
      `From: ${headerValue(message.from)}`,
      `To: ${addressHeader(message.to)}`,
      ...(message.cc.length ? [`Cc: ${addressHeader(message.cc)}`] : []),
      ...(message.bcc.length ? [`Bcc: ${addressHeader(message.bcc)}`] : []),
      `Subject: ${headerValue(message.subject)}`,
      "MIME-Version: 1.0",
      `Content-Type: multipart/mixed; boundary=${boundary}`,
      "",
      `--${boundary}`,
      "Content-Type: text/plain; charset=utf-8",
      "Content-Transfer-Encoding: 8bit",
      "",
      body,
    ];
    for (const attachment of attachments) {
      const filename = headerValue(attachment.filename).replace(/['"]/g, "_");
      lines.push(
        `--${boundary}`,
        `Content-Type: ${headerValue(attachment.mimeType)}; name="${filename}"`,
        `Content-Disposition: attachment; filename="${filename}"`,
        "Content-Transfer-Encoding: base64",
        "",
        attachment.bytes.toString("base64").replace(/(.{76})/g, "$1\r\n"),
      );
    }
    lines.push(`--${boundary}--`, "");
    return `${lines.join("\r\n")}`;
  }
  const lines = [
    `Message-ID: <${headerValue(message.messageId).replace(/[<>]/g, "")}>`,
    `Date: ${message.createdAt.toUTCString()}`,
    `From: ${headerValue(message.from)}`,
    `To: ${addressHeader(message.to)}`,
    ...(message.cc.length ? [`Cc: ${addressHeader(message.cc)}`] : []),
    ...(message.bcc.length ? [`Bcc: ${addressHeader(message.bcc)}`] : []),
    `Subject: ${headerValue(message.subject)}`,
    "MIME-Version: 1.0",
    message.html
      ? "Content-Type: multipart/alternative; boundary=dz23-export"
      : "Content-Type: text/plain; charset=utf-8",
    "",
  ];
  if (!message.html) return `${lines.join("\r\n")}${body}\r\n`;
  return `${lines.join("\r\n")}--dz23-export\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${body}\r\n--dz23-export\r\nContent-Type: text/html; charset=utf-8\r\n\r\n${message.html}\r\n--dz23-export--\r\n`;
}

export function mailboxMessagesToMbox(messages: ExportableMailboxMessage[]) {
  return [...messages]
    .sort((left, right) => left.createdAt.getTime() - right.createdAt.getTime())
    .map((message) => {
      const eml = mailboxMessageToEml(message).replace(/^From /gm, ">From ");
      return `From ${headerValue(message.from)} ${message.createdAt.toUTCString()}\n${eml.replaceAll("\r\n", "\n")}`;
    })
    .join("\n\n");
}

export function mailboxRetentionCutoff(now = new Date()) {
  return new Date(
    now.getTime() - MAILBOX_TRASH_SPAM_RETENTION_DAYS * 24 * 60 * 60 * 1000,
  );
}

export async function listPurgeableMailboxMessageIds(
  db: PrismaClient,
  now = new Date(),
) {
  const rows = await db.mailboxMessage.findMany({
    where: {
      folder: { in: [MailboxFolder.TRASH, MailboxFolder.SPAM] },
      deletedAt: { lte: mailboxRetentionCutoff(now) },
      legalHold: false,
    },
    select: { id: true, mailboxId: true },
    orderBy: { deletedAt: "asc" },
  });
  return rows;
}

export type MailboxRetentionPurgeStore = {
  deleteObject: (storageKey: string) => Promise<void>;
};

/**
 * Deletes expired trash/spam messages only after their private attachment
 * objects have been removed. The predicate is repeated in deleteMany so a
 * message restored or placed under legal hold after selection is preserved.
 */
export async function purgeMailboxRetention(
  db: PrismaClient,
  store: MailboxRetentionPurgeStore,
  now = new Date(),
  batchSize = 100,
) {
  const cutoff = mailboxRetentionCutoff(now);
  const rows = await db.mailboxMessage.findMany({
    where: {
      folder: { in: [MailboxFolder.TRASH, MailboxFolder.SPAM] },
      deletedAt: { lte: cutoff },
      legalHold: false,
    },
    select: {
      id: true,
      mailboxId: true,
      sizeBytes: true,
      attachments: { select: { storageKey: true, sizeBytes: true } },
    },
    orderBy: { deletedAt: "asc" },
    take: batchSize,
  });

  let purged = 0;
  for (const row of rows) {
    await Promise.all(
      row.attachments.map((attachment) =>
        store.deleteObject(attachment.storageKey),
      ),
    );
    const result = await db.$transaction(async (tx) => {
      const deleted = await tx.mailboxMessage.deleteMany({
        where: {
          id: row.id,
          folder: { in: [MailboxFolder.TRASH, MailboxFolder.SPAM] },
          deletedAt: { lte: cutoff },
          legalHold: false,
        },
      });
      if (deleted.count > 0) {
        await releaseMailboxQuota(tx, {
          teamId: (
            await tx.mailbox.findUniqueOrThrow({
              where: { id: row.mailboxId },
              select: { teamId: true },
            })
          ).teamId,
          mailboxId: row.mailboxId,
          bytes:
            row.sizeBytes +
            row.attachments.reduce(
              (total, attachment) => total + attachment.sizeBytes,
              0,
            ),
        });
      }
      return deleted;
    });
    purged += result.count;
  }

  return { selected: rows.length, purged, cutoff };
}
