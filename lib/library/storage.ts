import { useSyncExternalStore } from "react";
import { profileKey } from "./profiles";
import { markChanged } from "./sync-dirty";

/**
 * localStorage-backed stores for per-device library state ("Mi lista", watch history,
 * preferences). Reads and writes never throw: private mode or blocked storage just
 * behaves like an empty store. Keys belong to the active profile (see profiles.ts).
 */

export function readJSON<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(profileKey(key));
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

export function writeJSON(key: string, value: unknown) {
  const stored = profileKey(key);
  try {
    localStorage.setItem(stored, JSON.stringify(value));
  } catch {}
  markChanged(stored);
}

// Every store, so values the sync brings in reach the screens
const reloaders = new Set<() => void>();

/** Drops every store's cached value and re-renders what reads them, after the sync wrote */
export function reloadStores() {
  reloaders.forEach((reload) => reload());
}

/**
 * `normalize` turns whatever is stored (null when nothing is) into a complete value, for
 * stores whose shape grows over time or that migrate older keys. Its result is cached, so
 * the hook sees a stable reference.
 */
export function createStore<T>(key: string, fallback: T, normalize?: (stored: unknown) => T) {
  const listeners = new Set<() => void>();
  let cached: T | undefined;

  const get = () => {
    if (cached === undefined) cached = normalize ? normalize(readJSON<unknown>(key, null)) : readJSON(key, fallback);
    return cached;
  };

  const set = (next: T) => {
    cached = next;
    writeJSON(key, next);
    listeners.forEach((l) => l());
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    // Another tab changed the same key
    const onStorage = (e: StorageEvent) => {
      if (e.key !== profileKey(key)) return;
      cached = undefined;
      listener();
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  };

  reloaders.add(() => {
    cached = undefined;
    listeners.forEach((l) => l());
  });

  // The server render and hydration see the fallback; the stored value arrives right after
  const useValue = () => useSyncExternalStore(subscribe, get, () => fallback);

  return { get, set, useValue };
}
