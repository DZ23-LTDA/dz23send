import {
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import type {
  AuthenticationResponseJSON,
  RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { db } from "~/server/db";
import { consumeRecoveryCode, generateRecoveryCodes } from "~/server/admin-mfa";
import { getWebAuthnConfig } from "./config";
import { hashOpaqueToken, randomOpaqueToken } from "./crypto";
import {
  assertActiveCredential,
  assertCanRemoveCredential,
  assertCounterIsNotReplayed,
} from "./guards";
import {
  createAuthenticationOptions,
  createRegistrationOptions,
} from "./options";

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

function expiresAt() {
  return new Date(Date.now() + CHALLENGE_TTL_MS);
}

export async function beginRegistration(user: {
  id: number;
  email?: string | null;
  name?: string | null;
}) {
  // Do not trust the session projection for account-verification state. The
  // database is authoritative and the passkey must not become an alternate
  // login method for an account whose email ownership is still unverified.
  const account = await db.user.findUnique({
    where: { id: user.id },
    select: { email: true, emailVerified: true, name: true },
  });
  if (!account?.email || !account.emailVerified) {
    throw new Error("A verified email is required for passkey registration");
  }
  const credentials = await db.passkeyCredential.findMany({
    where: { userId: user.id, revokedAt: null },
    select: { credentialId: true, transports: true },
  });
  const options = await createRegistrationOptions({
    userId: user.id,
    userName: account.email,
    displayName: account.name ?? account.email,
    credentials,
  });
  const challenge = await db.webAuthnChallenge.create({
    data: {
      userId: user.id,
      challenge: options.challenge,
      type: "REGISTRATION",
      expiresAt: expiresAt(),
    },
  });
  return { ...options, challengeId: challenge.id };
}

export async function finishRegistration(args: {
  userId: number;
  challengeId?: string;
  response: RegistrationResponseJSON;
  name?: string;
}) {
  const challenge = await db.webAuthnChallenge.findFirst({
    where: {
      id: args.challengeId,
      userId: args.userId,
      type: "REGISTRATION",
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
  });
  if (!challenge)
    throw new Error("WebAuthn registration challenge expired or missing");
  const { origin, rpID } = getWebAuthnConfig();
  const verification = await verifyRegistrationResponse({
    response: args.response,
    expectedChallenge: challenge.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    requireUserVerification: false,
  });
  if (!verification.verified || !verification.registrationInfo) {
    throw new Error("WebAuthn registration verification failed");
  }
  const info = verification.registrationInfo;
  const credential = info.credential;
  await db.$transaction(async (tx) => {
    const consumed = await tx.webAuthnChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (consumed.count !== 1)
      throw new Error("WebAuthn challenge already consumed");
    await tx.passkeyCredential.create({
      data: {
        userId: args.userId,
        credentialId: credential.id,
        publicKey: Buffer.from(credential.publicKey),
        counter: BigInt(credential.counter),
        transports: args.response.response.transports ?? [],
        deviceType: info.credentialDeviceType,
        backedUp: info.credentialBackedUp,
        name: args.name?.trim() || "Passkey",
      },
    });
  });
  return { verified: true };
}

export async function beginAuthentication() {
  const options = await createAuthenticationOptions();
  const challenge = await db.webAuthnChallenge.create({
    data: {
      challenge: options.challenge,
      type: "AUTHENTICATION",
      expiresAt: expiresAt(),
    },
  });
  return { ...options, challengeId: challenge.id };
}

export async function finishAuthentication(
  response: AuthenticationResponseJSON,
  challengeId?: string,
) {
  const challenge = await db.webAuthnChallenge.findFirst({
    where: {
      id: challengeId,
      type: "AUTHENTICATION",
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
  });
  if (!challenge)
    throw new Error("WebAuthn authentication challenge expired or missing");
  const credential = await db.passkeyCredential.findUnique({
    where: { credentialId: response.id },
  });
  if (!credential) throw new Error("Unknown WebAuthn credential");
  assertActiveCredential(credential.revokedAt);
  const { origin, rpID } = getWebAuthnConfig();
  const verification = await verifyAuthenticationResponse({
    response,
    expectedChallenge: challenge.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    credential: {
      id: credential.credentialId,
      publicKey: new Uint8Array(credential.publicKey),
      counter: Number(credential.counter),
      transports: credential.transports,
    },
    requireUserVerification: false,
  });
  if (!verification.verified)
    throw new Error("WebAuthn authentication verification failed");
  assertCounterIsNotReplayed(
    credential.counter,
    verification.authenticationInfo.newCounter,
  );

  const sessionToken = randomOpaqueToken();
  await db.$transaction(async (tx) => {
    const consumed = await tx.webAuthnChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null },
      data: { consumedAt: new Date(), userId: credential.userId },
    });
    if (consumed.count !== 1)
      throw new Error("WebAuthn challenge already consumed");
    await tx.passkeyCredential.update({
      where: { id: credential.id },
      data: {
        counter: BigInt(verification.authenticationInfo.newCounter),
        lastUsedAt: new Date(),
      },
    });
    await tx.session.create({
      data: {
        sessionToken,
        userId: credential.userId,
        expires: new Date(Date.now() + SESSION_MAX_AGE_SECONDS * 1000),
      },
    });
  });
  return { sessionToken, userId: credential.userId };
}

export async function listPasskeys(userId: number) {
  return db.passkeyCredential.findMany({
    where: { userId, revokedAt: null },
    select: {
      id: true,
      name: true,
      deviceType: true,
      createdAt: true,
      lastUsedAt: true,
      transports: true,
    },
    orderBy: { createdAt: "desc" },
  });
}

export async function revokePasskey(userId: number, id: string) {
  const credential = await db.passkeyCredential.findFirst({
    where: { id, userId, revokedAt: null },
  });
  if (!credential) throw new Error("Passkey not found");
  const [activePasskeys, verifiedUser, oauthAccount, activeRecoveryCodes] =
    await Promise.all([
      db.passkeyCredential.count({ where: { userId, revokedAt: null } }),
      db.user.findUnique({
        where: { id: userId },
        select: { emailVerified: true },
      }),
      db.account.count({ where: { userId, type: "oauth" } }),
      db.userRecoveryCode.count({ where: { userId, consumedAt: null } }),
    ]);
  assertCanRemoveCredential({
    activePasskeys,
    hasVerifiedEmail: Boolean(verifiedUser?.emailVerified),
    hasOAuthAccount: oauthAccount > 0,
    activeRecoveryCodes,
  });
  await db.passkeyCredential.update({
    where: { id },
    data: { revokedAt: new Date() },
  });
  return { revoked: true };
}

export function sessionCookie(sessionToken: string, secure: boolean) {
  return `${secure ? "__Secure-" : ""}next-auth.session-token=${sessionToken}; Path=/; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
}

/**
 * Next.js `next start` runs with NODE_ENV=production even in the isolated
 * browser fixture. Cookie security must therefore follow the actual auth URL,
 * not the process mode; a Secure cookie over the HTTP localhost simulator is
 * silently discarded by the browser.
 */
export function shouldUseSecureSessionCookie(nextAuthUrl: string) {
  try {
    return new URL(nextAuthUrl).protocol === "https:";
  } catch {
    return true;
  }
}

export function hashSessionToken(sessionToken: string) {
  return hashOpaqueToken(sessionToken);
}

export function getSessionTokenFromCookie(cookieHeader: string | null) {
  const match = cookieHeader?.match(
    /(?:^|;\s*)(?:__Secure-)?next-auth\.session-token=([^;]+)/,
  );
  return match?.[1] ?? null;
}

export async function beginStepUp(args: {
  userId: number;
  action: string;
  sessionToken: string;
}) {
  const credentials = await db.passkeyCredential.findMany({
    where: { userId: args.userId, revokedAt: null },
    select: { credentialId: true, transports: true },
  });
  if (credentials.length === 0)
    throw new Error("No active passkey is enrolled");
  const options = await createAuthenticationOptions(credentials);
  const challenge = await db.webAuthnChallenge.create({
    data: {
      userId: args.userId,
      challenge: options.challenge,
      type: "STEP_UP",
      action: args.action,
      sessionTokenHash: hashSessionToken(args.sessionToken),
      expiresAt: expiresAt(),
    },
  });
  return { ...options, challengeId: challenge.id };
}

export async function finishStepUp(args: {
  userId: number;
  action: string;
  sessionToken: string;
  challengeId?: string;
  response: AuthenticationResponseJSON;
}) {
  const challenge = await db.webAuthnChallenge.findFirst({
    where: {
      id: args.challengeId,
      userId: args.userId,
      type: "STEP_UP",
      action: args.action,
      sessionTokenHash: hashSessionToken(args.sessionToken),
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
    orderBy: { createdAt: "desc" },
  });
  if (!challenge) throw new Error("Step-up challenge expired or missing");
  const credential = await db.passkeyCredential.findFirst({
    where: {
      credentialId: args.response.id,
      userId: args.userId,
      revokedAt: null,
    },
  });
  if (!credential) throw new Error("Unknown or revoked step-up credential");
  const { origin, rpID } = getWebAuthnConfig();
  const verification = await verifyAuthenticationResponse({
    response: args.response,
    expectedChallenge: challenge.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    credential: {
      id: credential.credentialId,
      publicKey: new Uint8Array(credential.publicKey),
      counter: Number(credential.counter),
      transports: credential.transports,
    },
    requireUserVerification: false,
  });
  if (!verification.verified) throw new Error("Step-up verification failed");
  assertCounterIsNotReplayed(
    credential.counter,
    verification.authenticationInfo.newCounter,
  );
  const token = randomOpaqueToken();
  await db.$transaction(async (tx) => {
    const consumed = await tx.webAuthnChallenge.updateMany({
      where: { id: challenge.id, consumedAt: null },
      data: { consumedAt: new Date() },
    });
    if (consumed.count !== 1)
      throw new Error("Step-up challenge already consumed");
    await tx.passkeyCredential.update({
      where: { id: credential.id },
      data: {
        counter: BigInt(verification.authenticationInfo.newCounter),
        lastUsedAt: new Date(),
      },
    });
    await tx.passkeyStepUp.create({
      data: {
        userId: args.userId,
        tokenHash: hashOpaqueToken(token),
        sessionTokenHash: hashSessionToken(args.sessionToken),
        action: args.action,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      },
    });
  });
  return token;
}

export async function consumeStepUp(args: {
  userId: number;
  action: string;
  sessionToken: string;
  token: string;
}) {
  const result = await db.passkeyStepUp.updateMany({
    where: {
      userId: args.userId,
      action: args.action,
      tokenHash: hashOpaqueToken(args.token),
      sessionTokenHash: hashSessionToken(args.sessionToken),
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
    data: { consumedAt: new Date() },
  });
  if (result.count !== 1)
    throw new Error("Valid step-up authorization is required");
}

export async function generateUserRecoveryCodes(userId: number) {
  const recovery = generateRecoveryCodes();
  await db.$transaction(async (tx) => {
    await tx.userRecoveryCode.deleteMany({ where: { userId } });
    await tx.userRecoveryCode.createMany({
      data: recovery.hashes.map((codeHash) => ({ userId, codeHash })),
    });
  });
  return recovery.codes;
}

export async function consumeUserRecoveryCode(userId: number, code: string) {
  const codes = await db.userRecoveryCode.findMany({
    where: { userId, consumedAt: null },
    select: { id: true, codeHash: true },
  });
  const match = consumeRecoveryCode(
    code,
    codes.map((item) => item.codeHash),
  );
  if (!match || match.length === codes.length)
    throw new Error("Invalid recovery code");
  const consumed = codes.find((item) => !match.includes(item.codeHash));
  if (!consumed) throw new Error("Invalid recovery code");
  const result = await db.userRecoveryCode.updateMany({
    where: { id: consumed.id, consumedAt: null },
    data: { consumedAt: new Date() },
  });
  if (result.count !== 1) throw new Error("Recovery code already used");
  return { valid: true };
}
