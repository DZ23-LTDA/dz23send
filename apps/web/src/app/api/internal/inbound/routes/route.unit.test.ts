import { describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  DZ23_INBOUND_SYNC_TOKEN: undefined as string | undefined,
}));

vi.mock("~/env", () => ({
  env: state,
}));
vi.mock("~/server/service/inbound-route-snapshot", () => ({
  readInboundRouteSnapshot: vi.fn(async () => ({ tenants: {} })),
  signInboundRouteSnapshot: vi.fn((snapshot: unknown) => ({
    version: "version",
    generatedAt: "2026-12-13T00:00:00.000Z",
    snapshot,
    signature: "signature",
  })),
}));

import { GET } from "./route";

describe("private inbound route endpoint", () => {
  it("does not disclose whether the synchronizer is configured", async () => {
    state.DZ23_INBOUND_SYNC_TOKEN = undefined;
    await expect(GET(new Request("http://localhost/internal"))).resolves.toMatchObject({
      status: 404,
    });
  });

  it("requires the configured bearer token", async () => {
    state.DZ23_INBOUND_SYNC_TOKEN = "x".repeat(32);
    await expect(GET(new Request("http://localhost/internal"))).resolves.toMatchObject({
      status: 401,
    });
  });

  it("returns a signed snapshot to the authorized daemon", async () => {
    state.DZ23_INBOUND_SYNC_TOKEN = "x".repeat(32);
    const response = await GET(
      new Request("http://localhost/internal", {
        headers: { Authorization: `Bearer ${state.DZ23_INBOUND_SYNC_TOKEN}` },
      }),
    );
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      version: "version",
      snapshot: { tenants: {} },
    });
  });
});
