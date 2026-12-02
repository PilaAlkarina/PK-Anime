import fs from "node:fs";
import path from "node:path";

/**
 * The server's own database: one SQLite file with the PK account (Better Auth's tables, with
 * the MyAnimeList and AniList tokens) and the library each device syncs (lib/library/cloud-sync).
 *
 * It lives in data/ at the project root, outside the build folders, so deploys and rollbacks
 * keep it; PK_DB_PATH moves it. `npm run dev` and `npm run serve` share it, which SQLite's WAL
 * mode allows.
 */

/** The parts of node:sqlite used here (the installed @types/node predates it) */
export interface SqliteStatement {
  run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  get(...params: unknown[]): Record<string, unknown> | undefined;
  all(...params: unknown[]): Record<string, unknown>[];
}
export interface SqliteDatabase {
  exec(sql: string): void;
  prepare(sql: string): SqliteStatement;
  close(): void;
}

const DB_PATH = process.env.PK_DB_PATH || path.join(process.cwd(), "data", "pk.db");
// `next build` loads the routes in several processes at once to collect page data: they get a
// database of their own in memory, so none of them creates or locks the real file
const BUILDING = process.env.NEXT_PHASE === "phase-production-build";

function open(): SqliteDatabase {
  if (!BUILDING) fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
  // Loaded at run time: node:sqlite is newer than the bundler's list of Node built-ins
  const getBuiltin = (process as unknown as { getBuiltinModule(id: string): any }).getBuiltinModule;
  const { DatabaseSync } = getBuiltin("node:sqlite");
  const db: SqliteDatabase = new DatabaseSync(BUILDING ? ":memory:" : DB_PATH);
  // The wait first: switching to WAL needs the file to itself, and dev and serve may share it
  db.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");
  db.exec(`
    -- One row per synced storage key ("pk_library_history", "anime_progress:ani:1535:4::abc12"...);
    -- value null once deleted. rev grows with every write, for "what changed since"
    CREATE TABLE IF NOT EXISTS library_item (
      user_id TEXT NOT NULL,
      key TEXT NOT NULL,
      value TEXT,
      rev INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (user_id, key)
    );
    CREATE INDEX IF NOT EXISTS library_item_rev ON library_item (user_id, rev);
    -- Sign-up is by invitation once the first account exists: single-use codes the owner makes
    CREATE TABLE IF NOT EXISTS invite (
      code TEXT PRIMARY KEY,
      created_by TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL,
      used_at INTEGER,
      -- The account it made, once that account exists
      used_by TEXT
    );
    -- Who the linked list account is on its service, saved when it's linked or signed in with
    CREATE TABLE IF NOT EXISTS service_profile (
      provider_id TEXT NOT NULL,
      account_id TEXT NOT NULL,
      name TEXT NOT NULL,
      image TEXT,
      PRIMARY KEY (provider_id, account_id)
    );
  `);
  return db;
}

// One connection per process, kept across dev reloads
const globalForDb = globalThis as unknown as { pkDb?: SqliteDatabase };

export function getDb(): SqliteDatabase {
  globalForDb.pkDb ??= open();
  return globalForDb.pkDb;
}

/** Runs `fn` in a write transaction, so a read-then-write can't interleave with another one */
export function transaction<T>(fn: (db: SqliteDatabase) => T): T {
  const db = getDb();
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn(db);
    db.exec("COMMIT");
    return result;
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
}
