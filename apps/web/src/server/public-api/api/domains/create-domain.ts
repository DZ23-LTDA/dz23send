import { createRoute, z } from "@hono/zod-openapi";
import { DomainSchema } from "~/lib/zod/domain-schema";
import { PublicAPIApp } from "~/server/public-api/hono";
import { assertApiKeyCanCreateDomains } from "~/server/public-api/api-key-scope";
import { createDomain as createDomainService } from "~/server/service/domain-service";
import { IdempotencyService } from "~/server/service/idempotency-service";
import { db } from "~/server/db";
import { appendAuditLog } from "~/server/service/audit-log";
import { ApiPermission } from "@prisma/client";
import { UnsendApiError } from "~/server/public-api/api-error";

const route = createRoute({
  method: "post",
  path: "/v1/domains",
  request: {
    body: {
      required: true,
      content: {
        "application/json": {
          schema: z.object({
            name: z.string(),
            region: z.string(),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: DomainSchema,
        },
      },
      description: "Create a new domain",
    },
  },
});

function createDomain(app: PublicAPIApp) {
  app.openapi(route, async (c) => {
    const team = c.var.team;
    assertApiKeyCanCreateDomains(team);
    const body = c.req.valid("json");
    const mcpTool = c.req.header("x-dz23-mcp-tool");
    const mcpConfirmed = c.req.header("x-dz23-mcp-confirmed") === "true";
    const correlationId = c.req.header("x-dz23-correlation-id");
    if (
      team.apiKey.permission === ApiPermission.MCP_WRITE &&
      (mcpTool !== "create_domain" || !mcpConfirmed)
    ) {
      throw new UnsendApiError({
        code: "FORBIDDEN",
        message: "MCP_WRITE domain provisioning requires confirmation",
      });
    }
    const response = await IdempotencyService.withResourceIdempotency({
      teamId: team.id,
      idemKey: c.req.header("Idempotency-Key"),
      payload: body,
      operationName: "create_domain",
      operation: async () => {
        const created = await createDomainService(
          team.id,
          body.name,
          body.region,
          team.sesTenantId ?? undefined,
        );
        await appendAuditLog(db, {
          teamId: team.id,
          action: "DOMAIN_CREATED",
          resourceType: "DOMAIN",
          resourceId: String(created.id),
          details: {
            actor:
              team.apiKey.permission === ApiPermission.MCP_WRITE
                ? "mcp"
                : "api",
            apiKeyId: team.apiKeyId,
            operation: "create_domain",
            ...(mcpTool ? { tool: mcpTool } : {}),
            ...(mcpTool
              ? {
                  confirmation: mcpConfirmed,
                  decision: mcpConfirmed ? "confirmed" : "not_confirmed",
                }
              : {}),
            ...(correlationId ? { correlationId } : {}),
          },
          after: { id: created.id, name: created.name, region: created.region },
        });
        return created;
      },
    });

    return c.json(response);
  });
}

export default createDomain;
