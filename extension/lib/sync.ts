// Keeps what you hold here (lib/keep.ts) level with the helper's shared copy, which an AI agent reads and writes.
// Only what changed since the last sync is pushed, then the agent's changes are pulled in. Words typed here while a sync runs
// are never written over: that field waits for the next run.
interface PrrSyncField { v: string | null; at?: string; by?: string }
type PrrSyncEntries = Record<string, { updated_at?: string; fields: Record<string, PrrSyncField> }>;
type PrrSyncSend = (op: 'sync.push' | 'sync.pull', fields: Record<string, unknown>) => Promise<{ ok: boolean; entries?: PrrSyncEntries; next?: number }>;
declare var PRR_SYNC: {
  // `agent` names the fields an agent changed in this run, as "<node id> <field>"
  run(where: PrrWhere, send: PrrSyncSend, takes?: (name: string) => Promise<boolean>): Promise<{ changed: boolean; agent: string[] }>;
};
(function (root: typeof globalThis) {
  'use strict';
  const NAMES = ['status', 'seen_id', 'request'];
  const empty = (name: string) => (name === 'request' ? '' : null);
  type Values = Record<string, Record<string, string | null>>;

  async function local(where: PrrWhere) {
    const key = root.PRR_KEEP.keyOf(where);
    const held = (await chrome.storage.local.get(key))[key] as { comments?: Record<string, PrrKeptEntry> } | undefined;
    const out: Record<string, { at?: string; values: Record<string, string | null> }> = {};
    Object.entries((held && held.comments) || {}).forEach(([node, e]) => {
      out[node] = { at: e.updated_at, values: { status: e.status || null, seen_id: e.seen_id || null, request: e.request || '' } };
    });
    return out;
  }

  // `takes` says whether the helper knows a field: an older one refuses a whole push that has a field it does not know
  async function run(where: PrrWhere, send: PrrSyncSend, takes?: (name: string) => Promise<boolean>) {
    const baseKey = 'prr.sync3.' + root.PRR_KEEP.keyOf(where).slice(root.PRR_KEEP.PREFIX.length);
    // the number is the helper contract's: a new helper starts empty, so what an older one was sent is sent again
    const base = ((await chrome.storage.local.get(baseKey))[baseKey] || {}) as Values;
    const before = await local(where);
    const was = (node: string, name: string) => (base[node] && base[node][name] !== undefined ? base[node][name] : empty(name));
    const mine = (from: typeof before, node: string, name: string) => (from[node] ? from[node].values[name] : empty(name));
    const entries: PrrSyncEntries = {};
    new Set(Object.keys(before).concat(Object.keys(base))).forEach((node) => {
      NAMES.forEach((name) => {
        const v = mine(before, node, name);
        if (v === was(node, name)) return;
        const at = (before[node] && before[node].at) || new Date().toISOString();
        (entries[node] = entries[node] || { updated_at: at, fields: {} }).fields[name] = { v, at };
      });
    });
    if (Object.values(entries).some((e) => e.fields.request) && takes && !(await takes('request'))) {
      for (const [node, entry] of Object.entries(entries)) {   // left for after the helper is updated
        delete entry.fields.request;
        if (!Object.keys(entry.fields).length) delete entries[node];
      }
    }
    // To reply is held back the same way, with the seen_id that goes with it, and the helper's older value is not taken
    const held = new Set<string>();
    const replying = Object.keys(before).filter((node) => before[node]!.values.status === 'reply' && was(node, 'status') !== 'reply');
    if (replying.length && takes && !(await takes('reply'))) {
      for (const node of replying) {
        held.add(node);
        const entry = entries[node];
        if (!entry) continue;
        delete entry.fields.status;
        delete entry.fields.seen_id;
        if (!Object.keys(entry.fields).length) delete entries[node];
      }
    }
    const ids = { owner: where.owner, repo: where.repo, pr: where.pr };
    if (Object.keys(entries).length && !(await send('sync.push', Object.assign({ entries }, ids))).ok) return { changed: false, agent: [] };
    for (const [node, entry] of Object.entries(entries)) {   // the helper has these now
      for (const [name, field] of Object.entries(entry.fields)) (base[node] = base[node] || {})[name] = field.v;
    }
    // a long pull request comes in parts, each naming where the next one starts
    const theirEntries: PrrSyncEntries = {};
    for (let from: number | undefined = 0; from !== undefined;) {
      const pulled: Awaited<ReturnType<PrrSyncSend>> = await send('sync.pull', from ? Object.assign({ from }, ids) : ids);
      if (!pulled.ok) return { changed: false, agent: [] };
      Object.assign(theirEntries, pulled.entries);
      from = pulled.next;
    }

    let changed = false;
    const agent: string[] = [];
    for (const [node, entry] of Object.entries(theirEntries)) {
      const current = await local(where);
      for (const name of NAMES) {
        const theirs = entry.fields[name];
        if (!theirs || (held.has(node) && (name === 'status' || name === 'seen_id'))) continue;
        const here = mine(current, node, name);
        if (here !== theirs.v) {
          if (here !== mine(before, node, name)) continue;   // typed during this run
          const at = Object.assign({ node_id: node }, ids);
          try {
            if (name === 'request') await root.PRR_KEEP.save(Object.assign(at, { request: theirs.v || '' }));
            else if (name === 'status') {
              // a new status drops the kept seen_id, so theirs goes in the same write unless it was marked again during this run
              const seen = entry.fields.seen_id;
              const keep = seen && seen.v && (theirs.v === 'addressed' || theirs.v === 'reply') && mine(current, node, 'seen_id') === mine(before, node, 'seen_id');
              await root.PRR_KEEP.save(Object.assign(at, { status: theirs.v }, keep ? { seen_id: seen.v } : {}));
            }
            else {
              const status = mine(await local(where), node, 'status');
              if (status === 'addressed' || status === 'reply') await root.PRR_KEEP.save(Object.assign(at, { status, seen_id: theirs.v }));
            }
          } catch (e) { continue; }
          changed = true;
          if (theirs.by === 'agent') agent.push(node + ' ' + name);
        }
        (base[node] = base[node] || {})[name] = theirs.v;
      }
    }
    await root.PRR_KEEP.put({ [baseKey]: base });
    return { changed, agent };
  }

  root.PRR_SYNC = { run };
})(self);
