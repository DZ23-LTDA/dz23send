import { MailboxFolder, type Prisma } from "@prisma/client";
import { db } from "~/server/db";
import { appendAuditLog } from "~/server/service/audit-log";
import { normalizeMailboxSearchText } from "~/server/mail/mailbox-search";

export type MailboxMessageQuery = {
  mailboxId: string;
  folder?: MailboxFolder;
  search?: string;
  isRead?: boolean;
  isStarred?: boolean;
  labelId?: string;
  page: number;
  limit: number;
};

type MailboxAuditContext = Prisma.InputJsonObject;

export async function listPublicMailboxes(teamId: number) {
  const mailboxes = await db.mailbox.findMany({
    where: { teamId, enabled: true },
    select: {
      id: true,
      address: true,
      displayName: true,
      quotaBytes: true,
      storeProvisionedAt: true,
    },
    orderBy: { address: "asc" },
  });
  return mailboxes.map((mailbox) => ({
    ...mailbox,
    quotaBytes: mailbox.quotaBytes.toString(),
  }));
}

async function findMailbox(teamId: number, mailboxId: string) {
  return db.mailbox.findFirst({
    where: { id: mailboxId, teamId, enabled: true },
    select: { id: true },
  });
}

export async function listPublicMailboxLabels(
  teamId: number,
  mailboxId: string,
) {
  if (!(await findMailbox(teamId, mailboxId))) {
    throw new Error("MAILBOX_NOT_FOUND");
  }
  return db.mailboxLabel.findMany({
    where: { mailboxId },
    select: { id: true, name: true, color: true },
    orderBy: { name: "asc" },
  });
}

export async function createPublicMailboxLabel(
  teamId: number,
  input: { mailboxId: string; name: string; color?: string },
  auditContext: MailboxAuditContext = {},
) {
  if (!(await findMailbox(teamId, input.mailboxId))) {
    throw new Error("MAILBOX_NOT_FOUND");
  }
  return db.$transaction(async (tx) => {
    const label = await tx.mailboxLabel.create({
      data: {
        mailboxId: input.mailboxId,
        name: input.name.trim(),
        color: input.color,
      },
      select: { id: true, name: true, color: true },
    });
    await appendAuditLog(tx, {
      teamId,
      action: "MAILBOX_LABEL_CREATED",
      resourceType: "MailboxLabel",
      resourceId: label.id,
      details: { ...auditContext, mailboxId: input.mailboxId },
      after: label,
    });
    return label;
  });
}

export async function listPublicMailboxMessages(
  teamId: number,
  input: MailboxMessageQuery,
) {
  if (!(await findMailbox(teamId, input.mailboxId))) {
    throw new Error("MAILBOX_NOT_FOUND");
  }
  const where: Prisma.MailboxMessageWhereInput = {
    mailboxId: input.mailboxId,
    folder: input.folder ?? MailboxFolder.INBOX,
    ...(input.isRead === undefined ? {} : { isRead: input.isRead }),
    ...(input.isStarred === undefined ? {} : { isStarred: input.isStarred }),
    ...(input.labelId ? { labels: { some: { labelId: input.labelId } } } : {}),
    ...(input.search
      ? {
          OR: [
            {
              searchText: {
                contains: normalizeMailboxSearchText(input.search),
                mode: "insensitive",
              },
            },
            { subject: { contains: input.search, mode: "insensitive" } },
            { from: { contains: input.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
  const [data, count] = await db.$transaction([
    db.mailboxMessage.findMany({
      where,
      select: {
        id: true,
        messageId: true,
        threadId: true,
        folder: true,
        from: true,
        to: true,
        subject: true,
        text: true,
        isRead: true,
        isStarred: true,
        createdAt: true,
      },
      orderBy: { createdAt: "desc" },
      skip: (input.page - 1) * input.limit,
      take: input.limit,
    }),
    db.mailboxMessage.count({ where }),
  ]);
  return { data, count };
}

export async function getPublicMailboxMessage(
  teamId: number,
  mailboxId: string,
  messageId: string,
) {
  const message = await db.mailboxMessage.findFirst({
    where: {
      id: messageId,
      mailboxId,
      mailbox: { teamId, enabled: true },
    },
    select: {
      id: true,
      messageId: true,
      threadId: true,
      folder: true,
      from: true,
      to: true,
      cc: true,
      bcc: true,
      subject: true,
      text: true,
      html: true,
      isRead: true,
      isStarred: true,
      legalHold: true,
      createdAt: true,
      attachments: {
        select: { id: true, filename: true, mimeType: true, sizeBytes: true },
      },
      labels: {
        select: { label: { select: { id: true, name: true, color: true } } },
      },
    },
  });
  if (!message) throw new Error("MAILBOX_MESSAGE_NOT_FOUND");
  return {
    ...message,
    labels: message.labels.map(({ label }) => label),
  };
}
