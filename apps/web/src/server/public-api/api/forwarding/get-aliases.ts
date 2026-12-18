import { createRoute, z } from "@hono/zod-openapi";
import { PublicAPIApp } from "~/server/public-api/hono";
import { listAliases } from "~/server/service/alias-service";
import { ForwardingAliasSchema } from "./schemas";
import { toAliasResponse } from "./response";

const route = createRoute({
  method: "get",
  path: "/v1/forwarding/aliases",
  responses: {
    200: {
      content: {
        "application/json": { schema: z.array(ForwardingAliasSchema) },
      },
      description: "List aliases for the authenticated tenant",
    },
  },
});

function getAliases(app: PublicAPIApp) {
  app.openapi(route, async (c) => {
    const aliases = await listAliases(c.var.team.id);
    return c.json(aliases.map(toAliasResponse));
  });
}

export default getAliases;
