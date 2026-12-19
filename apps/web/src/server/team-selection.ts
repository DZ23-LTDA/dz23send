import { createHmac, timingSafeEqual } from "node:crypto";

import { env } from "~/env";

export const ACTIVE_TEAM_COOKIE = "dz23_active_team";
const COOKIE_MAX_AGE_SECONDS = 60 * 60 * 24 * 30;

function signingSecret() {
  if (!env.NEXTAUTH_SECRET) {
    throw new Error("NEXTAUTH_SECRET is required for active team selection");
  }
  return env.NEXTAUTH_SECRET;
}

function signature(teamId: number) {
  return createHmac("sha256", signingSecret())
    .update(String(teamId))
    .digest("base64url");
}

export function serializeActiveTeamCookie(teamId: number) {
  return `${teamId}.${signature(teamId)}`;
}

export function parseActiveTeamCookie(headers: Headers) {
  const raw = headers.get("cookie") ?? "";
  const value = raw
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${ACTIVE_TEAM_COOKIE}=`))
    ?.slice(ACTIVE_TEAM_COOKIE.length + 1);
  if (!value) return null;

  const [idPart, providedSignature] = value.split(".");
  const teamId = Number(idPart);
  if (!Number.isInteger(teamId) || teamId <= 0 || !providedSignature)
    return null;

  const expected = signature(teamId);
  const provided = Buffer.from(providedSignature);
  const expectedBuffer = Buffer.from(expected);
  if (
    provided.length !== expectedBuffer.length ||
    !timingSafeEqual(provided, expectedBuffer)
  ) {
    return null;
  }
  return teamId;
}

export function activeTeamCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: env.NODE_ENV === "production",
    path: "/",
    maxAge: COOKIE_MAX_AGE_SECONDS,
  };
}
