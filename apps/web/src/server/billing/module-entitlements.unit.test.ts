import { ProductModule } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { resolveModuleEntitlements } from "./module-entitlements";

describe("resolveModuleEntitlements", () => {
  it("returns all modules and disables missing rows fail-closed", () => {
    const resolved = resolveModuleEntitlements([
      { module: ProductModule.SEND, enabled: true, stripePriceId: "price_send" },
    ]);

    expect(resolved[ProductModule.SEND]).toMatchObject({ enabled: true });
    expect(resolved[ProductModule.FORWARD]).toMatchObject({ enabled: false });
    expect(resolved[ProductModule.MAILBOX]).toMatchObject({ enabled: false });
  });

  it("does not let duplicate input rows override the first explicit row", () => {
    const resolved = resolveModuleEntitlements([
      { module: ProductModule.FORWARD, enabled: false, stripePriceId: null },
      { module: ProductModule.FORWARD, enabled: true, stripePriceId: "price_forward" },
    ]);

    expect(resolved[ProductModule.FORWARD]).toMatchObject({
      enabled: false,
      stripePriceId: null,
    });
  });
});
