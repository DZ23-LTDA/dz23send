import { createRoute, z } from "@hono/zod-openapi";
import { ApiPermission } from "@prisma/client";
import { db } from "~/server/db";
import { PublicAPIApp } from "~/server/public-api/hono";
import { UnsendApiError } from "~/server/public-api/api-error";
import { appendAuditLog } from "~/server/service/audit-log";
import { IdempotencyService } from "~/server/service/idempotency-service";

const templateFields = {
  name: z.string().trim().min(1).max(200),
  subject: z.string().max(998),
  html: z.string().max(2_000_000).nullable().optional(),
  content: z.string().max(2_000_000).nullable().optional(),
};

const templateResponse = z.object({
  id: z.string(),
  name: z.string(),
  subject: z.string(),
  html: z.string().nullable(),
  content: z.string().nullable(),
  createdAt: z.union([z.string(), z.date()]),
  updatedAt: z.union([z.string(), z.date()]),
});

function toTemplateResponse(template: {
  id: string;
  name: string;
  subject: string;
  html: string | null;
  content: string | null;
  createdAt: Date;
  updatedAt: Date;
}) {
  return {
    id: template.id,
    name: template.name,
    subject: template.subject,
    html: template.html,
    content: template.content,
    createdAt: template.createdAt,
    updatedAt: template.updatedAt,
  };
}

function templateNotFound(): never {
  throw new UnsendApiError({
    code: "NOT_FOUND",
    message: "Template not found",
  });
}

const listRoute = createRoute({
  method: "get",
  path: "/v1/templates",
  request: {
    query: z.object({
      page: z.coerce.number().int().min(1).max(10_000).default(1),
    }),
  },
  responses: {
    200: {
      content: {
        "application/json": {
          schema: z.object({
            templates: z.array(templateResponse),
            page: z.number(),
            total: z.number(),
          }),
        },
      },
      description: "List tenant-scoped templates",
    },
  },
});

const createRouteDefinition = createRoute({
  method: "post",
  path: "/v1/templates",
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: z.object(templateFields) } },
    },
  },
  responses: {
    200: {
      content: { "application/json": { schema: templateResponse } },
      description: "Create a template",
    },
  },
});

const updateRoute = createRoute({
  method: "patch",
  path: "/v1/templates/{templateId}",
  request: {
    params: z.object({ templateId: z.string().trim().min(1).max(128) }),
    body: {
      required: true,
      content: {
        "application/json": { schema: z.object(templateFields).partial() },
      },
    },
  },
  responses: {
    200: {
      content: { "application/json": { schema: templateResponse } },
      description: "Update a template",
    },
  },
});

const deleteRoute = createRoute({
  method: "delete",
  path: "/v1/templates/{templateId}",
  request: {
    params: z.object({ templateId: z.string().trim().min(1).max(128) }),
  },
  responses: {
    200: {
      content: { "application/json": { schema: templateResponse } },
      description: "Delete a template",
    },
  },
});

function actorDetails(
  team: { apiKeyId: number; apiKey: { permission?: ApiPermission } },
  operation: string,
  c: any,
) {
  const isMcpWrite = team.apiKey.permission === ApiPermission.MCP_WRITE;
  const tool = isMcpWrite ? c.req.header("x-dz23-mcp-tool") : undefined;
  const confirmed =
    isMcpWrite && c.req.header("x-dz23-mcp-confirmed") === "true";
  const correlationId = isMcpWrite
    ? c.req.header("x-dz23-correlation-id")
    : undefined;
  return {
    actor: team.apiKey.permission === ApiPermission.MCP_WRITE ? "mcp" : "api",
    apiKeyId: team.apiKeyId,
    operation,
    ...(tool
      ? {
          tool,
          confirmation: confirmed,
          decision: confirmed ? "confirmed" : "not_confirmed",
        }
      : {}),
    ...(correlationId ? { correlationId } : {}),
  };
}

export default function registerTemplateRoutes(app: PublicAPIApp) {
  app.openapi(listRoute, async (c) => {
    const { page } = c.req.valid("query");
    const take = 30;
    const [templates, total] = await Promise.all([
      db.template.findMany({
        where: { teamId: c.var.team.id },
        select: {
          id: true,
          name: true,
          subject: true,
          html: true,
          content: true,
          createdAt: true,
          updatedAt: true,
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * take,
        take,
      }),
      db.template.count({ where: { teamId: c.var.team.id } }),
    ]);
    return c.json({ templates, page, total });
  });

  app.openapi(createRouteDefinition, async (c) => {
    const body = c.req.valid("json");
    const team = c.var.team;
    const response = await IdempotencyService.withResourceIdempotency({
      teamId: team.id,
      idemKey: c.req.header("Idempotency-Key"),
      payload: body,
      operationName: "create_template",
      operation: async () => {
        const created = await db.template.create({
          data: { ...body, teamId: team.id },
        });
        await appendAuditLog(db, {
          teamId: team.id,
          action: "TEMPLATE_CREATED",
          resourceType: "TEMPLATE",
          resourceId: created.id,
          details: actorDetails(team, "create_template", c),
          after: { id: created.id, name: created.name },
        });
        return toTemplateResponse(created);
      },
    });
    return c.json(response);
  });

  app.openapi(updateRoute, async (c) => {
    const body = c.req.valid("json");
    const team = c.var.team;
    const { templateId } = c.req.valid("param");
    const response = await IdempotencyService.withResourceIdempotency({
      teamId: team.id,
      idemKey: c.req.header("Idempotency-Key"),
      payload: { templateId, ...body },
      operationName: "update_template",
      operation: async () => {
        const existing = await db.template.findFirst({
          where: { id: templateId, teamId: team.id },
          select: { id: true },
        });
        if (!existing) templateNotFound();
        const updated = await db.template.update({
          where: { id: templateId },
          data: body,
        });
        await appendAuditLog(db, {
          teamId: team.id,
          action: "TEMPLATE_UPDATED",
          resourceType: "TEMPLATE",
          resourceId: updated.id,
          details: actorDetails(team, "update_template", c),
          after: { id: updated.id, name: updated.name },
        });
        return toTemplateResponse(updated);
      },
    });
    return c.json(response);
  });

  app.openapi(deleteRoute, async (c) => {
    const team = c.var.team;
    const { templateId } = c.req.valid("param");
    const response = await IdempotencyService.withResourceIdempotency({
      teamId: team.id,
      idemKey: c.req.header("Idempotency-Key"),
      payload: { templateId },
      operationName: "delete_template",
      operation: async () => {
        const existing = await db.template.findFirst({
          where: { id: templateId, teamId: team.id },
        });
        if (!existing) templateNotFound();
        const deleted = await db.template.delete({ where: { id: templateId } });
        await appendAuditLog(db, {
          teamId: team.id,
          action: "TEMPLATE_DELETED",
          resourceType: "TEMPLATE",
          resourceId: deleted.id,
          details: actorDetails(team, "delete_template", c),
          after: { id: deleted.id, name: deleted.name },
        });
        return toTemplateResponse(deleted);
      },
    });
    return c.json(response);
  });
}
