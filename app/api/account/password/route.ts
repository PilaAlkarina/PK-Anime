import { NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { getAccountSession, hasPassword } from "@/lib/account/server";
import { accountError, accountJson, copyCookies, isCrossSite } from "@/lib/account/http";

export const dynamic = "force-dynamic";

/**
 * POST /api/account/password { newPassword, currentPassword? }: gives the account a password
 * (made by signing in with MyAnimeList or AniList, it has none) or changes it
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
    await auth.api.setPassword({ body: { newPassword }, headers: request.headers });
    return accountJson({ success: true });
  } catch (error) {
    return accountError(error);
  }
}
