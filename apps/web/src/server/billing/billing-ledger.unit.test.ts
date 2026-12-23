import { describe, expect, it, vi } from "vitest";
import {
  recordBillingConfirmation,
  recordBillingRefund,
} from "./billing-ledger";

function transactionFixture() {
  return {
    billingLedgerEntry: { upsert: vi.fn().mockResolvedValue({}) },
    outboxEvent: { upsert: vi.fn().mockResolvedValue({}) },
  };
}

describe("billing ledger refunds", () => {
  it("appends a negative, idempotent refund and its outbox intent", async () => {
    const tx = transactionFixture();

    await recordBillingRefund(tx as never, {
      teamId: 23,
      source: "MANUAL",
      sourceId: "DZ23-PIX-001",
      refundId: "DZ23-PIX-001",
      amountCents: 1500,
      currency: "brl",
      metadata: { reason: "customer request" },
    });

    expect(tx.billingLedgerEntry.upsert).toHaveBeenCalledWith({
      where: {
        teamId_idempotencyKey: {
          teamId: 23,
          idempotencyKey: "refund:manual:DZ23-PIX-001",
        },
      },
      create: expect.objectContaining({
        teamId: 23,
        source: "MANUAL",
        sourceId: "DZ23-PIX-001",
        kind: "payment_refunded",
        amountCents: -1500,
        currency: "BRL",
      }),
      update: {},
    });
    expect(tx.outboxEvent.upsert).toHaveBeenCalledWith({
      where: {
        teamId_idempotencyKey: {
          teamId: 23,
          idempotencyKey: "billing:refund:manual:DZ23-PIX-001",
        },
      },
      create: expect.objectContaining({
        kind: "billing.payment_refunded",
        idempotencyKey: "billing:refund:manual:DZ23-PIX-001",
        payload: expect.objectContaining({ amountCents: -1500 }),
      }),
      update: {},
    });
  });

  it("rejects an invalid refund amount before writing financial facts", async () => {
    const tx = transactionFixture();

    await expect(
      recordBillingRefund(tx as never, {
        teamId: 23,
        source: "STRIPE",
        sourceId: "ch_invalid",
        refundId: "evt_invalid",
        amountCents: -1,
        currency: "usd",
      }),
    ).rejects.toThrow("BILLING_REFUND_AMOUNT_INVALID");
    expect(tx.billingLedgerEntry.upsert).not.toHaveBeenCalled();
    expect(tx.outboxEvent.upsert).not.toHaveBeenCalled();
  });
});

describe("billing ledger confirmations", () => {
  it("rejects an invalid confirmation amount before writing financial facts", async () => {
    const tx = transactionFixture();

    await expect(
      recordBillingConfirmation(tx as never, {
        teamId: 23,
        source: "MANUAL",
        sourceId: "DZ23-PIX-INVALID",
        idempotencyKey: "manual:DZ23-PIX-INVALID",
        amountCents: -1,
        currency: "brl",
      }),
    ).rejects.toThrow("BILLING_CONFIRMATION_AMOUNT_INVALID");
    expect(tx.billingLedgerEntry.upsert).not.toHaveBeenCalled();
    expect(tx.outboxEvent.upsert).not.toHaveBeenCalled();
  });
});
