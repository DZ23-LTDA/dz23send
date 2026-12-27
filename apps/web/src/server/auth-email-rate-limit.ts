import { createHash, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";

import { logger } from "~/server/logger/log";
import { getRedis, redisKey } from "~/server/redis";

const WINDOW_SECONDS = 60;
const REDIS_TIMEOUT_MS = 1000;
const INCR_WITH_TTL_SCRIPT = `
local count = redis.call("INCR", KEYS[1])
if redis.call("TTL", KEYS[1]) < 0 then
  redis.call("EXPIRE", KEYS[1], ARGV[1])
end
return count
`;

function withRedisTimeout<T>(operation: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("Redis command timed out")),
      REDIS_TIMEOUT_MS,
    );
  });
  return Promise.race([operation, timeout]).finally(() => clearTimeout(timer));
}

async function incrementWithTtl(key: string) {
  return Number(
    await withRedisTimeout(
      getRedis().eval(INCR_WITH_TTL_SCRIPT, 1, key, WINDOW_SECONDS),
    ),
  );
}

function unavailableResponse() {
  return Response.json(
    {
      error: {
        code: "SERVICE_UNAVAILABLE",
        message: "Rate limiting is temporarily unavailable. Try again later.",
      },
    },
    { status: 503 },
  );
}

export function getClientIp(req: Request): string | null {
  const headers = req.headers;
  const isProduction = process.env.NODE_ENV === "production";
  const trustedProxyToken = process.env.DZ23_TRUSTED_PROXY_TOKEN;

  // `next start` runs with NODE_ENV=production even for the isolated browser
  // simulator. Permit only the loopback bucket in that explicitly configured
  // simulator; every real production request still requires the trusted
  // proxy boundary below.
  const localSimulator =
    process.env.DZ23_WEBAUTHN_LOCAL_SIMULATOR === "true" &&
    process.env.DZ23_WEBAUTHN_RP_ID?.toLowerCase() === "localhost" &&
    process.env.DZ23_WEBAUTHN_ORIGIN?.startsWith("http://localhost:");
  if (isProduction && localSimulator) return "127.0.0.1";

  // In production, the application must not accept client-controlled proxy
  // headers as the source of a security decision. The edge proxy injects the
  // client address and proves that it did so with a private, server-only
  // token. A missing or invalid boundary fails closed.
  if (isProduction) {
    if (!trustedProxyToken || trustedProxyToken.length < 32) return null;
    const presentedToken = headers.get("x-dz23-proxy-token");
    if (!presentedToken) return null;
    const expected = Buffer.from(trustedProxyToken);
    const presented = Buffer.from(presentedToken);
    if (
      expected.length !== presented.length ||
      !timingSafeEqual(expected, presented)
    ) {
      return null;
    }
  }

  const sourceHeader = isProduction
    ? headers.get("x-dz23-client-ip")
    : (headers.get("x-forwarded-for") ??
      headers.get("x-real-ip") ??
      headers.get("cf-connecting-ip") ??
      headers.get("x-client-ip") ??
      headers.get("true-client-ip") ??
      headers.get("fastly-client-ip") ??
      headers.get("x-cluster-client-ip") ??
      null);
  const direct = sourceHeader;

  let ip = direct?.split(",")[0]?.trim() ?? "";
  if (!ip) {
    const forwarded = headers.get("forwarded");
    const first = forwarded?.split(",")[0];
    const match = first?.match(/for=([^;]+)/i);
    if (match?.[1]) {
      const raw = match[1].trim().replace(/^"|"$/g, "");
      if (raw.startsWith("[")) {
        const end = raw.indexOf("]");
        ip = end !== -1 ? raw.slice(1, end) : raw;
      } else {
        const parts = raw.split(":");
        ip =
          parts.length === 2 && /^\d+(?:\.\d+){3}$/.test(parts[0] ?? "")
            ? (parts[0] ?? "")
            : raw;
      }
    }
  }

  if (!ip || ip.length > 64) return null;

  // Never let an arbitrary header value become a Redis bucket. The reverse
  // proxy must provide a real address; invalid input fails closed so it cannot
  // be used to evade the limiter by generating unbounded synthetic keys.
  if (isIP(ip) === 0) return null;
  return ip;
}

/** Enforces the IP limiter; unknown limiter state denies the sign-in request. */
export async function enforceEmailSignInIpRateLimit(
  req: Request,
  limit: number,
): Promise<Response | null> {
  const ip = getClientIp(req);
  if (!ip) {
    logger.warn("Auth email rate limit unavailable: missing client IP");
    return unavailableResponse();
  }

  try {
    const key = redisKey(`auth-rl:${ip}`);
    const count = await incrementWithTtl(key);
    if (count > limit) {
      logger.warn({ ip }, "Auth email rate limit exceeded");
      return Response.json(
        { error: { code: "RATE_LIMITED", message: "Too many requests" } },
        { status: 429 },
      );
    }
  } catch (error) {
    logger.error({ err: error }, "Auth email rate limit failed");
    return unavailableResponse();
  }

  return null;
}

/** Enforces both network and identity limits without storing the raw e-mail. */
export async function enforceEmailSignInRateLimit(
  req: Request,
  email: string,
  limit: number,
): Promise<Response | null> {
  const ipLimited = await enforceEmailSignInIpRateLimit(req, limit);
  if (ipLimited) return ipLimited;

  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail || !normalizedEmail.includes("@")) {
    return Response.json(
      { error: { code: "INVALID_REQUEST", message: "Valid e-mail required" } },
      { status: 400 },
    );
  }

  const identityHash = createHash("sha256")
    .update(normalizedEmail)
    .digest("hex");
  try {
    const key = redisKey(`auth-email-rl:${identityHash}`);
    const count = await incrementWithTtl(key);
    if (count > limit) {
      logger.warn("Auth email identity rate limit exceeded");
      return Response.json(
        { error: { code: "RATE_LIMITED", message: "Too many requests" } },
        { status: 429 },
      );
    }
  } catch (error) {
    logger.error({ err: error }, "Auth email identity rate limit failed");
    return unavailableResponse();
  }

  return null;
}
