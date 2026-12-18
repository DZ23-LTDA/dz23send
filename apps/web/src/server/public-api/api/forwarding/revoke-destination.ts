import { createRoute, z } from "@hono/zod-openapi";
import { PublicAPIApp } from "~/server/public-api/hono";
import { revokeForwardingDestination } from "~/server/service/alias-service";
import { mapForwardingError } from "./errors";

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
    try {
      await revokeForwardingDestination(c.var.team.id, id);
    } catch (error) {
      mapForwardingError(error);
    }
    return c.json({ id, success: true });
  });
}

export default revokeDestination;
