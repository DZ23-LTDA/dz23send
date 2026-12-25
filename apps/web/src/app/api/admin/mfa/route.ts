import { NextResponse } from "next/server";

import { env } from "~/env";
import { db } from "~/server/db";
import { getServerAuthSession } from "~/server/auth";
import { isPlatformAdmin } from "~/server/platform-admin";
import { enforceAdminMfaRateLimit } from "~/server/admin-mfa-rate-limit";
import {
  ADMIN_MFA_COOKIE,
  buildTotpUri,
  consumeRecoveryCode,
  createAdminMfaToken,
  decryptAdminMfaSecret,
  encryptAdminMfaSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  getNextAuthSessionToken,
  verifyTotpCode,
} from "~/server/admin-mfa";

type MfaAction = "enroll" | "confirm" | "verify";

function failure(message: string, status = 400) {
  return NextResponse.json({ error: message }, { status });
}

function setMfaCookie(
  response: NextResponse,
  userId: number,
  sessionToken: string,
) {
  response.cookies.set({
    name: ADMIN_MFA_COOKIE,
    value: createAdminMfaToken(userId, sessionToken),
    httpOnly: true,
    sameSite: "strict",
    secure: env.NODE_ENV === "production",
    path: "/",
    maxAge: 12 * 60 * 60,
  });
}

export async function GET() {
  const session = await getServerAuthSession();
  if (!session?.user?.id || !(await isPlatformAdmin(session.user))) {
    return failure("Unauthorized", 401);
  }

  const userId = Number(session.user.id);
  const config = await db.adminMfa.findUnique({
    where: { userId },
    select: { enabledAt: true },
  });
  return NextResponse.json({ enrolled: Boolean(config?.enabledAt) });
}

export async function POST(request: Request) {
  const session = await getServerAuthSession();
  if (!session?.user?.id || !(await isPlatformAdmin(session.user))) {
    return failure("Unauthorized", 401);
  }

  const sessionToken = getNextAuthSessionToken(request.headers.get("cookie"));
  if (!sessionToken) return failure("Session cookie unavailable", 401);

  let body: { action?: MfaAction; code?: string };
  try {
    body = (await request.json()) as { action?: MfaAction; code?: string };
  } catch {
    return failure("Invalid JSON");
  }

  const userId = Number(session.user.id);
  const limited = await enforceAdminMfaRateLimit(request, userId);
  if (limited) return limited;
  const existing = await db.adminMfa.findUnique({ where: { userId } });

  if (body.action === "enroll") {
    if (existing?.enabledAt) return failure("MFA is already enrolled", 409);
    const secret = generateTotpSecret();
    await db.adminMfa.upsert({
      where: { userId },
      create: {
        userId,
        secretCiphertext: encryptAdminMfaSecret(secret),
        recoveryCodeHashes: [],
      },
      update: {
        secretCiphertext: encryptAdminMfaSecret(secret),
        recoveryCodeHashes: [],
        enabledAt: null,
      },
    });
    return NextResponse.json({
      otpauthUri: buildTotpUri(secret, session.user.email ?? String(userId)),
      secret,
    });
  }

  if (!body.code || (!/^\d{6}$/.test(body.code) && body.code.length < 8)) {
    return failure("A valid TOTP or recovery code is required");
  }
  if (!existing) return failure("MFA enrollment is required", 409);

  const secret = decryptAdminMfaSecret(existing.secretCiphertext);
  const totpValid = verifyTotpCode(secret, body.code);
  let recoveryHashes = existing.recoveryCodeHashes;
  if (!totpValid) {
    const remaining = consumeRecoveryCode(body.code, recoveryHashes);
    if (!remaining) return failure("Invalid MFA code", 401);
    recoveryHashes = remaining;
  }

  if (body.action === "confirm") {
    if (existing.enabledAt) return failure("MFA is already enrolled", 409);
    if (!totpValid)
      return failure("Enrollment confirmation requires TOTP", 401);
    const recovery = generateRecoveryCodes();
    await db.adminMfa.update({
      where: { userId },
      data: { enabledAt: new Date(), recoveryCodeHashes: recovery.hashes },
    });
    const response = NextResponse.json({ recoveryCodes: recovery.codes });
    setMfaCookie(response, userId, sessionToken);
    return response;
  }

  if (!existing.enabledAt) return failure("MFA enrollment is required", 409);
  if (!totpValid) {
    await db.adminMfa.update({
      where: { userId },
      data: { recoveryCodeHashes: recoveryHashes },
    });
  }
  const response = NextResponse.json({ verified: true });
  setMfaCookie(response, userId, sessionToken);
  return response;
}
