import { NextResponse } from "next/server";
import { getServerAuthSession } from "~/server/auth";
import { generateUserRecoveryCodes } from "~/server/webauthn/service";

export async function POST() {
  const session = await getServerAuthSession();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const codes = await generateUserRecoveryCodes(Number(session.user.id));
    return NextResponse.json({ codes });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to generate recovery codes" }, { status: 400 });
  }
}
