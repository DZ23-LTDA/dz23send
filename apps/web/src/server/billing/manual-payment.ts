import { Plan, ProductModule, type Prisma } from "@prisma/client";
import { db } from "~/server/db";
import { appendAuditLog } from "~/server/service/audit-log";
import { recordBillingConfirmation } from "./billing-ledger";

const ACTIVE = "ACTIVE";

export type ConfirmManualPaymentInput = {
  teamId: number;
  reference: string;
  amountCents: number;
  plan: Plan;
  modules: readonly ProductModule[];
  periodStart: Date;
  periodEnd: Date;
  actorUserId?: number;
};

function assertInput(input: ConfirmManualPaymentInput) {
  if (!/^DZ23-[A-Z0-9][A-Z0-9._-]{2,63}$/.test(input.reference))
    throw new Error("MANUAL_PAYMENT_REFERENCE_INVALID");
  if (!Number.isSafeInteger(input.amountCents) || input.amountCents < 0)
    throw new Error("MANUAL_PAYMENT_AMOUNT_INVALID");
  if (input.plan === Plan.FREE) throw new Error("MANUAL_PAYMENT_PLAN_INVALID");
  if (input.modules.length === 0) throw new Error("MANUAL_PAYMENT_MODULES_EMPTY");
  if (new Set(input.modules).size !== input.modules.length)
    throw new Error("MANUAL_PAYMENT_MODULES_DUPLICATE");
  if (input.periodEnd <= input.periodStart)
    throw new Error("MANUAL_PAYMENT_PERIOD_INVALID");
}

function assertReplayMatches(
  existing: {
    teamId: number;
    amountCents: number;
    plan: Plan;
    modules: ProductModule[];
    periodStart: Date;
    periodEnd: Date;
  },
  input: ConfirmManualPaymentInput,
) {
  if (
    existing.teamId !== input.teamId ||
    existing.amountCents !== input.amountCents ||
    existing.plan !== input.plan ||
    existing.periodStart.getTime() !== input.periodStart.getTime() ||
    existing.periodEnd.getTime() !== input.periodEnd.getTime() ||
    existing.modules.length !== input.modules.length ||
    existing.modules.some((module) => !input.modules.includes(module))
  ) {
    throw new Error("MANUAL_PAYMENT_REFERENCE_CONFLICT");
  }
}

function isUniqueViolation(error: unknown) {
  return Boolean(
    error &&
      typeof error === "object" &&
      "code" in error &&
      error.code === "P2002",
  );
}

/**
 * Confirms an operator-recorded payment in one transaction. Replaying the
 * same reference returns the original row and never activates twice.
 */
export async function confirmManualPayment(input: ConfirmManualPaymentInput) {
  assertInput(input);

  return db.$transaction(async (tx) => {
    const existing = await tx.manualPayment.findUnique({
      where: { reference: input.reference },
    });
    if (existing) {
      assertReplayMatches(existing, input);
      return existing;
    }

    const catalog = await tx.planCatalogVersion.findFirstOrThrow({
      where: {
        effectiveFrom: { lte: input.periodStart },
        OR: [{ effectiveTo: null }, { effectiveTo: { gt: input.periodStart } }],
      },
      include: { entries: true },
      orderBy: { version: "desc" },
    });
    const entry = catalog.entries.find((candidate) => candidate.plan === input.plan);
    if (!entry) throw new Error("MANUAL_PAYMENT_PLAN_NOT_IN_CATALOG");

    const payment = await tx.manualPayment.create({
      data: {
        teamId: input.teamId,
        reference: input.reference,
        amountCents: input.amountCents,
        plan: input.plan,
        modules: [...input.modules],
        status: "CONFIRMED",
        periodStart: input.periodStart,
        periodEnd: input.periodEnd,
        confirmedAt: new Date(),
        createdByUserId: input.actorUserId,
      },
    });

    await recordBillingConfirmation(tx, {
      teamId: input.teamId,
      source: "MANUAL",
      sourceId: input.reference,
      idempotencyKey: `manual:${input.reference}`,
      amountCents: input.amountCents,
      currency: "BRL",
      metadata: { plan: input.plan, modules: input.modules },
    });

    await tx.subscription.upsert({
      where: { id: `manual:${input.reference}` },
      create: {
        id: `manual:${input.reference}`,
        teamId: input.teamId,
        status: ACTIVE,
        priceId: `manual:${entry.id}`,
        priceIds: input.modules.map((module) => `manual:${module}`),
        currentPeriodStart: input.periodStart,
        currentPeriodEnd: input.periodEnd,
        catalogVersionId: catalog.id,
        paymentMethod: "MANUAL",
      },
      update: {
        status: ACTIVE,
        priceId: `manual:${entry.id}`,
        priceIds: input.modules.map((module) => `manual:${module}`),
        currentPeriodStart: input.periodStart,
        currentPeriodEnd: input.periodEnd,
        catalogVersionId: catalog.id,
        paymentMethod: "MANUAL",
      },
    });

    await tx.team.update({
      where: { id: input.teamId },
      data: { plan: input.plan, isActive: true },
    });
    for (const productModule of [ProductModule.SEND, ProductModule.FORWARD, ProductModule.MAILBOX]) {
      await tx.teamModuleEntitlement.upsert({
        where: { teamId_module: { teamId: input.teamId, module: productModule } },
        create: { teamId: input.teamId, module: productModule, enabled: input.modules.includes(productModule), stripePriceId: null },
        update: { enabled: input.modules.includes(productModule), stripePriceId: null },
      });
    }

    await appendAuditLog(tx, {
      teamId: input.teamId,
      actorUserId: input.actorUserId,
      action: "MANUAL_PAYMENT_CONFIRMED",
      resourceType: "ManualPayment",
      resourceId: payment.id,
      details: {
        reference: input.reference,
        amountCents: input.amountCents,
        currency: "BRL",
        plan: input.plan,
        modules: input.modules,
        catalogVersion: catalog.version,
      } as Prisma.InputJsonValue,
    });

    return payment;
  }).catch(async (error) => {
    // A concurrent confirmation may win the unique reference race. Resolve
    // that replay outside the aborted transaction instead of leaking P2002.
    if (!isUniqueViolation(error)) throw error;
    const existing = await db.manualPayment.findUnique({
      where: { reference: input.reference },
    });
    if (!existing) throw error;
    assertReplayMatches(existing, input);
    return existing;
  });
}
