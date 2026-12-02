import { aniList } from "./anilist";
import { myAnimeList } from "./myanimelist";
import type { Tracker, TrackerId } from "./types";

export const TRACKERS: Record<TrackerId, Tracker> = {
  myanimelist: myAnimeList,
  anilist: aniList,
};

/** Providers the sign-in screens offer: only those with credentials configured */
export function configuredTrackers(): { id: TrackerId; name: string }[] {
  const configured: { id: TrackerId; name: string }[] = [];
  if (process.env.MAL_CLIENT_ID && process.env.MAL_CLIENT_SECRET) configured.push({ id: "myanimelist", name: "MyAnimeList" });
  if (process.env.ANILIST_CLIENT_ID && process.env.ANILIST_CLIENT_SECRET) configured.push({ id: "anilist", name: "AniList" });
  return configured;
}

export * from "./types";
