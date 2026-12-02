import { NextRequest } from "next/server";
import { getOwnerSession } from "@/lib/account/server";
import { createInvite, inviteHistory, revokeInvite } from "@/lib/account/invites";
import { accountJson, isCrossSite } from "@/lib/account/http";
import { requestOrigin } from "@/lib/request-origin";
import { qrSvg } from "@/lib/pairing/http";

export const dynamic = "force-dynamic";

const forbidden = () => accountJson({ success: false, code: "NOT_OWNER", error: "Only the first account invites" }, 403);

const inviteUrl = (request: NextRequest, code: string) => `${requestOrigin(request)}/invite/${code}`;

/**
 * GET /api/account/invites: invitations still waiting (with their link and a QR of it), and those
 * used or expired in the last month
 */
export async function GET(request: NextRequest) {
  if (!(await getOwnerSession(request))) return forbidden();
  const invites = await Promise.all(
    inviteHistory().map(async (invite) =>
      invite.status === "pending"
        ? { ...invite, url: inviteUrl(request, invite.code), qr: await qrSvg(inviteUrl(request, invite.code)) }
        : invite
    )
  );
  return accountJson({ success: true, invites });
}

/** POST /api/account/invites: a new invitation, good once for a week */
export async function POST(request: NextRequest) {
  if (isCrossSite(request)) return accountJson({ success: false, error: "Forbidden" }, 403);
  const session = await getOwnerSession(request);
  if (!session) return forbidden();
  const invite = createInvite(session.user.id);
  return accountJson({ success: true, invite: { ...invite, url: inviteUrl(request, invite.code) } });
}

/** DELETE /api/account/invites { code }: withdraws an invitation */
export async function DELETE(request: NextRequest) {
  if (isCrossSite(request)) return accountJson({ success: false, error: "Forbidden" }, 403);
  if (!(await getOwnerSession(request))) return forbidden();
  const { code } = await request.json().catch(() => ({}));
  revokeInvite(String(code ?? ""));
  return accountJson({ success: true });
}
