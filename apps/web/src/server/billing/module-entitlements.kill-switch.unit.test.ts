import { ProductModule } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";

const findUnique = vi.hoisted(() => vi.fn());

vi.mock("~/server/db", () => ({
  db: { teamModuleEntitlement: { findUnique } },
}));

vi.mock("~/env", () => ({
  env: {
    DZ23_MODULE_SEND_ENABLED: true,
    DZ23_MODULE_FORWARD_ENABLED: false,
    DZ23_MODULE_MAILBOX_ENABLED: true,
  },
}));

import { hasModuleEntitlement } from "./module-entitlements";

describe("module entitlement kill switches", () => {
  beforeEach(() => findUnique.mockReset());

  it("blocks a disabled module before querying the entitlement store", async () => {
    await expect(
      hasModuleEntitlement(23, ProductModule.FORWARD),
    ).resolves.toBe(false);
    expect(findUnique).not.toHaveBeenCalled();
  });

  it("keeps enabled modules backed by the entitlement store", async () => {
    findUnique.mockResolvedValue({ enabled: true });

    await expect(
      hasModuleEntitlement(23, ProductModule.SEND),
    ).resolves.toBe(true);
    expect(findUnique).toHaveBeenCalledWith({
      where: { teamId_module: { teamId: 23, module: ProductModule.SEND } },
      select: { enabled: true },
    });
  });
});
