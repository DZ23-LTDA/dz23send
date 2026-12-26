import { randomUUID } from "node:crypto";
import { MailboxFolder, type Prisma } from "@prisma/client";
import { db } from "~/server/db";
import { appendAuditLog } from "~/server/service/audit-log";
import {
  getDocumentBytes,
  getDocumentUploadUrl,
  MAILBOX_ATTACHMENT_UPLOAD_URL_TTL_SECONDS,
} from "~/server/service/storage-service";
import {
  mailboxSearchText,
  normalizeMailboxSearchText,
} from "~/server/mail/mailbox-search";
import { sendEmail } from "~/server/service/email-service";
import { appendStalwartSentMessage } from "~/server/mail/stalwart-message-sending";
import {
  listMailboxSieveScripts,
  saveMailboxSieveFilter,
} from "~/server/mail/stalwart-sieve";
import {
  forwardedText,
  uniqueMailboxRecipients,
} from "~/server/api/routers/mailbox-recipients";
import {
  MAX_MAILBOX_ATTACHMENT_BYTES,
  isSafeAttachmentMimeType,
  isSafeAttachmentStorageKey,
  safeAttachmentName,
  validateAttachmentPayload,
} from "~/server/mail/mailbox-attachments";
import {
  releaseMailboxQuota,
  reserveMailboxQuota,
} from "~/server/service/mailbox-quota-service";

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

export type PublicMailboxAttachmentInput = {
  mailboxId: string;
  messageId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
};

type PublicMailboxActionInput = {
  mailboxId: string;
  messageId: string;
};

async function ensurePendingPublicMailboxMessage(
  teamId: number,
  input: {
    mailboxId: string;
    sendKey: string;
    threadId: string;
    from: string;
    to: string[];
    subject: string;
    text: string;
  },
) {
  return db.$transaction(async (tx) => {
    const existing = await tx.mailboxMessage.findFirst({
      where: {
        mailboxId: input.mailboxId,
        sendKey: input.sendKey,
        mailbox: { teamId, enabled: true },
      },
    });
    if (existing) return existing;
    const sizeBytes = Buffer.byteLength(input.text);
    await reserveMailboxQuota(tx, {
      teamId,
      mailboxId: input.mailboxId,
      bytes: sizeBytes,
    });
    return tx.mailboxMessage.create({
      data: {
        mailboxId: input.mailboxId,
        teamId,
        messageId: `pending-${randomUUID()}`,
        threadId: input.threadId,
        folder: MailboxFolder.SENT,
        from: input.from,
        to: input.to,
        cc: [],
        bcc: [],
        subject: input.subject,
        text: input.text,
        sendKey: input.sendKey,
        searchText: mailboxSearchText({
          from: input.from,
          to: input.to,
          subject: input.subject,
          text: input.text,
        }),
        sizeBytes,
      },
    });
  });
}

function replySubject(subject: string) {
  return /^re:/i.test(subject) ? subject : `Re: ${subject}`;
}

function forwardSubject(subject: string) {
  return /^fwd:/i.test(subject) ? subject : `Fwd: ${subject}`;
}

export async function listPublicMailboxes(teamId: number) {
  const mailboxes = await db.mailbox.findMany({
    where: { teamId, enabled: true },
    select: {
      id: true,
      address: true,
      displayName: true,
      quota: { select: { quotaBytes: true } },
      storeProvisionedAt: true,
    },
    orderBy: { address: "asc" },
  });
  return mailboxes.map((mailbox) => {
    const quotaBytes = mailbox.quota?.quotaBytes ?? 0n;
    const { quota: _quota, ...mailboxPayload } = mailbox;
    return {
      ...mailboxPayload,
      quotaBytes: quotaBytes.toString(),
    };
  });
}

async function findMailboxStoreIdentity(teamId: number, mailboxId: string) {
  const mailbox = await db.mailbox.findFirst({
    where: { id: mailboxId, teamId, enabled: true },
    select: {
      storeAccountId: true,
      storeCredentialCiphertext: true,
    },
  });
  if (!mailbox) throw new Error("MAILBOX_NOT_FOUND");
  return mailbox;
}

