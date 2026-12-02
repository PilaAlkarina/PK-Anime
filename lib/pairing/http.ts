import QRCode from "qrcode";
import { NextResponse, type NextRequest } from "next/server";
import { isSecure, requestOrigin } from "@/lib/request-origin";
import type { SessionCookie } from "./store";

export { isCrossSite } from "@/lib/request-origin";

// Better Auth's cookies with the default prefix: the session, and the cached copy and account
// cookies of the cookie-only sign-in of earlier versions, to clear them
const SESSION_COOKIE = /^(__Secure-)?better-auth\.(session_token|session_data|account_data)(\.\d+)?$/;
// Matches session.expiresIn in lib/auth.ts; the database keeps pushing the session itself forward
const SESSION_MAX_AGE = 365 * 24 * 60 * 60;

export function pairJson(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function linkUrl(request: NextRequest, code: string) {
  return `${requestOrigin(request)}/link?code=${code}`;
}

export function qrSvg(text: string) {
  return QRCode.toString(text, { type: "svg", margin: 1, errorCorrectionLevel: "M" });
}

export function readSessionCookies(request: NextRequest): SessionCookie[] {
  return request.cookies
    .getAll()
    .filter((c) => SESSION_COOKIE.test(c.name))
    .map(({ name, value }) => ({ name, value }));
}

/** Gives the TV the phone's session: the same cookie, so both devices share one PK session */
export function applySessionCookies(request: NextRequest, res: NextResponse, cookies: SessionCookie[]) {
  const secure = isSecure(request);
  // Chunks left from an earlier session on the TV would corrupt the new one
  for (const old of request.cookies.getAll()) {
    if (SESSION_COOKIE.test(old.name) && !cookies.some((c) => c.name === old.name)) {
      res.cookies.set(old.name, "", { path: "/", maxAge: 0 });
    }
  }
  let applied = 0;
  for (const cookie of cookies) {
    // __Secure- cookies can only be set over HTTPS
    if (cookie.name.startsWith("__Secure-") && !secure) continue;
    res.cookies.set(cookie.name, cookie.value, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure,
      maxAge: SESSION_MAX_AGE,
    });
    applied++;
  }
  return applied;
}
