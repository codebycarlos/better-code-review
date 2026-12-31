// The copy of your statuses that the extension and your agent (mcp.ts) share: sync.push and sync.pull.
//
// Kept by pull request, entries keyed by GitHub node id as in extension/lib/keep.ts. Each field carries when it was written
// (`at`) and `by` ("you" or "agent"). The newest write of a field wins.
import { db, tx } from '../db.ts';
import { HostError } from './index.ts';

// "note" is no longer used; it stays so that notes saved by an earlier version are not dropped
export const FIELDS: readonly SharedField[] = ['status', 'seen_id', 'note', 'request'];
export const STATUSES: readonly string[] = ['improve', 'ready', 'addressed', 'reply'];
export const NOTE_MAX = 4000, REQUEST_MAX = 65000; // request: what you said should change in a pending comment
const SIZE_MAX = 4 * 1024 * 1024;                                 // one pull request's entries
const REPLY_MAX = 900 * 1000;                                     // Chrome refuses a reply over 1 MB
const ENTRIES_MAX = 2000;
export const NODE = /^[A-Za-z0-9_+/=:.-]{1,120}$/;
const OWNER = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$/;
const REPO = /^(?!\.\.?$)[A-Za-z0-9_.][A-Za-z0-9._-]{0,99}$/;
const AT = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,6})?Z$/;

/** Six digits of a second, so that times compare as text. */
export const now = (): string => new Date().toISOString().slice(0, -1) + '000Z';

/** [owner, repo, pr], lower case, or HostError. */
export function where(msg: Msg): PrKey {
  const owner = String(msg.owner ?? ''), repo = String(msg.repo ?? ''), pr = String(msg.pr ?? '');
  if (!OWNER.test(owner) || !REPO.test(repo) || !/^[0-9]{1,9}$/.test(pr)) throw new HostError('bad-message', 'owner, repo and pr are needed');
  return [owner.toLowerCase(), repo.toLowerCase(), Number(pr)];
}

export function valid(name: SharedField, value: unknown): value is string | null {
  if (name === 'status') return value === null || STATUSES.includes(value as string);
  if (name === 'seen_id') return value === null || (typeof value === 'string' && /^[0-9]{1,15}$/.test(value));
  const limit = name === 'note' ? NOTE_MAX : REQUEST_MAX;
  return typeof value === 'string' && [...value].length <= limit;
}

/** One pull request's entries. Call inside tx() when you go on to write. */
export function read(key: PrKey): Entries {
  const rows = db().query<{ node: string; field: SharedField } & Held, PrKey>(
    'SELECT node, field, v, at, by FROM entry WHERE owner = ? AND repo = ? AND pr = ? ORDER BY rowid').all(...key);
  const out: Entries = Object.create(null);
  for (const { node, field, v, at, by } of rows) (out[node] ??= {})[field] = { v, at, by };
  return out;
}

/** Replaces one pull request's entries. Call inside tx(), which HostError('storage-full') rolls back. */
export function write(key: PrKey, entries: Entries): void {
  const nodes = Object.entries(entries);
  if (nodes.length > ENTRIES_MAX || Buffer.byteLength(JSON.stringify(entries)) > SIZE_MAX) {
    throw new HostError('storage-full', 'The shared copy of this pull request is full.');
  }
  db().query('DELETE FROM entry WHERE owner = ? AND repo = ? AND pr = ?').run(...key);
  const add = db().query('INSERT INTO entry VALUES (?, ?, ?, ?, ?, ?, ?, ?)');
  for (const [node, entry] of nodes) {
    for (const [field, held] of Object.entries(entry)) add.run(...key, node, field, held.v, held.at, held.by);
  }
}

/** Puts one field into the entry, unless what is kept is newer. Returns whether the entry changed. */
export function apply(entry: Entry, name: SharedField, value: string | null, at: string, by: Held['by']): boolean {
  const held = entry[name];
  if (held && (held.v === value || held.at > at)) return false;
  entry[name] = { v: value, at, by };
  return true;
}

/** What the agent changed, with the old value, so it can be put back by hand. */
export function log(record: { pr: string; id: string; field: string; old: unknown; new: unknown }): void {
  db().query('INSERT INTO agent_log (time, pr, node, field, old, new) VALUES (?, ?, ?, ?, ?, ?)')
    .run(now(), record.pr, record.id, record.field, JSON.stringify(record.old ?? null), JSON.stringify(record.new ?? null));
  // Only the newest entries are kept.
  db().query('DELETE FROM agent_log WHERE rowid <= (SELECT max(rowid) FROM agent_log) - 5000').run();
}

const isObject = (value: unknown): value is Msg => typeof value === 'object' && value !== null && !Array.isArray(value);

/** entries: {node_id: {updated_at, fields: {name: {v, at}}}}. Only fields you changed are sent. */
function push(msg: Msg): Record<string, unknown> {
  const key = where(msg), sent = msg.entries;
  if (!isObject(sent) || Object.keys(sent).length > ENTRIES_MAX) throw new HostError('bad-message', 'entries are needed');
  tx(() => {
    const entries = read(key);
    for (const [node, one] of Object.entries(sent)) {
      const fields = isObject(one) ? one.fields : null;
      if (!NODE.test(node) || !isObject(fields)) throw new HostError('bad-message', 'an entry is not usable');
      const entry = entries[node] ?? {};
      for (const [name, change] of Object.entries(fields)) {
        const field = name as SharedField;
        if (!FIELDS.includes(field) || !isObject(change) || !valid(field, change.v)) throw new HostError('bad-message', 'a field is not usable');
        let at = String(change.at || (one as Msg).updated_at || '');
        if (!AT.test(at)) throw new HostError('bad-message', 'a field needs its time');
        if (at.length === 20) at = at.slice(0, -1) + '.000000Z';          // so that times compare as text
        const latest = now();
        apply(entry, field, change.v as string | null, at < latest ? at : latest, 'you');
      }
      if (Object.keys(entry).length) entries[node] = entry;
    }
    write(key, entries);
  });
  return {};
}

/** {entries: {node_id: {updated_at, fields: {name: {v, at, by}}}}, more, next} for one pull request. `from` is the `next` of the reply before. */
function pull(msg: Msg): Record<string, unknown> {
  const entries = Object.entries(read(where(msg)));
  const out: Record<string, unknown> = Object.create(null);
  let used = 0, next = Number.isInteger(msg.from) && (msg.from as number) > 0 ? (msg.from as number) : 0;
  for (; next < entries.length; next++) {
    const [node, entry] = entries[next]!;
    const one = { updated_at: Object.values(entry).map((f) => f.at).sort().at(-1), fields: entry };
    const size = Buffer.byteLength(JSON.stringify(one));
    if (used && used + size > REPLY_MAX) break;
    used += size;
    out[node] = one;
  }
  return next < entries.length ? { entries: out, more: true, next } : { entries: out, more: false };
}

const CALLERS = { 'sync.push': ['github', 'extension'], 'sync.pull': ['github', 'extension'] };

function allowed(op: keyof typeof CALLERS, serve: Op): Op {
  return (msg) => {
    if (!isObject(msg) || !CALLERS[op].includes(msg.caller as string)) throw new HostError('not-allowed', `${op} is not open to this caller.`);
    return serve(msg);
  };
}

export const OPS: Ops = { 'sync.push': allowed('sync.push', push), 'sync.pull': allowed('sync.pull', pull) };
