import { ProductModule, type TeamModuleEntitlement } from "@prisma/client";
import { db } from "~/server/db";
import { env } from "~/env";

export const PRODUCT_MODULES = [
  ProductModule.SEND,
  ProductModule.FORWARD,
  ProductModule.MAILBOX,
] as const;

export type ProductEntitlement = Pick<
  TeamModuleEntitlement,
  "module" | "enabled" | "stripePriceId"
>;

export type ModulePriceConfig = Partial<Record<ProductModule, string>>;

export type ModuleKillSwitches = Record<ProductModule, boolean>;

export const moduleKillSwitches: ModuleKillSwitches = {
  [ProductModule.SEND]: env.DZ23_MODULE_SEND_ENABLED,
  [ProductModule.FORWARD]: env.DZ23_MODULE_FORWARD_ENABLED,
  [ProductModule.MAILBOX]: env.DZ23_MODULE_MAILBOX_ENABLED,
};

export function isModuleEnabledByKillSwitch(
  module: ProductModule,
  switches: ModuleKillSwitches = moduleKillSwitches,
) {
  // An omitted value is the safe compatibility default for test fixtures and
  // older self-hosted configurations; only an explicit false pauses a module.
  return switches[module] !== false;
}

export function assertModuleKillSwitchEnabled(
  module: ProductModule,
  switches: ModuleKillSwitches = moduleKillSwitches,
) {
  if (!isModuleEnabledByKillSwitch(module, switches)) {
    throw new Error(`DZ23_MODULE_${module}_DISABLED`);
  }
}

export function resolveEnabledModules(
  priceIds: string[],
  subscriptionEntitled: boolean,
  prices: ModulePriceConfig,
): Set<ProductModule> {
  if (!subscriptionEntitled) return new Set();

  return new Set(
    PRODUCT_MODULES.filter((module) => {
      const priceId = prices[module];
      return priceId !== undefined && priceIds.includes(priceId);
    }),
  );
}

/**
 * Resolves every commercial module explicitly. Missing rows are disabled so a
 * partially migrated tenant cannot inherit access to another module.
 */
export function resolveModuleEntitlements(
  rows: ProductEntitlement[],
): Record<ProductModule, ProductEntitlement> {
  const byModule = new Map<ProductModule, ProductEntitlement>();
  for (const row of rows) {
    if (!byModule.has(row.module)) byModule.set(row.module, row);
  }

  return Object.fromEntries(
    PRODUCT_MODULES.map((module) => [
      module,
      byModule.get(module) ?? {
        module,
        enabled: false,
        stripePriceId: null,
      },
    ]),
  ) as Record<ProductModule, ProductEntitlement>;
}

export async function getModuleEntitlements(teamId: number) {
  const rows = await db.teamModuleEntitlement.findMany({
    where: { teamId },
    select: { module: true, enabled: true, stripePriceId: true },
  });

  return resolveModuleEntitlements(rows);
}

export async function hasModuleEntitlement(
  teamId: number,
  module: ProductModule,
): Promise<boolean> {
  if (!isModuleEnabledByKillSwitch(module)) return false;

  const row = await db.teamModuleEntitlement.findUnique({
    where: { teamId_module: { teamId, module } },
    select: { enabled: true },
  });

  return row?.enabled === true;
}
