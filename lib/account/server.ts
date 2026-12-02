import type { NextRequest } from "next/server";
import { auth, authReady } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { countUsers, ownerId } from "./invites";
import { TRACKERS, type TrackerId } from "@/lib/trackers";

/**
 * The server side of the single PK account: who is signed in on a device, which list services
 * are linked to the account, and their access tokens.
 */

export interface AccountSession {
  user: { id: string; name: string; image: string | null };
  /** Set-Cookie headers from pushing the session's expiry forward, to pass on with the reply */
  setCookies: string[];
}

export async function getAccountSession(request: NextRequest): Promise<AccountSession | null> {
  await authReady();
  try {
    const result = await auth.api.getSession({ headers: request.headers, returnHeaders: true });
    const session = result.response;
    if (!session) return null;
    return {
      user: { id: session.user.id, name: session.user.name, image: session.user.image ?? null },
      setCookies: result.headers.getSetCookie(),
    };
  } catch {
    return null;
  }
}

/** Whether any account exists yet; until one does, the first sign-up needs no invitation */
export function accountExists() {
  return countUsers() > 0;
}

export function accountUsername(userId: string): string | null {
  const row = getDb().prepare("SELECT username, displayUsername FROM user WHERE id = ?").get(userId);
  return row?.username ? String(row.displayUsername || row.username) : null;
}

export const isOwner = (userId: string) => ownerId() === userId;

/** The session when the first account (which runs invitations and users) is signed in */
export async function getOwnerSession(request: NextRequest): Promise<AccountSession | null> {
  const session = await getAccountSession(request);
  return session && isOwner(session.user.id) ? session : null;
}

export interface LinkedService {
  /** The account row, which Better Auth's token endpoints take */
  rowId: string;
  providerId: TrackerId;
  /** The user's ID on the service */
  accountId: string;
  name: string;
  image: string | null;
}

export function linkedServices(userId: string): LinkedService[] {
  const rows = getDb()
    .prepare(
      `SELECT a.id, a.providerId, a.accountId, p.name, p.image FROM account a
       LEFT JOIN service_profile p ON p.provider_id = a.providerId AND p.account_id = a.accountId
       WHERE a.userId = ? ORDER BY a.createdAt`
    )
    .all(userId);
  return rows
    .filter((r) => String(r.providerId) in TRACKERS)
    .map((r) => ({
      rowId: String(r.id),
      providerId: r.providerId as TrackerId,
      accountId: String(r.accountId),
      name: r.name ? String(r.name) : String(r.providerId),
      image: r.image ? String(r.image) : null,
    }));
}

export function hasPassword(userId: string) {
  return !!getDb().prepare(`SELECT 1 FROM account WHERE userId = ? AND providerId = 'credential'`).get(userId);
}

/** The list the library syncs with: MyAnimeList when both are linked */
export function listService(userId: string): LinkedService | null {
  const services = linkedServices(userId);
  return services.find((s) => s.providerId === "myanimelist") ?? services[0] ?? null;
}

// One refresh at a time per account: MyAnimeList replaces the refresh token on every use, so
// two refreshes at once would leave one of them holding a dead token
const inFlight = new Map<string, Promise<string | null>>();

/** A valid access token for a linked service, refreshed (and saved) when it has expired */
export function accessTokenFor(userId: string, service: LinkedService): Promise<string | null> {
  const pending = inFlight.get(service.rowId);
  if (pending) return pending;
  const request = auth.api
    .getAccessToken({ body: { accountId: service.rowId, userId } })
    .then((token) => token.accessToken || null)
    .catch(() => null)
    .finally(() => inFlight.delete(service.rowId));
  inFlight.set(service.rowId, request);
  startTokenKeeper();
  return request;
}

const KEEPER_EVERY = 6 * 60 * 60 * 1000;
const REFRESH_WITHIN = 10 * 24 * 60 * 60 * 1000;

/**
 * MyAnimeList's refresh token dies a while after its last use, so a server left alone for a
 * month would lose the link. While the server runs, this refreshes every token that is close to
 * expiring, whether or not anyone is watching.
 */
function startTokenKeeper() {
  const g = globalThis as unknown as { pkTokenKeeper?: ReturnType<typeof setInterval> };
  if (g.pkTokenKeeper) return;
  const run = async () => {
    const soon = Date.now() + REFRESH_WITHIN;
    const rows = getDb()
      .prepare(`SELECT id, userId, accessTokenExpiresAt FROM account WHERE refreshToken IS NOT NULL AND providerId != 'credential'`)
      .all();
    for (const row of rows) {
      const expires = row.accessTokenExpiresAt ? new Date(row.accessTokenExpiresAt as string | number).getTime() : 0;
      if (expires > soon || inFlight.has(String(row.id))) continue;
      const id = String(row.id);
      const refresh = auth.api
        .refreshToken({ body: { accountId: id, userId: String(row.userId) } })
        .then((t) => t.accessToken || null)
        .catch((error) => {
          console.warn(`[account] Could not refresh the ${id} list token:`, error?.message || error);
          return null;
        })
        .finally(() => inFlight.delete(id));
      inFlight.set(id, refresh);
      await refresh;
    }
  };
  g.pkTokenKeeper = setInterval(() => void run().catch(() => {}), KEEPER_EVERY);
  // Don't hold the process open just for this
  (g.pkTokenKeeper as unknown as { unref?: () => void }).unref?.();
  void run().catch(() => {});
}

export function withCookies<T extends Response>(res: T, setCookies: string[] | undefined): T {
  for (const cookie of setCookies ?? []) res.headers.append("set-cookie", cookie);
  return res;
}
