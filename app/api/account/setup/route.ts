import { NextRequest } from "next/server";
import { auth, authReady, OWNER_EMAIL } from "@/lib/auth";
import { accountExists } from "@/lib/account/server";
import { accountError, accountJson, copyCookies, isCrossSite } from "@/lib/account/http";

export const dynamic = "force-dynamic";

/** POST /api/account/setup { name, password }: creates the server's account, once, and signs in */
export async function POST(request: NextRequest) {
  if (isCrossSite(request)) return accountJson({ success: false, error: "Forbidden" }, 403);
  await authReady();
  if (accountExists()) return accountJson({ success: false, code: "ACCOUNT_TAKEN", error: "The account already exists" }, 409);
  const body = await request.json().catch(() => ({}));
  const password = typeof body.password === "string" ? body.password : "";
  const name = (typeof body.name === "string" ? body.name.trim() : "").slice(0, 40) || "PK";
  try {
    const result = await auth.api.signUpEmail({
      body: { email: OWNER_EMAIL, password, name, rememberMe: true },
      headers: request.headers,
      returnHeaders: true,
    });
    return copyCookies(result.headers, accountJson({ success: true }));
  } catch (error) {
    return accountError(error);
  }
}
