import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import {
  SMTPServer,
  type SMTPServerDataStream,
  type SMTPServerSession,
} from "smtp-server";
import { mintSrsAddress, type SrsSecret } from "./srs.js";
import {
  correlateForwardingBounce,
  isDeliveryStatusMessage,
  splitForwardingCorrelation,
  type CorrelatedBounce,
} from "./bounce-correlation.js";

export const MAX_INBOUND_MESSAGE_BYTES = 25 * 1024 * 1024;
export const MAX_FORWARDING_DESTINATIONS = 10;
export const DEFAULT_CATCH_ALL_POLICY = {
  windowMs: 60_000,
  maxRecipients: 20,
  tarpitMs: 250,
} as const;

const TERMINAL_FORWARDING_DELIVERY_PREFIX = "INBOUND_FORWARDING_TERMINAL:";

/**
 * Public SMTP transport metadata for forwarding route continuity.
 *
 * The value is an opaque, signed token. This inbound boundary only extracts
 * and transports it; the authenticated web delivery endpoint must revalidate
 * the HMAC, tenant, message, and hop context before treating it as authority.
 */
export const FORWARDING_ROUTE_HEADER = "X-DZ23-Forwarding-Route" as const;

export type InboundMessage = {
  id: string;
  tenantId: number;
  recipient: string;
  raw: string;
  mailFrom?: string;
  routeToken?: string;
  routingHistory?: string[];
};

export type ForwardingRouteHeaderParse = {
  /** Raw message with only the transport header removed. */
  raw: string;
  /** Opaque token for downstream HMAC revalidation, when supplied. */
  routeToken?: string;
};

type HeaderRange = { name: string; value: string; start: number; end: number };

/**
 * Extracts the forwarding route token from the SMTP header block.
 *
 * This deliberately does not verify the token and never parses route history
 * from a second public header. Removing only this transport header keeps the
 * message body and every other header unchanged for DKIM/MIME semantics.
 */
export function extractForwardingRouteHeader(
  raw: string,
): ForwardingRouteHeaderParse {
  const separator = /\r\n\r\n|\n\n|\r\r/.exec(raw);
  const headerEnd = separator?.index ?? raw.length;
  const lines = /[^\r\n]*(?:\r\n|\n|\r|$)/g;
  const headers: HeaderRange[] = [];
  let current: HeaderRange | undefined;
  let cursor = 0;

  while (cursor < headerEnd) {
    lines.lastIndex = cursor;
    const match = lines.exec(raw);
    if (!match || match[0].length === 0) break;
    const line = match[0];
    const lineEnd = Math.min(match.index + line.length, headerEnd);
    const content = line.replace(/(?:\r\n|\r|\n)$/, "");

    if (/^[ \t]/.test(content)) {
      if (current) {
        current.value = `${current.value} ${content.trim()}`.trim();
        current.end = lineEnd;
      }
      cursor = lineEnd;
      continue;
    }

    if (current) headers.push(current);
    current = undefined;
    const parsed = /^([^:\s][^:]*):[ \t]*(.*)$/.exec(content);
    if (parsed) {
      current = {
        name: parsed[1]!.trim().toLowerCase(),
        value: parsed[2]!.trim(),
        start: match.index,
        end: lineEnd,
      };
    }
    cursor = lineEnd;
  }
  if (current) headers.push(current);

  const routeHeaders = headers.filter(
    ({ name }) => name === FORWARDING_ROUTE_HEADER.toLowerCase(),
  );
  if (routeHeaders.length === 0) return { raw };
  if (routeHeaders.length !== 1 || !routeHeaders[0]!.value) {
    throw new Error("INVALID_FORWARDING_ROUTE_HEADER");
  }

  const routeHeader = routeHeaders[0]!;
  const sanitizedRaw = `${raw.slice(0, routeHeader.start)}${raw.slice(
    routeHeader.end,
  )}`;
  return { raw: sanitizedRaw, routeToken: routeHeader.value };
}

