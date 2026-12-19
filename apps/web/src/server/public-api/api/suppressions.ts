import { createRoute, z } from "@hono/zod-openapi";
import { ApiPermission, SuppressionReason } from "@prisma/client";

import { PublicAPIApp } from "~/server/public-api/hono";
import { SuppressionService } from "~/server/service/suppression-service";
import { IdempotencyService } from "~/server/service/idempotency-service";
import { appendAuditLog } from "~/server/service/audit-log";
import { db } from "~/server/db";

const reason = z
  .nativeEnum(SuppressionReason)
  .default(SuppressionReason.MANUAL);
const suppressionResponse = z.object({
  email: z.string().email(),
  reason: z.nativeEnum(SuppressionReason),
  source: z.string().nullable(),
  createdAt: z.union([z.string(), z.date()]),
  updatedAt: z.union([z.string(), z.date()]),
});

const listRoute = createRoute({
  method: "get",
  path: "/v1/suppressions",
  request: {
    query: z.object({
      page: z.coerce.number().int().min(1).default(1),
      limit: z.coerce.number().int().min(1).max(100).default(20),
      search: z.string().max(320).optional(),
      reason: z.nativeEnum(SuppressionReason).optional(),
    }),
  },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({
            suppressions: z.array(suppressionResponse),
            page: z.number(),
            limit: z.number(),
            total: z.number(),
            hasNext: z.boolean(),
          }),
        },
      },
      description: "List tenant-scoped suppressions",
    },
  },
});

const createRouteDefinition = createRoute({
  method: "post",
  path: "/v1/suppressions",
  request: {
    body: {
      required: true,
      content: {
        "application/json": {
          schema: z.object({ email: z.string().email().max(320), reason }),
        },
      },
    },
  },
  responses: {
    200: {
      content: { "application/json": { schema: suppressionResponse } },
      description: "Add a tenant-scoped suppression",
    },
  },
});

const deleteRoute = createRoute({
  method: "delete",
  path: "/v1/suppressions/{email}",
  request: { params: z.object({ email: z.string().email().max(320) }) },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({ email: z.string().email(), removed: z.boolean() }),
        },
      },
      description: "Remove a tenant-scoped suppression",
    },
  },
});

function actorDetails(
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
    actor: isMcpWrite ? "mcp" : "api",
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

export default function registerSuppressionRoutes(app: PublicAPIApp) {
  app.openapi(listRoute, async (c) => {
    const input = c.req.valid("query");
    const result = await SuppressionService.getSuppressionList({
      teamId: c.var.team.id,
      ...input,
      sortBy: "createdAt",
      sortOrder: "desc",
    });
    return c.json({
      suppressions: result.suppressions,
      page: input.page,
      limit: input.limit,
      total: result.total,
      hasNext: input.page * input.limit < result.total,
    });
  });

  app.openapi(createRouteDefinition, async (c) => {
    const body = c.req.valid("json");
    const team = c.var.team;
    const response = await IdempotencyService.withResourceIdempotency({
      teamId: team.id,
      idemKey: c.req.header("Idempotency-Key"),
      payload: body,
      operationName: "create_suppression",
      operation: async () => {
        const suppression = await SuppressionService.addSuppression({
          email: body.email,
          teamId: team.id,
          reason: body.reason,
          source: "api",
        });
        await appendAuditLog(db, {
          teamId: team.id,
          action: "SUPPRESSION_CREATED",
          resourceType: "SUPPRESSION",
          resourceId: suppression.id,
          details: actorDetails(team, "create_suppression", c),
          after: { email: suppression.email, reason: suppression.reason },
        });
        return suppression;
      },
    });
    return c.json(response);
  });

  app.openapi(deleteRoute, async (c) => {
    const { email } = c.req.valid("param");
    const team = c.var.team;
    const response = await IdempotencyService.withResourceIdempotency({
      teamId: team.id,
      idemKey: c.req.header("Idempotency-Key"),
      payload: { email },
      operationName: "delete_suppression",
      operation: async () => {
        await SuppressionService.removeSuppression(email, team.id);
        await appendAuditLog(db, {
          teamId: team.id,
          action: "SUPPRESSION_DELETED",
          resourceType: "SUPPRESSION",
          resourceId: email.toLowerCase(),
          details: actorDetails(team, "delete_suppression", c),
          after: { email: email.toLowerCase(), removed: true },
        });
        return { email: email.toLowerCase(), removed: true };
      },
    });
    return c.json(response);
  });
}
