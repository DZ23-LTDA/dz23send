import { ProductModule } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { getMcpModuleForPath, isMcpModuleEnabled } from "./mcp-capabilities";

describe("MCP module kill-switch boundary", () => {
  it.each([
    ["/api/v1/domains", ProductModule.SEND],
    ["/api/v1/emails/email-1", ProductModule.SEND],
    ["/api/v1/analytics/email-time-series", ProductModule.SEND],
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
});
