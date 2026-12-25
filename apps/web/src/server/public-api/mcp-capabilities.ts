import { ApiPermission, ProductModule } from "@prisma/client";

export type McpModuleSwitches = Record<ProductModule, boolean>;

/** Resolve the product boundary for a public API path before a MCP call runs. */
export function getMcpModuleForPath(path: string): ProductModule | undefined {
  if (
    /^\/api\/v1\/(?:domains|emails|analytics|templates|suppressions|webhooks|webhook-calls|api-keys)\b/.test(
      path,
    ) ||
    path === "/api/v1/emails"
  ) {
    return ProductModule.SEND;
  }
  if (path.startsWith("/api/v1/forwarding/")) return ProductModule.FORWARD;
  if (path.startsWith("/api/v1/mailboxes")) return ProductModule.MAILBOX;
  return undefined;
}

/** The authenticated, read-only discovery endpoint is not a product module. */
export const MCP_CAPABILITIES_PATH = "/api/v1/mcp/capabilities";

export function isMcpModuleEnabled(
  module: ProductModule,
  switches: McpModuleSwitches,
): boolean {
  return switches[module] !== false;
}

/**
 * The MCP_WRITE key is a capability for the MCP control plane, not a generic
 * public API key. Keep this table small and explicit: a new mutating route is
 * denied for MCP until it has a named MCP tool and its own confirmation,
 * idempotency, audit and integration tests.
 */
const MCP_WRITE_OPERATIONS = [
  { method: "POST", path: "/api/v1/mailboxes", tool: "create_mailbox" },
  { method: "POST", path: "/api/v1/domains", tool: "create_domain" },
  {
    method: "PUT",
    path: /^\/api\/v1\/domains\/[^/]+\/verify$/,
    tool: "verify_domain",
  },
  {
    method: "DELETE",
    path: /^\/api\/v1\/domains\/[^/]+$/,
    tool: "delete_domain",
  },
  { method: "POST", path: "/api/v1/emails", tool: "send_email" },
  { method: "POST", path: "/api/v1/templates", tool: "create_template" },
  { method: "POST", path: "/api/v1/suppressions", tool: "create_suppression" },
  {
    method: "DELETE",
    path: /^\/api\/v1\/suppressions\/[^/]+$/,
    tool: "delete_suppression",
  },
  { method: "POST", path: "/api/v1/webhooks", tool: "create_webhook" },
  {
    method: "PATCH",
    path: /^\/api\/v1\/webhooks\/[^/]+$/,
    tool: "update_webhook",
  },
  {
    method: "POST",
    path: /^\/api\/v1\/webhooks\/[^/]+\/status$/,
    tool: "set_webhook_status",
  },
  {
    method: "DELETE",
    path: /^\/api\/v1\/webhooks\/[^/]+$/,
    tool: "delete_webhook",
  },
  { method: "POST", path: "/api/v1/api-keys", tool: "create_api_key" },
  {
    method: "DELETE",
    path: /^\/api\/v1\/api-keys\/[^/]+$/,
    tool: "delete_api_key",
  },
  {
    method: "PATCH",
    path: /^\/api\/v1\/templates\/[^/]+$/,
    tool: "update_template",
  },
  {
    method: "DELETE",
    path: /^\/api\/v1\/templates\/[^/]+$/,
    tool: "delete_template",
  },
  {
    method: "POST",
    path: "/api/v1/forwarding/destinations",
    tool: "create_forwarding_destination",
  },
  {
    method: "POST",
    path: "/api/v1/forwarding/aliases",
    tool: "create_forwarding_alias",
  },
  {
    method: "DELETE",
    path: /^\/api\/v1\/forwarding\/destinations\/[^/]+$/,
    tool: "revoke_forwarding_destination",
  },
  {
    method: "POST",
    path: "/api/v1/forwarding/mx-cutover-plans",
    tool: "create_mx_cutover_plan",
  },
  {
    method: "POST",
    path: /^\/api\/v1\/forwarding\/mx-cutover-plans\/[^/]+\/verify$/,
    tool: "verify_mx_cutover_plan",
  },
  {
    method: "POST",
    path: /^\/api\/v1\/forwarding\/mx-cutover-plans\/[^/]+\/parallel$/,
    tool: "begin_mx_cutover_parallel",
  },
  {
    method: "POST",
    path: /^\/api\/v1\/forwarding\/mx-cutover-plans\/[^/]+\/activate$/,
    tool: "activate_mx_cutover",
  },
  {
    method: "POST",
    path: /^\/api\/v1\/forwarding\/mx-cutover-plans\/[^/]+\/rollback$/,
    tool: "rollback_mx_cutover",
  },
  {
    method: "POST",
    path: /^\/api\/v1\/mailboxes\/[^/]+\/labels$/,
    tool: "create_mailbox_label",
  },
  {
    method: "POST",
    path: /^\/api\/v1\/mailboxes\/[^/]+\/filters$/,
    tool: "save_mailbox_filter",
  },
  {
    method: "POST",
    path: /^\/api\/v1\/mailboxes\/[^/]+\/drafts$/,
    tool: "create_mailbox_draft",
  },
  {
    method: "PATCH",
    path: /^\/api\/v1\/mailboxes\/[^/]+\/drafts\/[^/]+$/,
    tool: "update_mailbox_draft",
  },
  {
    method: "DELETE",
    path: /^\/api\/v1\/mailboxes\/[^/]+\/drafts\/[^/]+$/,
    tool: "delete_mailbox_draft",
  },
  {
    method: "POST",
    path: /^\/api\/v1\/mailboxes\/[^/]+\/drafts\/[^/]+\/send$/,
    tool: "send_mailbox_draft",
  },
  {
    method: "POST",
    path: /^\/api\/v1\/mailboxes\/[^/]+\/drafts\/[^/]+\/attachments\/upload-url$/,
    tool: "create_mailbox_attachment_upload",
  },
  {
    method: "POST",
    path: /^\/api\/v1\/mailboxes\/[^/]+\/drafts\/[^/]+\/attachments$/,
    tool: "add_mailbox_attachment",
  },
  {
    method: "POST",
    path: /^\/api\/v1\/mailboxes\/[^/]+\/messages\/[^/]+\/reply$/,
    tool: "reply_mailbox_message",
  },
  {
    method: "POST",
    path: /^\/api\/v1\/mailboxes\/[^/]+\/messages\/[^/]+\/reply-all$/,
    tool: "reply_all_mailbox_message",
  },
  {
    method: "POST",
    path: /^\/api\/v1\/mailboxes\/[^/]+\/messages\/[^/]+\/forward$/,
    tool: "forward_mailbox_message",
  },
] as const;