export type Destination = {
  id: string;
  tenantId: number;
  deliver: (message: InboundMessage) => Promise<void>;
  forwardingDomain?: string;
  srsSecrets?: SrsSecret[];
};

export type TenantAliasRoutes = {
  aliases: Record<string, string[]>;
  /** Active mailbox store accounts keyed by envelope address. */
  mailboxes?: Record<string, string[]>;
  /** Private control-plane configuration for tenant-bound forwarding envelopes. */
  forwardingDestinations?: Record<
    string,
    {
      forwardingDomain: string;
      srsSecrets: SrsSecret[];
    }
  >;
  catchAll?: string[];
  catchAllEnabled?: boolean;
};

export type AliasTable = {
  tenants: Record<string, TenantAliasRoutes>;
};

export type CatchAllPolicy = {
  windowMs: number;
  maxRecipients: number;
  tarpitMs: number;
};

export type InboundPolicyDecision = {
  action: "accept" | "reject" | "quarantine";
  code?: number;
  reason?: string;
};

export type InboundPolicyContext = {
  tenantId?: number;
  recipient?: string;
  remoteAddress: string;
  mailFrom?: string;
  raw?: string;
};

/** Normalizes smtp-server's envelope sender across its runtime representations. */
export function normalizeEnvelopeMailFrom(value: unknown): string | undefined {
  if (typeof value === "string") return value || undefined;
  if (!value || typeof value !== "object") return undefined;
  const address = (value as { address?: unknown }).address;
  return typeof address === "string" && address.length > 0
    ? address
    : undefined;
}

export type InboundPolicyCheck = (
  context: InboundPolicyContext,
) => Promise<InboundPolicyDecision | void> | InboundPolicyDecision | void;

export type InboundPolicy = {
  onConnection?: InboundPolicyCheck;
  onRecipient?: InboundPolicyCheck;
  spf?: InboundPolicyCheck;
  dkim?: InboundPolicyCheck;
  dmarc?: InboundPolicyCheck;
  rspamd?: InboundPolicyCheck;
  av?: InboundPolicyCheck;
  quarantine?: (
    context: InboundPolicyContext,
    decision: InboundPolicyDecision,
  ) => Promise<void>;
};

export type InboundSmtpOptions = {
  table: AliasTable;
  getTable?: () => AliasTable;
  spool: DurableSpool;
  resolveTenant: (recipient: string) => number | undefined;
  maxMessageBytes?: number;
  catchAllPolicy?: CatchAllPolicy;
  now?: () => number;
  policy?: InboundPolicy;
  mailboxDeliveryConfigured?: boolean;
  moduleForwardEnabled?: boolean;
  moduleMailboxEnabled?: boolean;
};

export type InboundModuleSwitches = {
  moduleForwardEnabled?: boolean;
  moduleMailboxEnabled?: boolean;
};

export type InboundDestinationDelivery = (
  destinationId: string,
  message: InboundMessage,
) => Promise<void>;

export type InboundMailboxDelivery = (
  mailboxId: string,
  message: InboundMessage,
) => Promise<void>;

export type InboundBounceDelivery = (input: {
  message: InboundMessage;
  correlation: CorrelatedBounce;
  messageId: string;
  destinationId: string;
}) => Promise<void>;

type SpoolRecord = InboundMessage & {
  deliveredDestinationIds: string[];
};

function normalizeAddress(value: string) {
  return value.trim().toLowerCase();
}

function tenantRoutes(tenantId: number, table: AliasTable) {
  return table.tenants[String(tenantId)];
}

