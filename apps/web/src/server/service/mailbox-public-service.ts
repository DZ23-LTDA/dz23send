import { randomUUID } from "node:crypto";
import { MailboxFolder, type Prisma } from "@prisma/client";
import { db } from "~/server/db";
import { appendAuditLog } from "~/server/service/audit-log";
import {
  mailboxSearchText,
  normalizeMailboxSearchText,
} from "~/server/mail/mailbox-search";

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

export type PublicMailboxDraftInput = {
  mailboxId: string;
  to: string[];
  subject: string;
  text: string;
};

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

async function findPublicDraft(
  teamId: number,
  mailboxId: string,
  messageId: string,
) {
  return db.mailboxMessage.findFirst({
    where: {
      id: messageId,
      mailboxId,
      folder: MailboxFolder.DRAFTS,
      outboundEmailId: null,
      mailbox: { teamId, enabled: true },
    },
    select: { id: true, from: true, outboundEmailId: true },
  });
}

export async function createPublicMailboxDraft(
  teamId: number,
  input: PublicMailboxDraftInput,
  auditContext: MailboxAuditContext = {},
) {
  const mailbox = await db.mailbox.findFirst({
    where: { id: input.mailboxId, teamId, enabled: true },
    select: { id: true, address: true },
  });
  if (!mailbox) throw new Error("MAILBOX_NOT_FOUND");

  return db.$transaction(async (tx) => {
    const draft = await tx.mailboxMessage.create({
      data: {
        mailboxId: mailbox.id,
        messageId: `draft-${randomUUID()}`,
        threadId: `thread-${randomUUID()}`,
        folder: MailboxFolder.DRAFTS,
        from: mailbox.address,
        to: input.to,
        cc: [],
        bcc: [],
        subject: input.subject,
        text: input.text,
        searchText: mailboxSearchText({
          from: mailbox.address,
          subject: input.subject,
          text: input.text,
        }),
        sizeBytes: Buffer.byteLength(input.text),
      },
      select: {
        id: true,
        messageId: true,
        subject: true,
        folder: true,
        updatedAt: true,
      },
    });
    await appendAuditLog(tx, {
      teamId,
      action: "MAILBOX_DRAFT_CREATED",
      resourceType: "MailboxMessage",
      resourceId: draft.id,
      details: { ...auditContext, mailboxId: input.mailboxId },
      after: draft,
    });
    return draft;
  });
}

export async function updatePublicMailboxDraft(
  teamId: number,
  input: PublicMailboxDraftInput & { messageId: string },
  auditContext: MailboxAuditContext = {},
) {
  const draft = await findPublicDraft(teamId, input.mailboxId, input.messageId);
  if (!draft) throw new Error("DRAFT_NOT_FOUND");

  return db.$transaction(async (tx) => {
    const updated = await tx.mailboxMessage.update({
      where: { id: draft.id },
      data: {
        to: input.to,
        subject: input.subject,
        text: input.text,
        searchText: mailboxSearchText({
          from: draft.from,
          subject: input.subject,
          text: input.text,
        }),
        sizeBytes: Buffer.byteLength(input.text),
      },
      select: {
        id: true,
        messageId: true,
        subject: true,
        folder: true,
        updatedAt: true,
      },
    });
    await appendAuditLog(tx, {
      teamId,
      action: "MAILBOX_DRAFT_UPDATED",
      resourceType: "MailboxMessage",
      resourceId: updated.id,
      details: { ...auditContext, mailboxId: input.mailboxId },
      before: draft,
      after: updated,
    });
    return updated;
  });
}

export async function deletePublicMailboxDraft(
  teamId: number,
  input: { mailboxId: string; messageId: string },
  auditContext: MailboxAuditContext = {},
) {
  const draft = await findPublicDraft(teamId, input.mailboxId, input.messageId);
  if (!draft) throw new Error("DRAFT_NOT_FOUND");

  return db.$transaction(async (tx) => {
    await tx.mailboxMessage.delete({ where: { id: draft.id } });
    await appendAuditLog(tx, {
      teamId,
      action: "MAILBOX_DRAFT_DELETED",
      resourceType: "MailboxMessage",
      resourceId: draft.id,
      details: { ...auditContext, mailboxId: input.mailboxId },
      before: draft,
    });
    return { deleted: true, id: draft.id };
  });
}
