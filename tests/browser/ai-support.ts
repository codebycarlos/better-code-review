// Shared by improve.spec.ts and ask.spec.ts: the content scripts on a fixture page with a stand-in helper.
// Headless only. Nothing here reaches GitHub or an AI: every request but the fixture itself is refused.
'use strict';
const assert: typeof import('node:assert') = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./harness.ts');
import type { Browser, Page } from 'playwright';

const OPEN = S.copyExtension();
const entry = JSON.parse(fs.readFileSync(path.join(S.EXT, 'manifest.json'), 'utf8')).content_scripts[0];
const HEAD = 'a'.repeat(40);
const BODY = '`find` can return nothing here.';
const SUGGESTION = 'Could `find` return nothing here?';

// runs in the page: `fake` is the helper and the service worker's `ai.*` messages, and keeps what it was asked
function fake(setup: Record<string, unknown>) {
  const state: any = Object.assign({ rows: [], data: {}, jobs: {}, calls: [], updates: [], settings: {}, command: 'ok', update: null }, setup);
  let made = 0;
  const answer = (m: any): unknown => {
    if (m.type.startsWith('ai.')) return ai(m.type, m);
    if (m.type !== 'row.op') return { ok: false, state: 'no-review' };
    if (state.helper === 'absent') return { v: 1, ok: false, state: 'host-missing', data: {} };
    const f = m.fields;
    state.calls.push(m.op);
    if (m.op === 'pr_comments') return { ok: true, viewer: 'me', author: 'sam-k', state: 'open', comments: JSON.parse(JSON.stringify(state.rows)), data: JSON.parse(JSON.stringify(state.data)), commands: 'ok' };
    if (m.op === 'comment_save') {
      const now: any = Object.assign({}, state.data[f.node_id]);
      ['status', 'note', 'suggestion', 'asked'].forEach((k) => { if (k in f) now[k] = f[k] || undefined; });
      state.data[f.node_id] = now;
      return Object.assign({ ok: true, node_id: f.node_id }, now);
    }
    if (m.op === 'ai_start') {
      const job = 'job' + (++made);
      const about = f.kind === 'improve' ? { body: f.body, instruction: f.instruction } : { question: f.question, head: f.head };
      state.jobs[job] = { kind: f.kind, comment: f.comment, fields: f, reply: { ok: true, job, job_state: 'running', about: JSON.stringify(about), supplied: [] } };
      return { ok: true, started: true, job, job_state: 'running' };
    }
    if (m.op === 'ai_result') {
      if (f.job) return state.jobs[f.job] ? state.jobs[f.job].reply : { ok: true, job: f.job, job_state: 'gone' };
      if (f.kind) {
        const found = (Object.values(state.jobs) as any[]).reverse().find((j) => j.kind === f.kind && j.comment === f.comment);
        return found ? found.reply : { ok: true, job: null };
      }
      return { ok: true, answer_command: state.command };
    }
    if (m.op === 'ai_cancel') { Object.assign(state.jobs[f.job].reply, { job_state: 'cancelled' }); return { ok: true }; }
    if (m.op === 'comment_update') {
      state.updates.push(f);
      if (state.update) return state.update;
      state.rows.find((r: any) => r.node_id === f.node_id).body = f.text;
      state.data[f.node_id] = { status: 'ready' };
      return { ok: true, updated: true, node_id: f.node_id, body: f.text, status: 'ready' };
    }
    return { ok: false, state: 'bad-op' };
  };
  const ai = (type: string, m: any) => {
    state.calls.push(type);
    if (type === 'ai.hello') return { ok: true, ai: { state: state.command === 'ok' ? 'ready' : 'silent', jobs: state.offers || ['improve', 'ask', 'reply', 'check'] } };
    if (['ai.improve', 'ai.ask', 'ai.reply', 'ai.check'].includes(type)) {
      const job = 'job' + (++made);
      state.jobs[job] = { kind: type.slice(3), input: JSON.parse(JSON.stringify(m.input)), reply: { ok: true, job, state: 'running' } };
      return { ok: true, job, state: 'running' };
    }
    const found = state.jobs[m.job];
    if (type === 'ai.job') return found ? found.reply : { ok: false, state: 'lost' };
    if (type === 'ai.cancel' && found) { Object.assign(found.reply, { state: 'done', result: { ok: false, state: 'cancelled' } }); return { ok: true }; }
    return { ok: false, state: 'bad-message' };
  };
  // value: {comment} for Improve, {answer} for Ask AI; more: for Improve, the whole result of a job that failed
  state.finish = (job: string, value: any, more?: any) => {
    const one = state.jobs[job];
    if (!one.input) return Object.assign(one.reply, { job_state: 'done', answer: JSON.stringify(value) }, more);
    // for Draft reply: {reply, note, proof}, or {replies: {id: the same}}; for Check: {answer, why, quote}
    const result = (c: any) => {
      if (one.kind === 'reply') {
        const v = value.replies ? value.replies[String(c.id)] : value;
        return v && Object.assign({ key: c.key, text: v.reply }, v.view ? { view: v.view } : {}, v.note ? { note: v.note } : {}, v.proof && v.proof.length ? { proof: v.proof } : {});
      }
      if (one.kind === 'check') return Object.assign({ key: c.key, answer: value.answer, text: value.why }, value.quote ? { proof: [{ sha: 'b'.repeat(40), path: 'src/a.ts', quote: value.quote }] } : {});
      return { key: c.key, text: value && (value.comment || value.answer) };
    };
    const done = more && more.ok === false ? more : { ok: true, output: { results: one.input.comments.map(result).filter(Boolean) } };
    return Object.assign(one.reply, { state: 'done', result: done });
  };
  // GitHub's edit boxes, holding what was saved. The classic fixture's script fills its own, from __fixtureRaw, once the
  // menu is opened, and its form shows when Edit is pressed. The React page gets its boxes here, already open.
  document.addEventListener('click', (e) => {
    const edit = (e.target as Element).closest('.js-comment-edit-button');
    if (edit) edit.closest('.js-comment')!.querySelector<HTMLElement>('form.js-comment-update')!.style.display = 'block';
  }, true);
  state.boxes = () => {
    const mine = state.rows.find((r: any) => r.mine);
    (window as any).__fixtureRaw = mine ? mine.body : '';
    document.querySelectorAll('[class*="ReviewThreadWrapper__"]').forEach((wrapper) => {
      const comment = wrapper.closest('[data-marker-navigation-comment-id]');
      const row = comment && state.rows.find((r: any) => r.mine && r.node_id === comment.getAttribute('data-marker-navigation-comment-id'));
      if (!row || wrapper.querySelector('textarea')) return;
      const box = document.createElement('textarea');
      box.setAttribute('aria-label', 'Markdown value');
      box.defaultValue = row.body;
      wrapper.append(box);
    });
  };
  const event = { addListener() {}, removeListener() {} };
  const get = (keys: any, done?: (value: unknown) => void) => {
    if (keys === 'prr.consent') { const said = { [keys]: { version: 1 } }; if (done) done(said); return Promise.resolve(said); }
    const out = keys === 'prr.settings' ? { 'prr.settings': state.settings } : keys && !Array.isArray(keys) && typeof keys === 'object' ? keys : {};
    if (done) done(out);
    return Promise.resolve(out);
  };
  (window as any).fake = state;
  (window as any).chrome = {
    runtime: { id: 'fake', sendMessage: async (m: unknown) => { await new Promise((r) => setTimeout(r, 20)); return answer(m); }, getManifest: () => ({}), onMessage: event, getURL: (p: string) => p },
    storage: { local: { get, set: async () => {} }, sync: { get, set: async () => {} }, onChanged: event }
  };
}

