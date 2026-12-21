import { createRoute, z } from "@hono/zod-openapi";
import { MailboxFolder } from "@prisma/client";
import { getMcpAuditDetails, PublicAPIApp } from "~/server/public-api/hono";
import { IdempotencyService } from "~/server/service/idempotency-service";
import {
  createPublicMailboxLabel,
  createPublicMailboxAttachmentUpload,
  addPublicMailboxAttachment,
  createPublicMailboxDraft,
  deletePublicMailboxDraft,
  getPublicMailboxMessage,
  listPublicMailboxLabels,
  listPublicMailboxMessages,
  listPublicMailboxSieveScripts,
  savePublicMailboxSieveFilter,
  listPublicMailboxes,
  forwardPublicMailboxMessage,
  replyAllPublicMailboxMessage,
  replyPublicMailboxMessage,
  sendPublicMailboxDraft,
  updatePublicMailboxDraft,
} from "~/server/service/mailbox-public-service";
import { createMailboxForTeam } from "~/server/service/mailbox-provisioning-service";
import { UnsendApiError } from "~/server/public-api/api-error";

const mailboxId = z.object({
  mailboxId: z
    .string()
    .cuid()
    .openapi({ param: { name: "mailboxId", in: "path" } }),
});

const messageParams = z.object({
  mailboxId: z
    .string()
    .cuid()
    .openapi({ param: { name: "mailboxId", in: "path" } }),
  messageId: z
    .string()
    .cuid()
    .openapi({ param: { name: "messageId", in: "path" } }),
});

const mailboxSchema = z.object({
  id: z.string(),
  address: z.string().email(),
  displayName: z.string().nullable(),
  quotaBytes: z.string(),
  storeProvisionedAt: z.string().datetime().nullable(),
});

const labelSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: z.string().nullable(),
});

const draftSchema = z.object({
  id: z.string(),
  messageId: z.string(),
  subject: z.string(),
  folder: z.literal(MailboxFolder.DRAFTS),
  updatedAt: z.string().datetime(),
});

const sentDraftSchema = z.object({
  emailId: z.string(),
  message: z.object({
    id: z.string(),
    messageId: z.string(),
    threadId: z.string(),
    folder: z.literal(MailboxFolder.SENT),
  }),
});

const replyBody = z.object({
  text: z.string().trim().min(1).max(2_000_000),
});

const forwardBody = z.object({
  to: z.array(z.string().email()).min(1).max(100),
  note: z.string().max(2_000_000).default(""),
});

const sieveFilterBody = z.object({
  name: z.string().trim().min(1).max(128),
  field: z.enum(["subject", "from"]),
  operator: z.enum(["contains", "is"]),
  value: z.string().trim().min(1).max(998),
  action: z.enum(["archive", "trash", "keep"]),
});

const sieveScriptSchema = z.object({
  id: z.string(),
  name: z.string().optional(),
  isActive: z.boolean().optional(),
});

const draftBody = z.object({
  to: z.array(z.string().email()).max(100),
  subject: z.string().max(998).default(""),
  text: z.string().max(2_000_000).default(""),
});

const attachmentBody = z.object({
  filename: z.string().trim().min(1).max(255),
  mimeType: z
    .string()
    .trim()
    .refine(
      (value) =>
        /^[A-Za-z0-9!#$%&'*+.^`|~-]+\/[A-Za-z0-9!#$%&'*+.^`|~-]+$/.test(value),
      "Invalid attachment MIME type",
    ),
  sizeBytes: z
    .number()
    .int()
    .positive()
    .max(25 * 1024 * 1024),
});

const attachmentRecordSchema = z.object({
  id: z.string(),
  filename: z.string(),
  mimeType: z.string(),
  sizeBytes: z.number(),
});

const mailboxLabelRecordSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: z.string(),
});

const mailboxCreateBody = z.object({
  address: z.string().trim().email(),
  displayName: z.string().trim().max(120).optional(),
});

