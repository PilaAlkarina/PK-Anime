import { NextRequest } from "next/server";
import { auth, authReady } from "@/lib/auth";
import { accountError, accountJson, clearFailures, copyCookies, isCrossSite, lockedOut, recordFailure } from "@/lib/account/http";

export const dynamic = "force-dynamic";

/** POST /api/account/sign-in { username, password }: signs this device in to an account */
export async function POST(request: NextRequest) {
  if (isCrossSite(request)) return accountJson({ success: false, error: "Forbidden" }, 403);
  if (lockedOut(request)) return accountJson({ success: false, code: "LOCKED", error: "Too many attempts" }, 429);
  await authReady();
  const body = await request.json().catch(() => ({}));
  const username = typeof body.username === "string" ? body.username.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  if (!username || !password) return accountJson({ success: false, error: "username and password are required" }, 400);
  try {
    const result = await auth.api.signInUsername({
      body: { username, password, rememberMe: true },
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
