import { NextRequest } from "next/server";
import { configuredTrackers, TRACKERS } from "@/lib/trackers";
import { trackerJson } from "@/lib/trackers/session";
import {
  accessTokenFor,
  accountExists,
  accountUsername,
  getAccountSession,
  hasPassword,
  isOwner,
  linkedServices,
  listService,
} from "@/lib/account/server";

export const dynamic = "force-dynamic";

/**
 * GET /api/tracker/me: the PK account on this device, the list services linked to it, the one
 * the library syncs with (`provider` and `user`, set when its token works) and the services
 * this server can link
 */
export async function GET(request: NextRequest) {
  const session = await getAccountSession(request);
  const services = session ? linkedServices(session.user.id) : [];
  const list = session ? listService(session.user.id) : null;
  const token = session && list ? await accessTokenFor(session.user.id, list) : null;

  const res = trackerJson(null, {
    success: true,
    signedIn: !!token,
    provider: token && list ? { id: list.providerId, name: TRACKERS[list.providerId].name } : null,
    user: token && list ? { name: list.name, image: list.image } : null,
    providers: configuredTrackers(),
    pk: {
      exists: !!session || accountExists(),
      signedIn: !!session,
      user: session ? { name: session.user.name, image: session.user.image } : null,
      userId: session?.user.id ?? null,
      username: session ? accountUsername(session.user.id) : null,
      hasPassword: session ? hasPassword(session.user.id) : false,
      // The first account, which invites the others
      isOwner: session ? isOwner(session.user.id) : false,
      links: services.map((s) => ({ id: s.providerId, name: s.name, image: s.image, rowId: s.rowId })),
      // Linked, but its token no longer works (MyAnimeList's dies after a month without use)
      listBroken: !!list && !token,
    },
  });
  for (const cookie of session?.setCookies ?? []) res.headers.append("set-cookie", cookie);
  return res;
}
