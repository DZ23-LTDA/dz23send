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

/** Writes the monetary confirmation and its durable processing intent together. */
export async function recordBillingConfirmation(
  tx: BillingTransaction,
  input: BillingConfirmation,
) {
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
