/**
 * Test-support fixture only.
 *
 * Production inbound quarantine is persisted through the authenticated web
 * control-plane endpoint into the tenant-scoped Prisma QuarantineItem entity.
 * This local JSON implementation is retained solely for isolated inbound
 * policy tests and must not be wired into the production server path.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

const MAX_MESSAGE_BYTES = 25 * 1024 * 1024;
const MAX_QUARANTINE_RECORDS = 10_000;

export type QuarantineInput = {
  tenantId: number;
  recipient: string;
  remoteAddress: string;
  mailFrom?: string;
  raw: string;
};

export type QuarantineRecord = QuarantineInput & {
  id: string;
  reason: string;
  createdAt: string;
};

function idFor(input: QuarantineInput, reason: string): string {
  return createHash("sha256")
    .update(String(input.tenantId))
    .update("\0")
    .update(input.recipient.trim().toLowerCase())
    .update("\0")
    .update(reason)
    .update("\0")
    .update(input.raw)
    .digest("hex");
}

export class DurableQuarantine {
  private writeLock: Promise<void> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  async enqueue(input: QuarantineInput, reason: string, createdAt = new Date().toISOString()): Promise<QuarantineRecord> {
    if (!Number.isSafeInteger(input.tenantId) || input.tenantId < 1 || !input.recipient || !reason) {
      throw new Error("INVALID_QUARANTINE_RECORD");
    }
    if (Buffer.byteLength(input.raw, "utf8") > MAX_MESSAGE_BYTES) throw new Error("QUARANTINE_MESSAGE_TOO_LARGE");
    const record: QuarantineRecord = {
      ...input,
      id: idFor(input, reason),
      reason,
      createdAt,
    };
    await this.withWriteLock(async () => {
      const records = await this.read();
      if (records.some((item) => item.id === record.id)) return;
      if (records.length >= MAX_QUARANTINE_RECORDS) throw new Error("QUARANTINE_FULL");
      records.push(record);
      await this.write(records);
    });
    return record;
  }

  async records(): Promise<ReadonlyArray<Readonly<QuarantineRecord>>> {
    return this.read();
  }

  async take(id: string): Promise<QuarantineRecord> {
    let result: QuarantineRecord | undefined;
    await this.withWriteLock(async () => {
      const records = await this.read();
      const index = records.findIndex((record) => record.id === id);
      if (index < 0) throw new Error("QUARANTINE_RECORD_NOT_FOUND");
      [result] = records.splice(index, 1);
      await this.write(records);
    });
    return result!;
  }

  async release(id: string, deliver: (record: QuarantineRecord) => Promise<void>): Promise<QuarantineRecord> {
    let result: QuarantineRecord | undefined;
    await this.withWriteLock(async () => {
      const records = await this.read();
      const record = records.find((item) => item.id === id);
      if (!record) throw new Error("QUARANTINE_RECORD_NOT_FOUND");
      await deliver(record);
      result = record;
      await this.write(records.filter((item) => item.id !== id));
    });
    return result!;
  }

  private async withWriteLock<T>(operation: () => Promise<T>): Promise<T> {
    const previous = this.writeLock;
    let release!: () => void;
    this.writeLock = new Promise<void>((resolve) => { release = resolve; });
    await previous;
    try {
      return await operation();
    } finally {
      release();
    }
  }

  private async write(records: QuarantineRecord[]): Promise<void> {
    await mkdir(dirname(this.filePath), { recursive: true });
    const temporary = `${this.filePath}.tmp`;
    await writeFile(temporary, JSON.stringify(records), "utf8");
    await rename(temporary, this.filePath);
  }

  private async read(): Promise<QuarantineRecord[]> {
    try {
      const parsed: unknown = JSON.parse(await readFile(this.filePath, "utf8"));
      if (!Array.isArray(parsed)) throw new Error("INVALID_QUARANTINE_STORE");
      return parsed.map((item) => {
        if (!item || typeof item !== "object") throw new Error("INVALID_QUARANTINE_STORE");
        const record = item as Partial<QuarantineRecord>;
        if (typeof record.id !== "string" || typeof record.tenantId !== "number" ||
          typeof record.recipient !== "string" || typeof record.remoteAddress !== "string" ||
          typeof record.raw !== "string" || typeof record.reason !== "string" ||
          typeof record.createdAt !== "string") throw new Error("INVALID_QUARANTINE_STORE");
        return record as QuarantineRecord;
      });
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return [];
      throw error;
    }
  }
}

export function createLocalQuarantine(root: string): DurableQuarantine {
  return new DurableQuarantine(`${root}/inbound-quarantine.json`);
}
