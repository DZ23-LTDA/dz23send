import { db } from "~/server/db";

export const MAX_INBOUND_ROUTE_DESTINATIONS = 10;

export type InboundRouteSnapshot = {
  tenants: Record<
    string,
    {
      aliases: Record<string, string[]>;
    }
  >;
};

type SnapshotAlias = {
  teamId: number;
  address: string;
  enabled: boolean;
  destinations: Array<{
    destination: {
      id: string;
      verifiedAt: Date | null;
    };
  }>;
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
): InboundRouteSnapshot {
  const tenants: InboundRouteSnapshot["tenants"] = {};

  for (const alias of aliases) {
    if (!alias.enabled) continue;

    const destinationIds = [
      ...new Set(
        alias.destinations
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
  }

  return { tenants };
}

/** Reads only active aliases and verified destinations for one tenant. */
export async function readInboundRouteSnapshot(
  teamId?: number,
): Promise<InboundRouteSnapshot> {
  const aliases = await db.alias.findMany({
    where: {
      ...(teamId === undefined ? {} : { teamId }),
      enabled: true,
    },
    select: {
      teamId: true,
      address: true,
      enabled: true,
      destinations: {
        select: {
          destination: { select: { id: true, verifiedAt: true } },
        },
      },
    },
    orderBy: [{ teamId: "asc" }, { address: "asc" }],
  });

  return buildInboundRouteSnapshot(aliases);
}
