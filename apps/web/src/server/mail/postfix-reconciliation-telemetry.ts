export type PostfixReconciliationResult = {
  advanced: boolean;
  expectedOffset: bigint;
  messageRows: number;
  deliveryRows: number;
  resolved?: number;
  ambiguous?: number;
  reason?: string;
};

export type PostfixReconciliationTelemetry = {
  event: "dz23.postfix.reconciliation";
  source: string;
  outcome: "advanced" | "ambiguous" | "idle";
  advanced: boolean;
  expectedOffset: string;
  messageRows: number;
  deliveryRows: number;
  resolvedCount: number;
  ambiguousCount: number;
  reason?: string;
  durationMs: number;
};

/**
 * Converts the collector result into a stable, non-content telemetry event.
 * It deliberately excludes message addresses, subjects, queue IDs and paths.
 */
export function buildPostfixReconciliationTelemetry(
  source: string,
  result: PostfixReconciliationResult,
  durationMs: number,
): PostfixReconciliationTelemetry {
  const resolvedCount = result.resolved ?? 0;
  const ambiguousCount = result.ambiguous ?? 0;
  const outcome =
    ambiguousCount > 0
      ? "ambiguous"
      : result.advanced
        ? "advanced"
        : "idle";

  return {
    event: "dz23.postfix.reconciliation",
    source,
    outcome,
    advanced: result.advanced,
    expectedOffset: result.expectedOffset.toString(),
    messageRows: result.messageRows,
    deliveryRows: result.deliveryRows,
    resolvedCount,
    ambiguousCount,
    ...(result.reason ? { reason: result.reason } : {}),
    durationMs: Math.max(0, Math.round(durationMs)),
  };
}