const messageSummarySchema = z.object({
  id: z.string(),
  messageId: z.string(),
  threadId: z.string(),
  folder: z.nativeEnum(MailboxFolder),
  from: z.string(),
  to: z.array(z.string()),
  subject: z.string(),
  text: z.string().nullable(),
  isRead: z.boolean(),
  isStarred: z.boolean(),
  createdAt: z.string().datetime(),
});

const mailboxMessageSchema = z.object({
  id: z.string(),
  messageId: z.string(),
  threadId: z.string(),
  folder: z.nativeEnum(MailboxFolder),
  from: z.string(),
  to: z.array(z.string()),
  cc: z.array(z.string()),
  bcc: z.array(z.string()),
  subject: z.string(),
  text: z.string().nullable(),
  html: z.string().nullable(),
  isRead: z.boolean(),
  isStarred: z.boolean(),
  legalHold: z.boolean(),
  createdAt: z.string().datetime(),
  attachments: z.array(attachmentRecordSchema),
  labels: z.array(mailboxLabelRecordSchema),
});

type PublicMailboxMessage = Awaited<ReturnType<typeof getPublicMailboxMessage>>;

function serializeMailboxMessage(message: PublicMailboxMessage) {
  return {
    id: message.id,
    messageId: message.messageId,
    threadId: message.threadId,
    folder: message.folder,
    from: message.from,
    to: message.to,
    cc: message.cc,
    bcc: message.bcc,
    subject: message.subject,
    text: message.text,
    html: message.html,
    isRead: message.isRead,
    isStarred: message.isStarred,
    legalHold: message.legalHold,
    createdAt: message.createdAt.toISOString(),
    attachments: message.attachments.map((attachment) => ({
      id: attachment.id,
      filename: attachment.filename,
      mimeType: attachment.mimeType,
      sizeBytes: attachment.sizeBytes,
    })),
    labels: message.labels.map((label) => ({
      id: label.id,
      name: label.name,
      color: label.color,
    })),
  };
}

const query = z.object({
  folder: z.nativeEnum(MailboxFolder).default(MailboxFolder.INBOX),
  search: z.string().trim().max(120).optional(),
  isRead: z.coerce.boolean().optional(),
  isStarred: z.coerce.boolean().optional(),
  labelId: z.string().cuid().optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

function iso(value: Date | null) {
  return value?.toISOString() ?? null;
}

function serializeDraft<T extends { updatedAt: Date | string }>(draft: T) {
  return {
    ...draft,
    updatedAt:
      draft.updatedAt instanceof Date
        ? draft.updatedAt.toISOString()
        : new Date(draft.updatedAt).toISOString(),
  };
}

function mapError(error: unknown): never {
  const message = error instanceof Error ? error.message : "";
  if (
    message === "MAILBOX_NOT_FOUND" ||
    message === "MAILBOX_MESSAGE_NOT_FOUND" ||
    message === "DRAFT_NOT_FOUND"
  ) {
    throw new UnsendApiError({
      code: "NOT_FOUND",
      message: "Mailbox resource not found",
    });
  }
  if (
    message === "MAILBOX_ATTACHMENT_SIZE_MISMATCH" ||
    message === "MAILBOX_ATTACHMENT_INVALID"
  ) {
    throw new UnsendApiError({
      code: "BAD_REQUEST",
      message: "Mailbox attachment is invalid",
    });
  }
  if (message === "NO_REPLY_ALL_RECIPIENTS") {
    throw new UnsendApiError({
      code: "BAD_REQUEST",
      message: "No reply-all recipients",
    });
  }
  if (message === "Mailbox is not provisioned in the Stalwart store") {
    throw new UnsendApiError({
      code: "SERVICE_UNAVAILABLE",
      message: "Mailbox store is not provisioned",
    });
  }
  if (message === "Sieve command is not allowed for mailbox filters") {
    throw new UnsendApiError({
      code: "BAD_REQUEST",
      message: "Mailbox filter command is not allowed",
    });
  }
  if (message === "STALWART_MAILBOX_STORE_NOT_CONFIGURED") {
    throw new UnsendApiError({
      code: "SERVICE_UNAVAILABLE",
      message: "Mailbox store is not configured",
    });
  }
  if (message === "MAILBOX_ALREADY_EXISTS") {
    throw new UnsendApiError({
      code: "NOT_UNIQUE",
      message: "Mailbox already exists",
    });
  }
  if (message === "MAILBOX_PROVISIONING_FAILED") {
    throw new UnsendApiError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Mailbox provisioning failed",
    });
  }
  if (message === "MAILBOX_QUOTA_EXCEEDED") {
    throw new UnsendApiError({
      code: "BAD_REQUEST",
      message: "Mailbox storage quota exceeded",
    });
  }
  if (message === "MAILBOX_QUOTA_UNAVAILABLE") {
    throw new UnsendApiError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Mailbox storage quota is unavailable",
    });
  }
  throw error;
}

