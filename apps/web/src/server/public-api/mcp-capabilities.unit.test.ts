import { ApiPermission, ProductModule } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  assertMcpCapability,
  getMcpModuleForPath,
  isMcpModuleEnabled,
  mcpWriteOperations,
} from "./mcp-capabilities";

const representativePathByTool: Record<string, string> = {
  create_mailbox: "/api/v1/mailboxes",
  create_domain: "/api/v1/domains",
  verify_domain: "/api/v1/domains/101/verify",
  delete_domain: "/api/v1/domains/101",
  send_email: "/api/v1/emails",
  create_template: "/api/v1/templates",
  create_suppression: "/api/v1/suppressions",
  delete_suppression: "/api/v1/suppressions/user@example.test",
  create_webhook: "/api/v1/webhooks",
  update_webhook: "/api/v1/webhooks/wh-101",
  set_webhook_status: "/api/v1/webhooks/wh-101/status",
  delete_webhook: "/api/v1/webhooks/wh-101",
  create_api_key: "/api/v1/api-keys",
  delete_api_key: "/api/v1/api-keys/101",
  update_template: "/api/v1/templates/template-101",
  delete_template: "/api/v1/templates/template-101",
  create_forwarding_destination: "/api/v1/forwarding/destinations",
  create_forwarding_alias: "/api/v1/forwarding/aliases",
  revoke_forwarding_destination: "/api/v1/forwarding/destinations/dst-101",
  create_mx_cutover_plan: "/api/v1/forwarding/mx-cutover-plans",
  verify_mx_cutover_plan: "/api/v1/forwarding/mx-cutover-plans/mx-101/verify",
  begin_mx_cutover_parallel:
    "/api/v1/forwarding/mx-cutover-plans/mx-101/parallel",
  activate_mx_cutover: "/api/v1/forwarding/mx-cutover-plans/mx-101/activate",
  rollback_mx_cutover: "/api/v1/forwarding/mx-cutover-plans/mx-101/rollback",
  create_mailbox_label: "/api/v1/mailboxes/mb-101/labels",
  save_mailbox_filter: "/api/v1/mailboxes/mb-101/filters",
  create_mailbox_draft: "/api/v1/mailboxes/mb-101/drafts",
  update_mailbox_draft: "/api/v1/mailboxes/mb-101/drafts/draft-101",
  delete_mailbox_draft: "/api/v1/mailboxes/mb-101/drafts/draft-101",
  send_mailbox_draft: "/api/v1/mailboxes/mb-101/drafts/draft-101/send",
  create_mailbox_attachment_upload:
    "/api/v1/mailboxes/mb-101/drafts/draft-101/attachments/upload-url",
  add_mailbox_attachment:
    "/api/v1/mailboxes/mb-101/drafts/draft-101/attachments",
  reply_mailbox_message: "/api/v1/mailboxes/mb-101/messages/msg-101/reply",
  reply_all_mailbox_message:
    "/api/v1/mailboxes/mb-101/messages/msg-101/reply-all",
  forward_mailbox_message:
    "/api/v1/mailboxes/mb-101/messages/msg-101/forward",
};

describe("MCP capability boundary", () => {
  it.each([
    ["/api/v1/domains", ProductModule.SEND],
    ["/api/v1/emails/email-1", ProductModule.SEND],
    ["/api/v1/api-keys", ProductModule.SEND],
    ["/api/v1/api-keys/key-1", ProductModule.SEND],
    ["/api/v1/analytics/email-time-series", ProductModule.SEND],
    ["/api/v1/webhook-calls", ProductModule.SEND],
    ["/api/v1/webhook-calls/call-1", ProductModule.SEND],
    ["/api/v1/forwarding/destinations", ProductModule.FORWARD],
    ["/api/v1/mailboxes/mailbox-1/messages", ProductModule.MAILBOX],
  ])("maps %s to %s", (path, module) => {
    expect(getMcpModuleForPath(path)).toBe(module);
  });

  it("does not classify unrelated API paths as an email module", () => {
    expect(getMcpModuleForPath("/api/v1/contactBooks")).toBeUndefined();
  });

  it("fails closed only when a module is explicitly disabled", () => {
    const enabled = {
      [ProductModule.SEND]: true,
      [ProductModule.FORWARD]: false,
      [ProductModule.MAILBOX]: true,
    };

    expect(isMcpModuleEnabled(ProductModule.SEND, enabled)).toBe(true);
    expect(isMcpModuleEnabled(ProductModule.FORWARD, enabled)).toBe(false);
    expect(isMcpModuleEnabled(ProductModule.MAILBOX, enabled)).toBe(true);
  });

  it("denies every registered mutating operation to MCP_READ", () => {
    for (const operation of mcpWriteOperations) {
      const path = representativePathByTool[operation.tool];
      if (!path) {
        throw new Error(`missing representative path for ${operation.tool}`);
      }

      expect(
        assertMcpCapability({
          permission: ApiPermission.MCP_READ,
          method: operation.method,
          path,
          tool: operation.tool,
          confirmed: true,
        }),
        operation.tool,
      ).toEqual({
        allowed: false,
        reason: "MCP_READ API keys are read-only",
      });
    }
  });

  it("requires the exact tool context and explicit confirmation for MCP_WRITE", () => {
    const operation = mcpWriteOperations.find(
      ({ tool }) => tool === "send_mailbox_draft",
    );
    expect(operation).toBeDefined();
    const path = representativePathByTool.send_mailbox_draft;
    if (!operation || !path) {
      throw new Error("missing send_mailbox_draft capability fixture");
    }

    expect(
      assertMcpCapability({
        permission: ApiPermission.MCP_WRITE,
        method: operation.method,
        path,
        tool: "wrong_tool",
        confirmed: true,
      }),
    ).toEqual({
      allowed: false,
      reason: "MCP_WRITE send_mailbox_draft requires confirmed MCP tool context",
    });

    expect(
      assertMcpCapability({
        permission: ApiPermission.MCP_WRITE,
        method: operation.method,
        path,
        tool: operation.tool,
        confirmed: false,
      }),
    ).toEqual({
      allowed: false,
      reason: "MCP_WRITE send_mailbox_draft requires confirmed MCP tool context",
    });

    expect(
      assertMcpCapability({
        permission: ApiPermission.MCP_WRITE,
        method: operation.method,
        path,
        tool: operation.tool,
        confirmed: true,
      }),
    ).toMatchObject({ allowed: true, operation });
  });
});
