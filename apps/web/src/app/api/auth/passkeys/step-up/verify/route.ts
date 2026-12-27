import { NextResponse } from "next/server";
import { getServerAuthSession } from "~/server/auth";
import {
  finishStepUp,
  getSessionTokenFromCookie,
} from "~/server/webauthn/service";

export async function POST(request: Request) {
  const session = await getServerAuthSession();
  const sessionToken = getSessionTokenFromCookie(request.headers.get("cookie"));
  if (!session?.user?.id || !sessionToken)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = (await request.json()) as {
      action?: string;
      response?: unknown;
      challengeId?: string;
    };
    if (
      !body.action ||
      !body.response ||
      typeof body.response !== "object" ||
      !body.challengeId
    )
      throw new Error("Invalid step-up payload");
    const token = await finishStepUp({
      userId: Number(session.user.id),
      action: body.action,
      sessionToken,
      challengeId: body.challengeId,
      response: body.response as never,
    });
    return NextResponse.json({ token });
  } catch {
    return NextResponse.json(
      { error: "Step-up verification failed" },
      { status: 401 },
    );
  }
}
