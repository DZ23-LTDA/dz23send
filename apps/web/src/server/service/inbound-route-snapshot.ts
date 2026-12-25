import { createHmac } from "node:crypto";
import { db } from "~/server/db";
import { env } from "~/env";

export const MAX_INBOUND_ROUTE_DESTINATIONS = 10;

export type InboundRouteSnapshot = {
  tenants: Record<
    string,
    {
      aliases: Record<string, string[]>;
      mailboxes?: Record<string, string[]>;
      forwardingDestinations?: Record<
        string,
        {
          forwardingDomain: string;
          srsSecrets: Array<{
            id: string;
            value: string;
            activeFrom?: number;
            expiresAt?: number;
          }>;
        }
      >;
    }
  >;
};

export type InboundRouteSnapshotEnvelope = {
  version: string;
  generatedAt: string;
  snapshot: InboundRouteSnapshot;
  signature: string;
};

export type InboundSrsSnapshotConfig = {
  forwardingDomain: string;
  secret: {
    id: string;
    value: string;
    activeFrom?: number;
    expiresAt?: number;
  };
};

function signedPayload(
  version: string,
  generatedAt: string,
  snapshot: InboundRouteSnapshot,
) {
  return JSON.stringify({ version, generatedAt, snapshot });
}

export function signInboundRouteSnapshot(
  snapshot: InboundRouteSnapshot,
  secret: string,
  generatedAt = new Date().toISOString(),
): InboundRouteSnapshotEnvelope {
  const version = createHmac("sha256", secret)
    .update(JSON.stringify(snapshot))
    .digest("hex");
  const signature = createHmac("sha256", secret)
    .update(signedPayload(version, generatedAt, snapshot))
    .digest("hex");
  return { version, generatedAt, snapshot, signature };
}

type SnapshotAlias = {
  teamId: number;
  address: string;
  enabled: boolean;
  destinations?: Array<{
    destination: {
      id: string;
      verifiedAt: Date | null;
    };
  }>;
  routingRules?: Array<{
    destination: {
      id: string;
      verifiedAt: Date | null;
    };
  }>;
};

type SnapshotMailbox = {
  teamId: number;
  address: string;
  enabled: boolean;
  id: string;
};

function normalizeAddress(address: string) {
  return address.trim().toLowerCase();
}

/**
 * Projects the canonical control-plane records into the inbound daemon's
 * route contract. Unverified destinations never cross this boundary.
 */
export function buildInboundRouteSnapshot(
  aliases: readonly SnapshotAlias[],
  mailboxes: readonly SnapshotMailbox[] = [],
  srsConfig?: InboundSrsSnapshotConfig,
): InboundRouteSnapshot {
  const tenants: InboundRouteSnapshot["tenants"] = {};

  for (const alias of aliases) {
    if (!alias.enabled) continue;

    const configuredDestinations =
      alias.routingRules && alias.routingRules.length > 0
        ? alias.routingRules
        : (alias.destinations ?? []);
    const destinationIds = [
      ...new Set(
        configuredDestinations
          .filter(({ destination }) => destination.verifiedAt !== null)
          .map(({ destination }) => destination.id),
      ),
    ];

    if (destinationIds.length === 0) continue;
    if (destinationIds.length > MAX_INBOUND_ROUTE_DESTINATIONS) {
      throw new Error("INBOUND_ROUTE_DESTINATION_LIMIT");
    }

    const tenant = (tenants[String(alias.teamId)] ??= { aliases: {} });
    tenant.aliases[normalizeAddress(alias.address)] = destinationIds;
    if (srsConfig) {
      const forwardingDestinations = (tenant.forwardingDestinations ??= {});
      for (const destinationId of destinationIds) {
        forwardingDestinations[destinationId] = {
          forwardingDomain: srsConfig.forwardingDomain,
          srsSecrets: [srsConfig.secret],
        };
      }
    }
  }

  for (const mailbox of mailboxes) {
    if (!mailbox.enabled) continue;
    const tenant = (tenants[String(mailbox.teamId)] ??= { aliases: {} });
    const mailboxRoutes = (tenant.mailboxes ??= {});
    const address = normalizeAddress(mailbox.address);
    mailboxRoutes[address] = [
      ...new Set([...(mailboxRoutes[address] ?? []), mailbox.id]),
    ];
  }

  return { tenants };
}

function readRuntimeEnv(name: string): string | undefined {
  // Next.js can inline literal process.env.NAME reads while building the
  // server bundle. Indexed access keeps deployment-only SRS values dynamic.
  return (process.env as Record<string, string | undefined>)[name];
}

export function readSrsSnapshotConfig(): InboundSrsSnapshotConfig | undefined {
  // Read runtime-only secrets directly so the standalone Next.js bundle does
  // not freeze optional deployment values at build time. The env schema still
  // validates these variables when the web process starts.
  const forwardingDomain =
    readRuntimeEnv("DZ23_FORWARDING_DOMAIN") ?? env.DZ23_FORWARDING_DOMAIN;
  const srsSecret = readRuntimeEnv("DZ23_SRS_SECRET") ?? env.DZ23_SRS_SECRET;
  if (!forwardingDomain || !srsSecret) return undefined;
  return {
    forwardingDomain,
    secret: {
      id: readRuntimeEnv("DZ23_SRS_SECRET_ID") ?? env.DZ23_SRS_SECRET_ID,
      value: srsSecret,
    },
  };
}

/** Reads only active aliases and verified destinations for one tenant. */
export async function readInboundRouteSnapshot(
  teamId?: number,
): Promise<InboundRouteSnapshot> {
  const [aliases, mailboxes] = await Promise.all([
    db.alias.findMany({
      where: {
        ...(teamId === undefined ? {} : { teamId }),
        enabled: true,
      },
      select: {
        teamId: true,
        address: true,
        enabled: true,
        destinations: {
          select: { destination: { select: { id: true, verifiedAt: true } } },
        },
        routingRules: {
          where: { enabled: true, version: 1 },
          orderBy: { precedence: "asc" },
          select: { destination: { select: { id: true, verifiedAt: true } } },
        },
      },
      orderBy: [{ teamId: "asc" }, { address: "asc" }],
    }),
    db.mailbox.findMany({
      where: {
        ...(teamId === undefined ? {} : { teamId }),
        enabled: true,
      },
      select: { teamId: true, address: true, enabled: true, id: true },
      orderBy: [{ teamId: "asc" }, { address: "asc" }],
    }),
  ]);

  return buildInboundRouteSnapshot(aliases, mailboxes, readSrsSnapshotConfig());
}
