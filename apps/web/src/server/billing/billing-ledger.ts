import type { Prisma } from "@prisma/client";

type BillingTransaction = Prisma.TransactionClient;

export type BillingConfirmation = {
  teamId: number;
  source: "MANUAL" | "STRIPE";
  sourceId: string;
  idempotencyKey: string;
  amountCents: number;
  currency: string;
  metadata?: Prisma.InputJsonValue;
};

export type BillingRefund = {
  teamId: number;
  source: "MANUAL" | "STRIPE";
  sourceId: string;
  refundId: string;
  amountCents: number;
  currency: string;
  metadata?: Prisma.InputJsonValue;
};

function assertBillingAmount(amountCents: number) {
  if (!Number.isSafeInteger(amountCents) || amountCents < 0) {
    throw new Error("BILLING_CONFIRMATION_AMOUNT_INVALID");
  }
}

/** Writes the monetary confirmation and its durable processing intent together. */
export async function recordBillingConfirmation(
  tx: BillingTransaction,
  input: BillingConfirmation,
) {
  // Validate before the first write so malformed provider/operator payloads
  // cannot leave a partial ledger or outbox fact behind.
  assertBillingAmount(input.amountCents);
  const kind = "payment_confirmed";

  await tx.billingLedgerEntry.upsert({
    where: {
      teamId_source_sourceId_kind: {
        teamId: input.teamId,
        source: input.source,
        sourceId: input.sourceId,
        kind,
      },
    },
    create: {
      teamId: input.teamId,
      source: input.source,
      sourceId: input.sourceId,
      kind,
      idempotencyKey: input.idempotencyKey,
      amountCents: input.amountCents,
      currency: input.currency.toUpperCase(),
      metadata: input.metadata,
    },
    update: {},
  });

  await tx.outboxEvent.upsert({
    where: {
      teamId_idempotencyKey: {
        teamId: input.teamId,
        idempotencyKey: `billing:${input.idempotencyKey}`,
      },
    },
    create: {
      teamId: input.teamId,
      idempotencyKey: `billing:${input.idempotencyKey}`,
      kind: "billing.payment_confirmed",
      payload: {
        source: input.source,
        sourceId: input.sourceId,
        amountCents: input.amountCents,
        currency: input.currency.toUpperCase(),
      },
    },
    update: {},
  });
}

/** Append a compensating refund fact without mutating the original payment. */
export async function recordBillingRefund(
  tx: BillingTransaction,
  input: BillingRefund,
) {
  if (!Number.isSafeInteger(input.amountCents) || input.amountCents < 0) {
    throw new Error("BILLING_REFUND_AMOUNT_INVALID");
  }

  const kind = "payment_refunded";
  const idempotencyKey = `refund:${input.source.toLowerCase()}:${input.refundId}`;

  await tx.billingLedgerEntry.upsert({
    where: {
      teamId_idempotencyKey: { teamId: input.teamId, idempotencyKey },
    },
    create: {
      teamId: input.teamId,
      source: input.source,
      sourceId: input.sourceId,
      kind,
      idempotencyKey,
      amountCents: -input.amountCents,
      currency: input.currency.toUpperCase(),
      metadata: input.metadata,
    },
    update: {},
  });

  await tx.outboxEvent.upsert({
    where: {
      teamId_idempotencyKey: {
        teamId: input.teamId,
        idempotencyKey: `billing:${idempotencyKey}`,
      },
    },
    create: {
      teamId: input.teamId,
      idempotencyKey: `billing:${idempotencyKey}`,
      kind: "billing.payment_refunded",
      payload: {
        source: input.source,
        sourceId: input.sourceId,
        refundId: input.refundId,
        amountCents: -input.amountCents,
        currency: input.currency.toUpperCase(),
      },
    },
    update: {},
  });
}
