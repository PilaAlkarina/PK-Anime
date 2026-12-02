import { NextRequest } from "next/server";
import { authReady } from "@/lib/auth";
import { INVITE_COOKIE, inviteDetails, inviteValid, normalizeCode } from "@/lib/account/invites";
import { accountJson, isCrossSite } from "@/lib/account/http";
import { isSecure } from "@/lib/request-origin";

export const dynamic = "force-dynamic";

/** GET /api/account/invite?code=: whether an invitation can still be used, who made it and until when */
export async function GET(request: NextRequest) {
  await authReady();
  const details = inviteDetails(request.nextUrl.searchParams.get("code") ?? "");
  return accountJson({ success: true, valid: !!details, ...details });
}

/**
 * POST /api/account/invite { code }: keeps the invitation in a cookie for the next half hour, so a
 * sign-up with MyAnimeList or AniList (which leaves the site and comes back) carries it
 */
export async function POST(request: NextRequest) {
  if (isCrossSite(request)) return accountJson({ success: false, error: "Forbidden" }, 403);
  await authReady();
  const { code } = await request.json().catch(() => ({}));
  const invite = normalizeCode(code);
  if (!inviteValid(invite)) return accountJson({ success: false, code: "INVITE_INVALID", error: "Invalid invitation" }, 404);
  const res = accountJson({ success: true });
  res.cookies.set(INVITE_COOKIE, invite, { path: "/", httpOnly: true, sameSite: "lax", secure: isSecure(request), maxAge: 30 * 60 });
  return res;
}
