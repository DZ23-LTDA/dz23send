import { ProductModule } from "@prisma/client";
import { describe, expect, it } from "vitest";
import {
  isModuleEnabledByKillSwitch,
  resolveEnabledModules,
  resolveModuleEntitlements,
} from "./module-entitlements";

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

  it("maps only configured Stripe prices to modules", () => {
    const enabled = resolveEnabledModules(
      ["price_send", "price_forward"],
      true,
      {
        [ProductModule.SEND]: "price_send",
        [ProductModule.FORWARD]: "price_forward",
        [ProductModule.MAILBOX]: "price_mailbox",
      },
    );

    expect([...enabled]).toEqual([ProductModule.SEND, ProductModule.FORWARD]);
    expect(
      resolveEnabledModules(["price_send"], false, {
        [ProductModule.SEND]: "price_send",
      }).size,
    ).toBe(0);
  });

  it("supports independent global module kill switches", () => {
    const switches = {
      [ProductModule.SEND]: true,
      [ProductModule.FORWARD]: false,
      [ProductModule.MAILBOX]: true,
    };

    expect(isModuleEnabledByKillSwitch(ProductModule.SEND, switches)).toBe(true);
    expect(isModuleEnabledByKillSwitch(ProductModule.FORWARD, switches)).toBe(false);
    expect(isModuleEnabledByKillSwitch(ProductModule.MAILBOX, switches)).toBe(true);
  });
});
