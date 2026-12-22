import { OpenAPIHono } from "@hono/zod-openapi";
import { swaggerUI } from "@hono/swagger-ui";
import { Context, Next } from "hono";
import { bodyLimit } from "hono/body-limit";
import { handleError } from "./api-error";
import { env } from "~/env";
import { enforceApiRateLimit } from "~/server/public-api/rate-limit";
import { getTeamFromToken } from "~/server/public-api/auth";
import { isSelfHosted } from "~/utils/common";
import { UnsendApiError } from "./api-error";
import { ApiPermission, ProductModule, Team } from "@prisma/client";
import { logger } from "../logger/log";
import {
  assertMcpCapability,
  getMcpModuleForPath,
  isMcpModuleEnabled,
  MCP_CAPABILITIES_PATH,
} from "./mcp-capabilities";
import { verifyMcpRequestSignature } from "./mcp-signature";
import { getRedis } from "~/server/redis";
import { hasModuleEntitlement } from "~/server/billing/module-entitlements";
import { createHash } from "node:crypto";

// Define AppEnv for Hono context
export type AppEnv = {
  Variables: {
    team: Team & {
      apiKeyId: number;
      apiKey: { domainId: number | null; permission?: ApiPermission };
    };
  };
};

/**
 * Build audit metadata from the authenticated capability, never from an
 * untrusted header alone. Ordinary API keys may send arbitrary headers, but
 * only an MCP_WRITE credential is allowed to attribute an operation to an
 * MCP tool or confirmation decision.
 */