export function recipientUsesCatchAll(
  tenantId: number,
  recipient: string,
  table: AliasTable,
): boolean {
  const routes = tenantRoutes(tenantId, table);
  if (!routes) return false;
  const normalized = normalizeAddress(recipient);
  return (
    !routes.aliases[normalized]?.length &&
    Boolean(routes.catchAllEnabled && routes.catchAll?.length)
  );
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

export type InboundRouteTarget =
  { kind: "forward"; id: string } | { kind: "mailbox"; id: string };

/** Resolves exact mailbox and forwarding routes together for one envelope address. */
export function routeTargets(
  tenantId: number,
  recipient: string,
  table: AliasTable,
): InboundRouteTarget[] {
  const routes = tenantRoutes(tenantId, table);
  if (!routes) return [];
  const normalized = normalizeAddress(recipient);
  const exactForwarding = routes.aliases[normalized] ?? [];
  const exactMailboxes = routes.mailboxes?.[normalized] ?? [];
  if (exactForwarding.length || exactMailboxes.length) {
    const targets: InboundRouteTarget[] = [
      ...new Set(exactForwarding).values(),
    ].map((id) => ({ kind: "forward" as const, id }));
    targets.push(
      ...[...new Set(exactMailboxes)].map((id) => ({
        kind: "mailbox" as const,
        id,
      })),
    );
    return targets;
  }
  return (routes.catchAllEnabled ? (routes.catchAll ?? []) : []).map((id) => ({
    kind: "forward" as const,
    id,
  }));
}

/** Automatic and list traffic must not enter the forwarding loop. */
export function hasForwardingLoopHeaders(raw: string): boolean {
  const headerBlock = raw.split(/\r?\n\r?\n/, 1)[0] ?? "";
  const headers = new Map<string, string[]>();
  for (const line of headerBlock.replace(/\r?\n[ \t]+/g, " ").split(/\r?\n/)) {
    const separator = line.indexOf(":");
    if (separator <= 0) continue;
    const name = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    headers.set(name, [...(headers.get(name) ?? []), value]);
  }
  const autoSubmitted = headers.get("auto-submitted") ?? [];
  if (autoSubmitted.some((value) => value.toLowerCase() !== "no")) return true;
  const precedence = (headers.get("precedence") ?? []).some((value) =>
    /(^|[\s,])(list|bulk|junk)(?:$|[\s,])/i.test(value),
  );
  return precedence || (headers.get("list-id") ?? []).some(Boolean);
}

export function enabledRouteTargets(
  targets: InboundRouteTarget[],
  switches: InboundModuleSwitches = {},
): InboundRouteTarget[] {
  const forwardEnabled = switches.moduleForwardEnabled ?? true;
  const mailboxEnabled = switches.moduleMailboxEnabled ?? true;
  return targets.filter(
    (target) =>
      (target.kind === "forward" && forwardEnabled) ||
      (target.kind === "mailbox" && mailboxEnabled),
  );
}

function isTerminalForwardingDeliveryError(error: unknown): boolean {
  return (
    error instanceof Error &&
    error.message.startsWith(TERMINAL_FORWARDING_DELIVERY_PREFIX)
  );
}

export class DurableSpool {
  private writeLock: Promise<void> = Promise.resolve();

  constructor(private readonly filePath: string) {}

  async enqueue(message: InboundMessage): Promise<void> {
    await this.withWriteLock(async () => {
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
    });
  }

  async pending(): Promise<InboundMessage[]> {
    return (await this.read()).map(
      ({ deliveredDestinationIds: _ignored, ...message }) => message,
    );
  }

  async remove(id: string): Promise<void> {
    await this.withWriteLock(async () => {
      await this.write((await this.read()).filter((item) => item.id !== id));
    });
  }

  async markDelivered(id: string, destinationId: string): Promise<void> {
    await this.withWriteLock(async () => {
      const records = await this.read();
      const record = records.find((item) => item.id === id);
      if (!record) throw new Error("INBOUND_MESSAGE_NOT_FOUND");
      if (!record.deliveredDestinationIds.includes(destinationId)) {
        record.deliveredDestinationIds.push(destinationId);
      }
      await this.write(records);
    });
  }

  async records(): Promise<ReadonlyArray<Readonly<SpoolRecord>>> {
    return this.read();
  }

  private async withWriteLock<T>(operation: () => Promise<T>): Promise<T> {
    const previous = this.writeLock;
    let release!: () => void;
    this.writeLock = new Promise<void>((resolve) => {
      release = resolve;
    });
    await previous;
    try {
      return await operation();
    } finally {
      release();
    }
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
        if (!item || typeof item !== "object")
          throw new Error("INVALID_INBOUND_SPOOL");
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
      if (error instanceof Error && "code" in error && error.code === "ENOENT")
        return [];
      throw error;
    }
  }
}

