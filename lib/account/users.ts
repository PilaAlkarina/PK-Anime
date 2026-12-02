import { getDb, transaction } from "@/lib/db";
import type { TrackerId } from "@/lib/trackers/types";

/** The accounts on the server, for the first account's Usuarios page */

export interface UserSummary {
  id: string;
  name: string;
  username: string | null;
  image: string | null;
  createdAt: string;
  /** Services linked to it */
  services: TrackerId[];
  /** Devices signed in to it now (sessions not expired) */
  devices: number;
  /** When one of its devices was last used (sessions move forward once a day), ISO */
  lastSeen: string | null;
  /** Who invited it; null for the first account */
  invitedBy: string | null;
}

export function listUsers(): UserSummary[] {
  const db = getDb();
  const now = new Date().toISOString();
  const users = db
    .prepare(
      `SELECT u.id, u.name, u.username, u.displayUsername, u.image, u.createdAt,
         (SELECT COUNT(*) FROM session s WHERE s.userId = u.id AND s.expiresAt > ?) AS devices,
         (SELECT MAX(s.updatedAt) FROM session s WHERE s.userId = u.id) AS lastSeen,
         (SELECT c.name FROM invite i JOIN user c ON c.id = i.created_by WHERE i.used_by = u.id LIMIT 1) AS invitedBy
       FROM user u ORDER BY u.createdAt`
    )
    .all(now);
  const services = db.prepare("SELECT userId, providerId FROM account WHERE providerId IN ('myanimelist', 'anilist')").all();
  return users.map((u) => ({
    id: String(u.id),
    name: String(u.name),
    username: u.username ? String(u.displayUsername || u.username) : null,
    image: u.image ? String(u.image) : null,
    createdAt: String(u.createdAt),
    services: services.filter((s) => s.userId === u.id).map((s) => s.providerId as TrackerId),
    devices: Number(u.devices) || 0,
    lastSeen: u.lastSeen ? String(u.lastSeen) : null,
    invitedBy: u.invitedBy ? String(u.invitedBy) : null,
  }));
}

export function userExists(userId: string) {
  return !!getDb().prepare("SELECT 1 FROM user WHERE id = ?").get(userId);
}

/** Signs the account out everywhere */
export function revokeSessions(userId: string) {
  getDb().prepare("DELETE FROM session WHERE userId = ?").run(userId);
}

/**
 * Deletes the account: its sessions, sign-in methods and linked services (their tokens), and its
 * synced library. Its lists on MyAnimeList or AniList stay as they are, and so does what its
 * devices keep in their own storage.
 */
export function deleteUser(userId: string) {
  transaction((db) => {
    db.prepare("DELETE FROM session WHERE userId = ?").run(userId);
    db.prepare("DELETE FROM account WHERE userId = ?").run(userId);
    db.prepare("DELETE FROM library_item WHERE user_id = ?").run(userId);
    db.prepare("UPDATE invite SET used_by = NULL WHERE used_by = ?").run(userId);
    db.prepare("DELETE FROM invite WHERE created_by = ? AND used_at IS NULL").run(userId);
    db.prepare("DELETE FROM user WHERE id = ?").run(userId);
  });
}
