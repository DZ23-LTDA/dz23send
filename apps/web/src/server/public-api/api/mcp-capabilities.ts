import { createRoute, z } from "@hono/zod-openapi";
import { ApiPermission, ProductModule } from "@prisma/client";

import { hasModuleEntitlement } from "~/server/billing/module-entitlements";
import { PublicAPIApp } from "~/server/public-api/hono";

const capabilitiesResponse = z.object({
  protocol: z.literal("dz23-mcp"),
  version: z.string(),
  scope: z.literal("authenticated-tenant"),
  permission: z.nativeEnum(ApiPermission),
  modules: z.object({
    send: z.boolean(),
    forward: z.boolean(),
    mailbox: z.boolean(),
  }),
});

const route = createRoute({
  method: "get",
  path: "/v1/mcp/capabilities",
  responses: {
    200: {
      content: { "application/json": { schema: capabilitiesResponse } },
      description:
        "Return the authenticated API key permission and tenant module availability without secrets",
    },
  },
});

export default function registerMcpCapabilitiesRoute(app: PublicAPIApp) {
  app.openapi(route, async (c) => {
    const teamId = c.var.team.id;
    const [send, forward, mailbox] = await Promise.all([
      hasModuleEntitlement(teamId, ProductModule.SEND),
      hasModuleEntitlement(teamId, ProductModule.FORWARD),
      hasModuleEntitlement(teamId, ProductModule.MAILBOX),
    ]);

    return c.json({
      protocol: "dz23-mcp" as const,
      version: "0.1.0",
      scope: "authenticated-tenant" as const,
      permission: c.var.team.apiKey.permission ?? ApiPermission.FULL,
      modules: { send, forward, mailbox },
    });
  });
}
