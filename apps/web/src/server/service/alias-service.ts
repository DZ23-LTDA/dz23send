import { randomBytes } from "node:crypto";
import { db } from "~/server/db";
import { createSecureHash, verifySecureHash } from "~/server/crypto";
import { env } from "~/env";
import {
  resolveForwardingRecipients,
  type ForwardingRouteInput,
  type ForwardingRouteResult,
} from "./forwarding-router";
import { parseAliasImportCsv } from "./alias-csv";

function normalizeAddress(value: string) {
  return value.trim().toLowerCase();
}

export const FORWARDING_TOKEN_TTL_MS = 24 * 60 * 60 * 1000;

export function isForwardingTokenExpired(
  expiresAt: Date | null | undefined,
  now = Date.now(),
) {
  return !expiresAt || expiresAt.getTime() <= now;
}

export async function listAliases(teamId: number) {
  return db.alias.findMany({
    where: { teamId },
    include: { destinations: { include: { destination: true } } },
    orderBy: { address: "asc" },
  });
}

export async function createForwardingDestination(teamId: number, email: string) {
  const verificationToken = randomBytes(24).toString("hex");
  const verificationTokenExpiresAt = new Date(Date.now() + FORWARDING_TOKEN_TTL_MS);
  const destination = await db.forwardingDestination.create({
    data: {
      teamId,
      email: normalizeAddress(email),
      verificationTokenHash: await createSecureHash(verificationToken),
      verificationTokenExpiresAt,
    },
    select: { id: true, email: true, verifiedAt: true, createdAt: true },
  });
  // The token is returned only for the local development fixture. Production
  // must deliver it through the approved verification-mail path and never
  // expose it through the dashboard API response.
  return env.NODE_ENV === "production"
    ? { destination, verificationToken: undefined }
    : { destination, verificationToken };
}

export async function verifyForwardingDestination(teamId: number, id: string, token: string) {
  const destination = await db.forwardingDestination.findFirst({ where: { id, teamId } });
  if (
    !destination?.verificationTokenHash ||
    isForwardingTokenExpired(destination.verificationTokenExpiresAt) ||
    !(await verifySecureHash(token, destination.verificationTokenHash))
  ) {
    throw new Error("INVALID_DESTINATION_VERIFICATION");
  }
  return db.forwardingDestination.update({
    where: { id: destination.id },
    data: {
      verifiedAt: new Date(),
      verificationTokenHash: null,
      verificationTokenExpiresAt: null,
    },
    select: { id: true, email: true, verifiedAt: true },
  });
}

export async function rotateForwardingDestinationVerification(teamId: number, id: string) {
  const destination = await db.forwardingDestination.findFirst({
    where: { id, teamId },
    select: { id: true, email: true, verifiedAt: true },
  });
  if (!destination) throw new Error("DESTINATION_NOT_FOUND");
  if (destination.verifiedAt) throw new Error("DESTINATION_ALREADY_VERIFIED");

  const verificationToken = randomBytes(24).toString("hex");
  const verificationTokenExpiresAt = new Date(Date.now() + FORWARDING_TOKEN_TTL_MS);
  const updated = await db.forwardingDestination.update({
    where: { id: destination.id },
    data: {
      verificationTokenHash: await createSecureHash(verificationToken),
      verificationTokenExpiresAt,
    },
    select: { id: true, email: true, verifiedAt: true, createdAt: true },
  });

  return env.NODE_ENV === "production"
    ? { destination: updated, verificationToken: undefined }
    : { destination: updated, verificationToken };
}

export async function revokeForwardingDestination(teamId: number, id: string) {
  await db.forwardingDestination.deleteMany({ where: { id, teamId } });
}

export async function resolveAliasForwarding(
  teamId: number,
  address: string,
  input: Omit<ForwardingRouteInput, "tenantId">,
): Promise<ForwardingRouteResult> {
  const alias = await db.alias.findFirst({
    where: { teamId, address: normalizeAddress(address) },
    include: {
      destinations: {
        include: { destination: { select: { email: true, verifiedAt: true } } },
      },
    },
  });
  if (!alias) throw new Error("FORWARDING_ALIAS_NOT_FOUND");

  return resolveForwardingRecipients(
    {
      address: alias.address,
      enabled: alias.enabled,
      destinations: alias.destinations.map(({ destination }) => destination),
    },
    { ...input, tenantId: teamId },
  );
}

export async function createAlias(teamId: number, address: string, destinationIds: string[]) {
  const normalizedAddress = normalizeAddress(address);
  const destinations = await db.forwardingDestination.findMany({
    where: { id: { in: destinationIds }, teamId, verifiedAt: { not: null } },
    select: { id: true },
  });
  if (destinations.length !== new Set(destinationIds).size) throw new Error("DESTINATIONS_NOT_VERIFIED");
  return db.alias.create({
    data: {
      teamId,
      address: normalizedAddress,
      destinations: { create: destinations.map(({ id }) => ({ destinationId: id })) },
    },
    include: { destinations: { include: { destination: true } } },
  });
}

export async function importAliasesFromCsv(teamId: number, csv: string) {
  const parsed = parseAliasImportCsv(csv);
  const emails = [...new Set(parsed.rows.map(({ destination }) => destination))];

  return db.$transaction(async (tx) => {
    const destinations = await tx.forwardingDestination.findMany({
      where: { teamId, email: { in: emails }, verifiedAt: { not: null } },
      select: { id: true, email: true },
    });
    if (destinations.length !== emails.length) throw new Error("DESTINATIONS_NOT_VERIFIED");
    const destinationIdsByEmail = new Map(destinations.map(({ id, email }) => [email, id]));
    const addresses = [...parsed.aliases.keys()];
    const existingAliases = await tx.alias.findMany({
      where: { teamId, address: { in: addresses } },
      select: { address: true },
    });
    const existingAddresses = new Set(existingAliases.map(({ address }) => address));
    let createdAliases = 0;
    let linkedDestinations = 0;

    for (const [address, destinationEmails] of parsed.aliases) {
      const alias = await tx.alias.upsert({
        where: { teamId_address: { teamId, address } },
        create: { teamId, address },
        update: {},
        select: { id: true },
      });
      if (!existingAddresses.has(address)) createdAliases += 1;
      const existingLinks = await tx.aliasDestination.findMany({
        where: { aliasId: alias.id },
        select: { destinationId: true },
      });
      const existingIds = new Set(existingLinks.map(({ destinationId }) => destinationId));
      for (const email of destinationEmails) {
        const destinationId = destinationIdsByEmail.get(email);
        if (!destinationId || existingIds.has(destinationId)) continue;
        await tx.aliasDestination.create({ data: { aliasId: alias.id, destinationId } });
        linkedDestinations += 1;
      }
    }
    return { aliases: parsed.aliases.size, createdAliases, rows: parsed.rows.length, linkedDestinations };
  });
}
