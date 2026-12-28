import { NextResponse } from "next/server";
import { env } from "~/env";
import {
  finishAuthentication,
  sessionCookie,
  shouldUseSecureSessionCookie,
} from "~/server/webauthn/service";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as {
      response?: unknown;
      challengeId?: string;
    };
    if (
      !body.response ||
      typeof body.response !== "object" ||
      !body.challengeId
    )
      throw new Error("Invalid WebAuthn response");
    const result = await finishAuthentication(
      body.response as never,
      body.challengeId,
    );
    const response = NextResponse.json({
      authenticated: true,
      userId: result.userId,
    });
    response.headers.append(
      "Set-Cookie",
      sessionCookie(
        result.sessionToken,
        shouldUseSecureSessionCookie(env.NEXTAUTH_URL),
      ),
    );
    return response;
  } catch {
    return NextResponse.json(
      { error: "Authentication failed" },
      { status: 401 },
    );
  }
}
