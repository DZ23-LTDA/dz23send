import { createRoute, z } from "@hono/zod-openapi";
import { PublicAPIApp } from "~/server/public-api/hono";
import { listForwardingDestinations } from "~/server/service/alias-service";
import { ForwardingDestinationSchema } from "./schemas";
import { toDestinationResponse } from "./response";

const route = createRoute({
  method: "get",
  path: "/v1/forwarding/destinations",
  responses: {
    200: {
      content: {
        "application/json": { schema: z.array(ForwardingDestinationSchema) },
      },
      description: "List forwarding destinations for the authenticated tenant",
    },
  },
});

function getForwardingDestinations(app: PublicAPIApp) {
  app.openapi(route, async (c) => {
    const destinations = await listForwardingDestinations(c.var.team.id);
    return c.json(destinations.map(toDestinationResponse));
  });
}

export default getForwardingDestinations;
