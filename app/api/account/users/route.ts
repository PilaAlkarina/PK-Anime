import { NextRequest } from "next/server";
import { getOwnerSession } from "@/lib/account/server";
import { deleteUser, listUsers, revokeSessions, userExists } from "@/lib/account/users";
import { accountJson, isCrossSite } from "@/lib/account/http";

export const dynamic = "force-dynamic";

const forbidden = () => accountJson({ success: false, code: "NOT_OWNER", error: "Only the first account manages users" }, 403);

/** GET /api/account/users: every account, with its linked services, devices and last use */
export async function GET(request: NextRequest) {
  const session = await getOwnerSession(request);
  if (!session) return forbidden();
  return accountJson({ success: true, me: session.user.id, users: listUsers() });
}

/** The account a write is about: any but the first one's own */
async function target(request: NextRequest) {
  if (isCrossSite(request)) return { error: accountJson({ success: false, error: "Forbidden" }, 403) };
  const session = await getOwnerSession(request);
  if (!session) return { error: forbidden() };
  const { userId } = await request.json().catch(() => ({}));
  if (typeof userId !== "string" || !userExists(userId)) {
    return { error: accountJson({ success: false, code: "NO_USER", error: "No such account" }, 404) };
  }
  if (userId === session.user.id) {
    return { error: accountJson({ success: false, code: "OWN_ACCOUNT", error: "Not on your own account" }, 400) };
  }
  return { userId };
}

/** POST /api/account/users { userId }: signs that account out on every device */
export async function POST(request: NextRequest) {
  const { error, userId } = await target(request);
  if (error) return error;
  revokeSessions(userId);
  return accountJson({ success: true });
}

/** DELETE /api/account/users { userId }: deletes that account and its synced library */
export async function DELETE(request: NextRequest) {
  const { error, userId } = await target(request);
  if (error) return error;
  deleteUser(userId);
  return accountJson({ success: true });
}
