import { NextResponse } from "next/server";
import { getServerAuthSession } from "~/server/auth";
import {
  beginStepUp,
  getSessionTokenFromCookie,
} from "~/server/webauthn/service";

export async function POST(request: Request) {
  const session = await getServerAuthSession();
  const sessionToken = getSessionTokenFromCookie(request.headers.get("cookie"));
  if (!session?.user?.id || !sessionToken)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = (await request.json()) as { action?: string };
    if (!body.action || !/^[a-z0-9_.-]{3,80}$/.test(body.action))
      throw new Error("Invalid step-up action");
    return NextResponse.json(
      await beginStepUp({
        userId: Number(session.user.id),
        action: body.action,
        sessionToken,
      }),
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to start step-up" },
      { status: 400 },
    );
  }
}
