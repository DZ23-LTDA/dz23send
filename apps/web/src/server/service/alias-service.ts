import { randomBytes } from "node:crypto";
import { db } from "~/server/db";
import { createSecureHash, verifySecureHash } from "~/server/crypto";
import { env } from "~/env";
import { sendOwnedSmtpEmail } from "~/server/mail/owned-smtp";
import { ProductModule } from "@prisma/client";
import { assertModuleKillSwitchEnabled } from "../billing/module-entitlements";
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
export const MAX_DESTINATIONS_PER_ALIAS = 10;

export function isForwardingTokenExpired(
  expiresAt: Date | null | undefined,
  now = Date.now(),
) {
  return !expiresAt || expiresAt.getTime() <= now;
}

async function sendForwardingDestinationVerificationEmail({
  destinationId,
  email,
  token,
  expiresAt,
}: {
  destinationId: string;
  email: string;
  token: string;
  expiresAt: Date;
}) {
  assertModuleKillSwitchEnabled(ProductModule.FORWARD);
  if (!env.FROM_EMAIL) {
    if (env.NODE_ENV === "production") {
      throw new Error("DZ23_FROM_EMAIL_REQUIRED");
    }
    return;
  }

  const expiresInHours = Math.max(
    1,
    Math.ceil((expiresAt.getTime() - Date.now()) / (60 * 60 * 1000)),
  );
  const subject = "Confirme seu destino de encaminhamento DZ23";
  const text = [
    "Olá,",
    "",
    "Confirme este endereço como destino de encaminhamento do DZ23 usando o token abaixo:",
    token,
    "",
    `O token expira em aproximadamente ${expiresInHours} hora(s). Se você não solicitou isso, ignore esta mensagem.`,
  ].join("\n");
  const html = `<p>Olá,</p><p>Confirme este endereço como destino de encaminhamento do DZ23 usando o token abaixo:</p><p><code>${token}</code></p><p>O token expira em aproximadamente ${expiresInHours} hora(s). Se você não solicitou isso, ignore esta mensagem.</p>`;

  await sendOwnedSmtpEmail({
    to: [email],
    from: env.FROM_EMAIL,
    subject,
    text,
    html,
    emailId: `forwarding-verification-${destinationId}`,
  });
}

export async function listAliases(teamId: number) {
  return db.alias.findMany({
    where: { teamId },
    select: {
      id: true,
      address: true,
      enabled: true,
      createdAt: true,
      updatedAt: true,
      destinations: {
        select: {
          destination: {
            select: {
              id: true,
              email: true,
              verifiedAt: true,
              createdAt: true,
            },
          },
        },
      },
    },
    orderBy: { address: "asc" },
  });
}

export async function listForwardingDestinations(teamId: number) {
  return db.forwardingDestination.findMany({
    where: { teamId },
    select: { id: true, email: true, verifiedAt: true, createdAt: true },
    orderBy: { createdAt: "desc" },
  });
}

export async function createForwardingDestination(
  teamId: number,
  email: string,
) {
  assertModuleKillSwitchEnabled(ProductModule.FORWARD);
  const verificationToken = randomBytes(24).toString("hex");
  const verificationTokenExpiresAt = new Date(
    Date.now() + FORWARDING_TOKEN_TTL_MS,
  );
  const verificationTokenHash = await createSecureHash(verificationToken);
  const destination = await db.$transaction(async (tx) => {
    const created = await tx.forwardingDestination.create({
      data: {
        teamId,
        email: normalizeAddress(email),
        verificationTokenHash,
        verificationTokenExpiresAt,
      },
      select: { id: true, email: true, verifiedAt: true, createdAt: true },
    });
    await tx.destinationVerification.create({
      data: {
        teamId,
        destinationId: created.id,
        tokenHash: verificationTokenHash,
        tokenExpiresAt: verificationTokenExpiresAt,
      },
    });
    return created;
  });
  await sendForwardingDestinationVerificationEmail({
    destinationId: destination.id,
    email: destination.email,
    token: verificationToken,
    expiresAt: verificationTokenExpiresAt,
  });

  // The token is returned only for the local development fixture. Production
  // delivers it through the approved verification-mail path and never exposes
  // it through the dashboard API response.
  return env.NODE_ENV === "production"
    ? { destination, verificationToken: undefined }
    : { destination, verificationToken };
}

export async function verifyForwardingDestination(
  teamId: number,
  id: string,
  token: string,
) {
  const destination = await db.forwardingDestination.findFirst({
    where: { id, teamId },
  });
  const now = new Date();
  if (
    !destination?.verificationTokenHash ||
    isForwardingTokenExpired(
      destination.verificationTokenExpiresAt,
      now.getTime(),
    ) ||
    !(await verifySecureHash(token, destination.verificationTokenHash))
  ) {
    throw new Error("INVALID_DESTINATION_VERIFICATION");
  }

  // Make the credential genuinely single-use under concurrent requests. The
  // hash and expiry are part of the write predicate, so only one verifier can
  // consume this token; the loser cannot proceed to the response update.
  const consumed = await db.forwardingDestination.updateMany({
    where: {
      id: destination.id,
      teamId,
      verifiedAt: null,
      verificationTokenHash: destination.verificationTokenHash,
      verificationTokenExpiresAt: { gt: now },
    },
    data: {
      verifiedAt: now,
      verificationTokenHash: null,
      verificationTokenExpiresAt: null,
    },
  });
  if (consumed.count !== 1) throw new Error("INVALID_DESTINATION_VERIFICATION");

  return db.forwardingDestination.update({
    where: { id: destination.id },
    data: {
      verifiedAt: now,
      verificationTokenHash: null,
      verificationTokenExpiresAt: null,
    },
    select: { id: true, email: true, verifiedAt: true },
  });
}