export class InboundWorker {
  constructor(
    private readonly spool: DurableSpool,
    private readonly table: AliasTable,
    private readonly destinations: Map<string, Destination>,
    private readonly options: {
      getTable?: () => AliasTable;
      deliverDestination?: InboundDestinationDelivery;
      deliverMailbox?: InboundMailboxDelivery;
      deliverBounce?: InboundBounceDelivery;
      moduleForwardEnabled?: boolean;
      moduleMailboxEnabled?: boolean;
    } = {},
  ) {}

  async runOnce(): Promise<{ delivered: number; rejected: number }> {
    let delivered = 0;
    let rejected = 0;
    for (const record of await this.spool.records()) {
      const table = this.options.getTable?.() ?? this.table;

      if (isDeliveryStatusMessage(record.raw) && this.options.deliverBounce) {
        const routeConfig =
          table.tenants[String(record.tenantId)]?.forwardingDestinations ?? {};
        let correlated:
          | {
              correlation: CorrelatedBounce;
              messageId: string;
              destinationId: string;
            }
          | undefined;
        for (const [destinationId, config] of Object.entries(routeConfig)) {
          try {
            const correlation = correlateForwardingBounce({
              raw: record.raw,
              mailFrom: record.mailFrom,
              tenantId: record.tenantId,
              forwardingDomain: config.forwardingDomain,
              secrets: config.srsSecrets,
            });
            const ids = splitForwardingCorrelation(correlation.correlationId!);
            if (ids.destinationId !== destinationId) continue;
            correlated = { correlation, ...ids };
            break;
          } catch {
            // A DSN may be a role/report message or belong to another route;
            // only consume it when one configured destination verifies it.
          }
        }
        if (correlated) {
          await this.options.deliverBounce({
            message: record,
            correlation: correlated.correlation,
            messageId: correlated.messageId,
            destinationId: correlated.destinationId,
          });
          await this.spool.markDelivered(record.id, "bounce");
          await this.spool.remove(record.id);
          delivered += 1;
          continue;
        }
      }

      const allTargets = routeTargets(record.tenantId, record.recipient, table);
      const blockedForwarding = hasForwardingLoopHeaders(record.raw);
      const routableTargets = blockedForwarding
        ? allTargets.filter((target) => target.kind === "mailbox")
        : allTargets;
      const targets = enabledRouteTargets(routableTargets, this.options);
      const modulePaused =
        !blockedForwarding && targets.length < allTargets.length;
      if (
        routableTargets.length === 0 ||
        (routableTargets.length > MAX_FORWARDING_DESTINATIONS && !modulePaused)
      ) {
        rejected += 1;
        await this.spool.remove(record.id);
        continue;
      }

      // A module kill switch pauses only that module. Keep its spool records
      // so re-enabling the module can resume delivery without data loss.
      const deliveredTargetKeys = new Set(record.deliveredDestinationIds);
      const pendingTargets = targets.filter(
        (target) =>
          !deliveredTargetKeys.has(
            target.kind === "mailbox" ? `mailbox:${target.id}` : target.id,
          ),
      );
      if (
        targets.length === 0 ||
        (targets.length < routableTargets.length && pendingTargets.length === 0)
      ) {
        continue;
      }

      for (const target of pendingTargets) {
        const targetKey =
          target.kind === "mailbox" ? `mailbox:${target.id}` : target.id;
        if (record.deliveredDestinationIds.includes(targetKey)) continue;
        if (target.kind === "mailbox") {
          if (!this.options.deliverMailbox)
            throw new Error("INBOUND_MAILBOX_DELIVERY_NOT_CONFIGURED");
          await this.options.deliverMailbox(target.id, record);
          await this.spool.markDelivered(record.id, targetKey);
          deliveredTargetKeys.add(targetKey);
          continue;
        }
        const destinationId = target.id;
        const routeConfig =
          table.tenants[String(record.tenantId)]?.forwardingDestinations?.[
            destinationId
          ];
        const destination =
          this.destinations.get(destinationId) ??
          (this.options.deliverDestination
            ? {
                id: destinationId,
                tenantId: record.tenantId,
                forwardingDomain: routeConfig?.forwardingDomain,
                srsSecrets: routeConfig?.srsSecrets,
                deliver: (message: InboundMessage) =>
                  this.options.deliverDestination!(destinationId, message),
              }
            : undefined);
        if (!destination || destination.tenantId !== record.tenantId) {
          throw new Error("INBOUND_DESTINATION_TENANT_MISMATCH");
        }
        try {
          await destination.deliver({
            id: record.id,
            tenantId: record.tenantId,
            recipient: record.recipient,
            raw: record.raw,
            mailFrom:
              record.mailFrom &&
              destination.forwardingDomain &&
              destination.srsSecrets?.length
                ? mintSrsAddress({
                    originalSender: record.mailFrom,
                    tenantId: record.tenantId,
                    forwardingDomain: destination.forwardingDomain,
                    secrets: destination.srsSecrets,
                    correlationId: `${record.id}:${destination.id}`,
                  })
                : record.mailFrom,
            routeToken: record.routeToken,
            routingHistory: record.routingHistory,
          });
        } catch (error) {
          if (!isTerminalForwardingDeliveryError(error)) throw error;
          await this.spool.markDelivered(record.id, destinationId);
          deliveredTargetKeys.add(destinationId);
          continue;
        }
        await this.spool.markDelivered(record.id, destinationId);
        deliveredTargetKeys.add(destinationId);
      }

      const remainingEnabled = targets.some(
        (target) =>
          !deliveredTargetKeys.has(
            target.kind === "mailbox" ? `mailbox:${target.id}` : target.id,
          ),
      );
      if (!remainingEnabled && !modulePaused) {
        delivered += 1;
        await this.spool.remove(record.id);
      }
    }
    return { delivered, rejected };
  }
}

