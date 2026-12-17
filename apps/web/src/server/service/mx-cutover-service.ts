import { db } from "~/server/db";
import { appendAuditLog } from "~/server/service/audit-log";
import { MxCutoverState } from "@prisma/client";
import { resolveMx } from "node:dns/promises";

const MAX_MX_HOSTS = 10;

export type MxCutoverInput = {
  domain: string;
  previousMx: string[];
  candidateMx: string[];
};

function readHosts(value: unknown): string[] {
  if (!Array.isArray(value) || value.some((host) => typeof host !== "string")) {
    throw new Error("INVALID_MX_CUTOVER_PLAN");
  }
  return value;
}

function viewPlan<T extends { previousMx: unknown; candidateMx: unknown }>(
  plan: T,
) {
  return {
    ...plan,
    previousMx: readHosts(plan.previousMx),
    candidateMx: readHosts(plan.candidateMx),
  };
}

function auditSnapshot(plan: {
  domain: string;
  previousMx: unknown;
  candidateMx: unknown;
  state: MxCutoverState | string;
}) {
  return {
    domain: plan.domain,
    previousMx: readHosts(plan.previousMx),
    candidateMx: readHosts(plan.candidateMx),
    state: plan.state,
  };
}

function normalizeHost(value: string): string {
  const host = value.trim().toLowerCase().replace(/\.$/, "");
  if (
    !host ||
    host.length > 253 ||
    !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(host) ||
    host.includes("..")
  ) {
    throw new Error("INVALID_MX_HOST");
  }
  return host;
}

function normalizeHosts(values: string[], name: string): string[] {
  if (values.length < 1 || values.length > MAX_MX_HOSTS) {
    throw new Error(`INVALID_${name}_MX_SET`);
  }
  const normalized = values.map(normalizeHost);
  if (new Set(normalized).size !== normalized.length) {
    throw new Error(`DUPLICATE_${name}_MX_HOST`);
  }
  return normalized;
}

function sortHosts(hosts: string[]) {
  return [...new Set(hosts.map(normalizeHost))].sort();
}

function sameHostSet(left: string[], right: string[]) {
  const a = sortHosts(left);
  const b = sortHosts(right);
  return a.length === b.length && a.every((host, index) => host === b[index]);
}

function normalizeInput(input: MxCutoverInput) {
  return {
    domain: normalizeHost(input.domain),
    previousMx: normalizeHosts(input.previousMx, "PREVIOUS"),
    candidateMx: normalizeHosts(input.candidateMx, "CANDIDATE"),
  };
}

export async function listMxCutoverPlans(teamId: number) {
  const plans = await db.mxCutoverPlan.findMany({
    where: { teamId },
    orderBy: { createdAt: "desc" },
  });
  return plans.map(viewPlan);
}

export async function inspectMxCutoverPlan(teamId: number, id: string) {
  const plan = await db.mxCutoverPlan.findFirst({ where: { id, teamId } });
  if (!plan) throw new Error("MX_CUTOVER_NOT_FOUND");

  try {
    const records = await resolveMx(plan.domain);
    const observedMx = records
      .map((record) => ({
        exchange: normalizeHost(record.exchange),
        priority: record.priority,
      }))
      .sort(
        (left, right) =>
          left.priority - right.priority ||
          left.exchange.localeCompare(right.exchange),
      );
    const observedHosts = observedMx.map((record) => record.exchange);
    return {
      plan: viewPlan(plan),
      status: "RESOLVED" as const,
      observedMx,
      previousMatches: sameHostSet(observedHosts, readHosts(plan.previousMx)),
      candidateMatches: sameHostSet(observedHosts, readHosts(plan.candidateMx)),
      checkedAt: new Date(),
    };
  } catch (error) {
    const code =
      error instanceof Error && "code" in error ? error.code : undefined;
    if (code === "ENODATA" || code === "ENOTFOUND") {
      return {
        plan: viewPlan(plan),
        status: "NOT_FOUND" as const,
        observedMx: [],
        previousMatches: false,
        candidateMatches: false,
        checkedAt: new Date(),
      };
    }
    return {
      plan: viewPlan(plan),
      status: "ERROR" as const,
      observedMx: [],
      previousMatches: false,
      candidateMatches: false,
      errorCode: typeof code === "string" ? code : "DNS_LOOKUP_FAILED",
      checkedAt: new Date(),
    };
  }
}

export async function createMxCutoverPlan(
  teamId: number,
  input: MxCutoverInput,
) {
  const normalized = normalizeInput(input);
  return db.$transaction(async (tx) => {
    const domain = await tx.domain.findFirst({
      where: { teamId, name: normalized.domain },
      select: { id: true },
    });
    if (!domain) throw new Error("DOMAIN_NOT_FOUND");

    const plan = await tx.mxCutoverPlan.create({
      data: {
        teamId,
        ...normalized,
      },
    });
    await appendAuditLog(tx, {
      teamId,
      action: "MX_CUTOVER_PLAN_CREATED",
      resourceType: "MxCutoverPlan",
      resourceId: plan.id,
      after: auditSnapshot(plan),
    });
    return viewPlan(plan);
  });
}

async function transition(
  teamId: number,
  id: string,
  from: MxCutoverState[],
  state: MxCutoverState,
) {
  return db.$transaction(async (tx) => {
    const before = await tx.mxCutoverPlan.findFirst({
      where: { id, teamId },
    });
    const updated = await tx.mxCutoverPlan.updateMany({
      where: { id, teamId, state: { in: from } },
      data: { state },
    });
    if (updated.count !== 1 || !before) {
      throw new Error("INVALID_MX_CUTOVER_TRANSITION");
    }
    const plan = await tx.mxCutoverPlan.findFirstOrThrow({
      where: { id, teamId },
    });
    await appendAuditLog(tx, {
      teamId,
      action: `MX_CUTOVER_${state}`,
      resourceType: "MxCutoverPlan",
      resourceId: id,
      before: auditSnapshot(before),
      after: auditSnapshot(plan),
    });
    return viewPlan(plan);
  });
}

export function beginMxCutoverParallel(teamId: number, id: string) {
  return transition(
    teamId,
    id,
    [MxCutoverState.PLANNED],
    MxCutoverState.PARALLEL,
  );
}

export function activateMxCutover(teamId: number, id: string) {
  return transition(
    teamId,
    id,
    [MxCutoverState.PARALLEL],
    MxCutoverState.ACTIVE,
  );
}

export function rollbackMxCutover(teamId: number, id: string) {
  return transition(
    teamId,
    id,
    [MxCutoverState.PARALLEL, MxCutoverState.ACTIVE],
    MxCutoverState.ROLLED_BACK,
  );
}