const row = (n: number, extra: object) => Object.assign({ id: n, node_id: 'N' + n, author: 'sam-k', mine: false, pending: false, body: 'Comment ' + n, ai: false, thread: 'T' + n, resolved: false, path: 'src/a.ts', line: 12, old: false }, extra);
const MINE = { mine: true, pending: true, author: 'me', body: BODY };

// the first comment is read from the helper, then the drawing has had time to finish; a slow machine takes over a second for the first
const settled = async (page: Page) => {
  await page.waitForFunction(() => { const first = self.PRR.block.onPage()[0]; return !first || self.PRR.block.hit(first.container) !== null; }, null, { timeout: 15000 });
  await page.clock.runFor(900);
};

// setup: {settings, command, mine: how many of the page's comments are your pending ones, data: status and so on by place}
async function withPage(browser: Browser, setup: Record<string, any>, run: (page: Page, rows: any[]) => unknown, { fixture = 'classic-files-pending.html', suffix = '/files', from = OPEN, extra = '' } = {}) {
  const ctx = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'], viewport: { width: 1280, height: 900 } });
  try {
    const url = 'https://github.com/acme/widgets/pull/42' + suffix;
    const page = await ctx.newPage();
    await page.clock.install();
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.route('**/*', (route: import('playwright').Route) => (route.request().url() === url ? route.fulfill({ contentType: 'text/html', body: extra + S.fixture(fixture) }) : route.abort()));
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.evaluate('(' + fake + ')(' + JSON.stringify({ settings: setup.settings || {}, command: setup.command || 'ok', helper: setup.helper || '' }) + ')');
    for (const file of entry.js) await page.addScriptTag({ content: fs.readFileSync(path.join(from, file), 'utf8') });
    for (const file of entry.css) await page.addStyleTag({ content: fs.readFileSync(path.join(from, file), 'utf8') });
    const found = await page.evaluate(() => self.PRR.block.onPage().filter((p: any) => !p.issue).map((p: any) => ({ id: p.id, nodeId: p.nodeId })));
    const rows = found.map((p: any, at: number) => row(Number(p.id) || at + 1, Object.assign({ node_id: p.nodeId || 'N' + p.id }, at < (setup.mine || 1) ? MINE : {})));
    const data: Record<string, unknown> = {};
    (setup.data || []).forEach((value: unknown, at: number) => { if (value) data[rows[at]!.node_id] = value; });
    await page.evaluate(([list, kept]) => { const stub = (window as any).fake; stub.rows = list; stub.data = kept; stub.boxes(); self.PRR.block.reset(); self.PRR.loop.schedule(); }, [rows, data]);
    await settled(page);
    await run(page, rows);
    assert.deepStrictEqual(errors, []);
  } finally { await ctx.close(); }
}