export function getMcpAuditDetails(
  c: Context<AppEnv>,
  operation: string,
): {
  actor: "api" | "mcp";
  apiKeyId: number;
  operation: string;
  tool?: string;
  confirmation?: boolean;
  decision?: "confirmed" | "not_confirmed";
  correlationId?: string;
} {
  const isMcpWrite = c.var.team.apiKey.permission === ApiPermission.MCP_WRITE;
  const tool = isMcpWrite ? c.req.header("x-dz23-mcp-tool") : undefined;
  const confirmed =
    isMcpWrite && c.req.header("x-dz23-mcp-confirmed") === "true";
  const correlationId = isMcpWrite
    ? c.req.header("x-dz23-correlation-id")
    : undefined;

  return {
    actor: isMcpWrite ? "mcp" : "api",
    apiKeyId: c.var.team.apiKeyId,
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

export function getApp() {
  const app = new OpenAPIHono<AppEnv>({
    defaultHook: (result, c) => {
      if (!result.success) {
        return c.json(
          {
            error: {
              name: result.error.name,
              issues: result.error.issues,
            },
          },
          400,
        );
      }
    },
  }).basePath("/api");

  // Bound request memory before authentication and schema parsing. Email API
  // attachments are capped below this envelope; oversized requests must fail
  // before Zod or a route handler materializes their payload.
  app.use(
    "*",
    bodyLimit({
      maxSize: 30 * 1024 * 1024,
      onError: (c) =>
        c.json(
          {
            error: {
              code: "PAYLOAD_TOO_LARGE",
              message: "Request body is too large",
            },
          },
          413,
        ),
    }),
  );

  app.onError(handleError);

  // Auth and Team Middleware (runs before rate limiter)
  app.use("*", async (c: Context<AppEnv>, next: Next) => {
    if (
      c.req.path.startsWith("/api/v1/doc") ||
      c.req.path.startsWith("/api/v1/ui") ||
      c.req.path === "/api/health"
    ) {
      return next();
    }

    try {
      const team = await getTeamFromToken(c as any);
      c.set("team", team);
    } catch (error) {
      if (error instanceof UnsendApiError) {
        throw error;
      }
      logger.error({ err: error }, "Error in getTeamFromToken middleware");
      throw new UnsendApiError({
        code: "INTERNAL_SERVER_ERROR",
        message: "Authentication failed",
      });
    }
    const permission = c.var.team.apiKey.permission;
    const mcpModule = getMcpModuleForPath(c.req.path);
    if (
      (permission === ApiPermission.MCP_READ ||
        permission === ApiPermission.MCP_WRITE) &&
      mcpModule &&
      !isMcpModuleEnabled(mcpModule, {
        [ProductModule.SEND]: env.DZ23_MODULE_SEND_ENABLED,
        [ProductModule.FORWARD]: env.DZ23_MODULE_FORWARD_ENABLED,
        [ProductModule.MAILBOX]: env.DZ23_MODULE_MAILBOX_ENABLED,
      })
    ) {
      throw new UnsendApiError({
        code: "SERVICE_UNAVAILABLE",
        message: `DZ23 MCP module ${mcpModule} is disabled`,
      });
    }
    if (
      (permission === ApiPermission.MCP_READ ||
        permission === ApiPermission.MCP_WRITE) &&
      mcpModule &&
      !(await hasModuleEntitlement(c.var.team.id, mcpModule))
    ) {
      throw new UnsendApiError({
        code: "FORBIDDEN",
        message: `DZ23 MCP tenant is not entitled to ${mcpModule}`,
      });
    }
    const mcpCapability = assertMcpCapability({
      permission,
      method: c.req.method,
      path: c.req.path,
      tool: c.req.header("x-dz23-mcp-tool"),
      confirmed: c.req.header("x-dz23-mcp-confirmed") === "true",
    });
    if (!mcpCapability.allowed) {
      throw new UnsendApiError({
        code: "FORBIDDEN",
        message: mcpCapability.reason,
      });
    }
    if (mcpCapability.operation) {
        const authorization = c.req.header("authorization") ?? "";
        const bearer = authorization.replace(/^Bearer\s+/i, "");
      const signature = await verifyMcpRequestSignature({
        method: c.req.method,
        path: c.req.path,
        body: new Uint8Array(await c.req.raw.clone().arrayBuffer()),
        tool: c.req.header("x-dz23-mcp-tool"),
        confirmed: c.req.header("x-dz23-mcp-confirmed") === "true",
        correlationId: c.req.header("x-dz23-correlation-id"),
        idempotencyKey: c.req.header("idempotency-key"),
          credentialBinding: createHash("sha256")
            .update(bearer, "utf8")
            .digest("hex"),
        timestamp: c.req.header("x-dz23-mcp-timestamp"),
        nonce: c.req.header("x-dz23-mcp-nonce"),
        signature: c.req.header("x-dz23-mcp-signature"),
        secret: env.DZ23_MCP_INTERNAL_SECRET,
      });
      if (!signature.valid) {
        throw new UnsendApiError({
          code: "FORBIDDEN",
          message: signature.reason,
        });
      }
      const replay = await getRedis().set(
        signature.replayKey,
        "1",
        "EX",
        300,
        "NX",
      );
      if (replay !== "OK") {
        throw new UnsendApiError({
          code: "FORBIDDEN",
          message: "MCP request was already used",
        });
      }
    }
    if (
      permission === ApiPermission.SENDING &&
      !(
        c.req.method === "POST" &&
        /^\/api\/v1\/emails(?:\/batch)?$/.test(c.req.path)
      )
    ) {
      throw new UnsendApiError({
        code: "FORBIDDEN",
        message: "SENDING API keys can only submit email messages",
      });
    }
    await next();
  });

  // Custom Rate Limiter Middleware
  app.use("*", async (c: Context<AppEnv>, next: Next) => {
    // Skip for self-hosted, or if team is not set (e.g. for public/doc paths not caught earlier)
    // or if the path is one of the explicitly skipped paths for auth.
    if (
      isSelfHosted() ||
      !c.var.team || // Team should be set by auth middleware for protected routes
      c.req.path.startsWith("/api/v1/doc") ||
      c.req.path.startsWith("/api/v1/ui") ||
      c.req.path === "/api/health" ||
      c.req.path === MCP_CAPABILITIES_PATH
    ) {
      return next();
    }

    await enforceApiRateLimit(c.var.team, c.res.headers);
    await next();
  });

  // The OpenAPI 3.1 contract is intentionally generated from the same route
  // schemas that validate requests. This keeps the public contract from
  // drifting away from the implementation.
  app.doc("/v1/doc", (_c) => ({
    openapi: "3.1.0",
    info: {
      version: "1.0.0",
      title: "DZ23SEND API",
      description:
        "API própria de envio de e-mail da DZ23. O aceite da API não implica entrega na Inbox do provedor remoto.",
    },
    servers: [{ url: `${env.NEXTAUTH_URL}/api` }],
  }));

  app.openAPIRegistry.registerComponent("securitySchemes", "Bearer", {
    type: "http",
    scheme: "bearer",
  });

  app.get("/v1/ui", swaggerUI({ url: "/api/v1/doc" }));

  return app;
}

export type PublicAPIApp = OpenAPIHono<AppEnv>;
