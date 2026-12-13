import { describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach } from "vitest";
import { DurableMxCutoverCoordinator, MxCutoverCoordinator } from "./mx-cutover.js";

const roots: string[] = [];
afterEach(async () => Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))));

describe("local MX cutover coordinator", () => {
  it("requires parallel ingestion before activation and preserves rollback data", () => {
    const coordinator = new MxCutoverCoordinator();
    const plan = coordinator.createPlan({
      tenantId: 7,
      domain: "Example.Test.",
      previousMx: ["old-mx.example.test."],
      candidateMx: ["mx1.dz23.example.test", "mx2.dz23.example.test"],
      now: "2026-12-13T00:00:00.000Z",
    });
    expect(() => coordinator.activate(7, plan.id)).toThrow("MX_CUTOVER_REQUIRES_PARALLEL");
    expect(coordinator.beginParallel(7, plan.id).state).toBe("PARALLEL");
    expect(coordinator.activate(7, plan.id).state).toBe("ACTIVE");
    const rolledBack = coordinator.rollback(7, plan.id);
    expect(rolledBack).toMatchObject({ state: "ROLLED_BACK", domain: "example.test", previousMx: ["old-mx.example.test"] });
  });

  it("enforces tenant ownership and deterministic state transitions", () => {
    const coordinator = new MxCutoverCoordinator();
    const plan = coordinator.createPlan({ tenantId: 7, domain: "example.test", previousMx: ["old.example.test"], candidateMx: ["new.example.test"] });
    expect(() => coordinator.get(8, plan.id)).toThrow("MX_CUTOVER_NOT_FOUND");
    expect(() => coordinator.rollback(7, plan.id)).toThrow("INVALID_MX_ROLLBACK_STATE");
    expect(() => coordinator.beginParallel(7, plan.id)).not.toThrow();
    expect(() => coordinator.beginParallel(7, plan.id)).toThrow("INVALID_MX_CUTOVER_TRANSITION");
  });

  it("rejects malformed or duplicate MX sets", () => {
    const coordinator = new MxCutoverCoordinator();
    expect(() => coordinator.createPlan({ tenantId: 7, domain: "example.test", previousMx: ["old.example.test", "old.example.test"], candidateMx: ["new.example.test"] })).toThrow("DUPLICATE_PREVIOUS_MX_HOST");
    expect(() => coordinator.createPlan({ tenantId: 7, domain: "example.test", previousMx: ["old.example.test"], candidateMx: ["bad host"] })).toThrow("INVALID_MX_HOST");
  });

  it("persists state across coordinator recreation and keeps rollback durable", async () => {
    const root = await mkdtemp(join(tmpdir(), "dz23-mx-cutover-"));
    roots.push(root);
    const filePath = join(root, "cutover.json");
    const first = new DurableMxCutoverCoordinator(filePath);
    const plan = await first.createPlan({ tenantId: 7, domain: "example.test", previousMx: ["old.example.test"], candidateMx: ["new.example.test"] });
    await first.beginParallel(7, plan.id);
    await first.activate(7, plan.id);
    const afterRestart = new DurableMxCutoverCoordinator(filePath);
    await expect(afterRestart.get(7, plan.id)).resolves.toMatchObject({ state: "ACTIVE" });
    await expect(afterRestart.rollback(7, plan.id)).resolves.toMatchObject({ state: "ROLLED_BACK", previousMx: ["old.example.test"] });
    await expect(new DurableMxCutoverCoordinator(filePath).get(7, plan.id)).resolves.toMatchObject({ state: "ROLLED_BACK" });
  });
});
