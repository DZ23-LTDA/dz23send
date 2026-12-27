import {
  MailboxFolder,
  Prisma,
  PrismaClient,
  ProductModule,
} from "@prisma/client";
import { randomUUID } from "node:crypto";
import { TRPCError } from "@trpc/server";
import { z } from "zod/v3";
import {
  createTRPCRouter,
  teamModuleAdminProcedure,
  teamModuleScopedProcedure,
} from "~/server/api/trpc";
import { sendEmail } from "~/server/service/email-service";
import {
  getDocumentBytes,
  getDocumentDownloadUrl,
  getDocumentUploadUrl,
  MAILBOX_ATTACHMENT_UPLOAD_URL_TTL_SECONDS,
} from "~/server/service/storage-service";
import { forwardedText, uniqueMailboxRecipients } from "./mailbox-recipients";
import {
  decryptMailboxCredential,
  encryptMailboxCredential,
} from "~/server/mail/mailbox-store-crypto";
import { stalwartAdminClient } from "~/server/mail/stalwart-jmap";
import { runMailboxProvisioningSaga } from "~/server/mail/mailbox-provisioning-saga";
import { syncConfiguredMailbox } from "~/server/mail/stalwart-mailbox-sync";
import {
  importAuthorizedImapMailbox,
  rollbackImapMailboxImport,
} from "~/server/mail/imap-mailbox-import";
import {
  listMailboxSieveScripts,
  saveMailboxSieveFilter,
} from "~/server/mail/stalwart-sieve";
import { updateStalwartMessage } from "~/server/mail/stalwart-message-mutations";
import { appendStalwartSentMessage } from "~/server/mail/stalwart-message-sending";
import {
  mailboxSearchText,
  mailboxSearchTerms,
} from "~/server/mail/mailbox-search";
import {
  mailboxMessageToEml,
  mailboxMessagesToMbox,
} from "~/server/mail/mailbox-retention";
import {
  isSafeAttachmentMimeType,
  isSafeAttachmentStorageKey,
  MAX_MAILBOX_ATTACHMENT_BYTES,
  safeAttachmentName,
  validateAttachmentPayload,
} from "~/server/mail/mailbox-attachments";
import { env } from "~/env";
import { appendAuditLog } from "~/server/service/audit-log";
import { logger } from "~/server/logger/log";
import {
  releaseMailboxQuota,
  reserveMailboxQuota,
} from "~/server/service/mailbox-quota-service";
import { hasModuleEntitlement } from "~/server/billing/module-entitlements";

function mailboxThreadId() {
  return `c${randomUUID().replaceAll("-", "")}`;
}

const folder = z.nativeEnum(MailboxFolder).default(MailboxFolder.INBOX);
const mailboxProcedure = teamModuleScopedProcedure(
  ProductModule.MAILBOX,
  "write",
);
const mailboxAdminProcedure = teamModuleAdminProcedure(ProductModule.MAILBOX);
const activeMailboxMessage = { deletedAt: null } as const;
// Sending from a mailbox is both a MAILBOX and SEND operation. Enforce the
// second entitlement before attachments, Email, or MailOutbox are touched.
const mailboxSendProcedure = mailboxProcedure.use(async ({ ctx, next }) => {
  if (!(await hasModuleEntitlement(ctx.team.id, ProductModule.SEND))) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "The send module is not enabled for this team",
    });
  }
  return next();
});

