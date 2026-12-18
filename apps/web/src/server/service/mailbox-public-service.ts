import { randomUUID } from "node:crypto";
import { MailboxFolder, type Prisma } from "@prisma/client";
import { db } from "~/server/db";
import { appendAuditLog } from "~/server/service/audit-log";
import { getDocumentBytes } from "~/server/service/storage-service";
import {
  mailboxSearchText,
  normalizeMailboxSearchText,
} from "~/server/mail/mailbox-search";
import { sendEmail } from "~/server/service/email-service";
import { appendStalwartSentMessage } from "~/server/mail/stalwart-message-sending";
import {
  MAX_MAILBOX_ATTACHMENT_BYTES,
  validateAttachmentPayload,
} from "~/server/mail/mailbox-attachments";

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

export async function sendPublicMailboxDraft(
  teamId: number,
  input: { mailboxId: string; messageId: string },
  auditContext: MailboxAuditContext = {},
) {
  const draft = await db.mailboxMessage.findFirst({
    where: {
      id: input.messageId,
      mailboxId: input.mailboxId,
      folder: MailboxFolder.DRAFTS,
      mailbox: { teamId, enabled: true },
    },
    include: {
      attachments: true,
      mailbox: {
        select: {
          address: true,
          storeAccountId: true,
          storeCredentialCiphertext: true,
        },
      },
    },
  });
  if (!draft) throw new Error("DRAFT_NOT_FOUND");

  const storedAttachments = await Promise.all(
    draft.attachments.map(async (attachment) => {
      const bytes = await getDocumentBytes(attachment.storageKey);
      if (
        bytes.length !== attachment.sizeBytes ||
        bytes.length > MAX_MAILBOX_ATTACHMENT_BYTES
      ) {
        throw new Error("MAILBOX_ATTACHMENT_SIZE_MISMATCH");
      }
      try {
        validateAttachmentPayload(
          bytes,
          attachment.filename,
          attachment.mimeType,
        );
      } catch {
        throw new Error("MAILBOX_ATTACHMENT_INVALID");
      }
      return {
        bytes,
        filename: attachment.filename,
        mimeType: attachment.mimeType,
      };
    }),
  );
  const email = await sendEmail({
    teamId,
    mailboxSendKey: `draft:${draft.id}`,
    from: draft.mailbox.address,
    to: draft.to,
    cc: draft.cc,
    bcc: draft.bcc,
    subject: draft.subject,
    text: draft.text ?? undefined,
    html: draft.html ?? undefined,
    attachments: storedAttachments.map((attachment) => ({
      filename: attachment.filename,
      content: attachment.bytes.toString("base64"),
    })),
    storeBody: true,
  });
  await db.mailboxMessage.update({
    where: { id: draft.id },
    data: { sendKey: `draft:${draft.id}`, outboundEmailId: email.id },
  });
  const stalwartSent = await appendStalwartSentMessage({
    mailbox: draft.mailbox,
    idempotencyKey: `draft:${draft.id}`,
    to: draft.to,
    cc: draft.cc,
    bcc: draft.bcc,
    subject: draft.subject,
    text: draft.text ?? undefined,
    html: draft.html ?? undefined,
    attachments: storedAttachments,
  });

  return db.$transaction(async (tx) => {
    const sent = await tx.mailboxMessage.update({
      where: { id: draft.id },
      data: {
        messageId: `sent-${email.id}`,
        ...(stalwartSent ? { storeEmailId: stalwartSent.emailId } : {}),
        folder: MailboxFolder.SENT,
        isRead: true,
      },
      select: { id: true, messageId: true, threadId: true, folder: true },
    });
    await appendAuditLog(tx, {
      teamId,
      action: "MAILBOX_DRAFT_SENT",
      resourceType: "MailboxMessage",
      resourceId: sent.id,
      details: {
        ...auditContext,
        mailboxId: input.mailboxId,
        emailId: email.id,
      },
      before: draft,
      after: sent,
    });
    return { emailId: email.id, message: sent };
  });
}
