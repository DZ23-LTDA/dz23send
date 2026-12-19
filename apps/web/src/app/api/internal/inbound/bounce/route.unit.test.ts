import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  DZ23_INBOUND_SYNC_TOKEN: "x".repeat(32),
  result: { status: "CORRELATED" },
}));

vi.mock("~/env", () => ({ env: state }));
vi.mock("~/server/db", () => ({ db: {} }));
vi.mock("~/server/service/forwarding-delivery", () => ({
  reconcileForwardingBounce: vi.fn(async () => state.result),
}));

import { POST } from "./route";

describe("private inbound bounce endpoint", () => {
  it("fails closed without the sync secret and rejects bad tokens", async () => {
    state.DZ23_INBOUND_SYNC_TOKEN = undefined as unknown as string;
    await expect(
      POST(new Request("http://localhost/internal", { method: "POST" })),
    ).resolves.toMatchObject({ status: 404 });
    state.DZ23_INBOUND_SYNC_TOKEN = "x".repeat(32);
    await expect(
      POST(
        new Request("http://localhost/internal", {
          method: "POST",
          headers: { Authorization: "Bearer wrong" },
        }),
      ),
    ).resolves.toMatchObject({ status: 401 });
  });

  it("accepts a correlated bounce and returns not found without disclosing data", async () => {
    const response = await POST(
      new Request("http://localhost/internal", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${state.DZ23_INBOUND_SYNC_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messageId: "message-1",
          teamId: 7,
          destinationId: "destination-1",
          correlationId: "message-1:destination-1",
          finalRecipient: "sender@example.test",
        }),
      }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ status: "CORRELATED" });

    state.result = { status: "NOT_FOUND" };
    const missing = await POST(
      new Request("http://localhost/internal", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${state.DZ23_INBOUND_SYNC_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messageId: "missing",
          teamId: 7,
          destinationId: "destination-1",
          finalRecipient: "sender@example.test",
        }),
      }),
    );
    expect(missing.status).toBe(404);
  });
});
