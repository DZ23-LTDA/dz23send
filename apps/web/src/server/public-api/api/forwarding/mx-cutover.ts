import { createRoute, z } from "@hono/zod-openapi";
import { ApiPermission } from "@prisma/client";
import { PublicAPIApp } from "~/server/public-api/hono";
import { IdempotencyService } from "~/server/service/idempotency-service";
import {
  activateMxCutover,
  beginMxCutoverParallel,
  createMxCutoverPlan,
  inspectMxCutoverPlan,
  listMxCutoverPlans,
  rollbackMxCutover,
  verifyMxCutoverPlan,
} from "~/server/service/mx-cutover-service";
import { UnsendApiError } from "~/server/public-api/api-error";

const idParam = z.object({
  id: z
    .string()
    .cuid()
    .openapi({
      param: { name: "id", in: "path" },
      example: "cmxplan000000000000000001",
    }),
});

const planInput = z.object({
  domain: z.string().trim().min(1).max(253),
  previousMx: z.array(z.string().trim().min(1).max(253)).min(1).max(10),
  candidateMx: z.array(z.string().trim().min(1).max(253)).min(1).max(10),
});

const observedMxSchema = z.array(
  z.object({ exchange: z.string(), priority: z.number().int() }),
);

const planSchema = z.object({
  id: z.string(),
  domain: z.string(),
  previousMx: z.array(z.string()),
  candidateMx: z.array(z.string()),
  state: z.string(),
  dnsState: z.string().nullable(),
  observedMx: observedMxSchema.nullable(),
  dnsCheckedAt: z.string().datetime().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

const operationResponse = z.object({
  plan: planSchema,
  status: z.string().optional(),
  observedMx: observedMxSchema.optional(),
  previousMatches: z.boolean().optional(),
  candidateMatches: z.boolean().optional(),
});

function toPlanResponse(plan: {
  id: string;
  teamId: number;
  domain: string;
  previousMx: string[];
  candidateMx: string[];
  state: string;
  dnsState?: string | null;
  observedMx?: unknown;
  dnsCheckedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  const observedMx = Array.isArray(plan.observedMx)
    ? plan.observedMx.map((record) => ({
        exchange: String((record as { exchange?: unknown }).exchange),
        priority: Number((record as { priority?: unknown }).priority ?? 0),
      }))
    : null;
  return {
    id: plan.id,
    domain: plan.domain,
    previousMx: plan.previousMx,
    candidateMx: plan.candidateMx,
    state: plan.state,
    dnsState: plan.dnsState ?? null,
    observedMx,
    dnsCheckedAt: plan.dnsCheckedAt?.toISOString() ?? null,
    createdAt: plan.createdAt.toISOString(),
    updatedAt: plan.updatedAt.toISOString(),
  };
}

function errorMessage(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  const map: Record<
    string,
    { code: "BAD_REQUEST" | "NOT_FOUND"; message: string }
  > = {
    DOMAIN_NOT_FOUND: { code: "NOT_FOUND", message: "Domain not found" },
    MX_CUTOVER_NOT_FOUND: {
      code: "NOT_FOUND",
      message: "MX cutover plan not found",
    },
    INVALID_MX_HOST: { code: "BAD_REQUEST", message: "Invalid MX host" },
    INVALID_PREVIOUS_MX_SET: {
      code: "BAD_REQUEST",
      message: "Invalid previous MX set",
    },
    INVALID_CANDIDATE_MX_SET: {
      code: "BAD_REQUEST",
      message: "Invalid candidate MX set",
    },
    DUPLICATE_PREVIOUS_MX_HOST: {
      code: "BAD_REQUEST",
      message: "Duplicate previous MX host",
    },
    DUPLICATE_CANDIDATE_MX_HOST: {
      code: "BAD_REQUEST",
      message: "Duplicate candidate MX host",
    },
    INVALID_MX_CUTOVER_TRANSITION: {
      code: "BAD_REQUEST",
      message: "Invalid MX cutover transition",
    },
    MX_CUTOVER_DNS_NOT_VERIFIED: {
      code: "BAD_REQUEST",
      message: "Candidate MX DNS is not freshly verified",
    },
  };
  const mapped = map[message];
  if (mapped) {
    throw new UnsendApiError(mapped);
  }
  throw error;
}

function contextDetails(
  c: Parameters<Parameters<PublicAPIApp["openapi"]>[1]>[0],
  operation: string,
) {
  const tool = c.req.header("x-dz23-mcp-tool");
  const confirmed = c.req.header("x-dz23-mcp-confirmed") === "true";
  return {
    actor:
      c.var.team.apiKey.permission === ApiPermission.MCP_WRITE ? "mcp" : "api",
    apiKeyId: c.var.team.apiKeyId,
    operation,
    ...(tool
      ? {
          tool,
          confirmation: confirmed,
          decision: confirmed ? "confirmed" : "not_confirmed",
        }
      : {}),
    ...(c.req.header("x-dz23-correlation-id")
      ? { correlationId: c.req.header("x-dz23-correlation-id") }
      : {}),
  };
}

const listRoute = createRoute({
  method: "get",
  path: "/v1/forwarding/mx-cutover-plans",
  responses: {
    200: {
      content: { "application/json": { schema: z.array(planSchema) } },
      description: "List MX cutover plans",
    },
  },
});

const createRouteDefinition = createRoute({
  method: "post",
  path: "/v1/forwarding/mx-cutover-plans",
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: planInput } },
    },
  },
  responses: {
    200: {
      content: { "application/json": { schema: planSchema } },
      description: "Create MX cutover plan",
    },
  },
});

