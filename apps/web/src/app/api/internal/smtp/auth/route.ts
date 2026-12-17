import { env } from "~/env";
import { isAdminAuthorized } from "~/server/admin-auth";
import {
  authenticateSmtpCredential,
  encodeSmtpCredentialToken,
} from "~/server/service/smtp-credential-service";
import {
  readLimitedJson,
  RequestBodyTooLargeError,
} from "~/server/http/read-limited-json";
import {
  allowSmtpAuthAttempt,
  clearSmtpAuthFailures,
} from "~/server/smtp-auth-rate-limit";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const sharedSecret = env.DZ23_SMTP_AUTH_TOKEN;
  if (!sharedSecret) return new Response("Not found", { status: 404 });
  if (!isAdminAuthorized(request.headers.get("authorization"), sharedSecret)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const source = request.headers.get("x-dz23-smtp-source")?.trim() ?? "";
  if (!source) return new Response("Missing SMTP source", { status: 400 });

  let body: unknown;
  try {
    body = await readLimitedJson(request, 64 * 1024);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return new Response("Payload too large", { status: 413 });
    }
    return new Response("Invalid JSON", { status: 400 });
  }
  if (
    !body ||
    typeof body !== "object" ||
    typeof (body as { username?: unknown }).username !== "string" ||
    typeof (body as { secret?: unknown }).secret !== "string"
  ) {
    return new Response("Invalid credentials", { status: 400 });
  }

  const { username, secret } = body as { username: string; secret: string };
  let allowed: boolean;
  try {
    allowed = await allowSmtpAuthAttempt(source, username);
  } catch {
    return new Response("Authentication temporarily unavailable", {
      status: 503,
      headers: { "Retry-After": "5" },
    });
  }
  if (!allowed) {
    return new Response("Too many authentication attempts", {
      status: 429,
      headers: { "Retry-After": String(env.SMTP_AUTH_LOCKOUT_SECONDS) },
    });
  }
  const identity = await authenticateSmtpCredential(username, secret);
  if (!identity) return new Response("Invalid credentials", { status: 401 });

  await clearSmtpAuthFailures(source, username);

  return Response.json(
    { token: encodeSmtpCredentialToken(username, secret) },
    {
      headers: { "Cache-Control": "no-store" },
    },
  );
}
