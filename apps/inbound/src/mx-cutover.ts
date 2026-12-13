import { randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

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

  constructor(initialPlans: MxCutoverPlan[] = []) {
    for (const plan of initialPlans) this.plans.set(plan.id, { ...plan, previousMx: [...plan.previousMx], candidateMx: [...plan.candidateMx] });
  }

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

  all(): MxCutoverPlan[] {
    return [...this.plans.values()].map((plan) => this.copy(plan));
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

export class DurableMxCutoverCoordinator {
  private writeLock: Promise<void> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  async createPlan(input: CreateMxCutoverPlan): Promise<MxCutoverPlan> {
    return this.mutate((coordinator) => coordinator.createPlan(input));
  }

  async beginParallel(tenantId: number, id: string): Promise<MxCutoverPlan> {
    return this.mutate((coordinator) => coordinator.beginParallel(tenantId, id));
  }

  async activate(tenantId: number, id: string): Promise<MxCutoverPlan> {
    return this.mutate((coordinator) => coordinator.activate(tenantId, id));
  }

  async rollback(tenantId: number, id: string): Promise<MxCutoverPlan> {
    return this.mutate((coordinator) => coordinator.rollback(tenantId, id));
  }

  async get(tenantId: number, id: string): Promise<MxCutoverPlan> {
    const coordinator = await this.load();
    return coordinator.get(tenantId, id);
  }

  private async mutate<T>(operation: (coordinator: MxCutoverCoordinator) => T): Promise<T> {
    const previous = this.writeLock;
    let release!: () => void;
    this.writeLock = new Promise<void>((resolve) => { release = resolve; });
    await previous;
    try {
      const coordinator = await this.load();
      const result = operation(coordinator);
      await this.write(coordinator.all());
      return result;
    } finally {
      release();
    }
  }

  private async load(): Promise<MxCutoverCoordinator> {
    try {
      const parsed: unknown = JSON.parse(await readFile(this.filePath, "utf8"));
      if (!Array.isArray(parsed)) throw new Error("INVALID_MX_CUTOVER_STORE");
      return new MxCutoverCoordinator(parsed.map((item) => {
        if (!item || typeof item !== "object") throw new Error("INVALID_MX_CUTOVER_STORE");
        const plan = item as Partial<MxCutoverPlan>;
        if (typeof plan.id !== "string" || typeof plan.tenantId !== "number" || typeof plan.domain !== "string" ||
          !Array.isArray(plan.previousMx) || !Array.isArray(plan.candidateMx) ||
          !["PLANNED", "PARALLEL", "ACTIVE", "ROLLED_BACK"].includes(plan.state ?? "") || typeof plan.createdAt !== "string") {
          throw new Error("INVALID_MX_CUTOVER_STORE");
        }
        return plan as MxCutoverPlan;
      }));
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return new MxCutoverCoordinator();
      throw error;
    }
  }

  private async write(plans: MxCutoverPlan[]): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    const temporary = `${this.filePath}.tmp`;
    await writeFile(temporary, JSON.stringify(plans), "utf8");
    await rename(temporary, this.filePath);
  }
}
