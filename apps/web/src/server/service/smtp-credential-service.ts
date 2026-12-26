import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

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
    findUnique(args: {
      where: { username: string };
    }): Promise<SmtpCredentialRecord | null>;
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

const SMTP_TOKEN_PREFIX = "dz23smtp.v2.";
const SMTP_TOKEN_TTL_SECONDS = 300;

function smtpTokenSigningSecret() {
  return process.env.DZ23_SMTP_AUTH_TOKEN?.trim() || null;
}

function encodePart(value: string) {
  return Buffer.from(value, "utf8").toString("base64url");
}

function decodePart(value: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const decoded = Buffer.from(value, "base64url");
  // Node tolerates non-canonical trailing base64url bits. Reject alternate
  // encodings so changing an ignored padding bit cannot survive verification.
  if (decoded.toString("base64url") !== value) return null;
  return decoded.toString("utf8");
}

/** Short-lived, signed bearer format used between SMTP and the web API. */
export function encodeSmtpCredentialToken(username: string, secret: string) {
  const signingSecret = smtpTokenSigningSecret();
  if (!signingSecret) throw new Error("SMTP_AUTH_TOKEN_REQUIRED");
  const payload = encodePart(
    JSON.stringify({
      username,
      secret,
      expiresAt: Math.floor(Date.now() / 1000) + SMTP_TOKEN_TTL_SECONDS,
    }),
  );
  const signature = createHmac("sha256", signingSecret)
    .update(payload)
    .digest("base64url");
  return `${SMTP_TOKEN_PREFIX}${payload}.${signature}`;
}

export function decodeSmtpCredentialToken(token: string) {
  if (!token.startsWith(SMTP_TOKEN_PREFIX)) return null;
  const parts = token.slice(SMTP_TOKEN_PREFIX.length).split(".");
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  try {
    const signingSecret = smtpTokenSigningSecret();
    if (!signingSecret) return null;
    const expected = createHmac("sha256", signingSecret)
      .update(parts[0])
      .digest();
    const provided = Buffer.from(parts[1], "base64url");
    if (
      provided.length !== expected.length ||
      provided.toString("base64url") !== parts[1] ||
      !timingSafeEqual(provided, expected)
    ) {
      return null;
    }
    const decodedPayload = decodePart(parts[0]);
    if (!decodedPayload) return null;
    const payload = JSON.parse(decodedPayload) as {
      username?: unknown;
      secret?: unknown;
      expiresAt?: unknown;
    };
    if (
      typeof payload.username !== "string" ||
      typeof payload.secret !== "string" ||
      typeof payload.expiresAt !== "number" ||
      !Number.isInteger(payload.expiresAt) ||
      payload.expiresAt <= Math.floor(Date.now() / 1000)
    ) {
      return null;
    }
    return { username: payload.username, secret: payload.secret };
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
  if (
    !credential ||
    credential.revokedAt ||
    !(await verifySecureHash(secret, credential.secretHash))
  ) {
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
  return {
    id: credential.id,
    teamId: credential.teamId,
    username: credential.username,
  };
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
