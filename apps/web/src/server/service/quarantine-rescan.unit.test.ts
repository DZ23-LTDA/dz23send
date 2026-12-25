import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  DZ23_INBOUND_SYNC_TOKEN: "s".repeat(32),
  DZ23_INBOUND_QUARANTINE_RESCAN_URL:
    "http://inbound.test/internal/inbound/quarantine/rescan",
  item: {
    id: "q-1",
    teamId: 7,
    messageId: "message-1",
    recipient: "inbox@example.test",
    remoteAddress: "192.0.2.10",
    mailFrom: "sender@example.test",
    raw: "Subject: held\r\n\r\nbody",
    status: "QUARANTINED",
  },
}));

vi.mock("~/env", () => ({ env: state }));

import { rescanQuarantineItem } from "./quarantine-service";

type QuarantineDb = Parameters<typeof rescanQuarantineItem>[0];

type FakeDb = {
  quarantineItem: {
    findFirst: ReturnType<typeof vi.fn>;
    updateMany: ReturnType<typeof vi.fn>;
    update: ReturnType<typeof vi.fn>;
  };
};

function fakeDb(): QuarantineDb & FakeDb {
  let item = { ...state.item };
  return {
    quarantineItem: {
      findFirst: vi.fn(async () => item),
      updateMany: vi.fn(
        async ({ where, data }: { where: { status?: string }; data: Record<string, unknown> }) => {
          if (where.status && item.status !== where.status) return { count: 0 };
          item = { ...item, ...data };
          return { count: 1 };
        },
      ),
      update: vi.fn(async ({ data }: { data: Record<string, unknown> }) => ({
        ...item,
        ...data,
      })),
    },
  } as unknown as QuarantineDb & FakeDb;
}

function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("quarantine re-scan boundary", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    state.DZ23_INBOUND_QUARANTINE_RESCAN_URL =
      "http://inbound.test/internal/inbound/quarantine/rescan";
    vi.stubGlobal("fetch", vi.fn(async () => response({ action: "accept" })));
  });

  it("executes the private callback and persists RESCANNED only on accept", async () => {
    const db = fakeDb();
    const result = await rescanQuarantineItem(db, 7, "q-1");

    expect(result.item.status).toBe("RESCANNED");
    expect(fetch).toHaveBeenCalledWith(
      state.DZ23_INBOUND_QUARANTINE_RESCAN_URL,
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: `Bearer ${state.DZ23_INBOUND_SYNC_TOKEN}`,
        }),
      }),
    );
  });

  it("persists REJECTED when the policy callback rejects the message", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => response({ action: "reject", reason: "malware" })));
    const db = fakeDb();

    await expect(rescanQuarantineItem(db, 7, "q-1")).resolves.toMatchObject({
      item: { status: "REJECTED" },
      decision: { action: "reject", reason: "malware" },
    });
  });

  it("keeps the item quarantined when the policy asks for more review", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => response({ action: "quarantine", reason: "still suspicious" })));
    const db = fakeDb();

    await expect(rescanQuarantineItem(db, 7, "q-1")).resolves.toMatchObject({
      item: { status: "QUARANTINED", lastError: "RESCAN_QUARANTINED: still suspicious" },
    });
  });

  it("fails closed when the callback is not configured", async () => {
    state.DZ23_INBOUND_QUARANTINE_RESCAN_URL = undefined as unknown as string;
    const db = fakeDb();

    await expect(rescanQuarantineItem(db, 7, "q-1")).rejects.toThrow(
      "QUARANTINE_RESCAN_NOT_CONFIGURED",
    );
    expect(db.quarantineItem.updateMany).not.toHaveBeenCalled();
  });
});
