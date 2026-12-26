import { NextResponse } from "next/server";
import { getServerAuthSession } from "~/server/auth";
import { listPasskeys, revokePasskey } from "~/server/webauthn/service";

export async function GET() {
  const session = await getServerAuthSession();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(await listPasskeys(Number(session.user.id)));
}

export async function DELETE(request: Request) {
  const session = await getServerAuthSession();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = (await request.json()) as { id?: string };
    if (!body.id) throw new Error("Passkey id is required");
    return NextResponse.json(await revokePasskey(Number(session.user.id), body.id));
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to revoke passkey" }, { status: 400 });
  }
}
