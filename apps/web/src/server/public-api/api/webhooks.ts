import { createRoute, z } from "@hono/zod-openapi";
import {
  ApiPermission,
  WebhookCallStatus,
  WebhookStatus,
} from "@prisma/client";
import { WebhookEvents } from "@usesend/lib/src/webhook/webhook-events";

import { db } from "~/server/db";
import { PublicAPIApp } from "~/server/public-api/hono";
import { WebhookService } from "~/server/service/webhook-service";
import { IdempotencyService } from "~/server/service/idempotency-service";
import { appendAuditLog } from "~/server/service/audit-log";

const eventType = z.enum(WebhookEvents);
const webhookFields = {
  url: z.string().url().max(2048),
  description: z.string().max(500).nullable().optional(),
  eventTypes: z.array(eventType).max(100),
  domainIds: z.array(z.number().int().positive()).max(100).optional(),
};
const webhookResponse = z.object({
  id: z.string(),
  url: z.string(),
  description: z.string().nullable(),
  eventTypes: z.array(z.string()),
  domainIds: z.array(z.number()),
  status: z.nativeEnum(WebhookStatus),
  createdAt: z.union([z.string(), z.date()]),
  updatedAt: z.union([z.string(), z.date()]),
});
const webhookWithSecretResponse = webhookResponse.extend({
  secret: z.string(),
});
const webhookCallResponse = z.object({
  id: z.string(),
  webhookId: z.string(),
  eventId: z.string().nullable(),
  type: z.string(),
  status: z.nativeEnum(WebhookCallStatus),
  attempt: z.number().int(),
  nextAttemptAt: z.union([z.string(), z.date()]).nullable(),
  lastError: z.string().nullable(),
  responseStatus: z.number().int().nullable(),
  responseTimeMs: z.number().int().nullable(),
  createdAt: z.union([z.string(), z.date()]),
  updatedAt: z.union([z.string(), z.date()]),
});

function safeWebhookCall(call: {
  id: string;
  webhookId: string;
  eventId: string | null;
  type: string;
  status: WebhookCallStatus;
  attempt: number;
  nextAttemptAt: Date | null;
  lastError: string | null;
  responseStatus: number | null;
  responseTimeMs: number | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: call.id,
    webhookId: call.webhookId,
    eventId: call.eventId,
    type: call.type,
    status: call.status,
    attempt: call.attempt,
    nextAttemptAt: call.nextAttemptAt,
    lastError: call.lastError,
    responseStatus: call.responseStatus,
    responseTimeMs: call.responseTimeMs,
    createdAt: call.createdAt,
    updatedAt: call.updatedAt,
  };
}

function safeWebhook(webhook: {
  id: string;
  url: string;
  description: string | null;
  eventTypes: string[];
  domainIds: number[];
  status: WebhookStatus;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: webhook.id,
    url: webhook.url,
    description: webhook.description,
    eventTypes: webhook.eventTypes,
    domainIds: webhook.domainIds,
    status: webhook.status,
    createdAt: webhook.createdAt,
    updatedAt: webhook.updatedAt,
  };
}

function auditDetails(
  team: { apiKeyId: number; apiKey: { permission?: ApiPermission } },
  operation: string,
  c: any,
) {
  const isMcpWrite = team.apiKey.permission === ApiPermission.MCP_WRITE;
  const tool = isMcpWrite ? c.req.header("x-dz23-mcp-tool") : undefined;
  const confirmed =
    isMcpWrite && c.req.header("x-dz23-mcp-confirmed") === "true";
  const correlationId = isMcpWrite
    ? c.req.header("x-dz23-correlation-id")
    : undefined;
  return {
    actor: team.apiKey.permission === ApiPermission.MCP_WRITE ? "mcp" : "api",
    apiKeyId: team.apiKeyId,
    operation,
    ...(tool
      ? {
          tool,
          confirmation: confirmed,
          decision: confirmed ? "confirmed" : "not_confirmed",
        }
      : {}),
    ...(correlationId ? { correlationId } : {}),
  };
}

