import { createRoute, z } from "@hono/zod-openapi";
import { getMcpAuditDetails, PublicAPIApp } from "../../hono";
import { db } from "~/server/db";
import { UnsendApiError } from "../../api-error";
import { deleteDomain as deleteDomainService } from "~/server/service/domain-service";
import { IdempotencyService } from "~/server/service/idempotency-service";
import { appendAuditLog } from "~/server/service/audit-log";

const route = createRoute({
  method: "delete",
  path: "/v1/domains/{id}",
  request: {
    params: z.object({
      id: z.coerce.number().openapi({
        param: {
          name: "id",
          in: "path",
        },
        example: 1,
      }),
    }),
  },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({
            id: z.number(),
            success: z.boolean(),
            message: z.string(),
          }),
        },
      },
      description: "Domain deleted successfully",
    },
    403: {
      content: {
        "application/json": {
          schema: z.object({
            error: z.string(),
          }),
        },
      },
      description: "Forbidden - API key doesn't have access",
    },
    404: {
      content: {
        "application/json": {
          schema: z.object({
            error: z.string(),
          }),
        },
      },
      description: "Domain not found",
    },
  },
});

function deleteDomain(app: PublicAPIApp) {
  app.openapi(route, async (c) => {
    const team = c.var.team;
    const domainId = c.req.valid("param").id;

    // Enforce API key domain restriction
    if (team.apiKey.domainId && team.apiKey.domainId !== domainId) {
      throw new UnsendApiError({
        code: "FORBIDDEN",
        message: "API key doesn't have access to this domain",
      });
    }

    const response = await IdempotencyService.withResourceIdempotency({
      teamId: team.id,
      idemKey: c.req.header("Idempotency-Key"),
      payload: { domainId },
      operationName: "delete_domain",
      operation: async () => {
        const domain = await db.domain.findFirst({
          where: {
            id: domainId,
            teamId: team.id,
          },
        });

        if (!domain) {
          throw new UnsendApiError({
            code: "NOT_FOUND",
            message: "Domain not found",
          });
        }

        const deletedDomain = await deleteDomainService(domainId);
        const safeResponse = {
          id: deletedDomain.id,
          success: true,
          message: "Domain deleted successfully",
        };
        await appendAuditLog(db, {
          teamId: team.id,
          action: "DOMAIN_DELETED",
          resourceType: "DOMAIN",
          resourceId: String(domainId),
          details: getMcpAuditDetails(c, "delete_domain"),
          before: { id: domain.id, name: domain.name },
          after: safeResponse,
        });
        return safeResponse;
      },
    });

    return c.json(response, 200);
  });
}

export default deleteDomain;