export async function listPublicMailboxSieveScripts(
  teamId: number,
  mailboxId: string,
) {
  return listMailboxSieveScripts(
    await findMailboxStoreIdentity(teamId, mailboxId),
  );
}

export async function savePublicMailboxSieveFilter(
  teamId: number,
  input: {
    mailboxId: string;
    name: string;
    field: "subject" | "from";
    operator: "contains" | "is";
    value: string;
    action: "archive" | "trash" | "keep";
  },
  auditContext: MailboxAuditContext = {},
) {
  const script = await saveMailboxSieveFilter(
    await findMailboxStoreIdentity(teamId, input.mailboxId),
    {
      name: input.name,
      filter: {
        field: input.field,
        operator: input.operator,
        value: input.value,
        action: input.action,
      },
    },
  );
  await appendAuditLog(db, {
    teamId,
    action: "MAILBOX_SIEVE_FILTER_SAVED",
    resourceType: "Mailbox",
    resourceId: input.mailboxId,
    details: {
      ...auditContext,
      mailboxId: input.mailboxId,
      filterName: input.name,
      field: input.field,
      operator: input.operator,
      action: input.action,
    },
    after: { id: script?.id, name: script?.name, isActive: script?.isActive },
  });
  return script;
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
    deletedAt: null,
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
      deletedAt: null,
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
    select: { id: true, from: true, outboundEmailId: true, sizeBytes: true },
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
    const textBytes = Buffer.byteLength(input.text);
    await reserveMailboxQuota(tx, {
      teamId,
      mailboxId: mailbox.id,
      bytes: textBytes,
    });
    const draft = await tx.mailboxMessage.create({
      data: {
        mailboxId: mailbox.id,
        teamId,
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
          to: input.to,
          subject: input.subject,
          text: input.text,
        }),
        sizeBytes: textBytes,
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
    const previousBytes = draft.sizeBytes;
    const nextBytes = Buffer.byteLength(input.text);
    if (nextBytes > previousBytes) {
      await reserveMailboxQuota(tx, {
        teamId,
        mailboxId: input.mailboxId,
        bytes: nextBytes - previousBytes,
      });
    } else if (previousBytes > nextBytes) {
      await releaseMailboxQuota(tx, {
        teamId,
        mailboxId: input.mailboxId,
        bytes: previousBytes - nextBytes,
      });
    }
    const updated = await tx.mailboxMessage.update({
      where: { id: draft.id },
      data: {
        to: input.to,
        subject: input.subject,
        text: input.text,
        searchText: mailboxSearchText({
          from: draft.from,
          to: input.to,
          subject: input.subject,
          text: input.text,
        }),
        sizeBytes: nextBytes,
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

export async function createPublicMailboxAttachmentUpload(
  teamId: number,
  input: PublicMailboxAttachmentInput,
  auditContext: MailboxAuditContext = {},
) {
  const draft = await findPublicDraft(teamId, input.mailboxId, input.messageId);
  if (!draft) throw new Error("DRAFT_NOT_FOUND");
  if (!isSafeAttachmentMimeType(input.mimeType)) {
    throw new Error("MAILBOX_ATTACHMENT_INVALID");
  }
  if (
    !Number.isInteger(input.sizeBytes) ||
    input.sizeBytes <= 0 ||
    input.sizeBytes > MAX_MAILBOX_ATTACHMENT_BYTES
  ) {
    throw new Error("MAILBOX_ATTACHMENT_SIZE_MISMATCH");
  }
  const storageKey = `mailbox-attachments/${teamId}/${input.mailboxId}/${input.messageId}/${randomUUID()}-${safeAttachmentName(input.filename)}`;
  const expiresIn = MAILBOX_ATTACHMENT_UPLOAD_URL_TTL_SECONDS;
  const uploadUrl = await getDocumentUploadUrl(
    storageKey,
    input.mimeType,
    undefined,
    {
      expiresIn,
    },
  );
  await appendAuditLog(db, {
    teamId,
    action: "MAILBOX_ATTACHMENT_UPLOAD_URL_CREATED",
    resourceType: "MailboxMessage",
    resourceId: input.messageId,
    details: {
      ...auditContext,
      mailboxId: input.mailboxId,
      messageId: input.messageId,
      filename: safeAttachmentName(input.filename),
      mimeType: input.mimeType,
      sizeBytes: input.sizeBytes,
      expiresIn,
      storageKey,
    },
  });
  return {
    uploadUrl,
    storageKey,
    expiresIn,
  };
}

export async function addPublicMailboxAttachment(
  teamId: number,
  input: PublicMailboxAttachmentInput & { storageKey: string },
  auditContext: MailboxAuditContext = {},
) {
  if (!isSafeAttachmentMimeType(input.mimeType)) {
    throw new Error("MAILBOX_ATTACHMENT_INVALID");
  }
  if (
    !isSafeAttachmentStorageKey(
      input.storageKey,
      teamId,
      input.mailboxId,
      input.messageId,
    )
  ) {
    throw new Error("MAILBOX_ATTACHMENT_INVALID");
  }
  const draft = await findPublicDraft(teamId, input.mailboxId, input.messageId);
  if (!draft) throw new Error("DRAFT_NOT_FOUND");
  const bytes = await getDocumentBytes(input.storageKey);
  if (
    bytes.length !== input.sizeBytes ||
    bytes.length > MAX_MAILBOX_ATTACHMENT_BYTES
  ) {
    throw new Error("MAILBOX_ATTACHMENT_SIZE_MISMATCH");
  }
  try {
    validateAttachmentPayload(bytes, input.filename, input.mimeType);
  } catch {
    throw new Error("MAILBOX_ATTACHMENT_INVALID");
  }
  return db.$transaction(async (tx) => {
    await reserveMailboxQuota(tx, {
      teamId,
      mailboxId: input.mailboxId,
      bytes: input.sizeBytes,
    });
    const attachment = await tx.mailboxMessageAttachment.create({
      data: {
        messageId: draft.id,
        mailboxId: input.mailboxId,
        filename: safeAttachmentName(input.filename),
        mimeType: input.mimeType,
        sizeBytes: input.sizeBytes,
        storageKey: input.storageKey,
      },
      select: { id: true, filename: true, mimeType: true, sizeBytes: true },
    });
    await appendAuditLog(tx, {
      teamId,
      action: "MAILBOX_DRAFT_ATTACHMENT_ADDED",
      resourceType: "MailboxMessageAttachment",
      resourceId: attachment.id,
      details: {
        ...auditContext,
        mailboxId: input.mailboxId,
        messageId: input.messageId,
        filename: attachment.filename,
        mimeType: attachment.mimeType,
        sizeBytes: attachment.sizeBytes,
      },
      after: attachment,
    });
    return attachment;
  });
}

export async function deletePublicMailboxDraft(
  teamId: number,
  input: { mailboxId: string; messageId: string },
  auditContext: MailboxAuditContext = {},
) {
  const draft = await db.mailboxMessage.findFirst({
    where: {
      id: input.messageId,
      mailboxId: input.mailboxId,
      folder: MailboxFolder.DRAFTS,
      outboundEmailId: null,
      mailbox: { teamId, enabled: true },
    },
    select: {
      id: true,
      from: true,
      outboundEmailId: true,
      sizeBytes: true,
      attachments: { select: { sizeBytes: true } },
    },
  });
  if (!draft) throw new Error("DRAFT_NOT_FOUND");

  return db.$transaction(async (tx) => {
    await releaseMailboxQuota(tx, {
      teamId,
      mailboxId: input.mailboxId,
      bytes:
        draft.sizeBytes +
        draft.attachments.reduce(
          (total, attachment) => total + attachment.sizeBytes,
          0,
        ),
    });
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

async function findPublicMailboxActionContext(
  teamId: number,
  input: PublicMailboxActionInput,
  includeAttachments = false,
) {
  const message = await db.mailboxMessage.findFirst({
    where: {
      id: input.messageId,
      mailboxId: input.mailboxId,
      deletedAt: null,
      mailbox: { teamId, enabled: true },
    },
    select: {
      id: true,
      messageId: true,
      storeMessageId: true,
      threadId: true,
      from: true,
      to: true,
      cc: true,
      subject: true,
      text: true,
      createdAt: true,
      ...(includeAttachments ? { attachments: true } : {}),
      mailbox: {
        select: {
          address: true,
          storeAccountId: true,
          storeCredentialCiphertext: true,
        },
      },
    },
  });
  if (!message) throw new Error("MAILBOX_MESSAGE_NOT_FOUND");
  return message;
}

async function finalizePublicMailboxAction(
  teamId: number,
  input: PublicMailboxActionInput,
  pendingId: string,
  emailId: string,
  stalwartEmailId: string | undefined,
  auditAction: string,
  auditContext: MailboxAuditContext,
  threadId: string,
  attachments: Array<{
    filename: string;
    mimeType: string;
    sizeBytes: number;
    storageKey: string;
  }> = [],
) {
  return db.$transaction(async (tx) => {
    const sent = await tx.mailboxMessage.update({
      where: { id: pendingId },
      data: {
        messageId: `sent-${emailId}`,
        threadId,
        outboundEmailId: emailId,
        ...(stalwartEmailId ? { storeEmailId: stalwartEmailId } : {}),
        folder: MailboxFolder.SENT,
        isRead: true,
      },
      select: { id: true, messageId: true, threadId: true, folder: true },
    });
    if (attachments.length > 0) {
      const existingCount = await tx.mailboxMessageAttachment.count({
        where: { messageId: pendingId },
      });
      if (existingCount === 0) {
        await tx.mailboxMessageAttachment.createMany({
          data: attachments.map((attachment) => ({
            messageId: pendingId,
            mailboxId: input.mailboxId,
            filename: attachment.filename,
            mimeType: attachment.mimeType,
            sizeBytes: attachment.sizeBytes,
            storageKey: attachment.storageKey,
          })),
        });
      }
    }
    await appendAuditLog(tx, {
      teamId,
      action: auditAction,
      resourceType: "MailboxMessage",
      resourceId: sent.id,
      details: { ...auditContext, mailboxId: input.mailboxId, emailId },
      after: sent,
    });
    return { emailId, message: sent };
  });
}

export async function replyPublicMailboxMessage(
  teamId: number,
  input: PublicMailboxActionInput & { text: string },
  auditContext: MailboxAuditContext = {},
) {
  const original = await findPublicMailboxActionContext(teamId, input);
  const subject = replySubject(original.subject);
  const sendKey = `reply:${original.messageId}:${input.text}`;
  const pending = await ensurePendingPublicMailboxMessage(teamId, {
    mailboxId: input.mailboxId,
    sendKey,
    threadId: original.threadId,
    from: original.mailbox.address,
    to: [original.from],
    subject,
    text: input.text,
  });
  const email = await sendEmail({
    teamId,
    mailboxSendKey: sendKey,
    from: original.mailbox.address,
    to: [original.from],
    subject,
    text: input.text,
    storeBody: true,
    inReplyToMessageId: original.messageId,
  });
  const stalwartSent = await appendStalwartSentMessage({
    mailbox: original.mailbox,
    idempotencyKey: sendKey,
    to: [original.from],
    subject,
    text: input.text,
    inReplyTo: original.storeMessageId ? [original.storeMessageId] : null,
    attachments: [],
  });
  return finalizePublicMailboxAction(
    teamId,
    input,
    pending.id,
    email.id,
    stalwartSent?.emailId,
    "MAILBOX_MESSAGE_REPLIED",
    auditContext,
    original.threadId,
  );
}

export async function replyAllPublicMailboxMessage(
  teamId: number,
  input: PublicMailboxActionInput & { text: string },
  auditContext: MailboxAuditContext = {},
) {
  const original = await findPublicMailboxActionContext(teamId, input);
  const recipients = uniqueMailboxRecipients(
    [original.from, ...original.to, ...original.cc],
    original.mailbox.address,
  );
  if (recipients.length === 0) throw new Error("NO_REPLY_ALL_RECIPIENTS");
  const subject = replySubject(original.subject);
  const sendKey = `reply-all:${original.messageId}:${input.text}`;
  const pending = await ensurePendingPublicMailboxMessage(teamId, {
    mailboxId: input.mailboxId,
    sendKey,
    threadId: original.threadId,
    from: original.mailbox.address,
    to: recipients,
    subject,
    text: input.text,
  });
  const email = await sendEmail({
    teamId,
    mailboxSendKey: sendKey,
    from: original.mailbox.address,
    to: recipients,
    subject,
    text: input.text,
    storeBody: true,
    inReplyToMessageId: original.messageId,
  });
  const stalwartSent = await appendStalwartSentMessage({
    mailbox: original.mailbox,
    idempotencyKey: sendKey,
    to: recipients,
    subject,
    text: input.text,
    inReplyTo: original.storeMessageId ? [original.storeMessageId] : null,
    attachments: [],
  });
  return finalizePublicMailboxAction(
    teamId,
    input,
    pending.id,
    email.id,
    stalwartSent?.emailId,
    "MAILBOX_MESSAGE_REPLY_ALL",
    auditContext,
    original.threadId,
  );
}

export async function forwardPublicMailboxMessage(
  teamId: number,
  input: PublicMailboxActionInput & { to: string[]; note: string },
  auditContext: MailboxAuditContext = {},
) {
  const original = await findPublicMailboxActionContext(teamId, input, true);
  const subject = forwardSubject(original.subject);
  const text = forwardedText({
    from: original.from,
    to: original.to,
    cc: original.cc,
    subject: original.subject,
    date: original.createdAt,
    text: original.text,
    note: input.note,
  });
  const sendKey = `forward:${input.messageId}:${input.to.join(",")}:${input.note}`;
  const storedAttachments = await Promise.all(
    original.attachments.map(async (attachment) => {
      const bytes = await getDocumentBytes(attachment.storageKey);
      if (
        bytes.length !== attachment.sizeBytes ||
        bytes.length > MAX_MAILBOX_ATTACHMENT_BYTES
      )
        throw new Error("MAILBOX_ATTACHMENT_SIZE_MISMATCH");
      try {
        validateAttachmentPayload(
          bytes,
          attachment.filename,
          attachment.mimeType,
        );
      } catch {
        throw new Error("MAILBOX_ATTACHMENT_INVALID");
      }
      return { ...attachment, bytes };
    }),
  );
  const pending = await ensurePendingPublicMailboxMessage(teamId, {
    mailboxId: input.mailboxId,
    sendKey,
    threadId: `thread-${randomUUID()}`,
    from: original.mailbox.address,
    to: input.to,
    subject,
    text,
  });
  const email = await sendEmail({
    teamId,
    mailboxSendKey: sendKey,
    from: original.mailbox.address,
    to: input.to,
    subject,
    text,
    attachments: storedAttachments.map(({ filename, bytes }) => ({
      filename,
      content: bytes.toString("base64"),
    })),
    storeBody: true,
  });
  const stalwartSent = await appendStalwartSentMessage({
    mailbox: original.mailbox,
    idempotencyKey: sendKey,
    to: input.to,
    subject,
    text,
    attachments: storedAttachments.map(({ filename, mimeType, bytes }) => ({
      filename,
      mimeType,
      bytes,
    })),
  });
  return finalizePublicMailboxAction(
    teamId,
    input,
    pending.id,
    email.id,
    stalwartSent?.emailId,
    "MAILBOX_MESSAGE_FORWARDED",
    auditContext,
    pending.threadId,
    storedAttachments.map(({ filename, mimeType, sizeBytes, storageKey }) => ({
      filename,
      mimeType,
      sizeBytes,
      storageKey,
    })),
  );
}
