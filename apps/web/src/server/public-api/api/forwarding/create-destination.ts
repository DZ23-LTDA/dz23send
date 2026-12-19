import { createRoute, z } from "@hono/zod-openapi";
import { getMcpAuditDetails, PublicAPIApp } from "~/server/public-api/hono";
import { createForwardingDestination } from "~/server/service/alias-service";
import { ForwardingDestinationSchema } from "./schemas";
import { toDestinationResponse } from "./response";
import { IdempotencyService } from "~/server/service/idempotency-service";
import { appendAuditLog } from "~/server/service/audit-log";
import { db } from "~/server/db";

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
          details: getMcpAuditDetails(c, "create_forwarding_destination"),
          after: safeResponse,
        });
        return safeResponse;
      },
    });
    return c.json(response);
  });
}

export default createDestination;
