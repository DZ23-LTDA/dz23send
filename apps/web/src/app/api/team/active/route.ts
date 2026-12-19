import { NextRequest, NextResponse } from "next/server";

import { getServerAuthSession } from "~/server/auth";
import { db } from "~/server/db";
import {
  ACTIVE_TEAM_COOKIE,
  activeTeamCookieOptions,
  serializeActiveTeamCookie,
} from "~/server/team-selection";

export async function POST(request: NextRequest) {
  const session = await getServerAuthSession();
  if (!session?.user) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    teamId?: unknown;
  } | null;
  const teamId = Number(body?.teamId);
  if (!Number.isInteger(teamId) || teamId <= 0) {
    return NextResponse.json({ error: "INVALID_TEAM_ID" }, { status: 400 });
  }

  const membership = await db.teamUser.findUnique({
    where: { teamId_userId: { teamId, userId: session.user.id } },
    select: { role: true },
  });
  if (!membership) {
    return NextResponse.json({ error: "TEAM_NOT_FOUND" }, { status: 404 });
  }

  const response = NextResponse.json({ teamId, role: membership.role });
  response.cookies.set(
    ACTIVE_TEAM_COOKIE,
    serializeActiveTeamCookie(teamId),
    activeTeamCookieOptions(),
  );
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(ACTIVE_TEAM_COOKIE, "", {
    ...activeTeamCookieOptions(),
    maxAge: 0,
  });
  return response;
}
