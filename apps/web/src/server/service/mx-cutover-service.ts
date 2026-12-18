import { db } from "~/server/db";
import { appendAuditLog } from "~/server/service/audit-log";
import { MxCutoverDnsState, MxCutoverState, type Prisma } from "@prisma/client";
import { resolveMx } from "node:dns/promises";

const MAX_MX_HOSTS = 10;
const MAX_DNS_VERIFICATION_AGE_MS = 15 * 60 * 1000;

export type MxCutoverInput = {
  domain: string;
  previousMx: string[];
  candidateMx: string[];
};

type MxAuditContext = Prisma.InputJsonObject;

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
  dnsState?: MxCutoverDnsState | string | null;
  observedMx?: unknown;
  dnsCheckedAt?: Date | null;
}) {
  const snapshot = {
    domain: plan.domain,
    previousMx: readHosts(plan.previousMx),
    candidateMx: readHosts(plan.candidateMx),
    state: plan.state,
  };
  if (plan.dnsState != null || plan.observedMx != null || plan.dnsCheckedAt) {
    return {
      ...snapshot,
      dnsState: plan.dnsState ?? null,
      observedMx: plan.observedMx ?? null,
      dnsCheckedAt: plan.dnsCheckedAt?.toISOString() ?? null,
    };
  }
  return snapshot;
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

type ObservedMxRecord = { exchange: string; priority: number };

function readObservedHosts(value: unknown): string[] {
  if (
    !Array.isArray(value) ||
    value.some(
      (record) =>
        typeof record !== "object" ||
        record === null ||
        typeof (record as { exchange?: unknown }).exchange !== "string",
    )
  ) {
    throw new Error("INVALID_MX_DNS_OBSERVATION");
  }
  return value.map((record) =>
    normalizeHost((record as { exchange: string }).exchange),
  );
}

function isFreshDnsVerification(value: Date | null | undefined) {
  if (!value) return false;
  const age = Date.now() - value.getTime();
  return age >= 0 && age <= MAX_DNS_VERIFICATION_AGE_MS;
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

async function resolveMxObservation(plan: {
  domain: string;
  previousMx: unknown;
  candidateMx: unknown;
}) {
  const checkedAt = new Date();
  try {
    const records = await resolveMx(plan.domain);
    const observedMx: ObservedMxRecord[] = records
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
      status: MxCutoverDnsState.RESOLVED,
      observedMx,
      previousMatches: sameHostSet(observedHosts, readHosts(plan.previousMx)),
      candidateMatches: sameHostSet(observedHosts, readHosts(plan.candidateMx)),
      checkedAt,
    };
  } catch (error) {
    const code =
      error instanceof Error && "code" in error ? error.code : undefined;
    if (code === "ENODATA" || code === "ENOTFOUND") {
      return {
        status: MxCutoverDnsState.NOT_FOUND,
        observedMx: [] as ObservedMxRecord[],
        previousMatches: false,
        candidateMatches: false,
        checkedAt,
      };
    }
    return {
      status: MxCutoverDnsState.ERROR,
      observedMx: [] as ObservedMxRecord[],
      previousMatches: false,
      candidateMatches: false,
      errorCode: typeof code === "string" ? code : "DNS_LOOKUP_FAILED",
      checkedAt,
    };
  }
}

export async function inspectMxCutoverPlan(teamId: number, id: string) {
  const plan = await db.mxCutoverPlan.findFirst({ where: { id, teamId } });
  if (!plan) throw new Error("MX_CUTOVER_NOT_FOUND");
  return {
    plan: viewPlan(plan),
    ...(await resolveMxObservation(plan)),
  };
}

export async function verifyMxCutoverPlan(
  teamId: number,
  id: string,
  auditContext: MxAuditContext = {},
) {
  const plan = await db.mxCutoverPlan.findFirst({ where: { id, teamId } });
  if (!plan) throw new Error("MX_CUTOVER_NOT_FOUND");
  const observation = await resolveMxObservation(plan);

  return db.$transaction(async (tx) => {
    const current = await tx.mxCutoverPlan.findFirst({ where: { id, teamId } });
    if (!current) throw new Error("MX_CUTOVER_NOT_FOUND");
    const updated = await tx.mxCutoverPlan.update({
      where: { id },
      data: {
        dnsState: observation.status,
        observedMx: observation.observedMx,
        dnsCheckedAt: observation.checkedAt,
      },
    });
    await appendAuditLog(tx, {
      teamId,
      action: "MX_CUTOVER_DNS_VERIFIED",
      resourceType: "MxCutoverPlan",
      resourceId: id,
      details: {
        ...auditContext,
        status: observation.status,
        previousMatches: observation.previousMatches,
        candidateMatches: observation.candidateMatches,
        errorCode: observation.errorCode ?? null,
      },
      before: auditSnapshot(current),
      after: auditSnapshot(updated),
    });
    return {
      plan: viewPlan(updated),
      ...observation,
    };
  });
}

export async function createMxCutoverPlan(
  teamId: number,
  input: MxCutoverInput,
  auditContext: MxAuditContext = {},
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
      details: { ...auditContext },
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
  auditContext: MxAuditContext = {},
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
      details: { ...auditContext },
      before: auditSnapshot(before),
      after: auditSnapshot(plan),
    });
    return viewPlan(plan);
  });
}

export function beginMxCutoverParallel(
  teamId: number,
  id: string,
  auditContext: MxAuditContext = {},
) {
  return transition(
    teamId,
    id,
    [MxCutoverState.PLANNED],
    MxCutoverState.PARALLEL,
    auditContext,
  );
}

export function activateMxCutover(
  teamId: number,
  id: string,
  auditContext: MxAuditContext = {},
) {
  return db.$transaction(async (tx) => {
    const before = await tx.mxCutoverPlan.findFirst({ where: { id, teamId } });
    const candidateMatches =
      before && Array.isArray(before.observedMx)
        ? sameHostSet(
            readObservedHosts(before.observedMx),
            readHosts(before.candidateMx),
          )
        : false;
    if (
      !before ||
      before.state !== MxCutoverState.PARALLEL ||
      before.dnsState !== MxCutoverDnsState.RESOLVED ||
      !isFreshDnsVerification(before.dnsCheckedAt) ||
      !candidateMatches
    ) {
      throw new Error("MX_CUTOVER_DNS_NOT_VERIFIED");
    }
    const updated = await tx.mxCutoverPlan.updateMany({
      where: { id, teamId, state: { in: [MxCutoverState.PARALLEL] } },
      data: { state: MxCutoverState.ACTIVE },
    });
    if (updated.count !== 1) {
      throw new Error("INVALID_MX_CUTOVER_TRANSITION");
    }
    const plan = await tx.mxCutoverPlan.findFirstOrThrow({
      where: { id, teamId },
    });
    await appendAuditLog(tx, {
      teamId,
      action: "MX_CUTOVER_ACTIVE",
      resourceType: "MxCutoverPlan",
      resourceId: id,
      details: { ...auditContext },
      before: auditSnapshot(before),
      after: auditSnapshot(plan),
    });
    return viewPlan(plan);
  });
}

export function rollbackMxCutover(
  teamId: number,
  id: string,
  auditContext: MxAuditContext = {},
) {
  return transition(
    teamId,
    id,
    [MxCutoverState.PARALLEL, MxCutoverState.ACTIVE],
    MxCutoverState.ROLLED_BACK,
    auditContext,
  );
}