const listRoute = createRoute({
  method: "get",
  path: "/v1/webhooks",
  responses: {
    200: {
      content: { "application/json": { schema: z.array(webhookResponse) } },
      description: "List tenant-scoped webhooks",
    },
  },
});
const getRoute = createRoute({
  method: "get",
  path: "/v1/webhooks/{webhookId}",
  request: { params: z.object({ webhookId: z.string().min(1).max(128) }) },
  responses: {
    200: {
      content: { "application/json": { schema: webhookResponse } },
      description: "Get a tenant-scoped webhook",
    },
  },
});
const createRouteDefinition = createRoute({
  method: "post",
  path: "/v1/webhooks",
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: z.object(webhookFields) } },
    },
  },
  responses: {
    200: {
      content: { "application/json": { schema: webhookWithSecretResponse } },
      description: "Create a webhook and return its signing secret once",
    },
  },
});
const updateRoute = createRoute({
  method: "patch",
  path: "/v1/webhooks/{webhookId}",
  request: {
    params: z.object({ webhookId: z.string().min(1).max(128) }),
    body: {
      required: true,
      content: {
        "application/json": {
          schema: z.object({
            url: webhookFields.url.optional(),
            description: webhookFields.description,
            eventTypes: webhookFields.eventTypes.optional(),
            domainIds: webhookFields.domainIds,
            rotateSecret: z.boolean().optional(),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: webhookResponse.extend({ secret: z.string().optional() }),
        },
      },
      description:
        "Update a webhook; return a rotated secret only when rotated",
    },
  },
});
const statusRoute = createRoute({
  method: "post",
  path: "/v1/webhooks/{webhookId}/status",
  request: {
    params: z.object({ webhookId: z.string().min(1).max(128) }),
    body: {
      required: true,
      content: {
        "application/json": {
          schema: z.object({ status: z.nativeEnum(WebhookStatus) }),
        },
      },
    },
  },
  responses: {
    200: {
      content: { "application/json": { schema: webhookResponse } },
      description: "Change webhook status",
    },
  },
});
const deleteRoute = createRoute({
  method: "delete",
  path: "/v1/webhooks/{webhookId}",
  request: { params: z.object({ webhookId: z.string().min(1).max(128) }) },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({ id: z.string(), deleted: z.boolean() }),
        },
      },
      description: "Delete a webhook",
    },
  },
});
const listCallsRoute = createRoute({
  method: "get",
  path: "/v1/webhook-calls",
  request: {
    query: z.object({
      webhookId: z.string().min(1).max(128).optional(),
      status: z.nativeEnum(WebhookCallStatus).optional(),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      cursor: z.string().min(1).max(128).optional(),
    }),
  },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({
            items: z.array(webhookCallResponse),
            nextCursor: z.string().nullable(),
          }),
        },
      },
      description:
        "List tenant-scoped webhook delivery attempts without payloads",
    },
  },
});
const getCallRoute = createRoute({
  method: "get",
  path: "/v1/webhook-calls/{callId}",
  request: { params: z.object({ callId: z.string().min(1).max(128) }) },
  responses: {
    200: {
      content: { "application/json": { schema: webhookCallResponse } },
      description:
        "Get a tenant-scoped webhook delivery attempt without payloads",
    },
  },
});

