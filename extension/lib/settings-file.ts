// Keeps chrome.storage and the helper's settings file (~/.config/ai-pr-review/settings.json) in step. Run by the service
// worker and by Preferences, one at a time. Every value from the file is checked here. A new prompt or editor link from
// the file is held until you accept it in Preferences. An invalid file changes nothing and is not overwritten.
type PrrFileValues = Record<string, any>;
interface PrrFileState {
  status: 'ok' | 'none' | 'old' | 'newer' | 'invalid' | 'failed';
  skipped?: string[];                          // settings the helper does not know, so did not write
  path?: string; shown?: string; exists?: boolean; problems?: string[];
  pending?: Partial<Record<string, string>>;   // 'link', and 'prompts.<id>' for each prompt
  declined?: string[];
}
type PrrDeclined = Partial<Record<string, { file: unknown; browser: unknown }>>;
type PrrAskHost = (op: string, fields: object) => Promise<any>;
declare var PRR_SETTINGS_FILE: {
  KEY: string;
  check(data: unknown): { values: PrrFileValues; problems: string[] };
  plan(base: PrrFileValues, browser: PrrFileValues, file: PrrFileValues, declined: PrrDeclined):
    { toBrowser: PrrFileValues; toFile: PrrFileValues; base: PrrFileValues; pending: PrrFileValues };
  sync(ask: PrrAskHost): Promise<PrrFileState>;
  answer(ask: PrrAskHost, key: string, value: string, accept: boolean): Promise<PrrFileState>;
};
(function (root: typeof globalThis) {
  'use strict';
  const KEY = 'prr.settingsFile';          // {base, declined}: what both sides held when they last agreed
  const RISKY = ['link'];                  // held until you accept them, as each changed prompt is
  const SWITCHES = ['improve', 'ask', 'draft_reply', 'check_ai', 'hide_copilot'];
  const EDITORS = ['', 'vscode', 'cursor', 'zed', 'jetbrains', 'custom'];
  const REPO = /^[a-z0-9._-]{1,100}\/[a-z0-9._-]{1,100}$/;
  const isObject = (value: unknown): value is PrrFileValues => !!value && typeof value === 'object' && !Array.isArray(value);
  const sorted = (value: unknown) => JSON.stringify(isObject(value) ? Object.keys(value).sort().map((key) => [key, value[key]]) : value);
  const same = (a: unknown, b: unknown) => sorted(a) === sorted(b);

  // the known keys of the file that hold good values, and one sentence for each that does not
  function check(data: unknown) {
    const values: PrrFileValues = {}, problems: string[] = [];
    const held = isObject(data) ? data : {};
    const has = (key: string) => Object.prototype.hasOwnProperty.call(held, key);
    const take = (key: string, problem: string) => { if (problem) problems.push('"' + key + '": ' + problem); else values[key] = held[key]; };
    const text = (value: unknown, limit: number) => (typeof value !== 'string' ? 'Use text in quotes.' : value.length > limit ? 'Too long. The limit is ' + limit + ' characters.' : '');
    if (has('prompts')) {
      const bad = !isObject(held.prompts) ? 'Use { "name of the prompt": "its text" }.' : Object.keys(held.prompts).map((id) => {
        const given = held.prompts[id];
        if (typeof given !== 'string') return id.slice(0, 100) + ' needs text in quotes.';
        const problem = root.PRR_PROMPTS.error(id.slice(0, 100), given);
        return problem && id.slice(0, 100) + ': ' + problem;
      }).find(Boolean) || '';
      take('prompts', bad);
    }
    if (has('editor')) take('editor', EDITORS.includes(held.editor) ? '' : 'Use "vscode", "cursor", "zed", "jetbrains", "custom" or "".');
    if (has('link')) take('link', text(held.link, 500) || (held.link ? root.PRR_EDITOR.patternProblem(held.link) : ''));
    if (has('sounds_like')) take('sounds_like', typeof held.sounds_like === 'string' ? '' : 'Use text in quotes.');
    SWITCHES.forEach((key) => { if (has(key)) take(key, typeof held[key] === 'boolean' ? '' : 'Use true or false.'); });
    if (has('folders')) {
      const bad = !isObject(held.folders) ? 'Use { "owner/repo": "/full/path" }.' : Object.keys(held.folders).map((repo) => {
        const folder = held.folders[repo];
        if (!REPO.test(repo)) return repo.slice(0, 100) + ' is not owner/repo in lower case.';
        if (typeof folder !== 'string' || folder.length > 1000) return repo + ' needs a folder path in quotes.';
        const problem = root.PRR_EDITOR.folderProblem(folder);
        return problem && repo + ': ' + problem;
      }).find(Boolean) || '';
      take('folders', bad);
    }
    return { values, problems };
  }

  // Three-way: `base` is what both sides last agreed on, so whichever side differs from it is the side that changed.
  // When both changed, the file wins. Folders are merged one repository at a time, and prompts one prompt at a time.
  function plan(base: PrrFileValues, browser: PrrFileValues, file: PrrFileValues, declined: PrrDeclined) {
    const toBrowser: PrrFileValues = {}, toFile: PrrFileValues = {}, next: PrrFileValues = {}, pending: PrrFileValues = {};
    Object.keys(browser).forEach((key) => {
      const b = browser[key], f = file[key], s = base[key];
      if (f === undefined) { toFile[key] = next[key] = b; return; }
      if (key === 'folders') {
        const merged: PrrFileValues = {}, old = s || {};
        Array.from(new Set([...Object.keys(f), ...Object.keys(b), ...Object.keys(old)])).forEach((repo) => {
          const value = f[repo] === old[repo] ? b[repo] : f[repo];
          if (value !== undefined) merged[repo] = value;
        });
        if (!same(merged, b)) toBrowser[key] = merged;
        if (!same(merged, f)) toFile[key] = merged;
        next[key] = merged;
        return;
      }
      if (key === 'prompts') {
        const old: PrrFileValues = s || {}, here: PrrFileValues = {}, there: PrrFileValues = {}, agreed: PrrFileValues = {};
        const set = (into: PrrFileValues, id: string, value: unknown) => { if (value !== undefined) into[id] = value; };
        Array.from(new Set([...Object.keys(f), ...Object.keys(b), ...Object.keys(old)])).forEach((id) => {
          const mine = b[id], theirs = f[id], was = old[id];
          const no = declined['prompts.' + id];
          const refused = !!no && no.file === theirs;
          // the browser's side of it goes to both when only it changed, or changed after you refused the file's text
          if (mine === theirs || theirs === was || (refused && no!.browser !== mine)) { [here, there, agreed].forEach((into) => set(into, id, mine)); return; }
          // removed from the file: back to the default, which needs no asking
          if (theirs === undefined) return;
          if (!refused) pending['prompts.' + id] = theirs;
          set(here, id, mine); set(there, id, theirs); set(agreed, id, was);
        });
        if (!same(here, b)) toBrowser[key] = here;
        if (!same(there, f)) toFile[key] = there;
        next[key] = agreed;
        return;
      }
      if (same(f, b)) { next[key] = f; return; }
      if (s !== undefined && same(f, s)) { toFile[key] = next[key] = b; return; }
      const no = declined[key];
      if (no && same(no.file, f)) {
        if (same(no.browser, b)) next[key] = s; else toFile[key] = next[key] = b;
        return;
      }
      if (RISKY.includes(key) && f !== '') { pending[key] = f; next[key] = s; return; }
      toBrowser[key] = next[key] = f;
    });
    return { toBrowser, toFile, base: next, pending };
  }

  const kept = async (): Promise<{ base: PrrFileValues; declined: PrrDeclined }> => {
    const held = ((await chrome.storage.local.get(KEY))[KEY] || {}) as PrrFileValues;
    return { base: isObject(held.base) ? held.base : {}, declined: isObject(held.declined) ? held.declined : {} };
  };
  const locked = <T>(run: () => Promise<T>): Promise<T> => (root.navigator && root.navigator.locks ? root.navigator.locks.request(KEY, run) as Promise<T> : run());

  async function once(ask: PrrAskHost, again: boolean): Promise<PrrFileState> {
    const read = await ask(root.PRR_CONTRACT.op.SETTINGS_READ, {});
    if (!read || !read.ok) {
      const state = read && read.state;
      if (state === 'protocol' && Number(read && read.helper) > PRR_CONTRACT.version) return { status: 'newer' };
      return { status: state === 'host-missing' ? 'none' : PRR_CONTRACT.OUTDATED.includes(state!) ? 'old' : 'failed' };
    }
    const where = { path: String(read.path), shown: String(read.shown), exists: !!read.exists };
    const { values, problems } = check(read.data);
    if (read.problem) problems.unshift(String(read.problem));
    if (problems.length) return Object.assign({ status: 'invalid' as const, problems }, where);
    const { base, declined } = await kept();
    const browser = (await root.PRR_SETTINGS.read()) as unknown as PrrFileValues;
    const made = plan(where.exists ? base : {}, browser, values, declined);
    let skipped: string[] = [];
    if (Object.keys(made.toFile).length) {
      const wrote = await ask(root.PRR_CONTRACT.op.SETTINGS_WRITE, { values: made.toFile, rev: String(read.rev) });
      if (!wrote || !wrote.ok) return Object.assign({ status: 'failed' as const }, where);
      // the file changed between the read and the write: read it again
      if (!wrote.written) return again ? once(ask, false) : Object.assign({ status: 'failed' as const }, where);
      where.exists = true;
      if (Array.isArray(wrote.skipped)) skipped = wrote.skipped.map(String);
    }
    if (Object.keys(made.toBrowser).length) await root.PRR_SETTINGS.write(made.toBrowser as Partial<PrrSettingsValues>);
    await chrome.storage.local.set({ [KEY]: { base: made.base, declined } });
    const at = (held: PrrFileValues, key: string) => (key.startsWith('prompts.') ? held.prompts?.[key.slice(8)] : held[key]);
    const refused = Object.keys(declined).filter((key) => at(values, key) !== undefined && same(declined[key]!.file, at(values, key)) && !same(at(values, key), at(browser, key)));
    return Object.assign({ status: 'ok' as const, pending: made.pending, declined: refused }, skipped.length ? { skipped } : {}, where);
  }

  const sync = (ask: PrrAskHost) => locked(() => once(ask, true));

  // Your answer about a value held back. `value` is the one you were shown: a newer one in the file is asked about again.
  function answer(ask: PrrAskHost, key: string, value: string, accept: boolean) {
    return locked(async () => {
      const { base, declined } = await kept();
      const browser = (await root.PRR_SETTINGS.read()) as unknown as PrrFileValues;
      const id = key.startsWith('prompts.') ? key.slice(8) : '';
      if (accept) {
        await root.PRR_SETTINGS.write(id ? { prompts: { ...browser.prompts, [id]: value } } : { [key]: value });
        if (id) base.prompts = { ...base.prompts, [id]: value }; else base[key] = value;
        delete declined[key];
      } else declined[key] = { file: value, browser: id ? browser.prompts[id] : browser[key] };
      await chrome.storage.local.set({ [KEY]: { base, declined } });
      return once(ask, true);
    });
  }

  root.PRR_SETTINGS_FILE = { KEY, check, plan, sync, answer };
})(self);
