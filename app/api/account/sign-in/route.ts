import { NextRequest } from "next/server";
import { auth, authReady } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { accountError, accountJson, clearFailures, copyCookies, isCrossSite, lockedOut, recordFailure } from "@/lib/account/http";

export const dynamic = "force-dynamic";

/** POST /api/account/sign-in { password }: signs this device in to the server's only account */
export async function POST(request: NextRequest) {
  if (isCrossSite(request)) return accountJson({ success: false, error: "Forbidden" }, 403);
  if (lockedOut(request)) return accountJson({ success: false, code: "LOCKED", error: "Too many attempts" }, 429);
  await authReady();
  const { password } = await request.json().catch(() => ({}));
  if (typeof password !== "string" || !password) return accountJson({ success: false, error: "password is required" }, 400);

  const owner = getDb().prepare("SELECT email FROM user ORDER BY createdAt LIMIT 1").get();
  if (!owner) return accountJson({ success: false, code: "NO_ACCOUNT", error: "The account doesn't exist yet" }, 404);
  try {
    const result = await auth.api.signInEmail({
      body: { email: String(owner.email), password, rememberMe: true },
      headers: request.headers,
      returnHeaders: true,
    });
    clearFailures(request);
    return copyCookies(result.headers, accountJson({ success: true }));
  } catch (error) {
    recordFailure(request);
    return accountError(error);
  }
}
