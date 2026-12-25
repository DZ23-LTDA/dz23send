import NextAuth from "next-auth";

import { authOptions } from "~/server/auth";
import { env } from "~/env";
import { enforceEmailSignInRateLimit } from "~/server/auth-email-rate-limit";
import {
  handleEmailSignInCallback,
  isEmailCallbackRoute,
  isEmailSignInRoute,
  prepareNewEmailSignInCode,
} from "~/server/email-signin-attempts";

const handler = NextAuth(authOptions);

async function getNextAuthParams(ctx: any): Promise<string[] | undefined> {
  return (await ctx?.params)?.nextauth;
}

async function getRequestEmail(req: Request): Promise<string | null> {
  try {
    const contentType = req.headers.get("content-type") ?? "";
    const clone = req.clone();
    if (contentType.includes("application/json")) {
      const body = await clone.json();
      return typeof body?.email === "string" ? body.email : null;
    }
    if (contentType.includes("application/x-www-form-urlencoded")) {
      // NextAuth reads the form with Object.fromEntries, so the last value wins.
      return (
        new URLSearchParams(await clone.text()).getAll("email").at(-1) ?? null
      );
    }
  } catch {
    // fall through
  }
  return null;
}

export async function GET(req: Request, ctx: any) {
  if (isEmailCallbackRoute(await getNextAuthParams(ctx))) {
    return handleEmailSignInCallback(req, () => handler(req, ctx));
  }
  return handler(req, ctx);
}

export async function POST(req: Request, ctx: any) {
  if (env.AUTH_EMAIL_RATE_LIMIT > 0) {
    const url = new URL(req.url);
    if (url.pathname.endsWith("/signin/email")) {
      const email = await getRequestEmail(req);
      const limited = await enforceEmailSignInRateLimit(
        req,
        email ?? "",
        env.AUTH_EMAIL_RATE_LIMIT,
      );
      if (limited) return limited;
    }
  }

  const nextauth = await getNextAuthParams(ctx);
  if (isEmailCallbackRoute(nextauth)) {
    return handleEmailSignInCallback(req, () => handler(req, ctx));
  }
  if (isEmailSignInRoute(nextauth)) {
    const email = await getRequestEmail(req);
    if (email) await prepareNewEmailSignInCode(email);
  }
  return handler(req, ctx);
}
