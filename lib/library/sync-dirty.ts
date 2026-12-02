import { isSyncedKey } from "./sync-keys";

/**
 * Keys this device changed since its last sync with the server, and when ("pk_sync_dirty", shared
 * by the tabs and the player's frame). Kept apart from the rest of the sync state because the
 * player writes here every few seconds.
 */
export const DIRTY_KEY = "pk_sync_dirty";

export function readDirty(): Record<string, number> {
  try {
    return JSON.parse(localStorage.getItem(DIRTY_KEY) || "{}") || {};
  } catch {
    return {};
  }
}

export function writeDirty(dirty: Record<string, number>) {
  try {
    if (Object.keys(dirty).length === 0) localStorage.removeItem(DIRTY_KEY);
    else localStorage.setItem(DIRTY_KEY, JSON.stringify(dirty));
  } catch {}
}

const listeners = new Set<() => void>();

/** Lets the sync know `storageKey` changed here; call it after writing the key */
export function markChanged(storageKey: string, at = Date.now()) {
  if (!isSyncedKey(storageKey)) return;
  const dirty = readDirty();
  dirty[storageKey] = at;
  writeDirty(dirty);
  listeners.forEach((l) => l());
}

export function onLocalChange(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
