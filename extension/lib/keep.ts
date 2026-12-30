// What you keep on a comment (status, what should change, waiting suggestion, AI check and unsent draft) in chrome.storage.local,
// one entry per pull request. Every write holds one lock, shared by the worker and the extension's pages, so two tabs never
// write over each other.
interface PrrWhere { owner?: unknown; repo?: unknown; pr?: unknown; node_id?: unknown }
interface PrrAiCheck { answer: string; why: string; sha: string; title?: string; description?: string }
interface PrrDraft { text: string; at: string }
// `seen_id` goes with Addressed: the number of the latest comment in the thread when it was marked (lib/marks.ts).
interface PrrKeptShown { status?: string | null; seen_id?: string | null; suggestion?: string | null; ai?: PrrAiCheck | null; request?: string | null; job?: string | null; explain?: string | null }
// `note`: a private note saved by an earlier version. It is no longer shown, and is left where it is.
interface PrrKeptEntry extends PrrKeptShown { note?: string; status_at?: string; draft?: PrrDraft; updated_at?: string }
// `was` is what the writer believes is kept: a write made from older words is refused, and the reply carries the newer ones.
interface PrrSaveFields extends PrrKeptShown { owner?: unknown; repo?: unknown; pr?: unknown; node_id?: unknown; request_was?: string }
declare var PRR_KEEP: {
  PREFIX: string;
  CLEARED: string;
  adopt(where: PrrWhere, rows?: { id?: unknown; node_id?: unknown }[] | null): Promise<void>;
  LIMIT: number;
  Refused: new (state: string, detail: string) => Error & { state: string };
  keyOf(where: PrrWhere): string;
  locked<T>(work: () => T | Promise<T>): Promise<T>;
  put(items: Record<string, unknown>, limit?: number): Promise<void>;
  shown(where: PrrWhere): Promise<Record<string, PrrKeptShown>>;
  save(fields: PrrSaveFields): Promise<PrrKeptShown & { node_id: string; status: string | null; conflict?: string }>;
  drafts(where: PrrWhere): Promise<{ drafts: Record<string, PrrDraft> }>;
  saveDraft(fields: PrrWhere & { text?: unknown; was?: unknown }): Promise<{ node_id: string; saved: boolean; conflict?: string }>;
  used(): Promise<number>;
};
(function (root: typeof globalThis) {
  'use strict';
  const PREFIX = 'prr.comments.';
  const CLEARED = 'prr.cleared', CLEARED_MAX = 2000;   // "<pull request key> <node id>" -> when its last thing was removed
  const LIMIT = 8 * 1024 * 1024;          // Chrome allows 10 MB; the rest is left for settings
  const FULL = 'Your drafts have used all the space the extension has. Remove some drafts, or delete your data in Preferences.';
  const STATUSES = ['improve', 'ready', 'addressed', 'reply'];
  const AI_ANSWERS = ['addressed', 'partly', 'not_addressed', 'unsure'];
  const DRAFT_MAX = 65000, REQUEST_MAX = DRAFT_MAX;
  const NODE = /^[A-Za-z0-9_+\/=:.-]{1,120}$/;
  const OWNER = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$/, REPO = /^(?!\.\.?$)[A-Za-z0-9_.][A-Za-z0-9._-]{0,99}$/;
  const SHOWN = ['status', 'seen_id', 'suggestion', 'ai', 'request', 'job', 'explain'];

  class Refused extends Error {
    declare state: string;
    constructor(state: string, detail: string) { super(detail); this.state = state; }
  }
  const refuse: (detail: string) => never = (detail) => { throw new Refused('bad-message', detail); };
  const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
  const now = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const size = (value: unknown) => new TextEncoder().encode(JSON.stringify(value)).length;

  let queue: Promise<unknown> = Promise.resolve();
  function locked<T>(work: () => T | Promise<T>): Promise<T> {
    if (root.navigator && root.navigator.locks) return root.navigator.locks.request('prr.keep', work) as Promise<T>;
    const done = queue.then(work);
    queue = done.catch(() => {});
    return done;
  }

  function keyOf(where: PrrWhere) {
    const { owner, repo, pr } = where || {};
    if (!OWNER.test(String(owner)) || !REPO.test(String(repo)) || !/^[0-9]{1,9}$/.test(String(pr))) refuse('owner, repo and pr are needed');
    return PREFIX + (owner + '/' + repo).toLowerCase() + '#' + pr;
  }
  function nodeOf(where: PrrWhere) {
    const node = where && where.node_id;
    if (typeof node !== 'string' || !NODE.test(node) || node === '__proto__') refuse('node_id must be the comment\'s GitHub id');
    return node;
  }
  const entriesIn = (held: unknown): Record<string, PrrKeptEntry> => (isObject(held) && isObject(held.comments) ? held.comments as Record<string, PrrKeptEntry> : {});
  const entries = async (key: string) => entriesIn((await chrome.storage.local.get(key))[key]);

  async function used() {
    if (chrome.storage.local.getBytesInUse) return chrome.storage.local.getBytesInUse(null);
    return size(await chrome.storage.local.get(null));
  }
  // Writes these items, unless they would grow the data past the limit: removing and shortening always works.
  async function put(items: Record<string, unknown>, limit?: number) {
    const before = await chrome.storage.local.get(Object.keys(items));
    const grows = size(items) - size(before);
    if (grows > 0 && (await used()) + grows > (limit || LIMIT)) throw new Refused('storage-full', FULL);
    try { await chrome.storage.local.set(items); } catch (e) {
      throw new Refused(/quota/i.test(String(e)) ? 'storage-full' : 'storage', /quota/i.test(String(e)) ? FULL : String(e));
    }
  }

  // Changes one comment's entry under the lock and returns it. An entry holding nothing is removed.
  function change(where: PrrWhere, edit: (entry: PrrKeptEntry) => void) {
    const key = keyOf(where), node = nodeOf(where);
    return locked(async () => {
      const all = await entries(key);
      const had = !!all[node];
      const entry: PrrKeptEntry = Object.assign({}, all[node]);
      edit(entry);
      if (Object.keys(entry).some((name) => name !== 'updated_at' && name !== 'status_at')) { entry.updated_at = now(); all[node] = entry; } else {
        delete all[node];
        // remembered, so that an import of an older file does not bring it back
        if (had) await cleared(key + ' ' + node);
      }
      if (Object.keys(all).length) await put({ [key]: { schema: 1, comments: all } });
      else await chrome.storage.local.remove(key);
      return entry;
    });
  }

  async function cleared(name: string) {
    const list: Record<string, unknown> = Object.assign({}, (await chrome.storage.local.get(CLEARED))[CLEARED]);
    list[name] = now();
    const names = Object.keys(list).sort((a, b) => String(list[a]).localeCompare(String(list[b])));
    names.slice(0, Math.max(0, names.length - CLEARED_MAX)).forEach((old) => delete list[old]);
    // a removal is never refused for space, and neither is the record of it
    await chrome.storage.local.set({ [CLEARED]: list });
  }

  // Two entries of one comment, kept under two ids: the newer one's fields win and no words are dropped.
  function joined(a: PrrKeptEntry, b: PrrKeptEntry) {
    const [old, young] = String(a.updated_at || '') > String(b.updated_at || '') ? [b, a] : [a, b];
    const out = Object.assign({}, old, young);
    if (young.status && !young.seen_id) delete out.seen_id;   // it belongs to the older status
    const both = (x: string, y: string) => (('\n\n' + x + '\n\n').includes('\n\n' + y + '\n\n') ? x : x + '\n\n' + y);
    if (old.note && young.note) out.note = both(young.note, old.note);
    if (old.request && young.request) out.request = both(young.request, old.request).slice(0, REQUEST_MAX);
    if (old.draft && young.draft) out.draft = { text: both(young.draft.text, old.draft.text), at: young.draft.at };
    return out;
  }

  // A comment read from the page alone is kept under its number. Once GitHub's id is read, what was kept moves there, in one write.
  function adopt(where: PrrWhere, rows?: { id?: unknown; node_id?: unknown }[] | null) {
    const key = keyOf(where);
    return locked(async () => {
      const all = await entries(key);
      let moved = false;
      (rows || []).forEach((row) => {
        const old = String((row && row.id) || ''), node = String((row && row.node_id) || '');
        if (!/^[0-9]+$/.test(old) || old === node || !NODE.test(node) || node === '__proto__' || !Object.prototype.hasOwnProperty.call(all, old)) return;
        all[node] = all[node] ? joined(all[node], all[old]) : all[old];
        delete all[old];
        moved = true;
      });
      // the same words under a new name: never refused for space
      if (moved) await chrome.storage.local.set({ [key]: { schema: 1, comments: all } });
    });
  }

  async function shown(where: PrrWhere) {
    const out: Record<string, PrrKeptShown> = {};
    Object.entries(await entries(keyOf(where))).forEach(([node, entry]) => {
      const one: Record<string, unknown> = {};
      SHOWN.forEach((name) => { if (entry[name as keyof PrrKeptShown]) one[name] = entry[name as keyof PrrKeptShown]; });
      if (Object.keys(one).length) out[node] = one as PrrKeptShown;
    });
    return out;
  }

  const isAi = (ai: unknown) => isObject(ai) && AI_ANSWERS.includes(ai.answer as string) && typeof ai.why === 'string' && ai.why.length <= DRAFT_MAX && /^[0-9a-f]{40}$/.test(ai.sha as string) && (ai.title === undefined || (typeof ai.title === 'string' && ai.title.length <= 200)) && (ai.description === undefined || (typeof ai.description === 'string' && ai.description.length <= DRAFT_MAX));
  const VALID: Record<string, (v: unknown) => boolean> = {
    status: (v) => v === null || STATUSES.includes(v as string),
    seen_id: (v) => v === null || (typeof v === 'string' && /^[0-9]{1,15}$/.test(v)),
    suggestion: (v) => v === null || (typeof v === 'string' && NODE.test(v)),
    ai: (v) => v === null || isAi(v),
    job: (v) => v === null || (typeof v === 'string' && NODE.test(v)),
    explain: (v) => v === null || (typeof v === 'string' && v.length <= DRAFT_MAX),
    request: (v) => v === null || (typeof v === 'string' && v.length <= REQUEST_MAX)
  };

  // A status (null clears it), the waiting suggestion or the last AI check.
  async function save(fields: PrrSaveFields) {
    const names = SHOWN.filter((name) => fields && fields[name as keyof PrrSaveFields] !== undefined);
    if (!names.length) refuse('status, suggestion, ai, request, job or explain is needed');
    names.forEach((name) => { if (!VALID[name](fields[name as keyof PrrSaveFields])) refuse(name + ' is not usable'); });
    if (fields.seen_id && fields.status !== 'addressed' && fields.status !== 'reply') refuse('seen_id goes with the status addressed or reply');
    let conflict: string | null = null;
    const entry = await change(fields, (held) => {
      // another tab saved other words since these were read
      if (typeof fields.request_was === 'string' && (held.request || '') !== fields.request_was && (held.request || '') !== (fields.request || '')) { conflict = held.request || ''; return; }
      names.forEach((name) => {
      if (name === 'status' && (held.status || null) !== fields.status) { held.status_at = now(); delete held.seen_id; }
      if (name === 'seen_id' && (held.seen_id || null) !== fields.seen_id) held.status_at = now();   // marked again after a newer reply
      const value = name === 'ai' && fields.ai ? { answer: fields.ai.answer, why: fields.ai.why, sha: fields.ai.sha, ...(fields.ai.title ? { title: fields.ai.title } : {}), ...(fields.ai.description ? { description: fields.ai.description } : {}) } : fields[name as keyof PrrSaveFields];
      if (value) (held as Record<string, unknown>)[name] = value; else delete (held as Record<string, unknown>)[name];
      });
    });
    const out: PrrKeptShown & { node_id: string; status: string | null; conflict?: string } = { node_id: fields.node_id as string, status: entry.status || null };
    if (entry.seen_id) out.seen_id = entry.seen_id;
    if (entry.suggestion) out.suggestion = entry.suggestion;
    if (entry.ai) out.ai = entry.ai;
    if (entry.request) out.request = entry.request;
    if (conflict !== null) out.conflict = conflict;
    return out;
  }

  async function drafts(where: PrrWhere) {
    const out: Record<string, PrrDraft> = {};
    Object.entries(await entries(keyOf(where))).forEach(([node, entry]) => { if (entry.draft) out[node] = entry.draft; });
    return { drafts: out };
  }

  // An empty text removes the draft. The hidden mark of an AI comment is never part of a reply.
  async function saveDraft(fields: PrrWhere & { text?: unknown; was?: unknown }) {
    if (!fields || typeof fields.text !== 'string') refuse('text is needed');
    const clean = (words: string) => words.replace(/\r\n/g, '\n').replace(/<!--\s*ai-pr-review\b[\s\S]*?-->/g, '').trim();
    const text = clean(fields.text);
    if (text.length > DRAFT_MAX) refuse('text must be up to ' + DRAFT_MAX + ' characters');
    let conflict: string | null = null;
    await change(fields, (held) => {
      const kept = held.draft ? held.draft.text : '';
      if (typeof fields.was === 'string' && kept !== clean(fields.was) && kept !== text) { conflict = kept; return; }
      if (text) held.draft = { text, at: now() }; else delete held.draft;
    });
    if (conflict !== null) return { node_id: fields.node_id as string, saved: false, conflict: conflict as string };
    return { node_id: fields.node_id as string, saved: !!text };
  }

  root.PRR_KEEP = { PREFIX, CLEARED, adopt, LIMIT, Refused, keyOf, locked, put, shown, save, drafts, saveDraft, used };
})(self);
