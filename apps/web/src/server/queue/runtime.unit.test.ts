import { afterEach, describe, expect, it, vi } from "vitest";

describe("queue runtime", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it("identifies the Next production build phase", async () => {
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    const { assertQueueRuntime, isNextBuild } = await import("./runtime");

    expect(isNextBuild).toBe(true);
    expect(() => assertQueueRuntime("example-queue")).toThrow(
      "unavailable during the Next production build",
    );
  });

  it("allows queues outside the build phase", async () => {
    vi.stubEnv("NEXT_PHASE", "phase-production-server");
    const { assertQueueRuntime, isNextBuild } = await import("./runtime");

    expect(isNextBuild).toBe(false);
    expect(() => assertQueueRuntime("example-queue")).not.toThrow();
  });
});
