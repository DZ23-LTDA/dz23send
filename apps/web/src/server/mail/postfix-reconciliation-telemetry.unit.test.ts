import { describe, expect, it } from "vitest";
import { buildPostfixReconciliationTelemetry } from "./postfix-reconciliation-telemetry";

describe("Postfix reconciliation telemetry", () => {
  it("emits a stable ambiguous event without message content", () => {
    expect(
      buildPostfixReconciliationTelemetry(
        "fixture-postfix",
        {
          advanced: true,
          expectedOffset: 3297n,
          messageRows: 1,
          deliveryRows: 2,
          resolved: 0,
          ambiguous: 1,
        },
        12.6,
      ),
    ).toEqual({
      event: "dz23.postfix.reconciliation",
      source: "fixture-postfix",
      outcome: "ambiguous",
      advanced: true,
      expectedOffset: "3297",
      messageRows: 1,
      deliveryRows: 2,
      resolvedCount: 0,
      ambiguousCount: 1,
      durationMs: 13,
    });
  });

  it("classifies cursor replays as idle and preserves only the reason", () => {
    expect(
      buildPostfixReconciliationTelemetry(
        "fixture-postfix",
        {
          advanced: false,
          expectedOffset: 3297n,
          messageRows: 0,
          deliveryRows: 0,
          reason: "no-complete-records",
        },
        -2,
      ),
    ).toMatchObject({
      event: "dz23.postfix.reconciliation",
      outcome: "idle",
      expectedOffset: "3297",
      reason: "no-complete-records",
      durationMs: 0,
    });
  });
});
