import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

export const MAX_INBOUND_MESSAGE_BYTES = 25 * 1024 * 1024;
export const MAX_FORWARDING_DESTINATIONS = 10;

export type InboundMessage = {
  id: string;
  tenantId: number;
  recipient: string;
  raw: string;
  routeToken?: string;
  routingHistory?: string[];
};

export type Destination = {
  id: string;
  tenantId: number;
  deliver: (message: InboundMessage) => Promise<void>;
};

export type TenantAliasRoutes = {
  aliases: Record<string, string[]>;
  catchAll?: string[];
  catchAllEnabled?: boolean;
};

export type AliasTable = {
  tenants: Record<string, TenantAliasRoutes>;
};

type SpoolRecord = InboundMessage & {
  deliveredDestinationIds: string[];
};

function normalizeAddress(value: string) {
  return value.trim().toLowerCase();
}

function tenantRoutes(tenantId: number, table: AliasTable) {
  return table.tenants[String(tenantId)];
}

export function routeRecipient(
  tenantId: number,
  recipient: string,
  table: AliasTable,
): string[] {
  const routes = tenantRoutes(tenantId, table);
  if (!routes) return [];

  const normalized = normalizeAddress(recipient);
  const exact = routes.aliases[normalized];
  if (exact?.length) return [...new Set(exact)];
  if (routes.catchAllEnabled && routes.catchAll?.length) {
    return [...new Set(routes.catchAll)];
  }
  return [];
}

export class DurableSpool {
  constructor(private readonly filePath: string) {}

  async enqueue(message: InboundMessage): Promise<void> {
    if (!message.id || !message.tenantId || !message.recipient) {
      throw new Error("INVALID_INBOUND_MESSAGE");
    }
    if (Buffer.byteLength(message.raw, "utf8") > MAX_INBOUND_MESSAGE_BYTES) {
      throw new Error("INBOUND_MESSAGE_TOO_LARGE");
    }

    const records = await this.read();
    if (!records.some((item) => item.id === message.id)) {
      records.push({ ...message, deliveredDestinationIds: [] });
    }
    await this.write(records);
  }

  async pending(): Promise<InboundMessage[]> {
    return (await this.read()).map(({ deliveredDestinationIds: _ignored, ...message }) => message);
  }

  async remove(id: string): Promise<void> {
    await this.write((await this.read()).filter((item) => item.id !== id));
  }

  async markDelivered(id: string, destinationId: string): Promise<void> {
    const records = await this.read();
    const record = records.find((item) => item.id === id);
    if (!record) throw new Error("INBOUND_MESSAGE_NOT_FOUND");
    if (!record.deliveredDestinationIds.includes(destinationId)) {
      record.deliveredDestinationIds.push(destinationId);
    }
    await this.write(records);
  }

  async records(): Promise<ReadonlyArray<Readonly<SpoolRecord>>> {
    return this.read();
  }

  private async write(records: SpoolRecord[]) {
    await mkdir(dirname(this.filePath), { recursive: true });
    const temporary = `${this.filePath}.tmp`;
    await writeFile(temporary, JSON.stringify(records), "utf8");
    await rename(temporary, this.filePath);
  }

  private async read(): Promise<SpoolRecord[]> {
    try {
      const parsed: unknown = JSON.parse(await readFile(this.filePath, "utf8"));
      if (!Array.isArray(parsed)) throw new Error("INVALID_INBOUND_SPOOL");
      return parsed.map((item) => {
        if (!item || typeof item !== "object") throw new Error("INVALID_INBOUND_SPOOL");
        const record = item as Partial<SpoolRecord>;
        if (
          typeof record.id !== "string" ||
          typeof record.tenantId !== "number" ||
          typeof record.recipient !== "string" ||
          typeof record.raw !== "string" ||
          !Array.isArray(record.deliveredDestinationIds) ||
          record.deliveredDestinationIds.some((id) => typeof id !== "string")
        ) {
          throw new Error("INVALID_INBOUND_SPOOL");
        }
        return record as SpoolRecord;
      });
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return [];
      throw error;
    }
  }
}

export class InboundWorker {
  constructor(
    private readonly spool: DurableSpool,
    private readonly table: AliasTable,
    private readonly destinations: Map<string, Destination>,
  ) {}

  async runOnce(): Promise<{ delivered: number; rejected: number }> {
    let delivered = 0;
    let rejected = 0;
    for (const record of await this.spool.records()) {
      const destinationIds = routeRecipient(record.tenantId, record.recipient, this.table);
      if (destinationIds.length === 0 || destinationIds.length > MAX_FORWARDING_DESTINATIONS) {
        rejected += 1;
        await this.spool.remove(record.id);
        continue;
      }

      for (const destinationId of destinationIds) {
        if (record.deliveredDestinationIds.includes(destinationId)) continue;
        const destination = this.destinations.get(destinationId);
        if (!destination || destination.tenantId !== record.tenantId) {
          throw new Error("INBOUND_DESTINATION_TENANT_MISMATCH");
        }
        await destination.deliver({
          id: record.id,
          tenantId: record.tenantId,
          recipient: record.recipient,
          raw: record.raw,
          routeToken: record.routeToken,
          routingHistory: record.routingHistory,
        });
        await this.spool.markDelivered(record.id, destinationId);
      }

      delivered += 1;
      await this.spool.remove(record.id);
    }
    return { delivered, rejected };
  }
}

export function createLocalSpool(root: string): DurableSpool {
  return new DurableSpool(join(root, "inbound-spool.json"));
}
