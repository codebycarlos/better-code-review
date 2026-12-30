// All state that is private to the helper, in one SQLite database. SQLite does the locking: change things inside tx().
// Never delete the file while something is using it.
import { Database } from 'bun:sqlite';
import { chmodSync, closeSync, constants, mkdirSync, openSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';

const SCHEMA = `
-- your statuses, shared with your agent (ops/shared.ts)
CREATE TABLE IF NOT EXISTS entry (owner TEXT, repo TEXT, pr INTEGER, node TEXT, field TEXT, v TEXT, at TEXT NOT NULL, by TEXT NOT NULL,
  PRIMARY KEY (owner, repo, pr, node, field));
-- comment numbers (ops/numbers.ts). Rows are never removed, so a number is never given twice.
CREATE TABLE IF NOT EXISTS number (owner TEXT, repo TEXT, pr INTEGER, node TEXT, number INTEGER NOT NULL,
  PRIMARY KEY (owner, repo, pr, node), UNIQUE (owner, repo, pr, number));
-- what the agent changed, with the old value (JSON), so it can be put back by hand
CREATE TABLE IF NOT EXISTS agent_log (id INTEGER PRIMARY KEY, time TEXT NOT NULL, pr TEXT, node TEXT, field TEXT, old TEXT, new TEXT);
-- a 'sending' row is committed before GitHub is called, so two presses cannot write at once
CREATE TABLE IF NOT EXISTS reply (owner TEXT, repo TEXT, pr INTEGER, comment INTEGER, state TEXT NOT NULL, data TEXT, at TEXT NOT NULL,
  PRIMARY KEY (owner, repo, pr, comment));
CREATE TABLE IF NOT EXISTS cache (name TEXT, key TEXT, at REAL NOT NULL, reply TEXT NOT NULL, PRIMARY KEY (name, key));
-- the Claude adapter's settings and jobs. data is JSON.
CREATE TABLE IF NOT EXISTS adapter_config (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS adapter_job (id TEXT PRIMARY KEY, pr TEXT NOT NULL, state TEXT NOT NULL, data TEXT NOT NULL,
  pid INTEGER, born TEXT, updated_at TEXT NOT NULL);
`;

export const home = (): string => process.env.HOME || homedir();
export const dbFile = (): string => path.join(home(), '.local', 'share', 'better-code-review', 'helper.db');

let open: { file: string; db: Database } | null = null;

/** The database, opened on first use. The file is 0600 in a 0700 folder, and a link in its place is refused. */
export function db(): Database {
  const file = dbFile();
  if (open?.file === file) return open.db;
  close();
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  closeSync(openSync(file, constants.O_RDWR | constants.O_CREAT | constants.O_NOFOLLOW, 0o600));
  chmodSync(file, 0o600);      // before SQLite makes the -wal and -shm files, which copy this mode
  const made = new Database(file, { strict: true });
  made.run('PRAGMA busy_timeout = 5000');
  useWal(made);
  made.transaction(() => {
    made.run(SCHEMA);
    made.run("DELETE FROM entry WHERE field = 'draft'");        // reply drafts an earlier version shared: nothing shows them now
    made.run("DELETE FROM agent_log WHERE field = 'draft'");
  }).immediate();
  open = { file, db: made };
  return made;
}

// busy_timeout does not cover this change, so two helpers opening a new database at once have to try again
function useWal(made: Database): void {
  for (const until = Date.now() + 5000; ;) {
    try {
      made.run('PRAGMA journal_mode = WAL');
      return;
    } catch (err) {
      if ((err as { code?: string }).code !== 'SQLITE_BUSY' || Date.now() > until) throw err;
      Bun.sleepSync(10);
    }
  }
}

export function close(): void {
  open?.db.close();
  open = null;
}

/** Runs work in a transaction that takes the write lock at once. A throw rolls it back. work must not be async. */
export function tx<T>(work: () => T): T {
  return db().transaction(work).immediate() as T;
}

/** The kept answer, when it is younger than ttl seconds. */
export function cacheRead(name: string, key: string, ttl: number): Record<string, unknown> | null {
  const row = db().query<{ at: number; reply: string }, [string, string]>('SELECT at, reply FROM cache WHERE name = ? AND key = ?').get(name, key);
  if (!row) return null;
  const age = Date.now() / 1000 - row.at;
  return age >= 0 && age < ttl ? JSON.parse(row.reply) : null;
}

export function cacheWrite(name: string, key: string, reply: Record<string, unknown>): void {
  db().query('INSERT OR REPLACE INTO cache VALUES (?, ?, ?, ?)').run(name, key, Date.now() / 1000, JSON.stringify(reply));
}
