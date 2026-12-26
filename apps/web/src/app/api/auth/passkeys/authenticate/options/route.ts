import { NextResponse } from "next/server";
import { env } from "~/env";
import { enforceEmailSignInIpRateLimit } from "~/server/auth-email-rate-limit";
import { beginAuthentication } from "~/server/webauthn/service";

export async function POST(request: Request) {
  try {
    const limited = await enforceEmailSignInIpRateLimit(
      request,
      env.AUTH_EMAIL_RATE_LIMIT,
    );
    if (limited) return limited;
    return NextResponse.json(await beginAuthentication());
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to start authentication",
      },
      { status: 400 },
    );
  }
}
