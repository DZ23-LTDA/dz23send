import { createRoute, z } from "@hono/zod-openapi";
import { PublicAPIApp } from "~/server/public-api/hono";
import { createForwardingDestination } from "~/server/service/alias-service";
import { ForwardingDestinationSchema } from "./schemas";
import { toDestinationResponse } from "./response";
import { IdempotencyService } from "~/server/service/idempotency-service";
import { appendAuditLog } from "~/server/service/audit-log";
import { db } from "~/server/db";
import { ApiPermission } from "@prisma/client";

const route = createRoute({
  method: "post",
  path: "/v1/forwarding/destinations",
  request: {
    body: {
      required: true,
      content: {
        "application/json": {
          schema: z.object({ email: z.string().email().max(320) }),
        },
      },
    },
  },
  responses: {
    200: {
      content: { "application/json": { schema: ForwardingDestinationSchema } },
      description: "Create a forwarding destination",
    },
  },
});

function createDestination(app: PublicAPIApp) {
  app.openapi(route, async (c) => {
    const body = c.req.valid("json");
    const team = c.var.team;
    const mcpTool = c.req.header("x-dz23-mcp-tool");
    const mcpConfirmed = c.req.header("x-dz23-mcp-confirmed") === "true";
    const correlationId = c.req.header("x-dz23-correlation-id");
    const response = await IdempotencyService.withResourceIdempotency({
      teamId: team.id,
      idemKey: c.req.header("Idempotency-Key"),
      payload: body,
      operationName: "create_forwarding_destination",
      operation: async () => {
        const { destination } = await createForwardingDestination(
          team.id,
          body.email,
        );
        const safeResponse = toDestinationResponse(destination);
        await appendAuditLog(db, {
          teamId: team.id,
          action: "FORWARDING_DESTINATION_CREATED",
          resourceType: "FORWARDING_DESTINATION",
          resourceId: destination.id,
          details: {
            actor:
              team.apiKey.permission === ApiPermission.MCP_WRITE
                ? "mcp"
                : "api",
            apiKeyId: team.apiKeyId,
            operation: "create_forwarding_destination",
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

export default createDestination;