export function createLocalSpool(root: string): DurableSpool {
  return new DurableSpool(join(root, "inbound-spool.json"));
}

function smtpError(code: number, message: string): Error {
  const error = new Error(message) as Error & { responseCode?: number };
  error.responseCode = code;
  return error;
}

export class CatchAllRateLimiter {
  private readonly attempts = new Map<string, number[]>();

  constructor(
    private readonly policy: CatchAllPolicy,
    private readonly now: () => number,
  ) {
    if (
      !Number.isInteger(policy.windowMs) ||
      policy.windowMs < 1 ||
      !Number.isInteger(policy.maxRecipients) ||
      policy.maxRecipients < 1 ||
      !Number.isInteger(policy.tarpitMs) ||
      policy.tarpitMs < 0
    ) {
      throw new Error("INVALID_CATCH_ALL_POLICY");
    }
  }

  consume(key: string): { allowed: boolean; delayMs: number } {
    const now = this.now();
    const cutoff = now - this.policy.windowMs;
    const recent = (this.attempts.get(key) ?? []).filter(
      (timestamp) => timestamp > cutoff,
    );
    recent.push(now);
    this.attempts.set(key, recent);
    return {
      allowed: recent.length <= this.policy.maxRecipients,
      delayMs: this.policy.tarpitMs,
    };
  }
}

