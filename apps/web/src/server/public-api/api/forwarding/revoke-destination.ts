import { createRoute, z } from "@hono/zod-openapi";
import { getMcpAuditDetails, PublicAPIApp } from "~/server/public-api/hono";
import { revokeForwardingDestination } from "~/server/service/alias-service";
import { mapForwardingError } from "./errors";
import { IdempotencyService } from "~/server/service/idempotency-service";
import { appendAuditLog } from "~/server/service/audit-log";
import { db } from "~/server/db";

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
          details: getMcpAuditDetails(c, "revoke_forwarding_destination"),
          after: safeResponse,
        });
        return safeResponse;
      },
    });
    return c.json(response);
  });
}

export default revokeDestination;
