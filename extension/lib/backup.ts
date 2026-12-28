// Everything you keep, as one JSON file, and reading such a file back. An import adds to what is here and never replaces
// something newer.
interface PrrExport { better_code_review: number; made_at: string; settings: unknown; track?: string; comments: Record<string, unknown> }
declare var PRR_BACKUP: {
  exportData(): Promise<PrrExport>;
  newPrompts(text: string): Promise<Record<string, string>>;
  importData(text: string, keepPrompts?: boolean): Promise<{ comments: number; preferences: number; kept: number }>;
  deleteAll(): Promise<void>;
};
(function (root: typeof globalThis) {
  'use strict';
  const KEEP = root.PRR_KEEP;
  const SETTINGS = 'prr.settings';
  const TRACK = 'prr.track';
  const TRACKS = ['files', 'comments'];
  const VERSION = 1;
  const isObject = (value: unknown): value is Record<string, any> => !!value && typeof value === 'object' && !Array.isArray(value);
  const NOT_OURS = 'This file is not a Better Code Review export.';

  async function exportData() {
    const all = await chrome.storage.local.get(null);
    const comments: Record<string, unknown> = {};
    Object.keys(all).filter((k) => k.startsWith(KEEP.PREFIX)).forEach((k) => { comments[k.slice(KEEP.PREFIX.length)] = (all[k] as { comments?: unknown }).comments; });
    const made: PrrExport = { better_code_review: VERSION, made_at: new Date().toISOString(), settings: all[SETTINGS] || {}, comments };
    if (TRACKS.includes(all[TRACK] as string)) made.track = all[TRACK] as string;
    return made;
  }

  const newer = (a: unknown, b: unknown) => String(a || '') > String(b || '');
  // Two entries of one comment: the newer status wins, the newer draft wins, and two different private notes from an earlier version are both kept.
  function merge(here: PrrKeptEntry | null, there: PrrKeptEntry) {
    if (!here) return there;
    const theirsNewer = newer(there.updated_at, here.updated_at);
    const out: PrrKeptEntry = theirsNewer ? Object.assign({}, here, there) : Object.assign({}, there, here);
    // what is missing here and changed since the file was made was cleared, sent or deleted
    if (!theirsNewer) ['status', 'note', 'suggestion', 'asked', 'ai', 'draft'].forEach((name) => { if (!(name in here)) delete out[name as keyof PrrKeptEntry]; });
    // the status has its own time: a draft save or a note edit does not make an old status new
    const at = (entry: PrrKeptEntry) => entry.status_at || (entry.status ? entry.updated_at : '');
    let from = theirsNewer ? there : here;
    if (at(here) && at(there)) {
      const won = newer(at(there), at(here)) ? there : here;
      from = won;
      if (won.status) out.status = won.status; else delete out.status;
      if (won.status_at) out.status_at = won.status_at; else delete out.status_at;
    }
    // the latest comment seen goes with the status it was saved with
    if (!from.status) from = from === here ? there : here;
    if (out.status === 'addressed' && from.seen_id) out.seen_id = from.seen_id; else delete out.seen_id;
    if (here.draft && there.draft) out.draft = newer(there.draft.at, here.draft.at) ? there.draft : here.draft;
    if (here.note && there.note && here.note !== there.note) {
      // whole paragraphs, so that importing the same file again adds nothing
      const has = (all: string, part: string) => ('\n\n' + all + '\n\n').includes('\n\n' + part + '\n\n');
      if (has(here.note, there.note)) out.note = here.note;
      else if (has(there.note, here.note)) out.note = there.note;
      else out.note = here.note + '\n\n' + there.note;
    }
    return out;
  }

  // The fields of an imported entry that are usable; anything else in the file is left out.
  function clean(entry: unknown): PrrKeptEntry | null {
    if (!isObject(entry)) return null;
    const out: PrrKeptEntry = {};
    if (['improve', 'ready', 'addressed'].includes(entry.status)) out.status = entry.status;
    if (out.status === 'addressed' && typeof entry.seen_id === 'string' && /^[0-9]{1,15}$/.test(entry.seen_id)) out.seen_id = entry.seen_id;
    if (typeof entry.note === 'string' && entry.note) out.note = entry.note;
    if (typeof entry.suggestion === 'string' && entry.suggestion.length <= 120) out.suggestion = entry.suggestion;
    const asked = entry.asked;
    if (asked && typeof asked.job === 'string' && asked.job.length <= 120 && typeof asked.question === 'string' && asked.question.length <= 2000) out.asked = { job: asked.job, question: asked.question };
    if (isObject(entry.ai) && typeof entry.ai.answer === 'string' && typeof entry.ai.why === 'string') out.ai = { answer: entry.ai.answer, why: entry.ai.why, sha: String(entry.ai.sha || '') };
    if (isObject(entry.draft) && typeof entry.draft.text === 'string' && entry.draft.text) out.draft = { text: entry.draft.text, at: String(entry.draft.at || '') };
    if (!Object.keys(out).length) return null;
    out.updated_at = String(entry.updated_at || '');
    if (typeof entry.status_at === 'string' && entry.status_at) out.status_at = entry.status_at;
    return out;
  }

  const TEXTS: Record<string, number> = { editor: 40, link: 500, sounds_like: 4000 };
  const SWITCHES = ['improve', 'ask', 'draft_reply', 'check_ai', 'hide_copilot'];
  // The settings of a file that are usable; anything else in it is left out.
  function cleanSettings(settings: Record<string, any>) {
    const out: Record<string, any> & { folders?: any } = {};
    Object.keys(TEXTS).forEach((name) => { if (typeof settings[name] === 'string' && settings[name].length <= TEXTS[name]) out[name] = settings[name]; });
    SWITCHES.forEach((name) => { if (typeof settings[name] === 'boolean') out[name] = settings[name]; });
    const prompts = Object.entries(isObject(settings.prompts) ? settings.prompts : {}).filter(([id, text]) => typeof text === 'string' && !root.PRR_PROMPTS.error(id, text));
    if (prompts.length) out.prompts = Object.fromEntries(prompts);
    out.folders = Object.fromEntries(Object.entries(isObject(settings.folders) ? settings.folders : {})
      .filter(([repo, folder]) => /^[a-z0-9._-]{1,100}\/[a-z0-9._-]{1,100}$/.test(repo) && typeof folder === 'string' && folder.length <= 1000)) as Record<string, string>;
    return out;
  }

  // {comments, preferences, kept}: how many comments the file added to or changed, and how many preferences it set here
  // or left as they were. Throws a plain message for a file that cannot be used.
  function parse(text: string): any {
    let file: any = null;
    try { file = JSON.parse(text); } catch (e) { throw new Error(NOT_OURS); }
    if (!isObject(file) || file.better_code_review !== VERSION || !isObject(file.comments)) throw new Error(NOT_OURS);
    return file;
  }

  // The prompts an import of this file would set, by id: they tell the AI what to do, so they are shown first.
  async function newPrompts(text: string): Promise<Record<string, string>> {
    const file = parse(text);
    const theirs: Record<string, string> = isObject(file.settings) ? cleanSettings(file.settings).prompts || {} : {};
    const mine = (((await chrome.storage.local.get(SETTINGS))[SETTINGS] || {}) as Record<string, any>).prompts || {};
    return Object.fromEntries(Object.entries(theirs).filter(([id, value]) => !(id in mine) && value !== root.PRR_PROMPTS.defaults[id]));
  }

  function importData(text: string, keepPrompts?: boolean) {
    const file = parse(text);
    return KEEP.locked(async () => {
      const held = await chrome.storage.local.get(null);
      const items: Record<string, unknown> = {};
      const cleared = (held[KEEP.CLEARED] || {}) as Record<string, string>;
      let changed = 0, preferences = 0, kept = 0;
      Object.keys(file.comments).forEach((pr) => {
        if (!/^[a-z0-9._-]{1,100}\/[a-z0-9._-]{1,100}#[0-9]{1,9}$/.test(pr) || !isObject(file.comments[pr])) return;
        const key = KEEP.PREFIX + pr;
        const comments: Record<string, PrrKeptEntry> = Object.assign({}, held[key] && (held[key] as { comments?: Record<string, PrrKeptEntry> }).comments);
        let touched = false;
        Object.keys(file.comments[pr]).forEach((node) => {
          const there = clean(file.comments[pr][node]);
          if (!there || node === '__proto__' || node.length > 120) return;
          const here = Object.prototype.hasOwnProperty.call(comments, node) ? comments[node] : null;
          // removed here since the file was made: it stays removed
          const gone = cleared[key + ' ' + node];
          if (!here && gone && !newer(there.updated_at, gone)) return;
          const made = merge(here, there);
          if (here && JSON.stringify(made) === JSON.stringify(here)) return;
          comments[node] = made;
          touched = true;
          changed++;
        });
        if (touched) items[key] = { schema: 1, comments };
      });
      // settings: only what is not set here, and a default counts as not set
      if (isObject(file.settings)) {
        const mine = (held[SETTINGS] || {}) as Record<string, any>;
        const theirs = cleanSettings(file.settings);
        if (keepPrompts) delete theirs.prompts;
        const defaults = ((root.PRR_SETTINGS && root.PRR_SETTINGS.DEFAULTS) || {}) as Record<string, unknown>;
        const made: Record<string, any> = Object.assign({}, mine);
        Object.keys(theirs).forEach((name) => {
          if (name === 'folders' || name === 'prompts') return;
          const now = name in mine ? mine[name] : defaults[name];
          if (theirs[name] === now) return;
          if (name in mine && mine[name] !== defaults[name]) { kept++; return; }
          if (theirs[name] === defaults[name]) return;
          made[name] = theirs[name];
          preferences++;
        });
        made.folders = Object.assign({}, theirs.folders, mine.folders);
        Object.keys(theirs.folders).forEach((repo) => {
          const now = mine.folders && mine.folders[repo];
          if (!now) preferences++; else if (now !== theirs.folders[repo]) kept++;
        });
        const prompts: Record<string, string> = theirs.prompts || {};
        Object.keys(prompts).forEach((id) => {
          const now = mine.prompts && mine.prompts[id];
          if (now === undefined) { if (prompts[id] !== root.PRR_PROMPTS.defaults[id]) preferences++; } else if (now !== prompts[id]) kept++;
        });
        if (theirs.prompts) made.prompts = Object.assign({}, prompts, mine.prompts);
        items[SETTINGS] = made;
      }
      if (TRACKS.includes(file.track) && file.track !== held[TRACK]) {
        if (TRACKS.includes(held[TRACK] as string)) kept++; else { items[TRACK] = file.track; preferences++; }
      }
      if (Object.keys(items).length) await KEEP.put(items);
      return { comments: changed, preferences, kept };
    });
  }

  // Everything this extension keeps in the browser. Nothing on GitHub and nothing the helper saved is touched.
  function deleteAll() {
    return KEEP.locked(async () => {
      await chrome.storage.local.clear();
      if (chrome.storage.session) await chrome.storage.session.clear();
      await deleteOldDatabase();
    });
  }

  // earlier versions saved data in a database of their own
  function deleteOldDatabase() {
    if (!root.indexedDB) return Promise.resolve();
    return new Promise<void>((done, failed) => {
      const request = root.indexedDB.deleteDatabase('prr');
      request.onsuccess = () => done();
      request.onerror = () => failed(request.error);
    });
  }

  root.PRR_BACKUP = { exportData, importData, newPrompts, deleteAll };
})(self);