function delay(milliseconds: number): Promise<void> {
  return milliseconds === 0
    ? Promise.resolve()
    : new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function policyError(decision: InboundPolicyDecision): Error {
  return smtpError(
    decision.code ?? 550,
    decision.reason ?? `inbound policy ${decision.action}`,
  );
}

export function hasInboundPolicyChecks(policy: InboundPolicy | undefined) {
  return Boolean(
    policy?.spf || policy?.dkim || policy?.dmarc || policy?.rspamd || policy?.av,
  );
}

export async function runInboundPolicyChecks(
  policy: InboundPolicy | undefined,
  context: InboundPolicyContext,
): Promise<InboundPolicyDecision> {
  let quarantineDecision: InboundPolicyDecision | undefined;
  for (const check of [
    policy?.spf,
    policy?.dkim,
    policy?.dmarc,
    policy?.rspamd,
    policy?.av,
  ]) {
    if (!check) continue;
    const decision = await check(context);
    if (!decision || decision.action === "accept") continue;
    if (decision.action === "reject") return decision;
    quarantineDecision ??= decision;
  }
  return quarantineDecision ?? { action: "accept" };
}

async function readData(
  stream: SMTPServerDataStream,
  maxBytes: number,
): Promise<string> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of stream) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buffer.byteLength;
    if (total > maxBytes)
      throw smtpError(552, "message exceeds fixed maximum message size");
    chunks.push(buffer);
  }
  if (stream.sizeExceeded)
    throw smtpError(552, "message exceeds fixed maximum message size");
  return Buffer.concat(chunks).toString("utf8");
}

function stableHeaderMessageId(raw: string) {
  const match = raw.match(/^message-id\s*:\s*(<[^>\r\n]+>|[^\r\n]+)/im);
  return match?.[1]?.trim().toLowerCase();
}

function headerValue(raw: string, name: string): string | undefined {
  return raw
    .match(new RegExp(`^${name}\\s*:\\s*([^\\r\\n]+)`, "im"))?.[1]
    ?.trim();
}

/**
 * DSNs must arrive with the null reverse-path. This is a structural guard at
 * the inbound boundary; it is not a cryptographic sender-authentication claim
 * and does not replace authenticated internal DSN generation.
 */
export function isStructurallyValidDsn(
  mailFrom: string | undefined,
  raw: string,
): boolean {
  const contentType = headerValue(raw, "Content-Type")?.toLowerCase() ?? "";
  const isDsn =
    contentType.includes("message/delivery-status") ||
    (contentType.includes("multipart/report") &&
      contentType.includes("report-type=delivery-status"));
  if (!isDsn) return true;
  if ((mailFrom ?? "") !== "") return false;
  if (headerValue(raw, "Auto-Submitted")?.toLowerCase() !== "auto-generated")
    return false;
  return /^(?:Reporting-MTA|Final-Recipient)\s*:/im.test(raw);
}

export function inboundMessageId(
  raw: string,
  tenantId: number,
  recipient: string,
): string {
  const stableId = stableHeaderMessageId(raw);
  return createHash("sha256")
    .update(String(tenantId))
    .update("\0")
    .update(normalizeAddress(recipient))
    .update("\0")
    .update(stableId ?? raw)
    .digest("hex");
}

/**
 * Creates the local SMTP boundary for inbound mail. RCPT validation happens
 * before DATA, and DATA is persisted once per accepted envelope recipient.
 * Postfix/MX wiring is kept outside this library adapter.
 */