function contextDetails(
  c: Parameters<Parameters<PublicAPIApp["openapi"]>[1]>[0],
  operation: string,
) {
  return getMcpAuditDetails(c, operation);
}

export default function registerMailboxRoutes(app: PublicAPIApp) {
  app.openapi(
    createRoute({
      method: "post",
      path: "/v1/mailboxes/{mailboxId}/drafts/{messageId}/attachments/upload-url",
      request: {
        params: messageParams,
        body: {
          required: true,
          content: { "application/json": { schema: attachmentBody } },
        },
      },
      responses: {
        200: {
          content: {
            "application/json": {
              schema: z.object({
                uploadUrl: z.string().url(),
                storageKey: z.string(),
                expiresIn: z.number(),
              }),
            },
          },
          description: "Create mailbox attachment upload URL",
        },
      },
    }),
    async (c): Promise<any> => {
      try {
        const params = c.req.valid("param");
        return c.json(
          await IdempotencyService.withResourceIdempotency({
            teamId: c.var.team.id,
            idemKey: c.req.header("Idempotency-Key"),
            payload: { ...params, ...c.req.valid("json") },
            operationName: "create_mailbox_attachment_upload",
            operation: () =>
              createPublicMailboxAttachmentUpload(
                c.var.team.id,
                {
                  ...params,
                  ...c.req.valid("json"),
                },
                contextDetails(c, "create_mailbox_attachment_upload"),
              ),
          }),
        );
      } catch (error) {
        throw mapError(error);
      }
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/v1/mailboxes/{mailboxId}/drafts/{messageId}/attachments",
      request: {
        params: messageParams,
        body: {
          required: true,
          content: {
            "application/json": {
              schema: attachmentBody.extend({
                storageKey: z.string().min(1).max(512),
              }),
            },
          },
        },
      },
      responses: {
        200: {
          content: { "application/json": { schema: attachmentRecordSchema } },
          description: "Attach uploaded object to mailbox draft",
        },
      },
    }),
    async (c): Promise<any> => {
      try {
        const params = c.req.valid("param");
        const body = c.req.valid("json");
        return c.json(
          await IdempotencyService.withResourceIdempotency({
            teamId: c.var.team.id,
            idemKey: c.req.header("Idempotency-Key"),
            payload: { ...params, ...body },
            operationName: "add_mailbox_attachment",
            operation: () =>
              addPublicMailboxAttachment(
                c.var.team.id,
                { ...params, ...body },
                contextDetails(c, "add_mailbox_attachment"),
              ),
          }),
        );
      } catch (error) {
        throw mapError(error);
      }
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/v1/mailboxes",
      responses: {
        200: {
          content: { "application/json": { schema: z.array(mailboxSchema) } },
          description: "List mailboxes",
        },
      },
    }),
    async (c) =>
      c.json(
        (await listPublicMailboxes(c.var.team.id)).map((mailbox) => ({
          ...mailbox,
          storeProvisionedAt: iso(mailbox.storeProvisionedAt),
        })),
      ),
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/v1/mailboxes",
      request: {
        body: {
          required: true,
          content: { "application/json": { schema: mailboxCreateBody } },
        },
      },
      responses: {
        200: {
          content: { "application/json": { schema: mailboxSchema } },
          description: "Create and provision a mailbox",
        },
      },
    }),
    async (c): Promise<any> => {
      try {
        const body = c.req.valid("json");
        const mailbox = await IdempotencyService.withResourceIdempotency({
          teamId: c.var.team.id,
          idemKey: c.req.header("Idempotency-Key"),
          payload: body,
          operationName: "create_mailbox",
          operation: () =>
            createMailboxForTeam({
              teamId: c.var.team.id,
              ...body,
              auditContext: contextDetails(c, "create_mailbox"),
            }),
        });
        const quotaBytes = mailbox.quota?.quotaBytes ?? 0n;
        const { quota: _quota, ...mailboxPayload } = mailbox;
        return c.json({
          ...mailboxPayload,
          quotaBytes: quotaBytes.toString(),
          storeProvisionedAt: iso(mailbox.storeProvisionedAt),
        });
      } catch (error) {
        throw mapError(error);
      }
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/v1/mailboxes/{mailboxId}/filters",
      request: { params: mailboxId },
      responses: {
        200: {
          content: {
            "application/json": { schema: z.array(sieveScriptSchema) },
          },
          description: "List mailbox Sieve filters",
        },
      },
    }),
    async (c): Promise<any> => {
      try {
        return c.json(
          await listPublicMailboxSieveScripts(
            c.var.team.id,
            c.req.valid("param").mailboxId,
          ),
        );
      } catch (error) {
        throw mapError(error);
      }
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/v1/mailboxes/{mailboxId}/filters",
      request: {
        params: mailboxId,
        body: {
          required: true,
          content: { "application/json": { schema: sieveFilterBody } },
        },
      },
      responses: {
        200: {
          content: { "application/json": { schema: sieveScriptSchema } },
          description: "Save mailbox Sieve filter",
        },
      },
    }),
    async (c): Promise<any> => {
      try {
        const params = c.req.valid("param");
        const body = c.req.valid("json");
        return c.json(
          await IdempotencyService.withResourceIdempotency({
            teamId: c.var.team.id,
            idemKey: c.req.header("Idempotency-Key"),
            payload: { ...params, ...body },
            operationName: "save_mailbox_filter",
            operation: () =>
              savePublicMailboxSieveFilter(
                c.var.team.id,
                { ...params, ...body },
                contextDetails(c, "save_mailbox_filter"),
              ),
          }),
        );
      } catch (error) {
        throw mapError(error);
      }
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/v1/mailboxes/{mailboxId}/drafts",
      request: {
        params: mailboxId,
        body: {
          required: true,
          content: { "application/json": { schema: draftBody } },
        },
      },
      responses: {
        200: {
          content: { "application/json": { schema: draftSchema } },
          description: "Create mailbox draft",
        },
      },
    }),
    async (c): Promise<any> => {
      try {
        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const response = await IdempotencyService.withResourceIdempotency({
          teamId: c.var.team.id,
          idemKey: c.req.header("Idempotency-Key"),
          payload: { ...params, ...body },
          operationName: "create_mailbox_draft",
          operation: () =>
            createPublicMailboxDraft(
              c.var.team.id,
              { ...params, ...body },
              contextDetails(c, "create_mailbox_draft"),
            ),
        });
        return c.json(serializeDraft(response));
      } catch (error) {
        throw mapError(error);
      }
    },
  );

  app.openapi(
    createRoute({
      method: "patch",
      path: "/v1/mailboxes/{mailboxId}/drafts/{messageId}",
      request: {
        params: messageParams,
        body: {
          required: true,
          content: { "application/json": { schema: draftBody } },
        },
      },
      responses: {
        200: {
          content: { "application/json": { schema: draftSchema } },
          description: "Update mailbox draft",
        },
      },
    }),
    async (c): Promise<any> => {
      try {
        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const response = await IdempotencyService.withResourceIdempotency({
          teamId: c.var.team.id,
          idemKey: c.req.header("Idempotency-Key"),
          payload: { ...params, ...body },
          operationName: "update_mailbox_draft",
          operation: () =>
            updatePublicMailboxDraft(
              c.var.team.id,
              { ...params, ...body },
              contextDetails(c, "update_mailbox_draft"),
            ),
        });
        return c.json(serializeDraft(response));
      } catch (error) {
        throw mapError(error);
      }
    },
  );

  app.openapi(
    createRoute({
      method: "delete",
      path: "/v1/mailboxes/{mailboxId}/drafts/{messageId}",
      request: { params: messageParams },
      responses: {
        200: {
          content: {
            "application/json": {
              schema: z.object({ deleted: z.literal(true), id: z.string() }),
            },
          },
          description: "Delete mailbox draft",
        },
      },
    }),
    async (c): Promise<any> => {
      try {
        const params = c.req.valid("param");
        return c.json(
          await IdempotencyService.withResourceIdempotency({
            teamId: c.var.team.id,
            idemKey: c.req.header("Idempotency-Key"),
            payload: params,
            operationName: "delete_mailbox_draft",
            operation: () =>
              deletePublicMailboxDraft(
                c.var.team.id,
                params,
                contextDetails(c, "delete_mailbox_draft"),
              ),
          }),
        );
      } catch (error) {
        throw mapError(error);
      }
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/v1/mailboxes/{mailboxId}/drafts/{messageId}/send",
      request: { params: messageParams },
      responses: {
        200: {
          content: { "application/json": { schema: sentDraftSchema } },
          description: "Send mailbox draft",
        },
      },
    }),
    async (c): Promise<any> => {
      try {
        const params = c.req.valid("param");
        return c.json(
          await IdempotencyService.withResourceIdempotency({
            teamId: c.var.team.id,
            idemKey: c.req.header("Idempotency-Key"),
            payload: params,
            operationName: "send_mailbox_draft",
            operation: () =>
              sendPublicMailboxDraft(
                c.var.team.id,
                params,
                contextDetails(c, "send_mailbox_draft"),
              ),
          }),
        );
      } catch (error) {
        throw mapError(error);
      }
    },
  );

  for (const action of [
    {
      path: "/v1/mailboxes/{mailboxId}/messages/{messageId}/reply" as const,
      operationName: "reply_mailbox_message",
      handler: replyPublicMailboxMessage,
    },
    {
      path: "/v1/mailboxes/{mailboxId}/messages/{messageId}/reply-all" as const,
      operationName: "reply_all_mailbox_message",
      handler: replyAllPublicMailboxMessage,
    },
  ]) {
    app.openapi(
      createRoute({
        method: "post",
        path: action.path,
        request: {
          params: messageParams,
          body: {
            required: true,
            content: { "application/json": { schema: replyBody } },
          },
        },
        responses: {
          200: {
            content: { "application/json": { schema: sentDraftSchema } },
            description: action.operationName,
          },
        },
      }),
      async (c): Promise<any> => {
        try {
          const params = c.req.valid("param");
          const body = c.req.valid("json");
          return c.json(
            await IdempotencyService.withResourceIdempotency({
              teamId: c.var.team.id,
              idemKey: c.req.header("Idempotency-Key"),
              payload: { ...params, ...body },
              operationName: action.operationName,
              operation: () =>
                action.handler(
                  c.var.team.id,
                  { ...params, ...body },
                  contextDetails(c, action.operationName),
                ),
            }),
          );
        } catch (error) {
          throw mapError(error);
        }
      },
    );
  }

  app.openapi(
    createRoute({
      method: "post",
      path: "/v1/mailboxes/{mailboxId}/messages/{messageId}/forward",
      request: {
        params: messageParams,
        body: {
          required: true,
          content: { "application/json": { schema: forwardBody } },
        },
      },
      responses: {
        200: {
          content: { "application/json": { schema: sentDraftSchema } },
          description: "Forward mailbox message",
        },
      },
    }),
    async (c): Promise<any> => {
      try {
        const params = c.req.valid("param");
        const body = c.req.valid("json");
        return c.json(
          await IdempotencyService.withResourceIdempotency({
            teamId: c.var.team.id,
            idemKey: c.req.header("Idempotency-Key"),
            payload: { ...params, ...body },
            operationName: "forward_mailbox_message",
            operation: () =>
              forwardPublicMailboxMessage(
                c.var.team.id,
                { ...params, ...body },
                contextDetails(c, "forward_mailbox_message"),
              ),
          }),
        );
      } catch (error) {
        throw mapError(error);
      }
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/v1/mailboxes/{mailboxId}/labels",
      request: { params: mailboxId },
      responses: {
        200: {
          content: { "application/json": { schema: z.array(labelSchema) } },
          description: "List mailbox labels",
        },
      },
    }),
    async (c) => {
      try {
        return c.json(
          await listPublicMailboxLabels(
            c.var.team.id,
            c.req.valid("param").mailboxId,
          ),
        );
      } catch (error) {
        throw mapError(error);
      }
    },
  );

  app.openapi(
    createRoute({
      method: "post",
      path: "/v1/mailboxes/{mailboxId}/labels",
      request: {
        params: mailboxId,
        body: {
          required: true,
          content: {
            "application/json": {
              schema: z.object({
                name: z.string().trim().min(1).max(50),
                color: z
                  .string()
                  .regex(/^#[0-9a-fA-F]{6}$/)
                  .optional(),
              }),
            },
          },
        },
      },
      responses: {
        200: {
          content: { "application/json": { schema: labelSchema } },
          description: "Create mailbox label",
        },
      },
    }),
    async (c): Promise<any> => {
      try {
        const params = c.req.valid("param");
        const body = c.req.valid("json");
        const response = await IdempotencyService.withResourceIdempotency({
          teamId: c.var.team.id,
          idemKey: c.req.header("Idempotency-Key"),
          payload: { ...params, ...body },
          operationName: "create_mailbox_label",
          operation: () =>
            createPublicMailboxLabel(
              c.var.team.id,
              { ...params, ...body },
              contextDetails(c, "create_mailbox_label"),
            ),
        });
        return c.json(response);
      } catch (error) {
        throw mapError(error);
      }
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/v1/mailboxes/{mailboxId}/messages",
      request: { params: mailboxId, query },
      responses: {
        200: {
          content: {
            "application/json": {
              schema: z.object({
                data: z.array(messageSummarySchema),
                count: z.number().int(),
              }),
            },
          },
          description: "List mailbox messages",
        },
      },
    }),
    async (c): Promise<any> => {
      try {
        const result = await listPublicMailboxMessages(c.var.team.id, {
          mailboxId: c.req.valid("param").mailboxId,
          ...c.req.valid("query"),
        });
        return c.json({
          data: result.data.map((message) => ({
            ...message,
            createdAt: message.createdAt.toISOString(),
          })),
          count: result.count,
        });
      } catch (error) {
        throw mapError(error);
      }
    },
  );

  app.openapi(
    createRoute({
      method: "get",
      path: "/v1/mailboxes/{mailboxId}/messages/{messageId}",
      request: { params: messageParams },
      responses: {
        200: {
          content: { "application/json": { schema: mailboxMessageSchema } },
          description: "Get mailbox message",
        },
      },
    }),
    async (c): Promise<any> => {
      try {
        const message = await getPublicMailboxMessage(
          c.var.team.id,
          c.req.valid("param").mailboxId,
          c.req.valid("param").messageId,
        );
        return c.json(serializeMailboxMessage(message));
      } catch (error) {
        throw mapError(error);
      }
    },
  );
}
