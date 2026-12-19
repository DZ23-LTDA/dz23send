import { createRoute, z } from "@hono/zod-openapi";
import { getMcpAuditDetails, PublicAPIApp } from "~/server/public-api/hono";
import {
  createAlias as createAliasService,
  MAX_DESTINATIONS_PER_ALIAS,
} from "~/server/service/alias-service";
import { mapForwardingError } from "./errors";
import { toAliasResponse } from "./response";
import { ForwardingAliasSchema } from "./schemas";
import { IdempotencyService } from "~/server/service/idempotency-service";
import { appendAuditLog } from "~/server/service/audit-log";
import { db } from "~/server/db";

const route = createRoute({
  method: "post",
  path: "/v1/forwarding/aliases",
  request: {
    body: {
      required: true,
      content: {
        "application/json": {
          schema: z.object({
            address: z.string().email().max(320),
            destinationIds: z
              .array(z.string().cuid())
              .min(1)
              .max(MAX_DESTINATIONS_PER_ALIAS)
              .superRefine((ids, context) => {
                if (new Set(ids).size !== ids.length) {
                  context.addIssue({
                    code: z.ZodIssueCode.custom,
                    message: "destinationIds must not contain duplicates",
                  });
                }
              }),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      content: { "application/json": { schema: ForwardingAliasSchema } },
      description: "Create an alias for the authenticated tenant",
    },
  },
});

function createAlias(app: PublicAPIApp) {
  app.openapi(route, async (c) => {
    const body = c.req.valid("json");
    const team = c.var.team;
    try {
      const response = await IdempotencyService.withResourceIdempotency({
        teamId: team.id,
        idemKey: c.req.header("Idempotency-Key"),
        payload: body,
        operationName: "create_forwarding_alias",
        operation: async () => {
          const alias = await createAliasService(
            team.id,
            body.address,
            body.destinationIds,
          );
          const safeResponse = toAliasResponse(alias);
          await appendAuditLog(db, {
            teamId: team.id,
            action: "FORWARDING_ALIAS_CREATED",
            resourceType: "FORWARDING_ALIAS",
            resourceId: alias.id,
            details: getMcpAuditDetails(c, "create_forwarding_alias"),
            after: safeResponse,
          });
          return safeResponse;
        },
      });
      return c.json(response);
    } catch (error) {
      return mapForwardingError(error);
    }
  });
}

export default createAlias;
