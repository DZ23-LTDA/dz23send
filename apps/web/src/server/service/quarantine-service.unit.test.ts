import { describe, expect, it, vi } from "vitest";
import {
  createQuarantineItem,
  transitionQuarantineItem,
} from "./quarantine-service";

const input = {
  teamId: 7,
  messageId: "message-7",
  recipient: "alias@example.test",
  remoteAddress: "127.0.0.1",
  mailFrom: "sender@example.test",
  raw: "Subject: held\r\n\r\nbody",
  reason: "policy score",
};

function fakeDb() {
  const db = {
    quarantineItem: {
      upsert: vi.fn(async () => ({
        id: "q-1",
        ...input,
        status: "QUARANTINED",
      })),
      findFirst: vi.fn(async () => ({ id: "q-1", teamId: 7 })),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        id: "q-1",
        ...data,
      })),
    },
  };
  return db as unknown as Parameters<typeof createQuarantineItem>[0] &
    typeof db;
}

describe("quarantine service", () => {
  it("creates an idempotent tenant-scoped quarantine record", async () => {
    const db = fakeDb();
    await expect(createQuarantineItem(db, input)).resolves.toMatchObject({
      id: "q-1",
      status: "QUARANTINED",
    });
    expect(db.quarantineItem.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { teamId_messageId: { teamId: 7, messageId: "message-7" } },
      }),
    );
  });

  it("rejects oversized raw content before persistence", async () => {
    await expect(
      createQuarantineItem(fakeDb(), {
        ...input,
        raw: "x".repeat(25 * 1024 * 1024 + 1),
      }),
    ).rejects.toThrow("QUARANTINE_MESSAGE_TOO_LARGE");
  });

  it("requires the requested tenant when transitioning an item", async () => {
    const db = fakeDb();
    db.quarantineItem.findFirst = vi.fn(async () => null);
    await expect(
      transitionQuarantineItem(db, 8, "q-1", "RELEASED"),
    ).rejects.toThrow("QUARANTINE_ITEM_NOT_FOUND");
    expect(db.quarantineItem.update).not.toHaveBeenCalled();
  });
});
