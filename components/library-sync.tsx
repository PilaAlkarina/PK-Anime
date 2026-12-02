"use client";

import { useEffect } from "react";
import { useAccount } from "@/lib/library/account";
import { startCloudSync } from "@/lib/library/cloud-sync";

/** Syncs the library with the server's account while this device is signed in to it */
export function LibrarySync() {
  const account = useAccount();
  const userId = account?.pk.signedIn ? account.pk.userId : null;
  useEffect(() => (userId ? startCloudSync() : undefined), [userId]);
  return null;
}
