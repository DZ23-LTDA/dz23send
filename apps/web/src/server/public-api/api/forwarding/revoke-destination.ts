import { createRoute, z } from "@hono/zod-openapi";
import { PublicAPIApp } from "~/server/public-api/hono";
import { revokeForwardingDestination } from "~/server/service/alias-service";
import { mapForwardingError } from "./errors";
import { IdempotencyService } from "~/server/service/idempotency-service";
import { appendAuditLog } from "~/server/service/audit-log";
import { db } from "~/server/db";
import { ApiPermission } from "@prisma/client";

const route = createRoute({
  method: "delete",
  path: "/v1/forwarding/destinations/{id}",
  request: {
    params: z.object({
      id: z
        .string()
        .cuid()
        .openapi({
          param: { name: "id", in: "path" },
          example: "clxxxxxxxxxxxxxxxxxxxxxxxx",
        }),
    }),
  },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({ id: z.string(), success: z.boolean() }),
        },
      },
      description: "Revoke a forwarding destination",
    },
  },
});

function revokeDestination(app: PublicAPIApp) {
  app.openapi(route, async (c) => {
    const { id } = c.req.valid("param");
    const team = c.var.team;
    const mcpTool = c.req.header("x-dz23-mcp-tool");
    const mcpConfirmed = c.req.header("x-dz23-mcp-confirmed") === "true";
    const correlationId = c.req.header("x-dz23-correlation-id");
    const response = await IdempotencyService.withResourceIdempotency({
      teamId: team.id,
      idemKey: c.req.header("Idempotency-Key"),
      payload: { id },
      operationName: "revoke_forwarding_destination",
      operation: async () => {
        try {
          await revokeForwardingDestination(team.id, id);
        } catch (error) {
          mapForwardingError(error);
        }
        const safeResponse = { id, success: true };
        await appendAuditLog(db, {
          teamId: team.id,
          action: "FORWARDING_DESTINATION_REVOKED",
          resourceType: "FORWARDING_DESTINATION",
          resourceId: id,
          details: {
            actor:
              team.apiKey.permission === ApiPermission.MCP_WRITE
                ? "mcp"
                : "api",
            apiKeyId: team.apiKeyId,
            operation: "revoke_forwarding_destination",
            ...(mcpTool ? { tool: mcpTool } : {}),
            ...(mcpTool
              ? {
                  confirmation: mcpConfirmed,
                  decision: mcpConfirmed ? "confirmed" : "not_confirmed",
                }
              : {}),
            ...(correlationId ? { correlationId } : {}),
          },
          after: safeResponse,
        });
        return safeResponse;
      },
    });
    return c.json(response);
  });
}

export default revokeDestination;
