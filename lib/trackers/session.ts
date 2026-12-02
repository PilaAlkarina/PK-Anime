import { NextResponse, type NextRequest } from "next/server";
import { resolveFromAniListId, resolveFromMalId } from "@/lib/anime-resolver";
import { accessTokenFor, getAccountSession, listService } from "@/lib/account/server";
import { TRACKERS } from "./index";
import type { Tracker, TrackerIds } from "./types";

export interface TrackerSession {
  tracker: Tracker;
  accessToken: string;
  /** The account on the list service */
  user: { name: string; image: string | null };
  /** The user's ID on the service, to skip asking (AniList) */
  remoteUserId: number | null;
  /** Set-Cookie headers from pushing the session's expiry forward, to be passed on with the reply */
  setCookies: string[];
}

/**
 * The list service linked to the PK account signed in on this device, with a valid access
 * token; null when signed out or with no service linked. The token comes from the database,
 * refreshed there when it has expired.
 */
export async function getTrackerSession(request: NextRequest): Promise<TrackerSession | null> {
  const session = await getAccountSession(request);
  if (!session) return null;
  const service = listService(session.user.id);
  if (!service) return null;
  const accessToken = await accessTokenFor(session.user.id, service);
  if (!accessToken) return null;
  return {
    tracker: TRACKERS[service.providerId],
    accessToken,
    user: { name: service.name, image: service.image },
    remoteUserId: service.providerId === "anilist" ? Number(service.accountId) || null : null,
    setCookies: session.setCookies,
  };
}

/** Private JSON reply that carries any refreshed token cookie */
export function trackerJson(session: TrackerSession | null, body: Record<string, unknown>, status = 200) {
  const res = NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
  for (const cookie of session?.setCookies ?? []) res.headers.append("set-cookie", cookie);
  return res;
}

export function notSignedIn() {
  return trackerJson(null, { success: false, code: "NOT_SIGNED_IN", error: "Not signed in to a list service" }, 401);
}

// Session cookies are SameSite=Lax, but writes reject cross-site callers explicitly as well
export { isCrossSite } from "@/lib/request-origin";

/** Fills in the ID the tracker needs (MAL or AniList) from the one the caller sent */
export async function resolveTrackerIds(tracker: Tracker, ids: TrackerIds): Promise<TrackerIds> {
  if (tracker.idKind === "mal" && !ids.malId && ids.anilistId) {
    return { ...ids, malId: (await resolveFromAniListId(ids.anilistId))?.malId ?? null };
  }
  if (tracker.idKind === "anilist" && !ids.anilistId && ids.malId) {
    return { ...ids, anilistId: (await resolveFromMalId(ids.malId))?.anilistId ?? null };
  }
  return ids;
}

export function parseIds(body: { anilistId?: unknown; malId?: unknown }): TrackerIds {
  const anilistId = Number(body.anilistId);
  const malId = Number(body.malId);
  return {
    anilistId: Number.isInteger(anilistId) && anilistId > 0 ? anilistId : null,
    malId: Number.isInteger(malId) && malId > 0 ? malId : null,
  };
}
