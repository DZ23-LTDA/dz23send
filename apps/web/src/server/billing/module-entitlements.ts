import { ProductModule, type TeamModuleEntitlement } from "@prisma/client";
import { db } from "~/server/db";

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
  const row = await db.teamModuleEntitlement.findUnique({
    where: { teamId_module: { teamId, module } },
    select: { enabled: true },
  });

  return row?.enabled === true;
}