// the three-dot menu's entry for the first comment, pressed
const menu = (page: Page, key: string) => page.evaluate((wanted: string) => {
  const item = self.PRR.actions.items(self.PRR.block.hit(self.PRR.block.onPage()[0]!.container)!).find((i: any) => i.key === wanted);
  if (!item) return false;
  item.run();
  return true;
}, key);
const calls = (page: Page, op: string) => page.evaluate((name: string) => (window as any).fake.calls.filter((c: string) => c === name).length, op);
const started = (page: Page, count = 1) => page.waitForFunction((n: number) => Object.keys((window as any).fake.jobs).length >= n, count);
const finish = (page: Page, job: string, value: unknown, more?: unknown) => page.evaluate(([j, v, m]) => (window as any).fake.finish(j, v, m), [job, value, more || {}]);
// what a reload does: nothing held in the page is left, the helper still has its jobs and notes
const reload = async (page: Page) => {
  await page.evaluate(() => { self.PRR.block.reset(); self.PRR.loop.schedule(); });
  await settled(page);
};
const boxed = (page: Page) => page.evaluate(() => Array.from(document.querySelectorAll('textarea[aria-label="Markdown value"], form.js-comment-update textarea'), (t) => (t as HTMLTextAreaElement).value));
const host = () => Array.from(document.querySelectorAll('[data-prr-block]'), (n) => n.textContent! + n.innerHTML).join('');

module.exports = { S, OPEN, HEAD, BODY, SUGGESTION, withPage, menu, calls, started, finish, reload, boxed, host };
