import { reloadStores } from "./storage";
import { applySyncedProfiles, profilesSyncValue, resetProfiles } from "./profiles";
import { isSyncedKey, PROFILES_KEY } from "./sync-keys";
import { onLocalChange, readDirty, writeDirty } from "./sync-dirty";

/**
 * Keeps this device's library (the keys in sync-keys.ts) in step with the server's account. The
 * browser storage stays the working copy, so the library works the same offline or signed out;
 * signed in, every change goes up a few seconds later and other devices' changes come down when
 * the library opens, comes back to the front, or every couple of minutes.
 *
 * Each round pulls what changed on the server since the last one, then pushes what changed
 * here, telling the server which revision of each key it had: one changed elsewhere meanwhile is
 * merged there instead of overwritten. The first account to sign in on a device takes what the
 * device already had; signing in with another one afterwards replaces it, so libraries don't mix.
 */

const STATE_KEY = "pk_sync";
const PUSH_AFTER = 5_000;
const EVERY = 2 * 60_000;
const PUSH_BATCH = 200;

interface SyncState {
  /** The account this device last synced with; another one starts over */
  userId: string | null;
  /** The server revision this device has everything up to */
  cursor: number;
  /** The revision of each key as this device last had it */
  revs: Record<string, number>;
}

function readState(): SyncState {
  try {
    const stored = JSON.parse(localStorage.getItem(STATE_KEY) || "null");
    if (stored && typeof stored.cursor === "number") return stored;
  } catch {}
  return { userId: null, cursor: 0, revs: {} };
}

function writeState(state: SyncState) {
  try {
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
  } catch {}
}

const readLocal = (key: string) => {
  if (key === PROFILES_KEY) return profilesSyncValue();
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

function writeLocal(key: string, value: string | null) {
  if (key === PROFILES_KEY) return applySyncedProfiles(value);
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {}
}

/** Every synced key this device holds, for the first sync with an account */
function localKeys(): string[] {
  const keys = [PROFILES_KEY];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key !== PROFILES_KEY && isSyncedKey(key)) keys.push(key);
    }
  } catch {}
  return keys;
}

/** Drops this device's copy of the library (another account's), changes not sent included */
function clearLocal() {
  for (const key of localKeys()) {
    if (key === PROFILES_KEY) resetProfiles();
    else writeLocal(key, null);
  }
  writeDirty({});
}

type Pulled = { key: string; value: string | null; rev: number };

async function getJSON(url: string, init?: RequestInit) {
  const res = await fetch(url, { cache: "no-store", ...init });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`sync ${res.status}`);
  return res.json();
}

/** One round; false when signed out */
async function round(): Promise<boolean> {
  let state = readState();
  let changed = false;

  // Pull
  for (;;) {
    const page = await getJSON(`/api/library/sync?since=${state.cursor}`);
    if (!page) return false;
    if (page.userId !== state.userId) {
      if (state.userId === null) {
        // The first account on this device: offer everything it has, dated 0 so that for
        // settings the account's own values win over this device's defaults
        const dirty = readDirty();
        for (const key of localKeys()) dirty[key] ??= 0;
        writeDirty(dirty);
      } else {
        // Someone else's account: what's here is the previous one's, so it goes before
        // this one's library comes down, instead of mixing into it
        clearLocal();
        changed = true;
      }
      state = { userId: page.userId, cursor: 0, revs: {} };
      writeState(state);
      continue;
    }
    const dirty = readDirty();
    for (const item of page.items as Pulled[]) {
      // Changed here too: keep the old revision, so the push below has the server merge them
      if (item.key in dirty) continue;
      if (readLocal(item.key) !== item.value) {
        writeLocal(item.key, item.value);
        changed = true;
      }
      state.revs[item.key] = item.rev;
    }
    state.cursor = page.cursor;
    writeState(state);
    if (!page.more) break;
  }

  // Push
  for (;;) {
    const dirty = readDirty();
    const keys = Object.keys(dirty).slice(0, PUSH_BATCH);
    if (keys.length === 0) break;
    const sent = keys.map((key) => ({ key, value: readLocal(key), baseRev: state.revs[key] ?? 0, updatedAt: dirty[key] }));
    const result = await getJSON("/api/library/sync", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ items: sent }),
    });
    if (!result) return false;
    const now = readDirty();
    for (const [i, item] of (result.items as Pulled[]).entries()) {
      // Changed again while this was on its way: it goes up in the next batch
      if (now[item.key] !== dirty[item.key]) continue;
      if (item.value !== sent[i].value) {
        writeLocal(item.key, item.value);
        changed = true;
      }
      state.revs[item.key] = item.rev;
      delete now[item.key];
    }
    writeDirty(now);
    writeState(state);
  }

  if (changed) reloadStores();
  return true;
}

let running: Promise<boolean> | null = null;
let again = false;

/** Runs a round now, or right after the one under way */
export function syncNow(): Promise<boolean> {
  if (running) {
    again = true;
    return running;
  }
  running = round()
    .catch((error) => {
      console.warn("[sync]", error);
      return true;
    })
    .finally(() => {
      running = null;
      if (again) {
        again = false;
        void syncNow();
      }
    });
  return running;
}

let pushTimer: ReturnType<typeof setTimeout> | null = null;

/**
 * Starts syncing on this page while the PK account is signed in; returns the cleanup. Local
 * changes go up a few seconds after the first one (the player saves every few seconds, so this
 * mustn't wait for a quiet moment).
 */
export function startCloudSync(): () => void {
  let signedIn = true;
  const run = () => {
    if (document.visibilityState === "hidden") return;
    void syncNow().then((ok) => {
      signedIn = ok;
    });
  };
  const offChange = onLocalChange(() => {
    if (!signedIn || pushTimer) return;
    pushTimer = setTimeout(() => {
      pushTimer = null;
      run();
    }, PUSH_AFTER);
  });
  const timer = setInterval(run, EVERY);
  document.addEventListener("visibilitychange", run);
  run();
  return () => {
    offChange();
    clearInterval(timer);
    document.removeEventListener("visibilitychange", run);
    if (pushTimer) clearTimeout(pushTimer);
    pushTimer = null;
  };
}
