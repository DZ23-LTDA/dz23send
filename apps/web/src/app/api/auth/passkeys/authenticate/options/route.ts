import { NextResponse } from "next/server";
import { beginAuthentication } from "~/server/webauthn/service";

export async function POST() {
  try { return NextResponse.json(await beginAuthentication()); }
  catch (error) { return NextResponse.json({ error: error instanceof Error ? error.message : "Unable to start authentication" }, { status: 400 }); }
}
