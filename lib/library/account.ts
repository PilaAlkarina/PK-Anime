import { useEffect, useSyncExternalStore } from "react";
import type { TrackerId } from "@/lib/trackers/types";
import { accountSignature, activeProfile } from "./profiles";

/** The server account signed in on this device */
export interface PkAccount {
  /** Whether any account exists yet; until one does, the first sign-up needs no invitation */
  exists: boolean;
  /** Whether this device is signed in to an account */
  signedIn: boolean;
  user: { name: string; image: string | null } | null;
  userId: string | null;
  /** What it signs in with; null until it has a password (made with a list service) */
  username: string | null;
  hasPassword: boolean;
  /** The first account, the one that invites the others */
  isOwner: boolean;
  /** List services linked to the account */
  links: { id: TrackerId; name: string; image: string | null; rowId: string }[];
  /** A linked service whose token stopped working: it has to be linked again */
  listBroken: boolean;
  /** The list is linked and works, but this profile doesn't use it (someone else's profile) */
  listOnOtherProfile: boolean;
}

/**
 * The list service the library syncs with on this device and profile, from /api/tracker/me.
 * `signedIn` means that list is in use here; the PK account itself is in `pk`.
 */
export interface Account {
  signedIn: boolean;
  provider: { id: TrackerId; name: string } | null;
  user: { name: string; image: string | null } | null;
  /** Services this server can link */
  providers: { id: TrackerId; name: string }[];
  pk: PkAccount;
}

/**
 * Whether the active profile uses the account's list. Profiles are for several people on one
 * TV: the first one takes the list unless told not to, and the others only once asked to, so
 * nobody else's episodes end up on it.
 */
function profileUsesList(signature: string) {
  const profile = activeProfile();
  if (profile.account === undefined) return profile.id === "main";
  return profile.account === signature;
}

const listeners = new Set<() => void>();
let account: Account | null = null;
let inFlight: Promise<Account | null> | null = null;

function set(next: Account | null) {
  account = next;
  listeners.forEach((l) => l());
}

export function refreshAccount() {
  inFlight ??= fetch("/api/tracker/me", { cache: "no-store" })
    .then((res) => res.json())
    .then((data) => {
      if (!data.success) {
        set(null);
        return null;
      }
      const signature = data.signedIn ? accountSignature(data) : null;
      const here = !!signature && profileUsesList(signature);
      const next: Account = {
        signedIn: here,
        provider: here ? data.provider : null,
        user: here ? data.user : null,
        providers: data.providers,
        pk: { ...data.pk, listOnOtherProfile: !!signature && !here },
      };
      set(next);
      return next;
    })
    .catch(() => null)
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

/** Whether the active profile syncs with the account's list, asking the server the first time */
export async function listInUse() {
  return !!(account ?? (await refreshAccount()))?.signedIn;
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** null until the first answer arrives; fetched once and shared by every screen */
export function useAccount() {
  const value = useSyncExternalStore(subscribe, () => account, () => null);
  useEffect(() => {
    if (!account) refreshAccount();
  }, []);
  return value;
}
