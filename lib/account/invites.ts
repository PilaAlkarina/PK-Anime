import { randomInt } from "node:crypto";
import { getDb } from "@/lib/db";

/**
 * Invitations: the first account (the owner) is made freely, and every other one needs a code
 * the owner made. A code works once and for a week. lib/auth.ts checks it when a user is about
 * to be created, whichever way they sign up (password or a list service).
 */

const INVITE_DAYS = 7;
// No 0/O or 1/I/L, to read it out or type it with a remote
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTUVWXYZ";
const CODE_LENGTH = 10;
/** Carries the code through a list service's sign-in, which leaves the site and comes back */
export const INVITE_COOKIE = "pk_invite";
/** Carries the code on the server's own sign-up call */
export const INVITE_HEADER = "x-pk-invite";

export function countUsers() {
  return Number(getDb().prepare("SELECT COUNT(*) AS n FROM user").get()?.n) || 0;
}

export function ownerId(): string | null {
  const row = getDb().prepare("SELECT id FROM user ORDER BY createdAt LIMIT 1").get();
  return row ? String(row.id) : null;
}

export interface Invite {
  code: string;
  createdAt: number;
  expiresAt: number;
}

export function normalizeCode(code: unknown) {
  return typeof code === "string" ? code.replace(/[\s-]/g, "").toUpperCase().slice(0, 32) : "";
}

export function createInvite(createdBy: string): Invite {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) code += ALPHABET[randomInt(ALPHABET.length)];
  const now = Date.now();
  const invite = { code, createdAt: now, expiresAt: now + INVITE_DAYS * 24 * 60 * 60 * 1000 };
  getDb()
    .prepare("INSERT INTO invite (code, created_by, created_at, expires_at) VALUES (?, ?, ?, ?)")
    .run(invite.code, createdBy, invite.createdAt, invite.expiresAt);
  return invite;
}

export interface InviteRecord extends Invite {
  status: "pending" | "used" | "expired";
  usedAt: number | null;
  /** The account it made */
  usedBy: { name: string; username: string | null } | null;
}

const HISTORY_DAYS = 30;

/** Pending invitations, and those used or expired in the last month, newest first */
export function inviteHistory(): InviteRecord[] {
  const now = Date.now();
  return getDb()
    .prepare(
      `SELECT i.code, i.created_at, i.expires_at, i.used_at, u.name, u.displayUsername, u.username
       FROM invite i LEFT JOIN user u ON u.id = i.used_by
       WHERE (i.used_at IS NULL AND i.expires_at > ?) OR COALESCE(i.used_at, i.expires_at) > ?
       ORDER BY i.created_at DESC`
    )
    .all(now, now - HISTORY_DAYS * 24 * 60 * 60 * 1000)
    .map((r) => ({
      code: String(r.code),
      createdAt: Number(r.created_at),
      expiresAt: Number(r.expires_at),
      usedAt: r.used_at === null ? null : Number(r.used_at),
      status: r.used_at !== null ? "used" : Number(r.expires_at) > now ? "pending" : "expired",
      usedBy: r.name ? { name: String(r.name), username: r.username ? String(r.displayUsername || r.username) : null } : null,
    }));
}

/** Who made an invitation that can still be used, for the sign-up page; null when it can't */
export function inviteDetails(code: string): { inviter: string; expiresAt: number } | null {
  const row = getDb()
    .prepare(
      `SELECT i.expires_at, u.name FROM invite i LEFT JOIN user u ON u.id = i.created_by
       WHERE i.code = ? AND i.used_at IS NULL AND i.expires_at > ?`
    )
    .get(normalizeCode(code), Date.now());
  return row ? { inviter: row.name ? String(row.name) : "", expiresAt: Number(row.expires_at) } : null;
}

/** Notes the account an invitation made, once Better Auth has created it */
export function markInviteUsedBy(code: string, userId: string) {
  getDb()
    .prepare("UPDATE invite SET used_by = ? WHERE code = ? AND used_at IS NOT NULL AND used_by IS NULL")
    .run(userId, normalizeCode(code));
}

export function revokeInvite(code: string) {
  getDb().prepare("DELETE FROM invite WHERE code = ? AND used_at IS NULL").run(normalizeCode(code));
}

export function inviteValid(code: string) {
  return !!getDb()
    .prepare("SELECT 1 FROM invite WHERE code = ? AND used_at IS NULL AND expires_at > ?")
    .get(normalizeCode(code), Date.now());
}

/** Uses up the code; false when it doesn't exist, was used or expired. Atomic, so a code makes one account */
export function consumeInvite(code: string) {
  const result = getDb()
    .prepare("UPDATE invite SET used_at = ? WHERE code = ? AND used_at IS NULL AND expires_at > ?")
    .run(Date.now(), normalizeCode(code), Date.now());
  return Number(result.changes) === 1;
}

/** The invitation a sign-up request carries: our header, or the cookie set before a list sign-in */
export function inviteFromHeaders(headers: Headers | null | undefined): string {
  if (!headers) return "";
  const header = headers.get(INVITE_HEADER);
  if (header) return normalizeCode(header);
  const cookie = headers.get("cookie")?.match(new RegExp(`(?:^|;\\s*)${INVITE_COOKIE}=([^;]+)`));
  return cookie ? normalizeCode(decodeURIComponent(cookie[1])) : "";
}