const MCP_READ_PATHS = [
  /^\/api\/v1\/domains(?:\/[^/]+)?$/,
  /^\/api\/v1\/emails(?:\/[^/]+)?$/,
  /^\/api\/v1\/forwarding\/destinations$/,
  /^\/api\/v1\/forwarding\/aliases$/,
  /^\/api\/v1\/forwarding\/mx-cutover-plans(?:\/[^/]+)?$/,
  /^\/api\/v1\/mailboxes(?:\/[^/]+)?(?:\/labels|\/messages(?:\/[^/]+)?)?$/,
  /^\/api\/v1\/mailboxes\/[^/]+\/filters$/,
  /^\/api\/v1\/analytics\/email-time-series$/,
  /^\/api\/v1\/templates(?:\/[^/]+)?$/,
  /^\/api\/v1\/suppressions(?:\/[^/]+)?$/,
  /^\/api\/v1\/webhooks(?:\/[^/]+)?$/,
  /^\/api\/v1\/webhook-calls(?:\/[^/]+)?$/,
  /^\/api\/v1\/api-keys$/,
] as const;

export function isMcpReadPath(method: string, path: string): boolean {
  return (
    method === "GET" &&
    (path === MCP_CAPABILITIES_PATH ||
      MCP_READ_PATHS.some((pattern) => pattern.test(path)))
  );
}

export function getMcpWriteOperation(method: string, path: string) {
  return MCP_WRITE_OPERATIONS.find(
    (operation) =>
      operation.method === method &&
      (typeof operation.path === "string"
        ? operation.path === path
        : operation.path.test(path)),
  );
}

export function assertMcpCapability({
  permission,
  method,
  path,
  tool,
  confirmed,
}: {
  permission?: ApiPermission;
  method: string;
  path: string;
  tool?: string;
  confirmed: boolean;
}):
  | { allowed: true; operation?: (typeof MCP_WRITE_OPERATIONS)[number] }
  | { allowed: false; reason: string } {
  if (permission === ApiPermission.MCP_READ && !isMcpReadPath(method, path)) {
    return { allowed: false, reason: "MCP_READ API keys are read-only" };
  }

  if (permission !== ApiPermission.MCP_WRITE) {
    return { allowed: true };
  }

  if (isMcpReadPath(method, path)) {
    return { allowed: true };
  }

  const operation = getMcpWriteOperation(method, path);
  if (!operation) {
    return {
      allowed: false,
      reason: "MCP_WRITE operation is not enabled for this route",
    };
  }

  if (tool !== operation.tool || !confirmed) {
    return {
      allowed: false,
      reason: `MCP_WRITE ${operation.tool} requires confirmed MCP tool context`,
    };
  }

  return { allowed: true, operation };
}

export const mcpWriteOperations = MCP_WRITE_OPERATIONS;
