import { describe, expect, it, vi } from "vitest";
import {
  expandDeliveryRecipients,
  markDeliveryAccepted,
  markDeliverySubmissionStarted,
  stageDeliveryRecipients,
} from "./delivery-recipients";

describe("delivery recipient correlation", () => {
  it("normalizes and deduplicates recipients within each envelope kind", () => {
    expect(
      expandDeliveryRecipients({
        to: [" Alice@Example.test ", "alice@example.test"],
        cc: ["Cc@example.test"],
        bcc: ["bcc@example.test"],
      }),
    ).toEqual([
      { address: "alice@example.test", kind: "TO" },
      { address: "cc@example.test", kind: "CC" },
      { address: "bcc@example.test", kind: "BCC" },
    ]);
  });

  it("deduplicates one logical address across TO, CC, and BCC", () => {
    expect(
      expandDeliveryRecipients({
        to: ["same@example.test"],
        cc: [" SAME@example.test "],
        bcc: ["same@example.test"],
      }),
    ).toEqual([{ address: "same@example.test", kind: "TO" }]);
  });

  it("stages one durable row per recipient and attempt", async () => {
    const createMany = vi.fn().mockResolvedValue({ count: 2 });
    const db = { deliveryRecipient: { createMany } } as any;

    await stageDeliveryRecipients(db, {
      emailId: "email-1",
      teamId: 7,
      attempt: 2,
      recipients: {
        to: ["to@example.test"],
        cc: [],
        bcc: ["bcc@example.test"],
      },
    });

    expect(createMany).toHaveBeenCalledWith({
      data: expect.arrayContaining([
        expect.objectContaining({
          emailId: "email-1",
          teamId: 7,
          attempt: 2,
          dz23MessageId: "email-1",
          status: "SUBMITTING",
        }),
      ]),
      skipDuplicates: true,
    });
  });

  it("records the transport id without pretending it is the MTA queue id", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 2 });
    const db = { deliveryRecipient: { updateMany } } as any;

    await markDeliveryAccepted(db, {
      emailId: "email-1",
      attempt: 1,
      transportMessageId: "<owned-smtp@example.test>",
    });

    expect(updateMany).toHaveBeenCalledWith({
      where: { emailId: "email-1", attempt: 1, status: "SUBMITTING" },
      data: {
        status: "ACCEPTED",
        transportMessageId: "<owned-smtp@example.test>",
      },
    });
  });

  it("persists the per-attempt transport id before DATA", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });
    const db = { deliveryRecipient: { updateMany } } as any;

    await markDeliverySubmissionStarted(db, {
      emailId: "email-1",
      attempt: 2,
      transportMessageId: "<email-1.2@dz23.local>",
    });

    expect(updateMany).toHaveBeenCalledWith({
      where: {
        emailId: "email-1",
        attempt: 2,
        status: "SUBMITTING",
        transportMessageId: null,
      },
      data: { transportMessageId: "<email-1.2@dz23.local>" },
    });
  });

  it("counts each normalized logical destination once across TO, CC, and BCC", () => {
    expect(
      expandDeliveryRecipients({
        to: ["Primary@Example.test", "duplicate@example.test"],
        cc: [" DUPLICATE@example.test ", "Copy@Example.test"],
        bcc: ["copy@example.test", "Hidden@example.test"],
      }),
    ).toEqual([
      { address: "primary@example.test", kind: "TO" },
      { address: "duplicate@example.test", kind: "TO" },
      { address: "copy@example.test", kind: "CC" },
      { address: "hidden@example.test", kind: "BCC" },
    ]);
  });
});
