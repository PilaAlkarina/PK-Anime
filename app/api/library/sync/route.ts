import { NextRequest, NextResponse } from "next/server";
import { getAccountSession, withCookies } from "@/lib/account/server";
import { getDb, transaction } from "@/lib/db";
import { isCrossSite } from "@/lib/request-origin";
import { isSyncedKey, MAX_VALUE_LENGTH, mergeValues } from "@/lib/library/sync-keys";

export const dynamic = "force-dynamic";

const PAGE = 1000;
const MAX_PUSH = 500;

function json(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

const notSignedIn = () => json({ success: false, code: "NOT_SIGNED_IN", error: "Not signed in" }, 401);

/**
 * GET /api/library/sync?since=<rev>: what changed in the account's library after `since`, oldest
 * first, a page at a time (`more` when there's another)
 */
export async function GET(request: NextRequest) {
  const session = await getAccountSession(request);
  if (!session) return notSignedIn();
  const since = Math.max(0, Number(request.nextUrl.searchParams.get("since")) || 0);
  const rows = getDb()
    .prepare("SELECT key, value, rev FROM library_item WHERE user_id = ? AND rev > ? ORDER BY rev LIMIT ?")
    .all(session.user.id, since, PAGE);
  const items = rows.map((r) => ({ key: String(r.key), value: r.value === null ? null : String(r.value), rev: Number(r.rev) }));
  return withCookies(
    json({
      success: true,
      userId: session.user.id,
      items,
      cursor: items.length ? items[items.length - 1].rev : since,
      more: items.length === PAGE,
    }),
    session.setCookies
  );
}

interface PushItem {
  key: string;
  value: string | null;
  /** The revision the device last had for this key: a newer one means someone else changed it */
  baseRev: number;
  /** When the device changed it (0 when unknown), for keys where the latest change wins */
  updatedAt: number;
}

function parseItems(body: unknown): PushItem[] | null {
  const items = (body as { items?: unknown })?.items;
  if (!Array.isArray(items) || items.length > MAX_PUSH) return null;
  const parsed: PushItem[] = [];
  for (const item of items) {
    const { key, value, baseRev, updatedAt } = item ?? {};
    if (typeof key !== "string" || !isSyncedKey(key)) return null;
    if (value !== null && (typeof value !== "string" || value.length > MAX_VALUE_LENGTH)) return null;
    parsed.push({ key, value, baseRev: Number(baseRev) || 0, updatedAt: Number(updatedAt) || 0 });
  }
  return parsed;
}

/**
 * POST /api/library/sync { items: [{ key, value, baseRev, updatedAt }] }: saves what the device
 * changed. A key nobody else touched since `baseRev` takes the device's value as is (removals
 * included); one changed elsewhere meanwhile is merged (lib/library/sync-keys.ts). Answers with
 * what each key holds now and its revision.
 */
export async function POST(request: NextRequest) {
  if (isCrossSite(request)) return json({ success: false, error: "Forbidden" }, 403);
  const session = await getAccountSession(request);
  if (!session) return notSignedIn();
  const items = parseItems(await request.json().catch(() => null));
  if (!items) return json({ success: false, error: "Invalid items" }, 400);

  const userId = session.user.id;
  const saved = transaction((db) => {
    let rev = Number(db.prepare("SELECT COALESCE(MAX(rev), 0) AS rev FROM library_item WHERE user_id = ?").get(userId)?.rev);
    const read = db.prepare("SELECT value, rev, updated_at FROM library_item WHERE user_id = ? AND key = ?");
    const write = db.prepare(
      `INSERT INTO library_item (user_id, key, value, rev, updated_at) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT (user_id, key) DO UPDATE SET value = excluded.value, rev = excluded.rev, updated_at = excluded.updated_at`
    );
    return items.map((item) => {
      const row = read.get(userId, item.key);
      const current = row ? (row.value === null ? null : String(row.value)) : undefined;
      const value =
        current === undefined || Number(row!.rev) <= item.baseRev
          ? item.value
          : mergeValues(item.key, current, Number(row!.updated_at), item.value, item.updatedAt);
      if (current !== undefined && value === current) return { key: item.key, value, rev: Number(row!.rev) };
      rev += 1;
      write.run(userId, item.key, value, rev, Math.max(item.updatedAt, Number(row?.updated_at) || 0));
      return { key: item.key, value, rev };
    });
  });
  return withCookies(json({ success: true, items: saved }), session.setCookies);
}
