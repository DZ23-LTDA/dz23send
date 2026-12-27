import { NextResponse } from "next/server";
import { getServerAuthSession } from "~/server/auth";
import { finishRegistration } from "~/server/webauthn/service";

export async function POST(request: Request) {
  const session = await getServerAuthSession();
  if (!session?.user?.id)
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = (await request.json()) as {
      response?: unknown;
      name?: string;
      challengeId?: string;
    };
    if (
      !body.response ||
      typeof body.response !== "object" ||
      !body.challengeId
    )
      throw new Error("Invalid WebAuthn response");
    return NextResponse.json(
      await finishRegistration({
        userId: Number(session.user.id),
        challengeId: body.challengeId,
        response: body.response as never,
        name: body.name,
      }),
    );
  } catch {
    return NextResponse.json(
      { error: "Unable to verify registration" },
      { status: 400 },
    );
  }
}
