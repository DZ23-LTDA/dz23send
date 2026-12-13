import { randomUUID } from "node:crypto";

export type MxCutoverState = "PLANNED" | "PARALLEL" | "ACTIVE" | "ROLLED_BACK";

export type MxCutoverPlan = {
  id: string;
  tenantId: number;
  domain: string;
  previousMx: string[];
  candidateMx: string[];
  state: MxCutoverState;
  createdAt: string;
};

export type CreateMxCutoverPlan = {
  tenantId: number;
  domain: string;
  previousMx: string[];
  candidateMx: string[];
  now?: string;
};

function normalizeHost(host: string): string {
  const normalized = host.trim().toLowerCase().replace(/\.$/, "");
  if (!normalized || normalized.length > 253 || !/^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(normalized)) {
    throw new Error("INVALID_MX_HOST");
  }
  return normalized;
}

function normalizeHosts(hosts: string[], name: string): string[] {
  if (hosts.length < 1 || hosts.length > 10) throw new Error(`INVALID_${name}_MX_SET`);
  const normalized = [...new Set(hosts.map(normalizeHost))];
  if (normalized.length !== hosts.length) throw new Error(`DUPLICATE_${name}_MX_HOST`);
  return normalized;
}

export class MxCutoverCoordinator {
  private readonly plans = new Map<string, MxCutoverPlan>();

  createPlan(input: CreateMxCutoverPlan): MxCutoverPlan {
    if (!Number.isSafeInteger(input.tenantId) || input.tenantId < 1) throw new Error("INVALID_MX_TENANT");
    const domain = normalizeHost(input.domain);
    const plan: MxCutoverPlan = {
      id: randomUUID(),
      tenantId: input.tenantId,
      domain,
      previousMx: normalizeHosts(input.previousMx, "PREVIOUS"),
      candidateMx: normalizeHosts(input.candidateMx, "CANDIDATE"),
      state: "PLANNED",
      createdAt: input.now ?? new Date().toISOString(),
    };
    this.plans.set(plan.id, plan);
    return this.copy(plan);
  }

  beginParallel(tenantId: number, id: string): MxCutoverPlan {
    const plan = this.owned(tenantId, id);
    if (plan.state !== "PLANNED") throw new Error("INVALID_MX_CUTOVER_TRANSITION");
    plan.state = "PARALLEL";
    return this.copy(plan);
  }

  activate(tenantId: number, id: string): MxCutoverPlan {
    const plan = this.owned(tenantId, id);
    if (plan.state !== "PARALLEL") throw new Error("MX_CUTOVER_REQUIRES_PARALLEL");
    plan.state = "ACTIVE";
    return this.copy(plan);
  }

  rollback(tenantId: number, id: string): MxCutoverPlan {
    const plan = this.owned(tenantId, id);
    if (plan.state !== "PARALLEL" && plan.state !== "ACTIVE") throw new Error("INVALID_MX_ROLLBACK_STATE");
    plan.state = "ROLLED_BACK";
    return this.copy(plan);
  }

  get(tenantId: number, id: string): MxCutoverPlan {
    return this.copy(this.owned(tenantId, id));
  }

  private owned(tenantId: number, id: string): MxCutoverPlan {
    const plan = this.plans.get(id);
    if (!plan || plan.tenantId !== tenantId) throw new Error("MX_CUTOVER_NOT_FOUND");
    return plan;
  }

  private copy(plan: MxCutoverPlan): MxCutoverPlan {
    return { ...plan, previousMx: [...plan.previousMx], candidateMx: [...plan.candidateMx] };
  }
}
