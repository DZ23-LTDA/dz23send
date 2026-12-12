import { randomBytes } from "node:crypto";
import { db } from "~/server/db";
import { createSecureHash, verifySecureHash } from "~/server/crypto";
import { env } from "~/env";

function normalizeAddress(value: string) {
  return value.trim().toLowerCase();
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
  const destination = await db.forwardingDestination.create({
    data: {
      teamId,
      email: normalizeAddress(email),
      verificationTokenHash: await createSecureHash(verificationToken),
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
  if (!destination?.verificationTokenHash || !(await verifySecureHash(token, destination.verificationTokenHash))) {
    throw new Error("INVALID_DESTINATION_VERIFICATION");
  }
  return db.forwardingDestination.update({
    where: { id: destination.id },
    data: { verifiedAt: new Date(), verificationTokenHash: null },
    select: { id: true, email: true, verifiedAt: true },
  });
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
