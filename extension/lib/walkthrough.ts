// The service worker's walkthrough: the connected AI writes it (lib/provider.js), and it is kept here for the last three head
// commits of each pull request, in IndexedDB so that it takes no room from your notes. The helper is asked only what needs
// gh or your saved AI review: the ticket, the commits since, and walkthroughs it saved before. Its answer is turned into what
// lib/walkthrough-answers.js checks, so what is drawn is held to the same rules.
type PrrWalkHost = (name: string, more?: object) => Promise<any>;
interface PrrWalkFields { owner?: string; repo?: string; pr?: string | number; head?: string; remove?: boolean }
interface PrrWalkRecord { made: PrrWtEntry[]; run: { job?: string; head?: string; ticket?: any; failed?: { state: string; code?: string; detail?: string; head?: string } } | null; removed?: boolean }
declare var PRR_WALK: {
  start(fields: PrrWalkFields, host: PrrWalkHost): Promise<any>;
  get(fields: PrrWalkFields, host: PrrWalkHost): Promise<any>;
  cancel(fields: PrrWalkFields, host: PrrWalkHost): Promise<{ cancelled: boolean }>;
  done(job: string, url: string, result: PrrJobResult): Promise<void>;
  entryOf(output: any, ticket?: any): PrrWtEntry;
};
(function (root: typeof globalThis) {
  'use strict';
  const HEADS = 3, LINE_CHARS = 300, ART_LINE_CHARS = 5000, ART_LINES = 200, KEPT_BYTES = 450000;
  const SHA = /^[0-9a-f]{40}$/;
  const HUNK = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

  // ---- storage
  const memory = new Map<string, any>();
  let opening: Promise<IDBDatabase> | null = null;
  function db() {
    if (!opening) {
      opening = new Promise<IDBDatabase>((resolve, reject) => {
        const open = (root.indexedDB as IDBFactory).open('prr', 1);
        open.onupgradeneeded = () => open.result.createObjectStore('walkthroughs');
        open.onsuccess = () => resolve(open.result);
        open.onerror = () => { opening = null; reject(open.error); };
      });
    }
    return opening;
  }
  async function store(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest): Promise<any> {
    const held = await db();
    return new Promise((resolve, reject) => {
      const tx = held.transaction('walkthroughs', mode);
      const asked = work(tx.objectStore('walkthroughs'));
      tx.oncomplete = () => resolve(asked.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  }
  const read = async (key: string) => (root.indexedDB ? store('readonly', (s) => s.get(key)) : memory.get(key));
  const write = async (key: string, value: unknown) => { if (root.indexedDB) await store('readwrite', (s) => s.put(value, key)); else memory.set(key, value); };

  // one change at a time
  let queue: Promise<unknown> = Promise.resolve();
  function change<T>(key: string, edit: (record: PrrWalkRecord) => T | Promise<T>): Promise<T> {
    const done = queue.then(async () => {
      const record: PrrWalkRecord = Object.assign({ made: [], run: null }, await read(key));
      const out = await edit(record);
      await write(key, record);
      return out;
    });
    queue = done.catch(() => {});
    return done;
  }
  const keyOf = (fields: PrrWalkFields) => (fields.owner + '/' + fields.repo + '/pull/' + fields.pr).toLowerCase();
  const urlOf = (fields: PrrWalkFields) => 'https://github.com/' + fields.owner + '/' + fields.repo + '/pull/' + fields.pr;

  // ---- the provider's answer, as an entry
  function linesOf(diff: unknown) {
    const out: PrrWtLine[] = [];
    let old = 0, now = 0, art = false;
    for (const line of String(diff || '').split('\n')) {
      const hit = HUNK.exec(line);
      const mark = line.charAt(0);
      if (hit) { old = Number(hit[1]); now = Number(hit[2]); out.push(['@', now, line.slice(0, LINE_CHARS)]); continue; }
      if (!out.length) continue;
      if (mark === '+') { art = art || line.length > ART_LINE_CHARS; out.push(['+', now++, line.slice(1, LINE_CHARS + 1)]); }
      else if (mark === '-') out.push(['-', old++, line.slice(1, LINE_CHARS + 1)]);
      else if (mark === ' ') { out.push([' ', now++, line.slice(1, LINE_CHARS + 1)]); old++; }
    }
    return { lines: out, art };
  }

  function entryOf(output: any, ticket?: any): PrrWtEntry & { commits: PrrWtCommit[]; files: PrrWtFile[] } {
    const notRead = new Set((output.not_read || []).map((f: any) => f.path));
    let room = KEPT_BYTES;
    const files = output.files.map((f: any) => {
      const read = linesOf(f.diff);
      if (read.art || (/\.svg$/i.test(f.path) && read.lines.length > ART_LINES)) { notRead.add(f.path); read.lines = []; }
      const lines: PrrWtLine[] = [];
      for (const row of read.lines) {
        room -= new TextEncoder().encode(JSON.stringify(row)).length + 1;
        if (room < 0) break;
        lines.push(row);
      }
      return { path: f.path, status: f.status === 'removed' ? 'deleted' : f.status, lines };
    });
    const answer: Record<string, any> = { summary: output.summary, points: output.points || [], out_of_scope: output.out_of_scope || [],
      changes: output.changes.map((c: any) => Object.assign({}, c, { commits: (c.commits || []).map((one: any) => one.sha) })) };
    if (output.picture) answer.picture = output.picture;
    return { head: output.head_sha, commits: output.commits || [], files, ticket: ticket || null, not_read: Array.from(notRead).sort(), answers: [JSON.stringify(answer)] };
  }

  // the ticket as the provider takes it: no empty text
  function ticketInput(ticket: any) {
    if (!ticket) return undefined;
    const full = (value: object) => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== ''));
    return full(Object.assign({}, ticket, { points: ticket.points.filter((p: any) => p.text).map(full) }));
  }

  function settle(record: PrrWalkRecord, job: string, result: PrrJobResult) {
    const run = record.run;
    if (!run || run.job !== job) return;
    if (result.ok) {
      const entry = entryOf(result.output, run.ticket);
      record.made = record.made.filter((e) => e.head !== entry.head).concat(entry).slice(-HEADS);
      record.run = null;
    } else {
      record.run = { failed: { state: result.state === 'cancelled' ? 'cancelled' : 'failed', code: result.state, detail: result.detail, head: run.head } };
    }
  }

  // ---- the three things a page asks
  async function command(): Promise<'none' | 'missing' | 'ok'> {
    const ai = await root.PRR_PROVIDER.hello(false);
    if (ai.state === 'none') return 'none';
    return ai.state === 'ready' && !ai.jobs.includes('walkthrough') ? 'missing' : 'ok';
  }

  const connectedTicket = async (fields: PrrWalkFields, host: PrrWalkHost) => (root.PRR_REVIEWS ? root.PRR_REVIEWS.ticket(fields, host) : null);

  async function start(fields: PrrWalkFields, host: PrrWalkHost) {
    const ai = await root.PRR_PROVIDER.hello(false);
    const refused = (message?: string, state?: string) => ({ started: false, reason: 'no-command', message, state });
    if (ai.state !== 'ready') return refused(ai.detail, ai.state);
    if (!ai.jobs.includes('walkthrough')) return refused('The connected AI does not do this.', 'unsupported');
    const got = await host('walkthrough_get', { ticket: true });
    const ticket = (await connectedTicket(fields, host)) || (got.ok && got.ticket) || null;
    const head = SHA.test(String(fields.head)) ? fields.head : '';
    const given: { pr: object; ticket?: unknown } = { pr: Object.assign({ url: urlOf(fields) }, head ? { head_sha: head } : {}) };
    const sent = ticketInput(ticket);
    if (sent) given.ticket = sent;
    return change(keyOf(fields), async (record) => {
      const made = await root.PRR_PROVIDER.begin('walkthrough', given);
      if (!made.ok) return refused(made.detail, made.state);
      const old = record.run && record.run.job;
      record.run = { job: made.job, head, ticket };
      if (old && old !== made.job) await root.PRR_PROVIDER.stop(old);
      return { started: true, head };
    });
  }

  async function get(fields: PrrWalkFields, host: PrrWalkHost): Promise<any> {
    const key = keyOf(fields);
    const record = await change(key, async (held) => {
      if (held.run && held.run.job) {
        const job = await root.PRR_PROVIDER.peek(held.run.job);
        if (!job) settle(held, held.run.job, { ok: false, state: 'lost', detail: 'The answer was lost when the extension restarted. Ask again.' });
        else if (job.state === 'done') settle(held, held.run.job, job.result!);
      }
      return held;
    });
    const out: Record<string, any> = { answer_command: await command(), run: null, walkthrough: null, stale: false, since: 0 };
    if (record.run && record.run.job) {
      const job = await root.PRR_PROVIDER.peek(record.run.job);
      out.run = { state: job && job.state === 'waiting' ? 'waiting' : 'running', head: record.run.head };
      return out;
    }
    if (record.run) out.run = record.run.failed;
    const head = SHA.test(String(fields.head)) ? fields.head : '';
    const entry = record.made.slice().reverse().find((e) => e.head === head) || record.made[record.made.length - 1];
    if (!entry && !record.removed) {
      // one saved by the helper before the connected AI made them
      const before = await host('walkthrough_get');
      // with no helper to ask, nothing is offered
      if (!before.ok && !record.run) return before;
      if (before.ok && (before.walkthrough || before.run)) Object.assign(out, { run: out.run || before.run, walkthrough: before.walkthrough, stale: before.stale, since: before.since });
    } else if (entry) {
      // a review finished after the walkthrough was made still shows its ticket
      out.walkthrough = entry.ticket ? entry : Object.assign({}, entry, { ticket: await connectedTicket(fields, host) });
      if (head !== entry.head) {
        const count = await host('walkthrough_get', { made: { head: entry.head, commits: entry.commits!.map((c) => c.sha) } });
        Object.assign(out, count.ok && count.counted ? { stale: count.stale, since: count.since } : { stale: !!head });
      }
    }
    // an AI that cannot make one still leaves a saved one to read
    if (out.answer_command === 'missing' && out.walkthrough) out.ai = 'none';
    return out;
  }

  async function cancel(fields: PrrWalkFields, host: PrrWalkHost) {
    const stopped = await change(keyOf(fields), async (record) => {
      const run = record.run;
      record.run = null;
      // removed: the saved ones go, and one the helper kept is not brought back
      if (fields.remove) Object.assign(record, { made: [], removed: true });
      if (run && run.job) await root.PRR_PROVIDER.stop(run.job);
      return !!run;
    });
    const before = await host('walkthrough_cancel');
    return { cancelled: stopped || !!(before.ok && before.cancelled) };
  }

  function done(job: string, url: string, result: PrrJobResult): Promise<void> {
    const hit = /^https:\/\/github\.com\/([^/]+\/[^/]+\/pull\/[0-9]+)/.exec(url);
    return hit ? change(hit[1].toLowerCase(), (record) => settle(record, job, result)) : Promise.resolve();
  }

  root.PRR_WALK = { start, get, cancel, done, entryOf };
})(typeof self === 'undefined' ? globalThis : self);