const inspectRoute = createRoute({
  method: "get",
  path: "/v1/forwarding/mx-cutover-plans/{id}",
  request: { params: idParam },
  responses: {
    200: {
      content: { "application/json": { schema: operationResponse } },
      description: "Inspect MX cutover plan",
    },
  },
});

const commandDefinitions = [
  ["verify", verifyMxCutoverPlan],
  ["parallel", beginMxCutoverParallel],
  ["activate", activateMxCutover],
  ["rollback", rollbackMxCutover],
] as const;

export default function registerMxCutoverRoutes(app: PublicAPIApp) {
  app.openapi(listRoute, async (c) => {
    const plans = await listMxCutoverPlans(c.var.team.id);
    return c.json(plans.map(toPlanResponse));
  });

  app.openapi(createRouteDefinition, async (c): Promise<any> => {
    const body = c.req.valid("json");
    try {
      const response = await IdempotencyService.withResourceIdempotency({
        teamId: c.var.team.id,
        idemKey: c.req.header("Idempotency-Key"),
        payload: body,
        operationName: "create_mx_cutover_plan",
        operation: async () => {
          const plan = await createMxCutoverPlan(
            c.var.team.id,
            body,
            contextDetails(c, "create_mx_cutover_plan"),
          );
          return toPlanResponse(plan);
        },
      });
      return c.json(response);
    } catch (error) {
      throw errorMessage(error);
    }
  });

  app.openapi(inspectRoute, async (c): Promise<any> => {
    try {
      const result = await inspectMxCutoverPlan(
        c.var.team.id,
        c.req.valid("param").id,
      );
      return c.json({
        plan: toPlanResponse(result.plan),
        status: result.status,
        observedMx: result.observedMx,
        previousMatches: result.previousMatches,
        candidateMatches: result.candidateMatches,
      });
    } catch (error) {
      throw errorMessage(error);
    }
  });

  for (const [suffix, handler] of commandDefinitions) {
    const route = createRoute({
      method: "post",
      path: `/v1/forwarding/mx-cutover-plans/{id}/${suffix}` as `/v1/forwarding/mx-cutover-plans/{id}/${typeof suffix}`,
      request: { params: idParam },
      responses: {
        200: {
          content: { "application/json": { schema: operationResponse } },
          description: `MX cutover ${suffix}`,
        },
      },
    });
    app.openapi(route, async (c): Promise<any> => {
      const id = c.req.valid("param").id;
      try {
        const response = await IdempotencyService.withResourceIdempotency({
          teamId: c.var.team.id,
          idemKey: c.req.header("Idempotency-Key"),
          payload: { id },
          operationName: `mx_cutover_${suffix}`,
          operation: async () => {
            const result = await handler(
              c.var.team.id,
              id,
              contextDetails(c, `mx_cutover_${suffix}`),
            );
            const rawPlan = "plan" in result ? result.plan : result;
            return {
              ...(typeof result === "object" &&
              result !== null &&
              "plan" in result
                ? result
                : {}),
              plan: toPlanResponse(rawPlan),
            };
          },
        });
        return c.json(response);
      } catch (error) {
        throw errorMessage(error);
      }
    });
  }
}
