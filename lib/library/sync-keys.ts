/**
 * What the library syncs with the server's account (lib/library/cloud-sync.ts), and how two
 * versions of the same key are merged when two devices changed it at once. Shared by the
 * browser and the sync route, so it imports nothing from either side.
 *
 * Keys are the browser's storage keys, profile suffix included ("pk_library_history::ab12cd"),
 * so every profile syncs on its own.
 */

/** The profiles themselves (names and colors); which one is active stays on each device */
export const PROFILES_KEY = "pk_profiles";
const PROGRESS_PREFIX = "anime_progress:";
const SYNCED = new Set([
  "pk_library_entries",
  "pk_library_history",
  "pk_resume_hidden",
  "pk_my_list_view",
  "pk_recent_searches",
  "pk_schedule_view",
  "pk_playback_prefs",
]);
export const MAX_VALUE_LENGTH = 2_000_000;

/** The key without its profile suffix */
export const baseKey = (key: string) => key.split("::")[0];

export function isSyncedKey(key: string) {
  if (key === PROFILES_KEY) return true;
  const base = baseKey(key);
  return SYNCED.has(base) || (base.startsWith(PROGRESS_PREFIX) && base.length < 80);
}

const HISTORY_MAX = 50;

type Timed = { updatedAt?: number | null };
const time = (v: Timed | null | undefined) => Number(v?.updatedAt) || 0;

/** Every item of both lists by `id`, the newer one when both have it, newest first */
function unionBy<T extends Timed>(a: T[], b: T[], id: (item: T) => unknown, max = Infinity): T[] {
  const byId = new Map<unknown, T>();
  for (const item of [...a, ...b]) {
    const key = id(item);
    const seen = byId.get(key);
    if (!seen || time(item) > time(seen)) byId.set(key, item);
  }
  return Array.from(byId.values())
    .sort((x, y) => time(y) - time(x))
    .slice(0, max);
}

interface SyncedProfiles {
  profiles: { id: string }[];
  /** IDs of profiles removed on some device, so another one doesn't bring them back */
  removed?: string[];
}

function mergeProfiles(newer: SyncedProfiles, older: SyncedProfiles): SyncedProfiles {
  const removed = Array.from(new Set([...(newer.removed ?? []), ...(older.removed ?? [])]));
  const ids = new Set(newer.profiles.map((p) => p.id));
  const profiles = [...newer.profiles, ...older.profiles.filter((p) => !ids.has(p.id))].filter(
    (p) => p.id === "main" || !removed.includes(p.id)
  );
  return { profiles, removed };
}

const parse = (value: string) => {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
};

/**
 * One value from two versions of `key` changed apart (`aTime` and `bTime` are when each was
 * changed, 0 when unknown). Lists are joined, an episode's progress keeps the latest viewing,
 * and anything else keeps the most recent change. null is a deleted key.
 */
export function mergeValues(key: string, a: string | null, aTime: number, b: string | null, bTime: number): string | null {
  const [newer, older] = bTime > aTime ? [b, a] : [a, b];
  if (newer === null || older === null) return newer;
  const x = parse(newer);
  const y = parse(older);
  if (x === null || y === null) return newer;
  const base = baseKey(key);

  if (key === PROFILES_KEY && Array.isArray(x.profiles) && Array.isArray(y.profiles)) {
    return JSON.stringify(mergeProfiles(x, y));
  }
  if (base.startsWith(PROGRESS_PREFIX)) return time(y) > time(x) ? older : newer;
  if (Array.isArray(x) && Array.isArray(y)) {
    if (base === "pk_library_history") return JSON.stringify(unionBy(x, y, (e) => e?.anime?.id, HISTORY_MAX));
    if (base === "pk_library_entries") return JSON.stringify(unionBy(x, y, (e) => e?.anime?.id));
  }
  if (base === "pk_resume_hidden" && typeof x === "object" && typeof y === "object") {
    const merged: Record<string, number> = { ...y };
    for (const [id, until] of Object.entries(x as Record<string, number>)) merged[id] = Math.max(Number(until) || 0, Number(merged[id]) || 0);
    return JSON.stringify(merged);
  }
  return newer;
}