async function ensurePendingMailboxMessage(
  db: PrismaClient,
  data: {
    mailboxId: string;
    sendKey: string;
    threadId: string;
    from: string;
    to: string[];
    cc: string[];
    bcc: string[];
    subject: string;
    text: string;
  },
) {
  return db.$transaction(async (tx) => {
    const existing = await tx.mailboxMessage.findFirst({
      where: { mailboxId: data.mailboxId, sendKey: data.sendKey },
    });
    if (existing) return existing;
    const mailbox = await tx.mailbox.findFirst({
      where: { id: data.mailboxId, enabled: true },
      select: { teamId: true },
    });
    if (!mailbox) throw new TRPCError({ code: "NOT_FOUND" });
    const sizeBytes = Buffer.byteLength(data.text);
    await reserveMailboxQuota(tx, {
      teamId: mailbox.teamId,
      mailboxId: data.mailboxId,
      bytes: sizeBytes,
    });
    try {
      return await tx.mailboxMessage.create({
        data: {
          ...data,
          teamId: mailbox.teamId,
          searchText: mailboxSearchText(data),
          messageId: `pending-${randomUUID()}`,
          folder: MailboxFolder.DRAFTS,
          sizeBytes,
          isRead: true,
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        const raced = await tx.mailboxMessage.findFirst({
          where: { mailboxId: data.mailboxId, sendKey: data.sendKey },
        });
        if (raced) return raced;
      }
      throw error;
    }
  });
}

export const mailboxRouter = createTRPCRouter({
  list: mailboxProcedure.query(({ ctx }) =>
    ctx.db.mailbox
      .findMany({
        where: { teamId: ctx.team.id, enabled: true },
        select: {
          id: true,
          address: true,
          displayName: true,
          quota: { select: { quotaBytes: true, usedBytes: true } },
        },
        orderBy: { address: "asc" },
      })
      .then((mailboxes) =>
        mailboxes.map((mailbox) => ({
          ...mailbox,
          // A missing canonical row is an unavailable quota, not zero usage.
          // The UI must not present a legacy mailbox as if it had a real limit.
          quotaAvailable: Boolean(mailbox.quota),
          quotaBytes: mailbox.quota?.quotaBytes ?? null,
          usedBytes: mailbox.quota?.usedBytes ?? null,
          store: env.DZ23_MAILBOX_STORE,
        })),
      ),
  ),
  adminList: mailboxAdminProcedure.query(({ ctx }) =>
    ctx.db.mailbox
      .findMany({
        where: { teamId: ctx.team.id },
        select: {
          id: true,
          address: true,
          displayName: true,
          enabled: true,
          quota: { select: { quotaBytes: true, usedBytes: true } },
        },
        orderBy: [{ enabled: "desc" }, { address: "asc" }],
      })
      .then((mailboxes) =>
        mailboxes.map((mailbox) => ({
          id: mailbox.id,
          address: mailbox.address,
          displayName: mailbox.displayName,
          enabled: mailbox.enabled,
          quotaAvailable: Boolean(mailbox.quota),
          quotaBytes: mailbox.quota?.quotaBytes ?? null,
          usedBytes: mailbox.quota?.usedBytes ?? null,
        })),
      ),
  ),
  listImapImports: mailboxAdminProcedure
    .input(z.object({ mailboxId: z.string().cuid() }))
    .query(({ ctx, input }) =>
      ctx.db.mailboxImportRun.findMany({
        where: { mailboxId: input.mailboxId, mailbox: { teamId: ctx.team.id } },
        select: {
          id: true,
          sourceFolder: true,
          status: true,
          importedCount: true,
          skippedCount: true,
          error: true,
          createdAt: true,
          completedAt: true,
          rolledBackAt: true,
        },
        orderBy: { createdAt: "desc" },
        take: 20,
      }),
    ),
  importFromImap: mailboxAdminProcedure
    .input(
      z.object({
        mailboxId: z.string().cuid(),
        host: z.string().trim().min(1).max(253),
        port: z.number().int().min(1).max(65535),
        secure: z.boolean(),
        user: z.string().trim().min(1).max(320),
        password: z.string().min(1).max(4096),
        folder: z.string().trim().min(1).max(255).default("INBOX"),
      }),
    )
    .mutation(({ ctx, input }) =>
      importAuthorizedImapMailbox(ctx.db, input.mailboxId, {
        host: input.host,
        port: input.port,
        secure: input.secure,
        user: input.user,
        password: input.password,
        folder: input.folder,
      }),
    ),
  rollbackImapImport: mailboxAdminProcedure
    .input(
      z.object({
        mailboxId: z.string().cuid(),
        runId: z.string().cuid(),
      }),
    )
    .mutation(({ ctx, input }) =>
      rollbackImapMailboxImport(ctx.db, input.mailboxId, input.runId),
    ),
  exportMessages: mailboxProcedure
    .input(
      z.object({
        mailboxId: z.string().cuid(),
        format: z.enum(["eml", "mbox"]),
        folder: z.nativeEnum(MailboxFolder).optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const mailbox = await ctx.db.mailbox.findFirst({
        where: { id: input.mailboxId, teamId: ctx.team.id, enabled: true },
        select: { id: true, address: true },
      });
      if (!mailbox) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Mailbox not found",
        });
      }

      const messages = await ctx.db.mailboxMessage.findMany({
        where: {
          mailboxId: mailbox.id,
          ...activeMailboxMessage,
          ...(input.folder ? { folder: input.folder } : {}),
        },
        select: {
          messageId: true,
          from: true,
          to: true,
          cc: true,
          bcc: true,
          subject: true,
          text: true,
          html: true,
          createdAt: true,
          attachments: {
            select: { filename: true, mimeType: true, storageKey: true },
          },
        },
        orderBy: { createdAt: "asc" },
        take: 10_000,
      });
      const exportableMessages = await Promise.all(
        messages.map(async (message) => ({
          ...message,
          attachments: await Promise.all(
            message.attachments.map(async (attachment) => ({
              filename: attachment.filename,
              mimeType: attachment.mimeType,
              bytes: await getDocumentBytes(attachment.storageKey),
            })),
          ),
        })),
      );
      const content =
        input.format === "eml"
          ? exportableMessages.map(mailboxMessageToEml).join("\r\n")
          : mailboxMessagesToMbox(exportableMessages);
      if (Buffer.byteLength(content, "utf8") > 20 * 1024 * 1024) {
        throw new TRPCError({
          code: "PAYLOAD_TOO_LARGE",
          message: "Mailbox export exceeds the 20 MiB download limit",
        });
      }
      const safeAddress = mailbox.address.replace(/[^a-z0-9.@_-]/gi, "_");
      return {
        format: input.format,
        filename: `${safeAddress}.${input.format}`,
        content,
        messageCount: messages.length,
      };
    }),
  sieveScripts: mailboxProcedure
    .input(z.object({ mailboxId: z.string().cuid() }))
    .query(async ({ ctx, input }) => {
      const mailbox = await ctx.db.mailbox.findFirst({
        where: { id: input.mailboxId, teamId: ctx.team.id, enabled: true },
        select: { storeAccountId: true, storeCredentialCiphertext: true },
      });
      if (!mailbox)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Mailbox not found",
        });
      try {
        return await listMailboxSieveScripts(mailbox);
      } catch (error) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Mailbox Sieve is not available",
          cause: error,
        });
      }
    }),
  saveSieveFilter: mailboxProcedure
    .input(
      z.object({
        mailboxId: z.string().cuid(),
        name: z.string().trim().min(1).max(128),
        field: z.enum(["subject", "from"]),
        operator: z.enum(["contains", "is"]),
        value: z.string().trim().min(1).max(998),
        action: z.enum(["archive", "trash", "keep"]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const mailbox = await ctx.db.mailbox.findFirst({
        where: { id: input.mailboxId, teamId: ctx.team.id, enabled: true },
        select: { storeAccountId: true, storeCredentialCiphertext: true },
      });
      if (!mailbox)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Mailbox not found",
        });
      try {
        return await saveMailboxSieveFilter(mailbox, {
          name: input.name,
          filter: {
            field: input.field,
            operator: input.operator,
            value: input.value,
            action: input.action,
          },
        });
      } catch (error) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Sieve script was rejected by the mailbox store",
          cause: error,
        });
      }
    }),
  create: mailboxAdminProcedure
    .input(
      z.object({
        address: z.string().email(),
        displayName: z.string().trim().max(120).optional(),
        quotaBytes: z
          .string()
          .regex(/^\d+$/, "quotaBytes must be an integer string")
          .transform((value) => BigInt(value))
          .refine((value) => value > 0n, "quotaBytes must be positive")
          .optional()
          .default("1073741824"),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const address = input.address.trim().toLowerCase();
      const quotaBytes = input.quotaBytes;
      const store =
        env.DZ23_MAILBOX_STORE === "stalwart" ? stalwartAdminClient() : null;
      if (env.DZ23_MAILBOX_STORE === "stalwart" && !store) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Stalwart mailbox store is not configured",
        });
      }

      if (store) {
        try {
          return await runMailboxProvisioningSaga({
            store,
            address,
            quotaBytes,
            provisioningKey: `team:${ctx.team.id}:address:${address}`,
            persist: (storeAccount) =>
              ctx.db.$transaction(async (tx) => {
                const mailbox = await tx.mailbox.create({
                  data: {
                    teamId: ctx.team.id,
                    address,
                    displayName: input.displayName,
                    quota: { create: { quotaBytes } },
                    storeAccountId: storeAccount.accountId,
                    storeCredentialCiphertext: encryptMailboxCredential(
                      storeAccount.credential,
                    ),
                    storeProvisionedAt: new Date(),
                  },
                  select: {
                    id: true,
                    address: true,
                    displayName: true,
                    quota: { select: { quotaBytes: true } },
                  },
                });
                await appendAuditLog(tx, {
                  teamId: ctx.team.id,
                  actorUserId: ctx.session.user.id,
                  action: "MAILBOX_CREATED",
                  resourceType: "Mailbox",
                  resourceId: mailbox.id,
                  after: {
                    address: mailbox.address,
                    displayName: mailbox.displayName,
                    quotaBytes: (
                      mailbox.quota?.quotaBytes ?? quotaBytes
                    ).toString(),
                  },
                  details: { reason: "admin_request" },
                });
                return mailbox;
              }),
            onCompensationFailure: (error, storeAccount) => {
              logger.error(
                { err: error, accountId: storeAccount.accountId },
                "Mailbox provisioning compensation failed",
              );
            },
          });
        } catch (error) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Mailbox provisioning failed",
            cause: error,
          });
        }
      }

      return ctx.db.$transaction(async (tx) => {
        const mailbox = await tx.mailbox.create({
          data: {
            teamId: ctx.team.id,
            address,
            displayName: input.displayName,
            quota: { create: { quotaBytes } },
          },
          select: {
            id: true,
            address: true,
            displayName: true,
            quota: { select: { quotaBytes: true } },
          },
        });
        await appendAuditLog(tx, {
          teamId: ctx.team.id,
          actorUserId: ctx.session.user.id,
          action: "MAILBOX_CREATED",
          resourceType: "Mailbox",
          resourceId: mailbox.id,
          after: {
            address: mailbox.address,
            displayName: mailbox.displayName,
            quotaBytes: quotaBytes.toString(),
          },
          details: { reason: "admin_request" },
        });
        return mailbox;
      });
    }),
  setQuota: mailboxAdminProcedure
    .input(
      z.object({
        mailboxId: z.string().cuid(),
        quotaBytes: z
          .string()
          .regex(/^\d+$/, "quotaBytes must be an integer string")
          .transform((value) => BigInt(value))
          .refine((value) => value > 0n, "quotaBytes must be positive"),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const mailbox = await ctx.db.mailbox.findFirst({
        where: { id: input.mailboxId, teamId: ctx.team.id },
        select: {
          id: true,
          enabled: true,
          quota: { select: { quotaBytes: true, usedBytes: true } },
        },
      });
      if (!mailbox) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Mailbox not found",
        });
      }
      if (!mailbox.quota) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Canonical mailbox quota is unavailable",
        });
      }
      if (input.quotaBytes < mailbox.quota.usedBytes) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Quota cannot be lower than current mailbox usage",
        });
      }
      const canonicalQuota = mailbox.quota;

      return ctx.db.$transaction(async (tx) => {
        const updated = await tx.mailboxQuota.updateMany({
          where: {
            mailboxId: mailbox.id,
            usedBytes: { lte: input.quotaBytes },
          },
          data: { quotaBytes: input.quotaBytes },
        });
        if (updated.count !== 1) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "Mailbox quota changed or is below current usage",
          });
        }
        await appendAuditLog(tx, {
          teamId: ctx.team.id,
          actorUserId: ctx.session.user.id,
          action: "MAILBOX_QUOTA_UPDATED",
          resourceType: "Mailbox",
          resourceId: mailbox.id,
          before: { quotaBytes: canonicalQuota.quotaBytes.toString() },
          after: { quotaBytes: input.quotaBytes.toString() },
          details: {
            enabled: mailbox.enabled,
            usedBytes: canonicalQuota.usedBytes.toString(),
            reason: "admin_request",
          },
        });
        return {
          mailboxId: mailbox.id,
          quotaBytes: input.quotaBytes,
          usedBytes: canonicalQuota.usedBytes,
        };
      });
    }),
  disable: mailboxAdminProcedure
    .input(z.object({ mailboxId: z.string().cuid() }))
    .mutation(async ({ ctx, input }) => {
      const mailbox = await ctx.db.mailbox.findFirst({
        where: { id: input.mailboxId, teamId: ctx.team.id, enabled: true },
        select: {
          id: true,
          storeAccountId: true,
          storeCredentialCiphertext: true,
        },
      });
      if (!mailbox) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Mailbox not found",
        });
      }
      if (env.DZ23_MAILBOX_STORE === "stalwart") {
        const store = stalwartAdminClient();
        if (!store || !mailbox.storeAccountId) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "Mailbox store identity is not configured",
          });
        }
        try {
          await store.suspendAccount(mailbox.storeAccountId);
        } catch (error) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "Mailbox credential revocation failed",
            cause: error,
          });
        }
      }

      await ctx.db.$transaction(async (tx) => {
        await tx.mailbox.update({
          where: { id: mailbox.id },
          data: {
            enabled: false,
          },
        });
        await appendAuditLog(tx, {
          teamId: ctx.team.id,
          actorUserId: ctx.session.user.id,
          action: "MAILBOX_DISABLED",
          resourceType: "Mailbox",
          resourceId: mailbox.id,
          before: {
            enabled: true,
            storeAccountId: mailbox.storeAccountId,
            hasStoreCredential: Boolean(mailbox.storeCredentialCiphertext),
          },
          after: {
            enabled: false,
            storeAccountId: mailbox.storeAccountId,
            hasStoreCredential: Boolean(mailbox.storeCredentialCiphertext),
          },
          details: { reason: "admin_request", storeAction: "suspend" },
        });
      });
      return { disabled: true, mailboxId: mailbox.id };
    }),
  restore: mailboxAdminProcedure
    .input(z.object({ mailboxId: z.string().cuid() }))
    .mutation(async ({ ctx, input }) => {
      const mailbox = await ctx.db.mailbox.findFirst({
        where: { id: input.mailboxId, teamId: ctx.team.id, enabled: false },
        select: {
          id: true,
          address: true,
          displayName: true,
          quota: { select: { quotaBytes: true } },
          storeAccountId: true,
          storeCredentialCiphertext: true,
        },
      });
      if (!mailbox) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Mailbox not found",
        });
      }
      if (!mailbox.quota) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Canonical mailbox quota is unavailable",
        });
      }

      const store =
        env.DZ23_MAILBOX_STORE === "stalwart" ? stalwartAdminClient() : null;
      if (env.DZ23_MAILBOX_STORE === "stalwart" && !store) {
        throw new TRPCError({
          code: "PRECONDITION_FAILED",
          message: "Stalwart mailbox store is not configured",
        });
      }

      const restore = async (storeAccount?: {
        accountId: string;
        credential: string;
      }) =>
        ctx.db.$transaction(async (tx) => {
          const result = await tx.mailbox.update({
            where: { id: mailbox.id },
            data: {
              enabled: true,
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
            },
          });
          await appendAuditLog(tx, {
            teamId: ctx.team.id,
            actorUserId: ctx.session.user.id,
            action: "MAILBOX_RESTORED",
            resourceType: "Mailbox",
            resourceId: mailbox.id,
            before: { enabled: false, storeAccountId: mailbox.storeAccountId },
            after: {
              enabled: true,
              storeAccountId: storeAccount?.accountId ?? mailbox.storeAccountId,
            },
            details: { reason: "admin_request" },
          });
          return result;
        });

      if (store) {
        if (!mailbox.storeAccountId || !mailbox.storeCredentialCiphertext) {
          throw new TRPCError({
            code: "PRECONDITION_FAILED",
            message: "Suspended mailbox store identity is unavailable",
          });
        }
        try {
          await store.restoreAccount(mailbox.storeAccountId);
          return await restore({
            accountId: mailbox.storeAccountId,
            credential: decryptMailboxCredential(
              mailbox.storeCredentialCiphertext,
            ),
          });
        } catch (error) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "Mailbox restoration failed",
            cause: error,
          });
        }
      }

      return restore();
    }),
  labels: mailboxProcedure
    .input(z.object({ mailboxId: z.string().cuid() }))
    .query(({ ctx, input }) =>
      ctx.db.mailboxLabel.findMany({
        where: {
          mailboxId: input.mailboxId,
          mailbox: { teamId: ctx.team.id, enabled: true },
        },
        select: { id: true, name: true, color: true },
        orderBy: { name: "asc" },
      }),
    ),
  createLabel: mailboxProcedure
    .input(
      z.object({
        mailboxId: z.string().cuid(),
        name: z.string().trim().min(1).max(50),
        color: z
          .string()
          .regex(/^#[0-9a-fA-F]{6}$/)
          .optional(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const mailbox = await ctx.db.mailbox.findFirst({
        where: { id: input.mailboxId, teamId: ctx.team.id, enabled: true },
        select: { id: true },
      });
      if (!mailbox)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Mailbox not found",
        });
      return ctx.db.mailboxLabel.create({
        data: { mailboxId: mailbox.id, name: input.name, color: input.color },
        select: { id: true, name: true, color: true },
      });
    }),
  messages: mailboxProcedure
    .input(
      z.object({
        mailboxId: z.string().cuid(),
        folder,
        search: z.string().trim().max(120).optional(),
        isRead: z.boolean().optional(),
        isStarred: z.boolean().optional(),
        labelId: z.string().cuid().optional(),
        from: z.string().trim().max(320).optional(),
        to: z.string().trim().max(320).optional(),
        dateFrom: z.coerce.date().optional(),
        dateTo: z.coerce.date().optional(),
        page: z.number().int().min(1).default(1),
        limit: z.number().int().min(1).max(100).default(25),
      }),
    )
    .query(async ({ ctx, input }) => {
      await syncConfiguredMailbox(ctx.db, ctx.team.id, input.mailboxId);
      const mailbox = await ctx.db.mailbox.findFirst({
        where: { id: input.mailboxId, teamId: ctx.team.id, enabled: true },
        select: { id: true },
      });
      if (!mailbox) return { data: [], count: 0 };
      const searchTerms = input.search ? mailboxSearchTerms(input.search) : [];
      const search = input.search
        ? searchTerms.length > 0
          ? {
              AND: searchTerms.map((term) => ({
                OR: [
                  {
                    searchText: {
                      contains: term,
                      mode: "insensitive" as const,
                    },
                  },
                  {
                    subject: { contains: term, mode: "insensitive" as const },
                  },
                  {
                    from: { contains: term, mode: "insensitive" as const },
                  },
                  {
                    text: { contains: term, mode: "insensitive" as const },
                  },
                ],
              })),
            }
          : { id: "__no_mailbox_search_match__" }
        : {};
      const where = {
        mailboxId: mailbox.id,
        ...activeMailboxMessage,
        folder: input.folder,
        ...(input.isRead === undefined ? {} : { isRead: input.isRead }),
        ...(input.isStarred === undefined
          ? {}
          : { isStarred: input.isStarred }),
        ...(input.labelId
          ? { labels: { some: { labelId: input.labelId } } }
          : {}),
        ...(input.from
          ? { from: { contains: input.from, mode: "insensitive" as const } }
          : {}),
        ...(input.to ? { to: { has: input.to } } : {}),
        ...(input.dateFrom || input.dateTo
          ? {
              createdAt: {
                ...(input.dateFrom ? { gte: input.dateFrom } : {}),
                ...(input.dateTo ? { lte: input.dateTo } : {}),
              },
            }
          : {}),
        ...search,
      };
      const [data, count] = await ctx.db.$transaction([
        ctx.db.mailboxMessage.findMany({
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
        ctx.db.mailboxMessage.count({ where }),
      ]);
      return { data, count };
    }),
  message: mailboxProcedure
    .input(
      z.object({ mailboxId: z.string().cuid(), messageId: z.string().cuid() }),
    )
    .query(async ({ ctx, input }) => {
      await syncConfiguredMailbox(ctx.db, ctx.team.id, input.mailboxId);
      const message = await ctx.db.mailboxMessage.findFirst({
        where: {
          id: input.messageId,
          mailboxId: input.mailboxId,
          ...activeMailboxMessage,
          mailbox: { teamId: ctx.team.id, enabled: true },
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
            select: {
              id: true,
              filename: true,
              mimeType: true,
              sizeBytes: true,
              storageKey: true,
            },
          },
          labels: {
            select: {
              label: { select: { id: true, name: true, color: true } },
            },
          },
        },
      });
      return message;
    }),
  setLegalHold: mailboxAdminProcedure
    .input(
      z.object({
        mailboxId: z.string().cuid(),
        messageId: z.string().cuid(),
        legalHold: z.boolean(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const message = await ctx.db.mailboxMessage.findFirst({
        where: {
          id: input.messageId,
          mailboxId: input.mailboxId,
          ...activeMailboxMessage,
          mailbox: { teamId: ctx.team.id, enabled: true },
        },
        select: { id: true, legalHold: true },
      });
      if (!message) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Message not found",
        });
      }

      return ctx.db.$transaction(async (tx) => {
        const updated = await tx.mailboxMessage.update({
          where: { id: message.id },
          data: { legalHold: input.legalHold },
          select: { id: true, legalHold: true },
        });
        await appendAuditLog(tx, {
          teamId: ctx.team.id,
          actorUserId: ctx.session.user.id,
          action: input.legalHold
            ? "MAILBOX_MESSAGE_LEGAL_HOLD_ENABLED"
            : "MAILBOX_MESSAGE_LEGAL_HOLD_DISABLED",
          resourceType: "MailboxMessage",
          resourceId: message.id,
          before: { legalHold: message.legalHold },
          after: { legalHold: updated.legalHold },
          details: { mailboxId: input.mailboxId },
        });
        return updated;
      });
    }),
  setLabels: mailboxProcedure
    .input(
      z.object({
        mailboxId: z.string().cuid(),
        messageId: z.string().cuid(),
        labelIds: z.array(z.string().cuid()).max(30),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const message = await ctx.db.mailboxMessage.findFirst({
        where: {
          id: input.messageId,
          mailboxId: input.mailboxId,
          ...activeMailboxMessage,
          mailbox: { teamId: ctx.team.id, enabled: true },
        },
        select: { id: true },
      });
      if (!message)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Message not found",
        });
      const labels = await ctx.db.mailboxLabel.findMany({
        where: { id: { in: input.labelIds }, mailboxId: input.mailboxId },
        select: { id: true },
      });
      if (labels.length !== new Set(input.labelIds).size)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Invalid mailbox label",
        });
      await updateStalwartMessage(ctx.db, {
        mailboxId: input.mailboxId,
        messageId: input.messageId,
        labelIds: labels.map((label) => label.id),
      });
      await ctx.db.$transaction([
        ctx.db.mailboxMessageLabel.deleteMany({
          where: { messageId: message.id },
        }),
        ...(labels.length
          ? [
              ctx.db.mailboxMessageLabel.createMany({
                data: labels.map((label) => ({
                  messageId: message.id,
                  labelId: label.id,
                  mailboxId: input.mailboxId,
                })),
                skipDuplicates: true,
              }),
            ]
          : []),
      ]);
      return { labelIds: labels.map((label) => label.id) };
    }),
  thread: mailboxProcedure
    .input(
      z.object({
        mailboxId: z.string().cuid(),
        threadId: z.string().min(1).max(128),
      }),
    )
    .query(async ({ ctx, input }) => {
      await syncConfiguredMailbox(ctx.db, ctx.team.id, input.mailboxId);
      return ctx.db.mailboxMessage.findMany({
        where: {
          mailboxId: input.mailboxId,
          threadId: input.threadId,
          ...activeMailboxMessage,
          mailbox: { teamId: ctx.team.id, enabled: true },
        },
        select: {
          id: true,
          messageId: true,
          folder: true,
          from: true,
          to: true,
          subject: true,
          text: true,
          isRead: true,
          createdAt: true,
        },
        orderBy: { createdAt: "asc" },
      });
    }),
  updateMessage: mailboxProcedure
    .input(
      z
        .object({
          mailboxId: z.string().cuid(),
          messageId: z.string().cuid(),
          isRead: z.boolean().optional(),
          isStarred: z.boolean().optional(),
          folder: z.nativeEnum(MailboxFolder).optional(),
        })
        .refine(
          (input) =>
            input.isRead !== undefined ||
            input.isStarred !== undefined ||
            input.folder !== undefined,
          "At least one message change is required",
        ),
    )
    .mutation(async ({ ctx, input }) => {
      const mailboxMessage = await ctx.db.mailboxMessage.findFirst({
        where: {
          id: input.messageId,
          mailboxId: input.mailboxId,
          ...activeMailboxMessage,
          mailbox: { teamId: ctx.team.id, enabled: true },
        },
        select: { id: true },
      });
      if (!mailboxMessage) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Message not found",
        });
      }
      await updateStalwartMessage(ctx.db, input);
      return ctx.db.mailboxMessage.update({
        where: { id: mailboxMessage.id },
        data: {
          ...(input.isRead === undefined ? {} : { isRead: input.isRead }),
          ...(input.isStarred === undefined
            ? {}
            : { isStarred: input.isStarred }),
          ...(input.folder === undefined
            ? {}
            : {
                folder: input.folder,
                deletedAt:
                  input.folder === MailboxFolder.TRASH ||
                  input.folder === MailboxFolder.SPAM
                    ? new Date()
                    : null,
              }),
        },
        select: { id: true, folder: true, isRead: true, isStarred: true },
      });
    }),
  updateDraft: mailboxProcedure
    .input(
      z.object({
        mailboxId: z.string().cuid(),
        messageId: z.string().cuid(),
        to: z.array(z.string().email()).max(100),
        subject: z.string().max(998),
        text: z.string().max(2_000_000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const draft = await ctx.db.mailboxMessage.findFirst({
        where: {
          id: input.messageId,
          mailboxId: input.mailboxId,
          ...activeMailboxMessage,
          folder: MailboxFolder.DRAFTS,
          mailbox: { teamId: ctx.team.id, enabled: true },
        },
        select: {
          id: true,
          from: true,
          outboundEmailId: true,
          sizeBytes: true,
        },
      });
      if (!draft) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Draft not found" });
      }
      if (draft.outboundEmailId) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "Draft is already queued and cannot be edited",
        });
      }
      return ctx.db.$transaction(async (tx) => {
        const previousBytes = draft.sizeBytes;
        const nextBytes = Buffer.byteLength(input.text);
        if (nextBytes > previousBytes) {
          await reserveMailboxQuota(tx, {
            teamId: ctx.team.id,
            mailboxId: input.mailboxId,
            bytes: nextBytes - previousBytes,
          });
        } else if (previousBytes > nextBytes) {
          await releaseMailboxQuota(tx, {
            teamId: ctx.team.id,
            mailboxId: input.mailboxId,
            bytes: previousBytes - nextBytes,
          });
        }
        return tx.mailboxMessage.update({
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
          select: { id: true, subject: true, folder: true, updatedAt: true },
        });
      });
    }),
  deleteDraft: mailboxProcedure
    .input(
      z.object({ mailboxId: z.string().cuid(), messageId: z.string().cuid() }),
    )
    .mutation(async ({ ctx, input }) => {
      const draft = await ctx.db.mailboxMessage.findFirst({
        where: {
          id: input.messageId,
          mailboxId: input.mailboxId,
          ...activeMailboxMessage,
          folder: MailboxFolder.DRAFTS,
          outboundEmailId: null,
          mailbox: { teamId: ctx.team.id, enabled: true },
        },
        select: {
          id: true,
          sizeBytes: true,
          attachments: { select: { sizeBytes: true } },
        },
      });
      if (!draft) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Draft not found" });
      }
      await ctx.db.$transaction(async (tx) => {
        await releaseMailboxQuota(tx, {
          teamId: ctx.team.id,
          mailboxId: input.mailboxId,
          bytes:
            draft.sizeBytes +
            draft.attachments.reduce(
              (total, attachment) => total + attachment.sizeBytes,
              0,
            ),
        });
        await tx.mailboxMessage.delete({ where: { id: draft.id } });
      });
      return { deleted: true };
    }),
  createAttachmentUploadUrl: mailboxProcedure
    .input(
      z.object({
        mailboxId: z.string().cuid(),
        messageId: z.string().cuid(),
        filename: z.string().min(1).max(255),
        mimeType: z
          .string()
          .refine(isSafeAttachmentMimeType, "Invalid attachment MIME type"),
        sizeBytes: z
          .number()
          .int()
          .positive()
          .max(MAX_MAILBOX_ATTACHMENT_BYTES),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const draft = await ctx.db.mailboxMessage.findFirst({
        where: {
          id: input.messageId,
          mailboxId: input.mailboxId,
          ...activeMailboxMessage,
          folder: MailboxFolder.DRAFTS,
          outboundEmailId: null,
          mailbox: { teamId: ctx.team.id, enabled: true },
        },
        select: { id: true },
      });
      if (!draft)
        throw new TRPCError({ code: "NOT_FOUND", message: "Draft not found" });
      const storageKey = `mailbox-attachments/${ctx.team.id}/${input.mailboxId}/${input.messageId}/${randomUUID()}-${safeAttachmentName(input.filename)}`;
      const expiresIn = MAILBOX_ATTACHMENT_UPLOAD_URL_TTL_SECONDS;
      const uploadUrl = await getDocumentUploadUrl(
        storageKey,
        input.mimeType,
        undefined,
        {
          expiresIn,
        },
      );
      return { uploadUrl, storageKey, expiresIn };
    }),
  addDraftAttachment: mailboxProcedure
    .input(
      z.object({
        mailboxId: z.string().cuid(),
        messageId: z.string().cuid(),
        filename: z.string().min(1).max(255),
        mimeType: z
          .string()
          .refine(isSafeAttachmentMimeType, "Invalid attachment MIME type"),
        sizeBytes: z
          .number()
          .int()
          .positive()
          .max(MAX_MAILBOX_ATTACHMENT_BYTES),
        storageKey: z.string().min(1).max(512),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      if (
        !isSafeAttachmentStorageKey(
          input.storageKey,
          ctx.team.id,
          input.mailboxId,
          input.messageId,
        )
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Invalid attachment key",
        });
      }
      const draft = await ctx.db.mailboxMessage.findFirst({
        where: {
          id: input.messageId,
          mailboxId: input.mailboxId,
          ...activeMailboxMessage,
          folder: MailboxFolder.DRAFTS,
          outboundEmailId: null,
          mailbox: { teamId: ctx.team.id, enabled: true },
        },
        select: { id: true },
      });
      if (!draft)
        throw new TRPCError({ code: "NOT_FOUND", message: "Draft not found" });
      const bytes = await getDocumentBytes(input.storageKey);
      if (
        bytes.length !== input.sizeBytes ||
        bytes.length > MAX_MAILBOX_ATTACHMENT_BYTES
      ) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Attachment size does not match uploaded object",
        });
      }
      try {
        validateAttachmentPayload(bytes, input.filename, input.mimeType);
      } catch {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Attachment content is invalid or unsafe",
        });
      }
      return ctx.db.$transaction(async (tx) => {
        await reserveMailboxQuota(tx, {
          teamId: ctx.team.id,
          mailboxId: input.mailboxId,
          bytes: input.sizeBytes,
        });
        return tx.mailboxMessageAttachment.create({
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
      });
    }),
  attachmentDownloadUrl: mailboxProcedure
    .input(
      z.object({
        mailboxId: z.string().cuid(),
        messageId: z.string().cuid(),
        attachmentId: z.string().cuid(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const attachment = await ctx.db.mailboxMessageAttachment.findFirst({
        where: {
          id: input.attachmentId,
          messageId: input.messageId,
          message: {
            mailboxId: input.mailboxId,
            ...activeMailboxMessage,
            mailbox: { teamId: ctx.team.id, enabled: true },
          },
        },
        select: { storageKey: true },
      });
      if (!attachment)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Attachment not found",
        });
      return {
        downloadUrl: await getDocumentDownloadUrl(
          attachment.storageKey,
          undefined,
        ),
      };
    }),
  sendDraft: mailboxSendProcedure
    .input(
      z.object({ mailboxId: z.string().cuid(), messageId: z.string().cuid() }),
    )
    .mutation(async ({ ctx, input }) => {
      const draft = await ctx.db.mailboxMessage.findFirst({
        where: {
          id: input.messageId,
          mailboxId: input.mailboxId,
          ...activeMailboxMessage,
          folder: MailboxFolder.DRAFTS,
          mailbox: { teamId: ctx.team.id, enabled: true },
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
      if (!draft)
        throw new TRPCError({ code: "NOT_FOUND", message: "Draft not found" });
      const storedAttachments = await Promise.all(
        draft.attachments.map(async (attachment) => {
          const bytes = await getDocumentBytes(attachment.storageKey);
          if (
            bytes.length !== attachment.sizeBytes ||
            bytes.length > MAX_MAILBOX_ATTACHMENT_BYTES
          ) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "Attachment size does not match metadata",
            });
          }
          validateAttachmentPayload(
            bytes,
            attachment.filename,
            attachment.mimeType,
          );
          return {
            bytes,
            filename: attachment.filename,
            mimeType: attachment.mimeType,
          };
        }),
      );
      const attachments = storedAttachments.map((attachment) => ({
        filename: attachment.filename,
        content: attachment.bytes.toString("base64"),
      }));
      const email = await sendEmail({
        teamId: ctx.team.id,
        mailboxSendKey: `draft:${draft.id}`,
        from: draft.mailbox.address,
        to: draft.to,
        cc: draft.cc,
        bcc: draft.bcc,
        subject: draft.subject,
        text: draft.text ?? undefined,
        html: draft.html ?? undefined,
        attachments,
        storeBody: true,
      });
      await ctx.db.mailboxMessage.update({
        where: { id: draft.id },
        data: {
          sendKey: `draft:${draft.id}`,
          outboundEmailId: email.id,
        },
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
      return ctx.db.mailboxMessage.update({
        where: { id: draft.id },
        data: {
          messageId: `sent-${email.id}`,
          ...(stalwartSent ? { storeEmailId: stalwartSent.emailId } : {}),
          folder: MailboxFolder.SENT,
          isRead: true,
        },
        select: { id: true, messageId: true, threadId: true, folder: true },
      });
    }),
  reply: mailboxSendProcedure
    .input(
      z.object({
        mailboxId: z.string().cuid(),
        messageId: z.string().cuid(),
        text: z.string().trim().min(1).max(2_000_000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const original = await ctx.db.mailboxMessage.findFirst({
        where: {
          id: input.messageId,
          mailboxId: input.mailboxId,
          ...activeMailboxMessage,
          mailbox: { teamId: ctx.team.id, enabled: true },
        },
        select: {
          id: true,
          messageId: true,
          storeMessageId: true,
          storeEmailId: true,
          threadId: true,
          from: true,
          subject: true,
        },
      });
      const mailbox = await ctx.db.mailbox.findFirst({
        where: { id: input.mailboxId, teamId: ctx.team.id, enabled: true },
        select: {
          address: true,
          storeAccountId: true,
          storeCredentialCiphertext: true,
        },
      });
      if (!original || !mailbox) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Message not found",
        });
      }

      const subject = /^re:/i.test(original.subject)
        ? original.subject
        : `Re: ${original.subject}`;
      const sendKey = `reply:${original.messageId}:${input.text}`;
      const pending = await ensurePendingMailboxMessage(ctx.db, {
        mailboxId: input.mailboxId,
        sendKey,
        threadId: original.threadId,
        from: mailbox.address,
        to: [original.from],
        cc: [],
        bcc: [],
        subject,
        text: input.text,
      });
      const email = await sendEmail({
        teamId: ctx.team.id,
        mailboxSendKey: sendKey,
        from: mailbox.address,
        to: [original.from],
        subject,
        text: input.text,
        storeBody: true,
        inReplyToMessageId: original.messageId,
      });
      await ctx.db.mailboxMessage.update({
        where: { id: pending.id },
        data: { outboundEmailId: email.id },
      });
      const stalwartSent = await appendStalwartSentMessage({
        mailbox,
        idempotencyKey: sendKey,
        to: [original.from],
        subject,
        text: input.text,
        inReplyTo: original.storeMessageId ? [original.storeMessageId] : null,
        attachments: [],
      });

      const sent = await ctx.db.mailboxMessage.update({
        where: { id: pending.id },
        data: {
          messageId: `sent-${email.id}`,
          ...(stalwartSent ? { storeEmailId: stalwartSent.emailId } : {}),
          folder: MailboxFolder.SENT,
          isRead: true,
        },
        select: { id: true, messageId: true, threadId: true, folder: true },
      });
      return { emailId: email.id, message: sent };
    }),
  replyAll: mailboxSendProcedure
    .input(
      z.object({
        mailboxId: z.string().cuid(),
        messageId: z.string().cuid(),
        text: z.string().trim().min(1).max(2_000_000),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const original = await ctx.db.mailboxMessage.findFirst({
        where: {
          id: input.messageId,
          mailboxId: input.mailboxId,
          ...activeMailboxMessage,
          mailbox: { teamId: ctx.team.id, enabled: true },
        },
        select: {
          id: true,
          messageId: true,
          threadId: true,
          from: true,
          to: true,
          cc: true,
          subject: true,
          storeMessageId: true,
          storeEmailId: true,
        },
      });
      const mailbox = await ctx.db.mailbox.findFirst({
        where: { id: input.mailboxId, teamId: ctx.team.id, enabled: true },
        select: {
          address: true,
          storeAccountId: true,
          storeCredentialCiphertext: true,
        },
      });
      if (!original || !mailbox)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Message not found",
        });
      const recipients = uniqueMailboxRecipients(
        [original.from, ...original.to, ...original.cc],
        mailbox.address,
      );
      if (recipients.length === 0)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "No reply-all recipients",
        });
      const subject = /^re:/i.test(original.subject)
        ? original.subject
        : `Re: ${original.subject}`;
      const sendKey = `reply-all:${original.messageId}:${input.text}`;
      const pending = await ensurePendingMailboxMessage(ctx.db, {
        mailboxId: input.mailboxId,
        sendKey,
        threadId: original.threadId,
        from: mailbox.address,
        to: recipients,
        cc: [],
        bcc: [],
        subject,
        text: input.text,
      });
      const email = await sendEmail({
        teamId: ctx.team.id,
        mailboxSendKey: sendKey,
        from: mailbox.address,
        to: recipients,
        subject,
        text: input.text,
        storeBody: true,
        inReplyToMessageId: original.messageId,
      });
      await ctx.db.mailboxMessage.update({
        where: { id: pending.id },
        data: { outboundEmailId: email.id },
      });
      const stalwartSent = await appendStalwartSentMessage({
        mailbox,
        idempotencyKey: sendKey,
        to: recipients,
        subject,
        text: input.text,
        inReplyTo: original.storeMessageId ? [original.storeMessageId] : null,
        attachments: [],
      });
      const sent = await ctx.db.mailboxMessage.update({
        where: { id: pending.id },
        data: {
          messageId: `sent-${email.id}`,
          ...(stalwartSent ? { storeEmailId: stalwartSent.emailId } : {}),
          folder: MailboxFolder.SENT,
          isRead: true,
        },
        select: { id: true, messageId: true, threadId: true, folder: true },
      });
      return { emailId: email.id, message: sent };
    }),
  forward: mailboxSendProcedure
    .input(
      z.object({
        mailboxId: z.string().cuid(),
        messageId: z.string().cuid(),
        to: z.array(z.string().email()).min(1).max(100),
        note: z.string().max(2_000_000).default(""),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const original = await ctx.db.mailboxMessage.findFirst({
        where: {
          id: input.messageId,
          mailboxId: input.mailboxId,
          ...activeMailboxMessage,
          mailbox: { teamId: ctx.team.id, enabled: true },
        },
        select: {
          from: true,
          to: true,
          cc: true,
          subject: true,
          text: true,
          createdAt: true,
          attachments: true,
        },
      });
      const mailbox = await ctx.db.mailbox.findFirst({
        where: { id: input.mailboxId, teamId: ctx.team.id, enabled: true },
        select: {
          address: true,
          storeAccountId: true,
          storeCredentialCiphertext: true,
        },
      });
      if (!original || !mailbox)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Message not found",
        });
      const subject = /^fwd:/i.test(original.subject)
        ? original.subject
        : `Fwd: ${original.subject}`;
      const text = forwardedText({
        ...original,
        date: original.createdAt,
        note: input.note,
      });
      const sendKey = `forward:${input.messageId}:${input.to.join(",")}:${input.note}`;
      const attachments = await Promise.all(
        original.attachments.map(async (attachment) => {
          const bytes = await getDocumentBytes(attachment.storageKey);
          if (
            bytes.length !== attachment.sizeBytes ||
            bytes.length > MAX_MAILBOX_ATTACHMENT_BYTES
          ) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message: "Attachment size does not match metadata",
            });
          }
          validateAttachmentPayload(
            bytes,
            attachment.filename,
            attachment.mimeType,
          );
          return {
            filename: attachment.filename,
            content: bytes.toString("base64"),
            mimeType: attachment.mimeType,
            bytes,
            source: attachment,
          };
        }),
      );
      const pending = await ensurePendingMailboxMessage(ctx.db, {
        mailboxId: input.mailboxId,
        sendKey,
        threadId: mailboxThreadId(),
        from: mailbox.address,
        to: input.to,
        cc: [],
        bcc: [],
        subject,
        text,
      });
      const email = await sendEmail({
        teamId: ctx.team.id,
        mailboxSendKey: sendKey,
        from: mailbox.address,
        to: input.to,
        subject,
        text,
        attachments: attachments.map(({ filename, content }) => ({
          filename,
          content,
        })),
        storeBody: true,
      });
      await ctx.db.mailboxMessage.update({
        where: { id: pending.id },
        data: { outboundEmailId: email.id },
      });
      const stalwartSent = await appendStalwartSentMessage({
        mailbox,
        idempotencyKey: sendKey,
        to: input.to,
        subject,
        text,
        attachments: attachments.map(({ filename, mimeType, bytes }) => ({
          filename,
          mimeType,
          bytes,
        })),
      });
      const sent = await ctx.db.$transaction(async (tx) => {
        const updated = await tx.mailboxMessage.update({
          where: { id: pending.id },
          data: {
            messageId: `sent-${email.id}`,
            ...(stalwartSent ? { storeEmailId: stalwartSent.emailId } : {}),
            folder: MailboxFolder.SENT,
            isRead: true,
          },
          select: { id: true, messageId: true, threadId: true, folder: true },
        });
        if (attachments.length > 0) {
          const existingAttachmentCount =
            await tx.mailboxMessageAttachment.count({
              where: { messageId: pending.id },
            });
          if (existingAttachmentCount === 0) {
            await tx.mailboxMessageAttachment.createMany({
              data: attachments.map(({ source }) => ({
                messageId: pending.id,
                mailboxId: input.mailboxId,
                filename: source.filename,
                mimeType: source.mimeType,
                sizeBytes: source.sizeBytes,
                storageKey: source.storageKey,
              })),
            });
          }
        }
        return updated;
      });
      return { emailId: email.id, message: sent };
    }),
  createDraft: mailboxProcedure
    .input(
      z.object({
        mailboxId: z.string().cuid(),
        to: z.array(z.string().email()).max(100),
        subject: z.string().max(998).default(""),
        text: z.string().max(2_000_000).default(""),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const mailbox = await ctx.db.mailbox.findFirst({
        where: { id: input.mailboxId, teamId: ctx.team.id, enabled: true },
        select: { id: true, address: true },
      });
      if (!mailbox) throw new Error("Mailbox not found");
      return ctx.db.$transaction(async (tx) => {
        const sizeBytes = Buffer.byteLength(input.text);
        await reserveMailboxQuota(tx, {
          teamId: ctx.team.id,
          mailboxId: mailbox.id,
          bytes: sizeBytes,
        });
        return tx.mailboxMessage.create({
          data: {
            mailboxId: mailbox.id,
            teamId: ctx.team.id,
            messageId: `draft-${randomUUID()}`,
            threadId: mailboxThreadId(),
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
            sizeBytes,
          },
          select: { id: true, subject: true, folder: true },
        });
      });
    }),
});
