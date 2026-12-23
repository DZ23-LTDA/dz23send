import { Plan, ProductModule, type Prisma } from "@prisma/client";
import { db } from "~/server/db";
import { appendAuditLog } from "~/server/service/audit-log";
import { recordBillingRefund } from "./billing-ledger";

export const MANUAL_GRACE_PERIOD_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export type ManualBillingPhase = "ACTIVE" | "GRACE" | "SUSPENDED" | "REFUNDED";

export function deriveManualBillingState(input: {
  status: string;
  periodEnd: Date;
  refundedAt?: Date | null;
  now?: Date;
}) {
  const now = input.now ?? new Date();
  const gracePeriodEndsAt = new Date(
    input.periodEnd.getTime() + MANUAL_GRACE_PERIOD_DAYS * DAY_MS,
  );
  if (input.status === "REFUNDED" || input.refundedAt) {
    return { phase: "REFUNDED" as const, entitled: false, gracePeriodEndsAt };
  }
  if (now <= input.periodEnd) {
    return { phase: "ACTIVE" as const, entitled: true, gracePeriodEndsAt };
  }
  if (now <= gracePeriodEndsAt) {
    return { phase: "GRACE" as const, entitled: true, gracePeriodEndsAt };
  }
  return { phase: "SUSPENDED" as const, entitled: false, gracePeriodEndsAt };
}

async function applyManualEntitlements(
  tx: Prisma.TransactionClient,
  teamId: number,
  enabledModules: readonly ProductModule[],
  entitled: boolean,
) {
  for (const productModule of [ProductModule.SEND, ProductModule.FORWARD, ProductModule.MAILBOX]) {
    await tx.teamModuleEntitlement.upsert({
      where: { teamId_module: { teamId, module: productModule } },
      create: {
        teamId,
        module: productModule,
        enabled: entitled && enabledModules.includes(productModule),
        stripePriceId: null,
      },
      update: { enabled: entitled && enabledModules.includes(productModule), stripePriceId: null },
    });
  }
}

export async function reconcileManualPaymentLifecycle(input: {
  teamId: number;
  now?: Date;
  actorUserId?: number;
}) {
  const now = input.now ?? new Date();

  return db.$transaction(async (tx) => {
    const candidate = await tx.manualPayment.findFirst({
      where: { teamId: input.teamId },
      orderBy: [{ periodEnd: "desc" }, { createdAt: "desc" }],
    });
    if (!candidate) return null;

    await tx.$queryRaw`SELECT id FROM "ManualPayment" WHERE id = ${candidate.id} FOR UPDATE`;
    const payment = await tx.manualPayment.findUniqueOrThrow({
      where: { id: candidate.id },
    });
    const lifecycle = deriveManualBillingState({
      status: payment.status,
      periodEnd: payment.periodEnd,
      refundedAt: payment.refundedAt,
      now,
    });
    const nextStatus =
      lifecycle.phase === "ACTIVE" ? "CONFIRMED" : lifecycle.phase;
    const changed =
      payment.status !== nextStatus ||
      payment.gracePeriodEndsAt?.getTime() !== lifecycle.gracePeriodEndsAt.getTime();

    if (changed) {
      await tx.manualPayment.update({
        where: { id: payment.id },
        data: {
          status: nextStatus,
          gracePeriodEndsAt: lifecycle.gracePeriodEndsAt,
        },
      });
      await tx.subscription.updateMany({
        where: { id: `manual:${payment.reference}`, teamId: input.teamId },
        data: { status: lifecycle.entitled ? (lifecycle.phase === "GRACE" ? "PAST_DUE" : "ACTIVE") : "CANCELED" },
      });
      await tx.team.update({
        where: { id: input.teamId },
        data: { plan: lifecycle.entitled ? payment.plan : Plan.FREE, isActive: lifecycle.entitled },
      });
      await applyManualEntitlements(tx, input.teamId, payment.modules, lifecycle.entitled);
      await appendAuditLog(tx, {
        teamId: input.teamId,
        actorUserId: input.actorUserId,
        action: `MANUAL_BILLING_${lifecycle.phase}`,
        resourceType: "ManualPayment",
        resourceId: payment.id,
        createdAt: now,
        before: {
          status: payment.status,
          plan: payment.plan,
          entitled: payment.status === "CONFIRMED",
        } as Prisma.InputJsonValue,
        after: {
          status: nextStatus,
          phase: lifecycle.phase,
          plan: lifecycle.entitled ? payment.plan : Plan.FREE,
          entitled: lifecycle.entitled,
        } as Prisma.InputJsonValue,
        details: {
          reference: payment.reference,
          phase: lifecycle.phase,
          periodEnd: payment.periodEnd.toISOString(),
          gracePeriodEndsAt: lifecycle.gracePeriodEndsAt.toISOString(),
        } as Prisma.InputJsonValue,
      });
    }

    return {
      payment: { ...payment, status: nextStatus, gracePeriodEndsAt: lifecycle.gracePeriodEndsAt },
      ...lifecycle,
    };
  });
}

export async function refundManualPayment(input: {
  reference: string;
  reason: string;
  actorUserId?: number;
  now?: Date;
}) {
  const reason = input.reason.trim();
  if (reason.length < 3 || reason.length > 500) throw new Error("MANUAL_REFUND_REASON_INVALID");
  const now = input.now ?? new Date();

  return db.$transaction(async (tx) => {
    const payment = await tx.manualPayment.findUnique({ where: { reference: input.reference } });
    if (!payment) throw new Error("MANUAL_PAYMENT_NOT_FOUND");
    await tx.$queryRaw`SELECT id FROM "ManualPayment" WHERE id = ${payment.id} FOR UPDATE`;
    const locked = await tx.manualPayment.findUniqueOrThrow({ where: { id: payment.id } });
    if (locked.status === "REFUNDED") return locked;

    const refunded = await tx.manualPayment.update({
      where: { id: locked.id },
      data: { status: "REFUNDED", refundedAt: now, refundReason: reason },
    });
    await recordBillingRefund(tx, {
      teamId: locked.teamId,
      source: "MANUAL",
      sourceId: locked.reference,
      refundId: locked.reference,
      amountCents: locked.amountCents,
      currency: locked.currency,
      metadata: { reference: locked.reference, reason },
    });
    await tx.subscription.updateMany({
      where: { id: `manual:${locked.reference}`, teamId: locked.teamId },
      data: { status: "CANCELED" },
    });
    await tx.team.update({
      where: { id: locked.teamId },
      data: { plan: Plan.FREE, isActive: false },
    });
    await applyManualEntitlements(tx, locked.teamId, [], false);
    await appendAuditLog(tx, {
      teamId: locked.teamId,
      actorUserId: input.actorUserId,
      action: "MANUAL_PAYMENT_REFUNDED",
      resourceType: "ManualPayment",
      resourceId: locked.id,
      createdAt: now,
      before: {
        status: locked.status,
        refundedAt: locked.refundedAt?.toISOString() ?? null,
      } as Prisma.InputJsonValue,
      after: {
        status: "REFUNDED",
        refundedAt: now.toISOString(),
      } as Prisma.InputJsonValue,
      details: { reference: locked.reference, reason, refundedAt: now.toISOString() } as Prisma.InputJsonValue,
    });
    return refunded;
  });
}