export default function registerWebhookRoutes(app: PublicAPIApp) {
  app.openapi(listRoute, async (c) =>
    c.json(
      (
        await WebhookService.listWebhooks(
          c.var.team.id,
          c.var.team.apiKey.domainId,
        )
      ).map(safeWebhook),
    ),
  );
  app.openapi(getRoute, async (c) =>
    c.json(
      safeWebhook(
        await WebhookService.getWebhook({
          id: c.req.valid("param").webhookId,
          teamId: c.var.team.id,
          domainId: c.var.team.apiKey.domainId,
        }),
      ),
    ),
  );
  app.openapi(listCallsRoute, async (c) => {
    const query = c.req.valid("query");
    const result = await WebhookService.listWebhookCalls({
      teamId: c.var.team.id,
      domainId: c.var.team.apiKey.domainId,
      ...query,
    });
    return c.json({
      items: result.items.map(safeWebhookCall),
      nextCursor: result.nextCursor,
    });
  });
  app.openapi(getCallRoute, async (c) => {
    const call = await WebhookService.getWebhookCall({
      id: c.req.valid("param").callId,
      teamId: c.var.team.id,
      domainId: c.var.team.apiKey.domainId,
    });
    return c.json(safeWebhookCall(call));
  });
  app.openapi(createRouteDefinition, async (c) => {
    const team = c.var.team;
    const body = c.req.valid("json");
    const response = await IdempotencyService.withResourceIdempotency({
      teamId: team.id,
      idemKey: c.req.header("Idempotency-Key"),
      payload: body,
      operationName: "create_webhook",
      operation: async () => {
        const webhook = await WebhookService.createWebhook({
          ...body,
          description: body.description ?? undefined,
          teamId: team.id,
          userId: undefined,
          domainId: team.apiKey.domainId,
        });
        await appendAuditLog(db, {
          teamId: team.id,
          action: "WEBHOOK_CREATED",
          resourceType: "WEBHOOK",
          resourceId: webhook.id,
          details: auditDetails(team, "create_webhook", c),
          after: safeWebhook(webhook),
        });
        return { ...safeWebhook(webhook), secret: webhook.secret };
      },
    });
    return c.json(response);
  });
  app.openapi(updateRoute, async (c) => {
    const team = c.var.team;
    const { webhookId } = c.req.valid("param");
    const body = c.req.valid("json");
    const response = await IdempotencyService.withResourceIdempotency({
      teamId: team.id,
      idemKey: c.req.header("Idempotency-Key"),
      payload: { webhookId, ...body },
      operationName: "update_webhook",
      operation: async () => {
        const webhook = await WebhookService.updateWebhook({
          id: webhookId,
          teamId: team.id,
          domainId: team.apiKey.domainId,
          ...body,
        });
        await appendAuditLog(db, {
          teamId: team.id,
          action: "WEBHOOK_UPDATED",
          resourceType: "WEBHOOK",
          resourceId: webhook.id,
          details: auditDetails(team, "update_webhook", c),
          after: safeWebhook(webhook),
        });
        const rotatedSecret = "secret" in webhook ? webhook.secret : undefined;
        return {
          ...safeWebhook(webhook),
          ...(body.rotateSecret && rotatedSecret
            ? { secret: rotatedSecret }
            : {}),
        };
      },
    });
    return c.json(response);
  });
  app.openapi(statusRoute, async (c) => {
    const team = c.var.team;
    const { webhookId } = c.req.valid("param");
    const body = c.req.valid("json");
    const response = await IdempotencyService.withResourceIdempotency({
      teamId: team.id,
      idemKey: c.req.header("Idempotency-Key"),
      payload: { webhookId, ...body },
      operationName: "set_webhook_status",
      operation: async () => {
        const webhook = await WebhookService.setWebhookStatus({
          id: webhookId,
          teamId: team.id,
          domainId: team.apiKey.domainId,
          status: body.status,
        });
        await appendAuditLog(db, {
          teamId: team.id,
          action: "WEBHOOK_STATUS_CHANGED",
          resourceType: "WEBHOOK",
          resourceId: webhook.id,
          details: auditDetails(team, "set_webhook_status", c),
          after: { status: webhook.status },
        });
        return safeWebhook(webhook);
      },
    });
    return c.json(response);
  });
  app.openapi(deleteRoute, async (c) => {
    const team = c.var.team;
    const { webhookId } = c.req.valid("param");
    const response = await IdempotencyService.withResourceIdempotency({
      teamId: team.id,
      idemKey: c.req.header("Idempotency-Key"),
      payload: { webhookId },
      operationName: "delete_webhook",
      operation: async () => {
        const webhook = await WebhookService.deleteWebhook({
          id: webhookId,
          teamId: team.id,
          domainId: team.apiKey.domainId,
        });
        await appendAuditLog(db, {
          teamId: team.id,
          action: "WEBHOOK_DELETED",
          resourceType: "WEBHOOK",
          resourceId: webhook.id,
          details: auditDetails(team, "delete_webhook", c),
          after: { id: webhook.id, deleted: true },
        });
        return { id: webhook.id, deleted: true };
      },
    });
    return c.json(response);
  });
}
