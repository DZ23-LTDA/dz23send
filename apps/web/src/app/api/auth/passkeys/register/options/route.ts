import { NextResponse } from "next/server";
import { getServerAuthSession } from "~/server/auth";
import { beginRegistration } from "~/server/webauthn/service";

export async function POST() {
  const session = await getServerAuthSession();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json(await beginRegistration({
      id: Number(session.user.id),
      email: session.user.email,
      name: session.user.name,
    }));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to start registration" }, { status: 400 });
  }
}
