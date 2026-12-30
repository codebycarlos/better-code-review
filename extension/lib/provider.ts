// The service worker's side of interface/INTERFACE.md: which provider is connected, what it can do, and one native messaging
// port for each job. Needs lib/provider-schema.js, lib/provider-rules.js and lib/settings.js.
interface PrrAiView { state: string; id: string; name: string; version: string; jobs: string[]; problem: string; detail: string }
interface PrrJobResult { ok: boolean; state?: string; detail?: string; output?: any; job?: string }
interface PrrJobRecord { apply?: any; job: string; name: string; ai?: string; pr: string; keys: string[]; state: 'waiting' | 'running' | 'done'; at: number; input?: any; signature?: string; result?: PrrJobResult; cancel?: () => void; read?: boolean; tabs?: number[] }
declare var PRR_PROVIDER: {
  handle(msg: any, sender: chrome.runtime.MessageSender): Promise<any>;
  hello(fresh?: boolean): Promise<PrrAiView>;
  gate(): Promise<'on' | 'none' | 'silent'>;
  idOf(name: unknown): string;
  hostName: string;
  begin(job: string, given: unknown): Promise<PrrJobResult>;
};
(function (root: typeof globalThis) {
  'use strict';
  const SCHEMA = root.PRR_SCHEMA, RULES = root.PRR_RULES;
  const CONNECTION = 'prr.ai', HELLO = 'prr.ai.hello', JOBS = 'prr.ai.jobs';
  const HELLO_MS = 60000, KEPT = 10;
  const FAILED_MS = 2000;                 // a failed check is asked again soon, so that Try again can work
  const LONG = ['improve', 'reply', 'check', 'explain'];
  // every adapter does every job; `review_since` is a review with since_sha
  const KNOWN = ['review', 'review_since', 'reviews', 'stop', 'address', 'addresses'].concat(LONG);
  const WORDS: Record<string, string> = {
    none: 'No agent is connected.',
    permission: 'Chrome has not allowed the connection. Connect again in Preferences.',
    missing: 'The connection was not found on this computer.',
    crash: 'The agent stopped before it answered. Try again.',
    timeout: 'The agent did not answer in time. Try again.',
    form: RULES.UNREADABLE,
    version: 'Update your agent connection or the extension, so that they match.',
    unsupported: 'The connected agent does not do this.',
    cancelled: 'Cancelled.',
    lost: 'The answer was lost when the extension restarted. Ask again.',
    'bad-message': 'The request could not be built.',
    'not-allowed': 'This page may not ask for that.'
  };
  const no = (state: string, detail?: string): PrrJobResult => ({ ok: false, state, detail: detail || WORDS[state] });

  const get = (area: chrome.storage.StorageArea, key: string) => new Promise<any>((resolve) => area.get(key, (got: any) => resolve(got && got[key])));
  const set = (area: chrome.storage.StorageArea, key: string, value: unknown) => new Promise<void>((resolve) => area.set({ [key]: value }, resolve));

  const idOf = (name: unknown) => { const id = String(name || '').trim().toLowerCase(); return /^[a-z0-9_]{1,40}$/.test(id) ? id : ''; };
  const hostName = 'com.better_code_review.helper';

  async function allowed() {
    if (chrome.permissions) return chrome.permissions.contains({ permissions: ['nativeMessaging'] });
    return !!chrome.runtime.connectNative;
  }

  function disconnected(message: string) {
    if (/host not found|forbidden/i.test(message)) return no('missing');
    if (/communicating/i.test(message)) return no('form');
    return no('crash');
  }

  // What one answer means: {ok: true, output}, or a failure in the extension's words or the provider's one sentence.
  function read(job: string, input: unknown, reply: any) {
    if (!reply || typeof reply !== 'object' || new TextEncoder().encode(JSON.stringify(reply)).length > SCHEMA.max_answer_bytes) return no('form');
    const theirs = reply.interface;
    if (theirs !== SCHEMA.interface) {
      if (!Number.isInteger(theirs)) return job === 'hello' && typeof reply.ok === 'boolean' ? no('version', 'This adapter did not say which interface version it supports. Update the helper or your adapter.') : no('form');
      return no('version', 'This adapter uses interface version ' + theirs + '. The extension ' + (theirs < SCHEMA.interface
        ? 'needs ' + SCHEMA.interface + ' or later. Update the helper or your adapter.' : 'supports up to ' + SCHEMA.interface + '. Update the extension.'));
    }
    if (reply.ok === true) {
      const output = RULES.output(job, reply.output, input);
      return output ? { ok: true, output } : no('form');
    }
    const error = reply.error;
    if (reply.ok !== false || !error || typeof error.code !== 'string' || typeof error.message !== 'string' || !error.message) return no('form');
    const state = ['unsupported', 'version', 'setup', 'missing'].includes(error.code) ? error.code : 'failed';
    const said = Array.from(error.message).slice(0, 200).join('');
    return no(state, said || WORDS[state] || 'The agent could not do this.');
  }

  // One job, one port, one answer. Closing the port is how a job is cancelled. `held.cancel` is set while it runs.
  function exchange(id: string, job: string, input: any, held?: PrrJobRecord) {
    const seconds = SCHEMA.jobs[job].seconds;
    return new Promise<PrrJobResult>((resolve) => {
      let port: chrome.runtime.Port | null = null, timer: ReturnType<typeof setTimeout> | null = null, done = false;
      const finish = (reply: PrrJobResult) => {
        if (done) return;
        done = true;
        clearTimeout(timer!);
        if (port) { try { port.disconnect(); } catch (e) { /* already closed */ } }
        resolve(reply);
      };
      try {
        port = chrome.runtime.connectNative(hostName);
        port.onMessage.addListener((reply: unknown) => {
          let got;
          try { got = read(job, input, reply); } catch (e) { got = no('form'); }
          finish(got);
        });
        port.onDisconnect.addListener(() => finish(disconnected(String((chrome.runtime.lastError || (port as chrome.runtime.Port & { error?: { message?: string } }).error || {}).message || ''))));
        if (seconds) timer = setTimeout(() => finish(no('timeout')), seconds * 1000);
        if (held) held.cancel = () => finish(no('cancelled'));
        port.postMessage({ ai: id, interface: SCHEMA.interface, job, input });
      } catch (e) { finish(no('crash')); }
    });
  }

  // ---- hello: the one cached answer to "is there an AI, and what can it do?"
  const view = (state: string, extra?: Partial<PrrAiView>): PrrAiView => Object.assign({ state, id: '', name: '', version: '', jobs: [] as string[], problem: '', detail: WORDS[state] || '' }, extra);
  let asking: { id: string; promise?: Promise<PrrAiView> } | null = null;      // {id, promise}: one hello at a time

  async function ask(id: string): Promise<PrrAiView> {
    const got = await exchange(id, 'hello', {});
    const found = got.ok
      ? view('ready', { id, name: got.output.name, version: got.output.version, jobs: KNOWN.slice(), problem: got.output.problem || '' })
      : view(got.state!, { id, detail: got.detail });
    // a Disconnect or another Connect while this one ran wins
    const now = await get(chrome.storage.local, CONNECTION);
    if (now && now.id === id) await set(chrome.storage.local, HELLO, Object.assign({ at: Date.now() }, found));
    return found;
  }

  async function hello(fresh?: boolean): Promise<PrrAiView> {
    const connection = await get(chrome.storage.local, CONNECTION);
    const id = connection && idOf(connection.id);
    if (!id) return view('none');
    if (!(await allowed())) return view('permission', { id });
    // connected under older wording: nothing runs until the person agrees again, which Connect asks for
    if (!(await root.PRR_SWITCH.aiAgreed())) return view('permission', { id, detail: 'What agent buttons do has changed. Press Connect in Preferences to agree.' });
    const cached = await get(chrome.storage.local, HELLO);
    if (!fresh && cached && cached.id === id && Date.now() - cached.at < (cached.state === 'ready' ? HELLO_MS : FAILED_MS)) { const { at, ...rest } = cached; return rest; }
    if (!asking || asking.id !== id) {
      const mine: { id: string; promise?: Promise<PrrAiView> } = { id };
      mine.promise = ask(id).finally(() => { if (asking === mine) asking = null; });
      asking = mine;
    }
    return asking.promise!;
  }

  // what a GitHub page is told: 'none' draws nothing about AI, 'silent' is connected but not answering
  async function gate(): Promise<'on' | 'none' | 'silent'> {
    // GitHub's answer is not held for a slow hello: after a moment the last one is used, and this one still updates it
    const last = async () => { await new Promise((next) => setTimeout(next, 300)); return (await get(chrome.storage.local, HELLO)) || { state: 'silent' }; };
    const { state } = await Promise.race([hello(false), last()]);
    return state === 'ready' ? 'on' : state === 'none' ? 'none' : 'silent';
  }

  let turn = 0;                                 // a Disconnect or another Connect while one is being checked wins
  async function connect(name: unknown) {
    const id = idOf(name);
    if (!id) return no('bad-message', 'An adapter name has only letters, digits and _.');
    if (!(await allowed())) return { ok: true, ai: view('permission', { id }) };
    const mine = ++turn;
    // the new one is asked first: a mistyped name must not cancel what is running
    const ai = await ask(id);
    // one that does not connect is not kept, so the working one stays
    if (mine !== turn || ai.state !== 'ready') return { ok: true, ai };
    cancelAll();
    await set(chrome.storage.local, CONNECTION, { id });
    await set(chrome.storage.local, HELLO, Object.assign({ at: Date.now() }, ai));
    return { ok: true, ai };
  }

  async function disconnect() {
    turn++;
    cancelAll();
    await set(chrome.storage.local, CONNECTION, null);
    await set(chrome.storage.local, HELLO, null);
    return { ok: true, ai: view('none') };
  }

  // ---- long jobs: answered at once with a job id, then asked about, so a closed tab loses nothing
  const live = new Map<string, PrrJobRecord>();      // job id -> the record, while this service worker holds it
  let writing = Promise.resolve(), count = 0;

  const stored = async (): Promise<Record<string, PrrJobRecord>> => (chrome.storage.session ? (await get(chrome.storage.session, JOBS)) || {} : {});
  function save(record: PrrJobRecord) {
    let written = false;
    writing = writing.then(async () => {
      if (!chrome.storage.session) return;
      const all = await stored();
      const { cancel, input, signature, apply, ...kept } = record;
      all[record.job] = kept as PrrJobRecord;
      const done = Object.values(all).filter((one) => one.state === 'done' && one.read).sort((a, b) => b.at - a.at);
      for (const old of done.slice(KEPT)) delete all[old.job];
      await set(chrome.storage.session, JOBS, all);
      written = !chrome.runtime.lastError;
    }).catch(() => {});
    return writing.then(() => written);
  }

  async function finish(record: PrrJobRecord, result: PrrJobResult) {
    record.state = 'done';
    record.result = result;
    record.at = Date.now();
    const written = await save(record);
    // an answer that could not be written stays in memory
    if (chrome.storage.session && written) live.delete(record.job);
  }

  function start(record: PrrJobRecord) {
    record.state = 'running';
    save(record);
    exchange(record.ai!, record.name, record.input, record).then(async (result) => {
      if (result.state === 'unsupported') await hello(true);
      // only this worker saves what the agent wrote, so two tabs cannot save it twice
      if (result.ok && record.apply && (root as any).PRR_APPLY) {
        try { result = Object.assign({}, result, { applied: await (root as any).PRR_APPLY(record.name, record.apply, result) }); } catch (e) { result = Object.assign({}, result, { applied: {} }); }
      }
      await finish(record, result);
    });
  }

  function enqueue(ai: string, name: string, input: any, tab?: number, apply?: any) {
    const signature = JSON.stringify([ai, name, input, apply || null]);
    const same = Array.from(live.values()).find((one) => one.state !== 'done' && one.signature === signature);
    if (same) {
      if (tab !== undefined && !same.tabs!.includes(tab)) same.tabs!.push(tab);
      return same;
    }
    const record: PrrJobRecord = { job: Date.now().toString(36) + '-' + (++count), name, ai, pr: input.pr.url, keys: (input.comments || []).map((c: any) => c.key), state: 'running', at: Date.now(), input, signature, apply, tabs: tab === undefined ? [] : [tab] };
    live.set(record.job, record);
    start(record);
    return record;
  }

  function cancel(record: PrrJobRecord) {
    if (record.cancel) record.cancel();
  }
  function cancelAll() {
    for (const record of live.values()) if (record.state === 'running' && record.cancel) record.cancel();
  }

  // A record that says it is running, in a service worker that does not hold it, is from before a restart.
  async function records() {
    await writing;
    const all = await stored();
    for (const [job, one] of Object.entries(all)) if (one.state !== 'done' && !live.has(job)) Object.assign(one, { state: 'done', result: no('lost') });
    for (const [job, one] of live) all[job] = one;
    return all;
  }

  // ---- input: a page says what to work on. The instructions come from Preferences.
  const pick = (value: any, names: string[]): Record<string, any> => Object.fromEntries(names.filter((name) => value && value[name] !== undefined && value[name] !== null && value[name] !== '').map((name) => [name, value[name]]));

  function commentOf(given: unknown) {
    const names = ['id', 'path', 'line', 'start_line', 'side', 'diff_hunk', 'convention', 'annotations'];
    // every key is sent, null when there is nothing
    const out: Record<string, any> = Object.assign(Object.fromEntries(names.map((name) => [name, null])), pick(given, ['key', 'thread', ...names]));
    if (Array.isArray(out.thread)) {
      out.thread = out.thread.map((m: any) => ({ author: m && m.author, mine: m && m.mine, body: RULES.visible(root.PRR_ANSWERS.hide(m && m.body).text) }));
    }
    if (typeof out.diff_hunk === 'string') out.diff_hunk = RULES.visible(root.PRR_ANSWERS.hide(out.diff_hunk).text).slice(0, 20000);
    return out;
  }

  async function inputFor(job: string, given: any): Promise<{ refused: PrrJobResult; input?: undefined } | { refused?: undefined; input: Record<string, any> }> {
    const held: Record<string, any> = await root.PRR_SETTINGS.read();
    const pr: Record<string, any> = Object.assign({ head_sha: null }, pick(given && given.pr, ['url', 'head_sha']));
    const input: Record<string, any> = { pr };
    // the person's wording for a prompt, or the default, behind the fixed opening line
    const instructions = (id: string): string | null => (root.PRR_PROMPTS.error(id, held.prompts[id] ?? root.PRR_PROMPTS.defaults[id])
      ? null : root.PRR_PROMPTS.instruction(id, root.PRR_PROMPTS.values(pr.url), held.prompts));
    const refuse = (id: string) => ({ refused: no('setup', root.PRR_PROMPTS.error(id, held.prompts[id] ?? root.PRR_PROMPTS.defaults[id])!) });
    if (job === 'review') {
      Object.assign(input, { since_sha: null }, pick(given, ['since_sha']));
      const text = instructions('review');
      if (text === null) return refuse('review');
      input.instructions = text;
    }
    if (job === 'stop') Object.assign(input, pick(given, ['id']));
    if (LONG.includes(job) || job === 'address') {
      input.comments = Array.isArray(given && given.comments) ? given.comments.map(commentOf) : [];
      if (new Set(input.comments.map((c: any) => c.key)).size !== input.comments.length) return { refused: no('bad-message') };
      const many = input.comments.length > 1;
      const action = ({ improve: 'reword', reply: 'draft-reply', check: 'check', explain: 'explain', address: 'address' } as Record<string, string>)[job]!;
      const id = !many ? action : job === 'check' ? 'bulk-check' : 'bulk-marked';
      const text = instructions(id);
      if (text === null) return refuse(id);
      // a run of several says which action its comments are under, as a copied bulk prompt does
      input.instructions = text + (id === 'bulk-marked' ? '\n\n' + (({ improve: 'Edit', address: 'Address' } as Record<string, string>)[job] || 'Draft reply') : id === 'bulk-check' ? '\n\nCheck changes' : '');
    }
    return RULES.input(job, input) ? { input } : { refused: no('bad-message') };
  }

  // ---- messages
  const PAGE = /^https:\/\/github\.com\/([A-Za-z0-9-]+\/[A-Za-z0-9._-]+\/pull\/[0-9]+)(?:[/?#]|$)/;
  const prOf = (url: unknown) => { const hit = PAGE.exec(String(url || '')); return hit ? hit[1].toLowerCase() : ''; };

  interface PrrJobSender { own?: boolean; pr?: string; tab?: number }
  // {own: true} for a page of this extension, {pr, tab} for a content script on GitHub, null for anything else. `pr` is '' when
  // the tab shows no pull request: it may then only ask about the jobs it started.
  function senderOf(sender: chrome.runtime.MessageSender): PrrJobSender | null {
    if (!sender || sender.id !== chrome.runtime.id) return null;
    if (String(sender.url).startsWith('chrome-extension://' + chrome.runtime.id + '/')) return { own: true };
    if (!sender.tab) return null;
    // sender.url keeps the address the script started on; GitHub changes pages without loading again, and tab.url follows
    const url = String(sender.tab.url || sender.url);
    return url.startsWith('https://github.com/') ? { pr: prOf(url), tab: sender.tab.id } : null;
  }

  async function run(job: string, given: any, from: PrrJobSender, apply?: any): Promise<PrrJobResult> {
    // where to save belongs to the same pull request as what the job reads
    if (apply && prOf('https://github.com/' + apply.owner + '/' + apply.repo + '/pull/' + apply.pr) !== prOf(given && given.pr && given.pr.url)) return no('not-allowed');
    if (!from.own && prOf(given && given.pr && given.pr.url) !== from.pr) return no('not-allowed');
    const ai = await hello(false);
    if (ai.state !== 'ready') return no(ai.state, ai.detail);
    if (!ai.jobs.includes(job) || (job === 'review' && given && given.since_sha && !ai.jobs.includes('review_since'))) return no('unsupported');
    const made = await inputFor(job, given);
    if (made.refused) return made.refused;
    if (LONG.includes(job)) {
      const record = enqueue(ai.id, job, made.input, from.tab, apply);
      return { ok: true, job: record.job, state: record.state };
    }
    const got = await exchange(ai.id, job, made.input);
    if (got.state === 'unsupported') await hello(true);
    return got;
  }

  async function answer(msg: any, sender: chrome.runtime.MessageSender) {
    const from = senderOf(sender);
    const type = msg.type.slice(3);
    if (!from || (!from.own && !from.pr && type !== 'job' && type !== 'cancel')) return no('not-allowed');
    if (type === 'hello') return { ok: true, ai: await hello(from.own && msg.fresh === true) };
    if (type === 'connect' || type === 'disconnect') {
      if (!from.own) return no('not-allowed');
      return type === 'connect' ? connect(msg.id) : disconnect();
    }
    if (type === 'job' || type === 'cancel') {
      const all = await records();
      const one = Object.prototype.hasOwnProperty.call(all, msg.job) ? all[msg.job] : null;
      if (!one) return no('lost');
      // the tab that started a job may still ask about it, and cancel it, once it shows another page
      const tabs = one.tabs || [], started = from.tab !== undefined && tabs.includes(from.tab);
      if (!from.own && !started && (!from.pr || prOf(one.pr) !== from.pr)) return no('not-allowed');
      if (type === 'cancel') {
        // one comment of a job for several was stopped: the job runs on, and nothing is saved for that one
        if (msg.key) { if (one.apply && one.apply.items) delete one.apply.items[msg.key]; return { ok: true }; }
        if (started) one.tabs = tabs.filter((tab) => tab !== from.tab);
        // another tab that asked for the same job still waits for it
        if (one.state !== 'done' && !(started && one.tabs!.length)) cancel(one);
        return { ok: true };
      }
      // only an answer a tab has been given may make way for newer ones
      if (one.state === 'done' && !one.read) { one.read = true; save(one); }
      return Object.assign({ ok: true, job: one.job, name: one.name, state: one.state }, one.state === 'done' ? { result: one.result } : {});
    }
    if (type === 'jobs') {
      const pr = from.own ? prOf(msg.pr) : from.pr;
      const jobs = Object.values(await records()).filter((one) => prOf(one.pr) === pr).sort((a, b) => b.at - a.at);
      return { ok: true, jobs: jobs.map((one) => ({ job: one.job, name: one.name, state: one.state, keys: one.keys })) };
    }
    if (type !== 'review' && type !== 'reviews' && type !== 'stop' && type !== 'address' && type !== 'addresses' && !LONG.includes(type)) return no('bad-message');
    return run(type, msg.input, from, msg.save);
  }

  // For the worker's own reviews (lib/reviews.js), which has already checked who asked.
  const begin = (job: string, given: unknown) => run(job, given, { own: true });

  root.PRR_PROVIDER = { handle: answer, hello, gate, idOf, hostName, begin };
})(typeof self === 'undefined' ? globalThis : self);
