import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { accountUsername, getAccountSession, hasPassword } from "@/lib/account/server";
import { accountError, accountJson, copyCookies, isCrossSite } from "@/lib/account/http";

export const dynamic = "force-dynamic";

/**
 * POST /api/account/password { newPassword, currentPassword?, username? }: gives the account a
 * password, and the username to sign in with when it has none (made by signing in with
 * MyAnimeList or AniList, it has neither), or changes the password
 */
export async function POST(request: NextRequest) {
  if (isCrossSite(request)) return accountJson({ success: false, error: "Forbidden" }, 403);
  const session = await getAccountSession(request);
  if (!session) return accountJson({ success: false, code: "NOT_SIGNED_IN", error: "Not signed in" }, 401);
  const body = await request.json().catch(() => ({}));
  const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
  try {
    if (hasPassword(session.user.id)) {
      const result = await auth.api.changePassword({
        body: { newPassword, currentPassword: String(body.currentPassword ?? "") },
        headers: request.headers,
        returnHeaders: true,
      });
      return copyCookies(result.headers, accountJson({ success: true }));
    }
    if (!accountUsername(session.user.id)) {
      const username = typeof body.username === "string" ? body.username.trim() : "";
      if (!username) return accountJson({ success: false, code: "USERNAME_REQUIRED", error: "username is required" }, 400);
      await auth.api.updateUser({ body: { username }, headers: request.headers });
    }
    await auth.api.setPassword({ body: { newPassword }, headers: request.headers });
    return accountJson({ success: true });
  } catch (error) {
    return accountError(error);
  }
}
