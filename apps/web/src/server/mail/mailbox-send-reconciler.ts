import { MailboxFolder, PrismaClient } from "@prisma/client";
import { getDocumentBytes } from "~/server/service/storage-service";
import { validateAttachmentPayload } from "./mailbox-attachments";
import { appendStalwartSentMessage } from "./stalwart-message-sending";

const DEFAULT_LIMIT = 25;
const MAX_ATTEMPTS = 8;
const LEASE_MS = 5 * 60 * 1000;

type ReconcileResult = {
  inspected: number;
  reconciled: number;
  skipped: number;
  failed: number;
};

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export async function reconcilePendingMailboxSends(
  db: PrismaClient,
  options: { limit?: number; now?: Date } = {},
): Promise<ReconcileResult> {
  const now = options.now ?? new Date();
  const staleBefore = new Date(now.getTime() - LEASE_MS);
  const candidates = await db.mailboxMessage.findMany({
    where: {
      folder: MailboxFolder.DRAFTS,
      outboundEmailId: { not: null },
      sendKey: { not: null },
      sendReconcileAttempts: { lt: MAX_ATTEMPTS },
      OR: [
        { sendReconcileClaimedAt: null },
        { sendReconcileClaimedAt: { lt: staleBefore } },
      ],
      mailbox: {
        enabled: true,
        storeAccountId: { not: null },
        storeCredentialCiphertext: { not: null },
      },
    },
    include: {
      mailbox: {
        select: {
          address: true,
          storeAccountId: true,
          storeCredentialCiphertext: true,
        },
      },
      attachments: true,
    },
    orderBy: { updatedAt: "asc" },
    take: options.limit ?? DEFAULT_LIMIT,
  });

  const result: ReconcileResult = {
    inspected: candidates.length,
    reconciled: 0,
    skipped: 0,
    failed: 0,
  };

  for (const candidate of candidates) {
    const outbound = await db.email.findUnique({
      where: { id: candidate.outboundEmailId! },
      select: { latestStatus: true },
    });
    if (outbound?.latestStatus !== "SENT") {
      result.skipped += 1;
      continue;
    }

    const claimed = await db.mailboxMessage.updateMany({
      where: {
        id: candidate.id,
        folder: MailboxFolder.DRAFTS,
        outboundEmailId: candidate.outboundEmailId,
        OR: [
          { sendReconcileClaimedAt: null },
          { sendReconcileClaimedAt: { lt: staleBefore } },
        ],
      },
      data: {
        sendReconcileClaimedAt: now,
        sendReconcileAttempts: { increment: 1 },
        sendReconcileLastError: null,
      },
    });
    if (claimed.count !== 1) {
      result.skipped += 1;
      continue;
    }

    try {
      const attachments = await Promise.all(
        candidate.attachments.map(async (attachment) => {
          const bytes = await getDocumentBytes(attachment.storageKey);
          if (bytes.length !== attachment.sizeBytes) {
            throw new Error(`Attachment size mismatch: ${attachment.id}`);
          }
          validateAttachmentPayload(bytes, attachment.filename, attachment.mimeType);
          return {
            filename: attachment.filename,
            mimeType: attachment.mimeType,
            bytes,
          };
        }),
      );
      const sent = await appendStalwartSentMessage({
        mailbox: candidate.mailbox,
        idempotencyKey: candidate.sendKey!,
        to: candidate.to,
        cc: candidate.cc,
        bcc: candidate.bcc,
        subject: candidate.subject,
        text: candidate.text ?? undefined,
        html: candidate.html ?? undefined,
        attachments,
      });
      if (!sent) throw new Error("Mailbox store is not enabled");
      await db.mailboxMessage.update({
        where: { id: candidate.id },
        data: {
          messageId: `sent-${candidate.outboundEmailId}`,
          folder: MailboxFolder.SENT,
          isRead: true,
          storeEmailId: sent.emailId,
          sendReconcileClaimedAt: null,
        },
      });
      result.reconciled += 1;
    } catch (error) {
      await db.mailboxMessage.update({
        where: { id: candidate.id },
        data: {
          sendReconcileClaimedAt: null,
          sendReconcileLastError: errorMessage(error).slice(0, 1000),
        },
      });
      result.failed += 1;
    }
  }

  return result;
}