export async function rotateForwardingDestinationVerification(
  teamId: number,
  id: string,
) {
  const destination = await db.forwardingDestination.findFirst({
    where: { id, teamId },
    select: { id: true, email: true, verifiedAt: true },
  });
  if (!destination) throw new Error("DESTINATION_NOT_FOUND");
  if (destination.verifiedAt) throw new Error("DESTINATION_ALREADY_VERIFIED");

  const verificationToken = randomBytes(24).toString("hex");
  const verificationTokenExpiresAt = new Date(
    Date.now() + FORWARDING_TOKEN_TTL_MS,
  );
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
  const result = await db.forwardingDestination.deleteMany({
    where: { id, teamId },
  });
  if (result.count !== 1) throw new Error("DESTINATION_NOT_FOUND");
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
      routingRules: {
        where: { enabled: true, version: 1 },
        orderBy: { precedence: "asc" },
        include: {
          destination: { select: { email: true, verifiedAt: true } },
        },
      },
    },
  });
  if (!alias) throw new Error("FORWARDING_ALIAS_NOT_FOUND");

  // RoutingRule is the canonical control-plane path. The legacy alias
  // relation remains a compatibility fallback for aliases created before the
  // routing-rule migration was introduced.
  const destinations =
    alias.routingRules.length > 0
      ? alias.routingRules.map(({ destination }) => destination)
      : alias.destinations.map(({ destination }) => destination);

  return resolveForwardingRecipients(
    {
      address: alias.address,
      enabled: alias.enabled,
      destinations,
    },
    { ...input, tenantId: teamId },
  );
}

export async function createAlias(
  teamId: number,
  address: string,
  destinationIds: string[],
) {
  const uniqueDestinationIds = new Set(destinationIds);
  if (
    uniqueDestinationIds.size < 1 ||
    uniqueDestinationIds.size > MAX_DESTINATIONS_PER_ALIAS
  ) {
    throw new Error("DESTINATION_LIMIT_EXCEEDED");
  }
  const normalizedAddress = normalizeAddress(address);
  const destinations = await db.forwardingDestination.findMany({
    where: {
      id: { in: [...uniqueDestinationIds] },
      teamId,
      verifiedAt: { not: null },
    },
    select: { id: true },
  });
  if (destinations.length !== uniqueDestinationIds.size)
    throw new Error("DESTINATIONS_NOT_VERIFIED");
  return db.$transaction(async (tx) => {
    const alias = await tx.alias.create({
      data: { teamId, address: normalizedAddress },
    });
    await tx.aliasDestination.createMany({
      data: destinations.map(({ id }) => ({
        aliasId: alias.id,
        destinationId: id,
        teamId,
      })),
    });
    await tx.routingRule.createMany({
      data: destinations.map(({ id }, precedence) => ({
        aliasId: alias.id,
        destinationId: id,
        teamId,
        version: 1,
        precedence,
        action: "FORWARD",
      })),
    });
    return tx.alias.findUniqueOrThrow({
      where: { id: alias.id },
      select: {
        id: true,
        address: true,
        enabled: true,
        createdAt: true,
        updatedAt: true,
        destinations: {
          select: {
            destination: {
              select: {
                id: true,
                email: true,
                verifiedAt: true,
                createdAt: true,
              },
            },
          },
        },
      },
    });
  });
}

export async function importAliasesFromCsv(teamId: number, csv: string) {
  const parsed = parseAliasImportCsv(csv);
  const emails = [
    ...new Set(parsed.rows.map(({ destination }) => destination)),
  ];

  return db.$transaction(async (tx) => {
    const destinations = await tx.forwardingDestination.findMany({
      where: { teamId, email: { in: emails }, verifiedAt: { not: null } },
      select: { id: true, email: true },
    });
    if (destinations.length !== emails.length)
      throw new Error("DESTINATIONS_NOT_VERIFIED");
    const destinationIdsByEmail = new Map(
      destinations.map(({ id, email }) => [email, id]),
    );
    const addresses = [...parsed.aliases.keys()];
    const existingAliases = await tx.alias.findMany({
      where: { teamId, address: { in: addresses } },
      select: { address: true },
    });
    const existingAddresses = new Set(
      existingAliases.map(({ address }) => address),
    );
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
      const existingIds = new Set(
        existingLinks.map(({ destinationId }) => destinationId),
      );
      for (const email of destinationEmails) {
        const destinationId = destinationIdsByEmail.get(email);
        if (!destinationId || existingIds.has(destinationId)) continue;
        await tx.aliasDestination.create({
          data: { aliasId: alias.id, destinationId, teamId },
        });
        linkedDestinations += 1;
      }
    }
    return {
      aliases: parsed.aliases.size,
      createdAliases,
      rows: parsed.rows.length,
      linkedDestinations,
    };
  });
}
