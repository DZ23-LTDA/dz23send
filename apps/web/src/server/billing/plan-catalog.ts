import { Plan } from "@prisma/client";
import { db } from "../db";

export type CatalogEntryInput = {
  plan: Plan;
  stripePriceId?: string | null;
  monthlyPriceCents: number;
  includedUnits: number;
  unitPriceCents: number;
};

function validateEntry(entry: CatalogEntryInput) {
  for (const [name, value] of Object.entries(entry)) {
    if (name === "stripePriceId" || name === "plan") continue;
    if (
      typeof value !== "number" ||
      !Number.isSafeInteger(value) ||
      value < 0
    ) {
      throw new Error(`Invalid catalog value: ${name}`);
    }
  }
}

export async function getCurrentCatalog(at = new Date()) {
  return db.planCatalogVersion.findFirstOrThrow({
    where: {
      effectiveFrom: { lte: at },
      OR: [{ effectiveTo: null }, { effectiveTo: { gt: at } }],
    },
    include: { entries: true },
    orderBy: { version: "desc" },
  });
}

export async function createCatalogVersion(
  entries: CatalogEntryInput[],
  effectiveFrom: Date,
) {
  if (entries.length === 0) throw new Error("Catalog requires at least one plan");
  const plans = new Set<Plan>();
  for (const entry of entries) {
    validateEntry(entry);
    if (plans.has(entry.plan)) throw new Error(`Duplicate plan: ${entry.plan}`);
    plans.add(entry.plan);
  }

  return db.$transaction(async (tx) => {
    const previous = await tx.planCatalogVersion.findFirst({
      where: { effectiveFrom: { lt: effectiveFrom }, effectiveTo: null },
      orderBy: { version: "desc" },
    });
    if (previous) {
      await tx.planCatalogVersion.update({
        where: { id: previous.id },
        data: { effectiveTo: effectiveFrom },
      });
    }
    const latest = await tx.planCatalogVersion.findFirst({ orderBy: { version: "desc" } });
    const version = (latest?.version ?? 0) + 1;
    return tx.planCatalogVersion.create({
      data: {
        version,
        effectiveFrom,
        entries: { create: entries },
      },
      include: { entries: true },
    });
  });
}

export async function getCatalogEntryForSubscription(subscriptionId: string) {
  const subscription = await db.subscription.findUniqueOrThrow({
    where: { id: subscriptionId },
    include: { catalogVersion: { include: { entries: true } } },
  });
  if (!subscription.catalogVersion) {
    throw new Error("Subscription has no catalog snapshot");
  }
  const team = await db.team.findUniqueOrThrow({
    where: { id: subscription.teamId },
    select: { plan: true },
  });
  const entry = subscription.catalogVersion.entries.find(
    (candidate) => candidate.plan === team.plan,
  );
  if (!entry) throw new Error(`Catalog has no entry for plan ${team.plan}`);
  return entry;
}
