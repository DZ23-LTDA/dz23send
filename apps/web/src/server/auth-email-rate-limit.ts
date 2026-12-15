import { logger } from "~/server/logger/log";
import { getRedis, redisKey } from "~/server/redis";

const WINDOW_SECONDS = 60;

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
  const direct =
    headers.get("x-forwarded-for") ??
    headers.get("x-real-ip") ??
    headers.get("cf-connecting-ip") ??
    headers.get("x-client-ip") ??
    headers.get("true-client-ip") ??
    headers.get("fastly-client-ip") ??
    headers.get("x-cluster-client-ip") ??
    null;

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
            ? parts[0] ?? ""
            : raw;
      }
    }
  }

  return ip || null;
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
    const redis = getRedis();
    const count = await redis.incr(key);
    if (count === 1) await redis.expire(key, WINDOW_SECONDS);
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
