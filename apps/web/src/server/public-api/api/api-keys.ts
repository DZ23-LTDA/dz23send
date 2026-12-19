import { createRoute, z } from "@hono/zod-openapi";
import { ApiPermission } from "@prisma/client";

import { db } from "~/server/db";
import { UnsendApiError } from "~/server/public-api/api-error";
import { PublicAPIApp } from "~/server/public-api/hono";
import { addApiKey, deleteApiKey } from "~/server/service/api-service";
import { IdempotencyService } from "~/server/service/idempotency-service";
import { appendAuditLog } from "~/server/service/audit-log";

const mcpPermission = z.enum([ApiPermission.MCP_READ, ApiPermission.MCP_WRITE]);
const apiKeyResponse = z.object({
  id: z.number(),
  name: z.string(),
  permission: z.nativeEnum(ApiPermission),
  partialToken: z.string(),
  domainId: z.number().nullable(),
  createdAt: z.union([z.string(), z.date()]),
  lastUsed: z.union([z.string(), z.date()]).nullable(),
});
const createResponse = apiKeyResponse.extend({ token: z.string() });

function assertMcpKey(c: any) {
  const permission = c.var.team.apiKey.permission;
  if (
    permission !== ApiPermission.MCP_READ &&
    permission !== ApiPermission.MCP_WRITE
  ) {
    throw new UnsendApiError({
      code: "FORBIDDEN",
      message: "API key management is restricted to MCP-scoped API keys",
    });
  }
}

function auditDetails(c: any, operation: string) {
  const isMcpWrite = c.var.team.apiKey.permission === ApiPermission.MCP_WRITE;
  const tool = isMcpWrite ? c.req.header("x-dz23-mcp-tool") : undefined;
  const confirmed =
    isMcpWrite && c.req.header("x-dz23-mcp-confirmed") === "true";
  const correlationId = isMcpWrite
    ? c.req.header("x-dz23-correlation-id")
    : undefined;
  return {
    actor:
      c.var.team.apiKey.permission === ApiPermission.MCP_WRITE ? "mcp" : "api",
    apiKeyId: c.var.team.apiKeyId,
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
  path: "/v1/api-keys",
  responses: {
    200: {
      content: { "application/json": { schema: z.array(apiKeyResponse) } },
      description: "List tenant API key metadata without tokens",
    },
  },
});
const createRouteDefinition = createRoute({
  method: "post",
  path: "/v1/api-keys",
  request: {
    body: {
      required: true,
      content: {
        "application/json": {
          schema: z.object({
            name: z.string().trim().min(1).max(120),
            permission: mcpPermission,
            domainId: z.number().int().positive().optional(),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      content: { "application/json": { schema: createResponse } },
      description: "Create an MCP-scoped API key; token is returned once",
    },
  },
});
const deleteRoute = createRoute({
  method: "delete",
  path: "/v1/api-keys/{keyId}",
  request: { params: z.object({ keyId: z.coerce.number().int().positive() }) },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({ id: z.number(), deleted: z.boolean() }),
        },
      },
      description: "Revoke a tenant API key",
    },
  },
});

export default function registerApiKeyRoutes(app: PublicAPIApp) {
  app.openapi(listRoute, async (c) => {
    assertMcpKey(c);
    return c.json(
      await db.apiKey.findMany({
        where: { teamId: c.var.team.id },
        select: {
          id: true,
          name: true,
          permission: true,
          partialToken: true,
          domainId: true,
          createdAt: true,
          lastUsed: true,
        },
        orderBy: { createdAt: "desc" },
      }),
    );
  });

  app.openapi(createRouteDefinition, async (c) => {
    assertMcpKey(c);
    const team = c.var.team;
    const body = c.req.valid("json");
    const response = await IdempotencyService.withResourceIdempotency({
      teamId: team.id,
      idemKey: c.req.header("Idempotency-Key"),
      payload: body,
      operationName: "create_api_key",
      rejectReplay: true,
      cacheResponse: ({ token: _token, ...safeResult }) => safeResult,
      operation: async () => {
        const token = await addApiKey({
          name: body.name,
          permission: body.permission,
          teamId: team.id,
          domainId: body.domainId,
        });
        const clientId = token.split("_")[1];
        const key = await db.apiKey.findUniqueOrThrow({
          where: { clientId },
          select: {
            id: true,
            name: true,
            permission: true,
            partialToken: true,
            domainId: true,
            createdAt: true,
            lastUsed: true,
          },
        });
        const result = { ...key, token };
        await appendAuditLog(db, {
          teamId: team.id,
          action: "API_KEY_CREATED",
          resourceType: "API_KEY",
          resourceId: String(key.id),
          details: auditDetails(c, "create_api_key"),
          after: {
            id: key.id,
            name: key.name,
            permission: key.permission,
            domainId: key.domainId,
          },
        });
        return result;
      },
    });
    return c.json(response);
  });

  app.openapi(deleteRoute, async (c) => {
    assertMcpKey(c);
    const team = c.var.team;
    const { keyId } = c.req.valid("param");
    const response = await IdempotencyService.withResourceIdempotency({
      teamId: team.id,
      idemKey: c.req.header("Idempotency-Key"),
      payload: { keyId },
      operationName: "delete_api_key",
      operation: async () => {
        await deleteApiKey(keyId, team.id);
        await appendAuditLog(db, {
          teamId: team.id,
          action: "API_KEY_DELETED",
          resourceType: "API_KEY",
          resourceId: String(keyId),
          details: auditDetails(c, "delete_api_key"),
          after: { id: keyId, deleted: true },
        });
        return { id: keyId, deleted: true };
      },
    });
    return c.json(response);
  });
}
