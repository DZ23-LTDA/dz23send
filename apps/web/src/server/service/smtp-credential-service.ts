import { randomBytes } from "node:crypto";

import { db } from "~/server/db";
import { createSecureHash, verifySecureHash } from "~/server/crypto";

export type SmtpCredentialStore = {
  smtpCredential: {
    create(args: {
      data: {
        teamId: number;
        name: string;
        username: string;
        secretHash: string;
        partialSecret: string;
      };
    }): Promise<SmtpCredentialRecord>;
    findUnique(args: { where: { username: string } }): Promise<SmtpCredentialRecord | null>;
    updateMany(args: {
      where: { id: string; teamId: number; revokedAt: null };
      data: { revokedAt: Date };
    }): Promise<{ count: number }>;
    update(args: {
      where: { id: string };
      data: { lastUsedAt: Date };
    }): Promise<unknown>;
    findMany(args: {
      where: { teamId: number };
      select: Record<string, boolean>;
      orderBy: { createdAt: "desc" };
    }): Promise<ReadonlyArray<unknown>>;
  };
};

export type SmtpCredentialRecord = {
  id: string;
  teamId: number;
  name: string;
  username: string;
  secretHash: string;
  partialSecret: string;
  lastUsedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

const SMTP_TOKEN_PREFIX = "dz23smtp.";

function encodePart(value: string) {
  return Buffer.from(value, "utf8").toString("base64url");
}

function decodePart(value: string) {
  return Buffer.from(value, "base64url").toString("utf8");
}

/** Short-lived-in-memory bearer format used between SMTP and the web API. */
export function encodeSmtpCredentialToken(username: string, secret: string) {
  return `${SMTP_TOKEN_PREFIX}${encodePart(username)}.${encodePart(secret)}`;
}

export function decodeSmtpCredentialToken(token: string) {
  if (!token.startsWith(SMTP_TOKEN_PREFIX)) return null;
  const parts = token.slice(SMTP_TOKEN_PREFIX.length).split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  try {
    const username = decodePart(parts[0]);
    const secret = decodePart(parts[1]);
    return username && secret ? { username, secret } : null;
  } catch {
    return null;
  }
}

function store(): SmtpCredentialStore {
  // Prisma generates this delegate from schema.prisma in CI/deploy. The
  // narrow cast keeps the service testable while a locked local engine is old.
  return db as typeof db as unknown as SmtpCredentialStore;
}

export function createSmtpCredentialSecret() {
  return `dz23_smtp_${randomBytes(24).toString("base64url")}`;
}

export function createSmtpCredentialUsername(teamId: number) {
  return `dz23_${teamId}_${randomBytes(10).toString("hex")}`;
}

export async function createSmtpCredential(input: {
  teamId: number;
  name: string;
  store?: SmtpCredentialStore;
}) {
  const name = input.name.trim();
  if (!name) throw new Error("SMTP_CREDENTIAL_NAME_REQUIRED");
  const secret = createSmtpCredentialSecret();
  const username = createSmtpCredentialUsername(input.teamId);
  const created = await (input.store ?? store()).smtpCredential.create({
    data: {
      teamId: input.teamId,
      name,
      username,
      secretHash: await createSecureHash(secret),
      partialSecret: `${secret.slice(0, 14)}...`,
    },
  });
  return { credential: created, secret };
}

export async function authenticateSmtpCredential(
  username: string,
  secret: string,
  credentialStore: SmtpCredentialStore = store(),
) {
  const credential = await credentialStore.smtpCredential.findUnique({
    where: { username: username.trim() },
  });
  if (!credential || credential.revokedAt || !(await verifySecureHash(secret, credential.secretHash))) {
    return null;
  }
  void credentialStore.smtpCredential
    .update({
      where: { id: credential.id },
      data: { lastUsedAt: new Date() },
    })
    .catch(() => undefined);
  // Authentication updates usage only after the hash has matched. The caller
  // can use the returned tenant identity to apply the normal send policy.
  return { id: credential.id, teamId: credential.teamId, username: credential.username };
}

export async function revokeSmtpCredential(input: {
  id: string;
  teamId: number;
  store?: SmtpCredentialStore;
}) {
  return (input.store ?? store()).smtpCredential.updateMany({
    where: { id: input.id, teamId: input.teamId, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export async function listSmtpCredentials(
  teamId: number,
  credentialStore: SmtpCredentialStore = store(),
) {
  return credentialStore.smtpCredential.findMany({
    where: { teamId },
    select: {
      id: true,
      name: true,
      username: true,
      partialSecret: true,
      lastUsedAt: true,
      revokedAt: true,
      createdAt: true,
    },
    orderBy: { createdAt: "desc" },
  });
}
