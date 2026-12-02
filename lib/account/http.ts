import { NextResponse, type NextRequest } from "next/server";
import { isAPIError } from "better-auth/api";

export { isCrossSite } from "@/lib/request-origin";

export function accountJson(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

/** A Better Auth error as { success: false, code, error } with its status */
export function accountError(error: unknown) {
  if (isAPIError(error)) {
    const body = error.body as { code?: string; message?: string } | undefined;
    return accountJson({ success: false, code: body?.code ?? null, error: body?.message || error.message }, error.statusCode);
  }
  console.error("[account]", error);
  return accountJson({ success: false, error: "Server error" }, 500);
}

/** Copies the Set-Cookie headers of a Better Auth reply onto ours */
export function copyCookies(from: Headers, to: NextResponse) {
  for (const cookie of from.getSetCookie()) to.headers.append("set-cookie", cookie);
  return to;
}

// Wrong passwords per address, so a password can't be guessed by brute force
const failures = new Map<string, { count: number; until: number }>();
const MAX_FAILURES = 5;
const LOCK_MS = 60_000;

const clientKey = (request: NextRequest) =>
  request.headers.get("x-forwarded-for")?.split(",")[0].trim() || request.ip || "local";

export function lockedOut(request: NextRequest) {
  const entry = failures.get(clientKey(request));
  return !!entry && entry.count >= MAX_FAILURES && entry.until > Date.now();
}

export function recordFailure(request: NextRequest) {
  const key = clientKey(request);
  const entry = failures.get(key);
  const count = entry && entry.until > Date.now() ? entry.count + 1 : 1;
  failures.set(key, { count, until: Date.now() + LOCK_MS });
}

export function clearFailures(request: NextRequest) {
  failures.delete(clientKey(request));
}
