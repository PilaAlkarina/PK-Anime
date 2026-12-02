import { NextRequest } from "next/server";
import { auth, authReady, usernameEmail } from "@/lib/auth";
import { countUsers, INVITE_HEADER, inviteValid, normalizeCode } from "@/lib/account/invites";
import { accountError, accountJson, copyCookies, isCrossSite } from "@/lib/account/http";

export const dynamic = "force-dynamic";

/**
 * POST /api/account/register { username, password, name?, invite? }: makes an account and signs in. The
 * first one needs nothing; every other one an invitation, used up by lib/auth.ts.
 */
export async function POST(request: NextRequest) {
  if (isCrossSite(request)) return accountJson({ success: false, error: "Forbidden" }, 403);
  await authReady();
  const body = await request.json().catch(() => ({}));
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  // How the app calls them; the username when left empty
  const name = (typeof body.name === "string" ? body.name.trim() : "").slice(0, 40) || username;
  const invite = normalizeCode(body.invite);
  if (countUsers() > 0 && !inviteValid(invite)) {
    return accountJson({ success: false, code: "INVITE_INVALID", error: "A valid invitation is required" }, 403);
  }
  const headers = new Headers(request.headers);
  headers.set(INVITE_HEADER, invite);
  try {
    const result = await auth.api.signUpEmail({
      body: { email: usernameEmail(username), username, password, name, rememberMe: true },
      headers,
      returnHeaders: true,
    });
    return copyCookies(result.headers, accountJson({ success: true }));
  } catch (error) {
    return accountError(error);
  }
}
