import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  DZ23_INBOUND_SYNC_TOKEN: "x".repeat(32),
}));

vi.mock("~/env", () => ({ env: state }));
vi.mock("~/server/db", () => ({ db: {} }));
vi.mock("~/server/service/forwarding-delivery", () => ({
  reconcileForwardingDeliveries: vi.fn(async () => ({ released: 2, exhausted: 1 })),
}));

import { POST } from "./route";

describe("private inbound reconciliation endpoint", () => {
  it("requires the internal bearer token", async () => {
    await expect(POST(new Request("http://localhost/internal", { method: "POST" })))
      .resolves.toMatchObject({ status: 401 });
  });

  it("returns bounded lease reconciliation counters", async () => {
    const response = await POST(new Request("http://localhost/internal", {
      method: "POST",
      headers: { Authorization: `Bearer ${state.DZ23_INBOUND_SYNC_TOKEN}` },
    }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({ released: 2, exhausted: 1 });
  });
});
