import { db } from "~/server/db";
import { logger } from "~/server/logger/log";
import { syncStripeData } from "./payments";

const DEFAULT_PAGE_SIZE = 100;

export type StripeReconciliationResult = {
  scanned: number;
  reconciled: number;
  failed: number;
};

type ReconciliationOptions = {
  pageSize?: number;
  now?: Date;
};

/**
 * Re-read the provider state for every locally known Stripe customer.
 *
 * Webhooks are the fast path, not the source of truth. This bounded, paginated
 * sweep repairs a missed or out-of-order webhook through the same idempotent
 * sync routine used by webhook processing. One unavailable customer must not
 * prevent the remaining tenants from being reconciled on the same run.
 */
export async function reconcileStripeBilling(
  options: ReconciliationOptions = {},
): Promise<StripeReconciliationResult> {
  const pageSize = Math.max(
    1,
    Math.min(options.pageSize ?? DEFAULT_PAGE_SIZE, DEFAULT_PAGE_SIZE),
  );
  let cursor: number | undefined;
  let scanned = 0;
  let reconciled = 0;
  let failed = 0;

  for (;;) {
    const teams = await db.team.findMany({
      where: { stripeCustomerId: { not: null } },
      select: { id: true, stripeCustomerId: true },
      orderBy: { id: "asc" },
      ...(cursor === undefined ? {} : { cursor: { id: cursor }, skip: 1 }),
      take: pageSize,
    });

    if (teams.length === 0) break;

    for (const team of teams) {
      scanned += 1;
      cursor = team.id;

      if (!team.stripeCustomerId) continue;

      try {
        await syncStripeData(team.stripeCustomerId, undefined, {
          now: options.now,
        });
        reconciled += 1;
      } catch (error) {
        failed += 1;
        logger.error(
          { err: error, teamId: team.id },
          "[StripeReconciliation]: Failed to reconcile team",
        );
      }
    }

    if (teams.length < pageSize) break;
  }

  return { scanned, reconciled, failed };
}
