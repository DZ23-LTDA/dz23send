import { NextResponse } from "next/server";
import { getServerAuthSession } from "~/server/auth";
import { db } from "~/server/db";

export async function GET() {
  const session = await getServerAuthSession();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const user = await db.user.findUnique({ where: { id: Number(session.user.id) }, select: { passkeyOnboardingDismissedAt: true } });
  return NextResponse.json({ pending: !user?.passkeyOnboardingDismissedAt });
}

export async function POST() {
  const session = await getServerAuthSession();
  if (!session?.user?.id) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  await db.user.update({ where: { id: Number(session.user.id) }, data: { passkeyOnboardingDismissedAt: new Date() } });
  return NextResponse.json({ dismissed: true });
}