export function createInboundSmtpServer(
  options: InboundSmtpOptions,
): SMTPServer {
  const tenantBySession = new WeakMap<SMTPServerSession, Map<string, number>>();
  const maxMessageBytes = options.maxMessageBytes ?? MAX_INBOUND_MESSAGE_BYTES;
  const catchAllLimiter = new CatchAllRateLimiter(
    options.catchAllPolicy ?? DEFAULT_CATCH_ALL_POLICY,
    options.now ?? (() => Date.now()),
  );

  return new SMTPServer({
    name: "dz23-inbound",
    size: maxMessageBytes,
    rejectOversized: true,
    disabledCommands: ["AUTH", "STARTTLS"],
    async onConnect(session, callback) {
      try {
        const decision = await options.policy?.onConnection?.({
          remoteAddress: session.remoteAddress ?? "unknown",
        });
        if (decision?.action === "reject") {
          callback(policyError(decision));
          return;
        }
        callback();
      } catch (error) {
        callback(
          error instanceof Error
            ? error
            : new Error("inbound connection policy failed"),
        );
      }
    },
    async onRcptTo(address, session, callback) {
      const table = options.getTable?.() ?? options.table;
      const recipient = normalizeAddress(address.address);
      const tenantId = options.resolveTenant(recipient);
      if (tenantId === undefined) {
        callback(smtpError(550, "recipient rejected"));
        return;
      }
      const routes = enabledRouteTargets(
        routeTargets(tenantId, recipient, table),
        options,
      ).filter(
        (target) =>
          target.kind === "forward" ||
          options.mailboxDeliveryConfigured === true,
      );
      if (routes.length === 0 || routes.length > MAX_FORWARDING_DESTINATIONS) {
        callback(smtpError(550, "recipient rejected"));
        return;
      }
      if (recipientUsesCatchAll(tenantId, recipient, table)) {
        const key = `${tenantId}:${session.remoteAddress ?? "unknown"}`;
        const decision = catchAllLimiter.consume(key);
        await delay(decision.delayMs);
        if (!decision.allowed) {
          callback(smtpError(451, "catch-all rate limit exceeded"));
          return;
        }
      }
      try {
        const decision = await options.policy?.onRecipient?.({
          tenantId,
          recipient,
          remoteAddress: session.remoteAddress ?? "unknown",
        });
        if (decision?.action === "reject") {
          callback(policyError(decision));
          return;
        }
      } catch (error) {
        callback(
          error instanceof Error
            ? error
            : new Error("inbound recipient policy failed"),
        );
        return;
      }
      const recipients =
        tenantBySession.get(session) ?? new Map<string, number>();
      recipients.set(recipient, tenantId);
      tenantBySession.set(session, recipients);
      callback();
    },
    async onData(stream, session, callback) {
      try {
        const table = options.getTable?.() ?? options.table;
        const parsedForwardingRoute = extractForwardingRouteHeader(
          await readData(stream, maxMessageBytes),
        );
        const raw = parsedForwardingRoute.raw;
        const mailFrom = normalizeEnvelopeMailFrom(session.envelope.mailFrom);
        if (!isStructurallyValidDsn(mailFrom, raw)) {
          throw smtpError(550, "invalid DSN envelope");
        }
        const tenants =
          tenantBySession.get(session) ?? new Map<string, number>();
        const recipients = session.envelope.rcptTo.map((address) => {
          const recipient = normalizeAddress(address.address);
          const tenantId = tenants.get(recipient);
          if (tenantId === undefined)
            throw smtpError(451, "recipient state unavailable");
          return { recipient, tenantId };
        });
        const accepted: Array<{ recipient: string; tenantId: number }> = [];
        const quarantined: Array<{
          context: InboundPolicyContext;
          decision: InboundPolicyDecision;
        }> = [];
        for (const { recipient, tenantId } of recipients) {
          const context: InboundPolicyContext = {
            tenantId,
            recipient,
            remoteAddress: session.remoteAddress ?? "unknown",
            mailFrom,
            raw,
          };
        const decision = await runInboundPolicyChecks(options.policy, context);
          if (decision.action === "reject") throw policyError(decision);
          if (decision.action === "quarantine") {
            quarantined.push({ context, decision });
          } else {
            accepted.push({ recipient, tenantId });
          }
        }
        if (quarantined.length && !options.policy?.quarantine) {
          throw smtpError(451, "inbound quarantine is unavailable");
        }
        for (const { context, decision } of quarantined) {
          await options.policy!.quarantine!(context, decision);
        }
        for (const { recipient, tenantId } of accepted) {
          await options.spool.enqueue({
            id: inboundMessageId(raw, tenantId, recipient),
            tenantId,
            recipient,
            raw,
            mailFrom,
            routeToken: parsedForwardingRoute.routeToken,
          });
        }
        callback();
      } catch (error) {
        callback(
          error instanceof Error
            ? error
            : new Error("inbound persistence failed"),
        );
      } finally {
        tenantBySession.delete(session);
      }
    },
  });
}
