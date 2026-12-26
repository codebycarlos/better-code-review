// What you keep on a comment (status, private note, waiting suggestion, AI check and unsent draft) in chrome.storage.local,
// one entry per pull request. Every write holds one lock, shared by the worker and the extension's pages, so two tabs never
// write over each other.
(function (root) {
  'use strict';
  const PREFIX = 'prr.comments.';
  const CLEARED = 'prr.cleared', CLEARED_MAX = 2000;   // "<pull request key> <node id>" -> when its last thing was removed
  const LIMIT = 8 * 1024 * 1024;          // Chrome allows 10 MB; the rest is left for settings
  const FULL = 'Your notes and drafts have used all the space the extension has. Export your data in Preferences, then remove some notes or drafts.';
  const STATUSES = ['improve', 'ready', 'addressed'];
  const AI_ANSWERS = ['addressed', 'partly', 'not_addressed', 'unsure'];
  const NOTE_MAX = 4000, DRAFT_MAX = 65000, WHY_MAX = 300;
  const NODE = /^[A-Za-z0-9_+\/=:.-]{1,120}$/;
  const OWNER = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$/, REPO = /^(?!\.\.?$)[A-Za-z0-9_.][A-Za-z0-9._-]{0,99}$/;
  const SHOWN = ['status', 'note', 'suggestion', 'asked', 'ai'];

  class Refused extends Error {
    constructor(state, detail) { super(detail); this.state = state; }
  }
  const refuse = (detail) => { throw new Refused('bad-message', detail); };
  const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
  const now = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  const size = (value) => new TextEncoder().encode(JSON.stringify(value)).length;

  let queue = Promise.resolve();
  function locked(work) {
    if (root.navigator && root.navigator.locks) return root.navigator.locks.request('prr.keep', work);
    const done = queue.then(work);
    queue = done.catch(() => {});
    return done;
  }

  function keyOf(where) {
    const { owner, repo, pr } = where || {};
    if (!OWNER.test(String(owner)) || !REPO.test(String(repo)) || !/^[0-9]{1,9}$/.test(String(pr))) refuse('owner, repo and pr are needed');
    return PREFIX + (owner + '/' + repo).toLowerCase() + '#' + pr;
  }
  function nodeOf(where) {
    const node = where && where.node_id;
    if (typeof node !== 'string' || !NODE.test(node) || node === '__proto__') refuse('node_id must be the comment\'s GitHub id');
    return node;
  }
  const entriesIn = (held) => (isObject(held) && isObject(held.comments) ? held.comments : {});
  const entries = async (key) => entriesIn((await chrome.storage.local.get(key))[key]);

  async function used() {
    if (chrome.storage.local.getBytesInUse) return chrome.storage.local.getBytesInUse(null);
    return size(await chrome.storage.local.get(null));
  }
  // Writes these items, unless they would grow the data past the limit: removing and shortening always works.
  async function put(items, limit) {
    const before = await chrome.storage.local.get(Object.keys(items));
    const grows = size(items) - size(before);
    if (grows > 0 && (await used()) + grows > (limit || LIMIT)) throw new Refused('storage-full', FULL);
    try { await chrome.storage.local.set(items); } catch (e) {
      throw new Refused(/quota/i.test(String(e)) ? 'storage-full' : 'storage', /quota/i.test(String(e)) ? FULL : String(e));
    }
  }

  // Changes one comment's entry under the lock and returns it. An entry holding nothing is removed.
  function change(where, edit) {
    const key = keyOf(where), node = nodeOf(where);
    return locked(async () => {
      const all = await entries(key);
      const had = !!all[node];
      const entry = Object.assign({}, all[node]);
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

  async function cleared(name) {
    const list = Object.assign({}, (await chrome.storage.local.get(CLEARED))[CLEARED]);
    list[name] = now();
    const names = Object.keys(list).sort((a, b) => String(list[a]).localeCompare(String(list[b])));
    names.slice(0, Math.max(0, names.length - CLEARED_MAX)).forEach((old) => delete list[old]);
    // a removal is never refused for space, and neither is the note of it
    await chrome.storage.local.set({ [CLEARED]: list });
  }

  // Two entries of one comment, kept under two ids: the newer one's fields win and no words are dropped.
  function joined(a, b) {
    const [old, young] = String(a.updated_at || '') > String(b.updated_at || '') ? [b, a] : [a, b];
    const out = Object.assign({}, old, young);
    const both = (x, y) => (('\n\n' + x + '\n\n').includes('\n\n' + y + '\n\n') ? x : x + '\n\n' + y);
    if (old.note && young.note) out.note = both(young.note, old.note);
    if (old.draft && young.draft) out.draft = { text: both(young.draft.text, old.draft.text), at: young.draft.at };
    return out;
  }

  // A comment read from the page alone is kept under its number. Once GitHub's id is read, what was kept moves there, in one write.
  function adopt(where, rows) {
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

  async function shown(where) {
    const out = {};
    Object.entries(await entries(keyOf(where))).forEach(([node, entry]) => {
      const one = {};
      SHOWN.forEach((name) => { if (entry[name]) one[name] = entry[name]; });
      if (Object.keys(one).length) out[node] = one;
    });
    return out;
  }

  const isAi = (ai) => isObject(ai) && AI_ANSWERS.includes(ai.answer) && typeof ai.why === 'string' && ai.why.length <= WHY_MAX && /^[0-9a-f]{40}$/.test(ai.sha);
  const VALID = {
    status: (v) => v === null || STATUSES.includes(v),
    note: (v) => typeof v === 'string' && v.length <= NOTE_MAX,
    suggestion: (v) => v === null || (typeof v === 'string' && NODE.test(v)),
    asked: (v) => v === null || (isObject(v) && typeof v.job === 'string' && NODE.test(v.job) && typeof v.question === 'string' && v.question.length <= 2000),
    ai: (v) => v === null || isAi(v)
  };

  // A status (null clears it), a note (empty removes it), the waiting suggestion, the last question to the AI or the last AI check.
  async function save(fields) {
    const names = SHOWN.filter((name) => fields && fields[name] !== undefined);
    if (!names.length) refuse('status, note, suggestion, asked or ai is needed');
    names.forEach((name) => { if (!VALID[name](fields[name])) refuse(name + ' is not usable'); });
    const entry = await change(fields, (held) => names.forEach((name) => {
      if (name === 'status' && (held.status || null) !== fields.status) held.status_at = now();
      const value = name === 'ai' && fields.ai ? { answer: fields.ai.answer, why: fields.ai.why, sha: fields.ai.sha } : fields[name];
      if (value) held[name] = value; else delete held[name];
    }));
    const out = { node_id: fields.node_id, status: entry.status || null, note: entry.note || '' };
    if (entry.suggestion) out.suggestion = entry.suggestion;
    if (entry.asked) out.asked = entry.asked;
    if (entry.ai) out.ai = entry.ai;
    return out;
  }

  async function drafts(where) {
    const out = {};
    Object.entries(await entries(keyOf(where))).forEach(([node, entry]) => { if (entry.draft) out[node] = entry.draft; });
    return { drafts: out };
  }

  // An empty text removes the draft. The hidden mark of an AI comment is never part of a reply.
  async function saveDraft(fields) {
    if (!fields || typeof fields.text !== 'string') refuse('text is needed');
    const text = fields.text.replace(/\r\n/g, '\n').replace(/<!--\s*ai-pr-review\b[\s\S]*?-->/g, '').trim();
    if (text.length > DRAFT_MAX) refuse('text must be up to ' + DRAFT_MAX + ' characters');
    await change(fields, (held) => { if (text) held.draft = { text, at: now() }; else delete held.draft; });
    return { node_id: fields.node_id, saved: !!text };
  }

  root.PRR_KEEP = { PREFIX, CLEARED, adopt, LIMIT, Refused, keyOf, locked, put, shown, save, drafts, saveDraft, used };
})(self);
