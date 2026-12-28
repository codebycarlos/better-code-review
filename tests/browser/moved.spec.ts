// What happens to work that waits for an answer while you go to another pull request or another tab. Stand-in helper, headless only.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('./reply-support.ts');
const { S } = A;
type Page = import('playwright').Page;

let browser: import('playwright').Browser;
const launch = async () => browser || (browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true }));
test.after(async () => { if (browser) await browser.close(); });
const BAR = '<div class="diffbar"><div class="diffbar-item"><button type="button" class="js-reviews-toggle">Review changes</button></div></div>';
const it = (name: string, setup: any, run: (page: Page, rows: any[]) => unknown, extra = BAR) => test(name, { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), setup, run, { extra }));

// every request with its pull request, and those of `op` about the first one answered only once `letGo` is called
const hold = (page: Page, op: string, answer?: object) => page.evaluate(([name, reply]: [string, object | undefined]) => {
  const w = window as any, real = w.chrome.runtime.sendMessage;
  w.sent = [];
  w.waiting = [];
  w.chrome.runtime.sendMessage = async (m: any) => {
    w.sent.push([m.op || m.type, String(m.fields?.pr || m.input?.pr?.url.split('/').pop() || '')]);
    if (m.op !== name || w.released || w.sent.at(-1)[1] === '77') return real(m);
    await new Promise<void>((done) => w.waiting.push(done));
    return reply || real(m);
  };
}, [op, answer] as [string, object | undefined]);
const letGo = async (page: Page) => { await page.evaluate(() => { const w = window as any; w.released = true; w.waiting.splice(0).forEach((done: () => void) => done()); }); await page.clock.runFor(1500); };
const goTo77 = async (page: Page) => {
  await page.evaluate(() => { history.pushState({}, '', '/acme/widgets/pull/77/files'); document.dispatchEvent(new Event('turbo:load')); });
  await page.clock.runFor(1500);
};
const sentTo77 = (page: Page) => page.evaluate(() => (window as any).sent.filter(([, pr]: string[]) => pr === '77').map(([op]: string[]) => op));
const tools = async (page: Page, name: string | RegExp) => { await page.getByRole('button', { name: 'Review tools' }).click(); await page.getByRole('menuitem', { name }).click(); };
const held = (page: Page) => page.waitForFunction(() => (window as any).waiting.length > 0);

it('drafting every reply stops when another pull request is open by the time the comments are read', {}, async (page) => {
  await A.arrange(page, 'waiting', {}, 3);
  await hold(page, 'pr_comments');
  await page.evaluate(() => { self.PRR.reply.draftAll(); });
  await held(page);
  await goTo77(page);
  await letGo(page);
  const sent = await sentTo77(page);
  assert.ok(sent.includes('pr_comments'), 'the new pull request was read');
  assert.deepStrictEqual(sent.filter((op: string) => ['reply_facts', 'ai.reply', 'reply_draft_save'].includes(op)), []);
});

it('improving every marked comment stops too', { data: [{ status: 'improve' }] }, async (page) => {
  await hold(page, 'pr_comments');
  await page.evaluate(() => { self.PRR.ai.improveAll(); });
  await held(page);
  await goTo77(page);
  await letGo(page);
  assert.deepStrictEqual((await page.evaluate(() => (window as any).sent)).filter(([op]: string[]) => ['ai.improve', 'comment_save'].includes(op!)), []);
});

for (const [what, answer] of [['the count', { ok: true, ids: ['N1'], kept: 0 }], ['an error', { ok: false, state: 'github' }]] as const) {
  it('Delete AI comments: ' + what + ' that comes back on another pull request says nothing there', {}, async (page) => {
    await page.evaluate(() => { (window as any).fake.rows.forEach((r: any) => { r.ai = true; }); });
    await A.reload(page);
    await hold(page, 'delete_ai', answer);
    await tools(page, /Delete .*AI comments/);
    await held(page);
    await goTo77(page);
    await letGo(page);
    assert.strictEqual(await page.locator('[data-prr-confirm]').count(), 0);
    assert.strictEqual(await page.evaluate(() => document.querySelector('.prr-said-host')?.shadowRoot!.textContent || ''), '');
  });
}

// ---- paid jobs of the pull request you left

const jobStates = (page: Page) => page.evaluate(() => Object.values((window as any).fake.jobs).map((j: any) => j.reply.result?.state || j.reply.state));
const boxes = (page: Page) => page.evaluate(() => Array.from(document.querySelectorAll('[data-prr-block]'), (n) => Array.from(n.shadowRoot!.querySelectorAll('textarea'), (t) => t.value)).flat());

it('leaving drops the drafts that wait their turn, and a running one is there when you come back', {}, async (page, rows) => {
  await A.arrange(page, 'waiting', {}, 11);
  await page.evaluate(() => {
    const w = window as any, real = w.chrome.runtime.sendMessage;
    w.chrome.runtime.sendMessage = async (m: any) => {
      const out = await real(m);
      if (m.type === 'ai.reply' && out.job === 'job2') { out.state = 'waiting'; w.fake.jobs.job2.reply.state = 'waiting'; }
      return out;
    };
    self.PRR.reply.draftAll();
  });
  await A.started(page, 2);
  await page.clock.runFor(1000);
  await goTo77(page);
  assert.deepStrictEqual(await jobStates(page), ['running', 'cancelled']);
  await A.finish(page, 'job1', { reply: 'Written while you were away.' });
  await page.clock.runFor(1500);
  assert.ok(!(await boxes(page)).includes('Written while you were away.'), 'not shown on the other pull request');
  await page.evaluate(() => { history.pushState({}, '', '/acme/widgets/pull/42/files'); document.dispatchEvent(new Event('turbo:load')); });
  await page.clock.runFor(3000);
  assert.ok((await boxes(page)).includes('Written while you were away.'));
  assert.strictEqual((await jobStates(page)).length, 2, 'nothing is asked again');
  assert.ok(await page.evaluate((node: string) => (window as any).fake.drafts[node], rows[0].node_id));
});

it('Improve all sends nothing when you leave while a later comment is read', {}, async (page) => {
  await page.evaluate(() => {
    const w = window as any, rows = w.fake.rows, first = document.getElementById('r' + rows[0].id)!;
    const second = first.cloneNode(true) as HTMLElement;
    second.id = 'r7000000';
    first.after(second);
    // GitHub's page is read for a comment with no text
    rows.push(Object.assign({}, rows[0], { id: 7000000, node_id: 'N7000000', thread: 'TX', body: '' }));
    w.fake.data = Object.fromEntries(rows.filter((r: any) => r.mine).map((r: any) => [r.node_id, { status: 'improve' }]));
    self.PRR.block.reset();
    self.PRR.loop.schedule();
  });
  await page.waitForFunction(() => self.PRR.block.state().data && self.PRR.ai.marked() === 2 && self.PRR.ai.flags().improve);
  await page.evaluate(() => {
    const w = window as any;
    w.waiting = [];
    self.PRR.githubBox.raw = () => new Promise((done) => w.waiting.push(() => done({ ok: true, text: 'Second' })));
    self.PRR.ai.improveAll();
  });
  await held(page);
  await goTo77(page);
  await letGo(page);
  assert.deepStrictEqual(await jobStates(page), []);
});

test('the worker lets the tab that started a job cancel it from another page, and no other tab', async () => {
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
  const event = () => { const on: any[] = []; return { on, addListener: (f: any) => on.push(f) }; };
  const area = (held: any) => ({ get: (key: any, done?: any) => { const out = typeof key === 'string' ? { [key]: held[key] } : held; if (done) done(out); return Promise.resolve(out); }, set: (more: any, done?: any) => { Object.assign(held, more); if (done) done(); return Promise.resolve(); } });
  const asked: string[] = [];
  const connectNative = () => {
    const port = { onMessage: event(), onDisconnect: event(), disconnect() {}, postMessage(q: any) {
      if (q.job !== 'hello') { asked.push(q.input.comments[0].key); return; }
      setImmediate(() => port.onMessage.on.forEach((f) => f({ interface: 1, ok: true, output: { name: 'Fake', version: '1', jobs: ['reply'] } })));
    } };
    return port;
  };
  const context: any = vm.createContext({ TextEncoder, URL, console, setTimeout: () => 0, clearTimeout() {}, chrome: { runtime: { id: 'ext', connectNative }, storage: { local: area({ 'prr.ai': { id: 'fake' } }), session: area({}), sync: area({}), onChanged: event() } } });
  context.self = context;
  for (const file of ['prompts', 'settings', 'ai-answers', 'provider-schema', 'provider-rules', 'provider']) vm.runInContext(fs.readFileSync(path.join(S.EXT, 'lib', file + '.js'), 'utf8'), context);
  const from = (tab: number, where: string) => ({ id: 'ext', url: 'https://github.com/', tab: { id: tab, url: 'https://github.com/' + where } });
  const A42 = 'acme/widgets/pull/42', B77 = 'acme/widgets/pull/77';
  const send = (msg: any, sender: any) => context.PRR_PROVIDER.handle(msg, sender);
  const start = (key: string, tab = 1) => send({ type: 'ai.reply', input: { pr: { url: 'https://github.com/' + A42 }, comments: [{ key, thread: [{ author: 'sam', mine: false, body: key }] }] } }, from(tab, A42));
  const jobs = [];
  for (const key of ['a', 'b', 'c', 'd', 'e', 'f']) jobs.push(await start(key));
  assert.deepStrictEqual(jobs.map((j) => j.state), ['running', 'running', 'running', 'waiting', 'waiting', 'waiting']);
  const [, , , d, e, f] = jobs.map((j) => j.job);
  const state = async (job: string) => { const r = await send({ type: 'ai.job', job }, from(3, A42)); return r.result?.state || r.state; };
  assert.strictEqual((await send({ type: 'ai.cancel', job: d }, from(2, B77))).state, 'not-allowed');
  assert.strictEqual((await send({ type: 'ai.cancel', job: d }, { ...from(1, ''), tab: { id: 1, url: 'https://evil.example/' } })).state, 'not-allowed');
  assert.strictEqual(await state(d), 'waiting');
  await send({ type: 'ai.cancel', job: d }, from(1, B77));
  await send({ type: 'ai.cancel', job: e }, from(1, 'pulls'));
  assert.deepStrictEqual([await state(d), await state(e)], ['cancelled', 'cancelled']);
  assert.strictEqual((await start('f', 2)).job, f, 'the same request is one job');
  await send({ type: 'ai.cancel', job: f }, from(1, B77));
  assert.strictEqual(await state(f), 'waiting', 'the other tab still waits for it');
  assert.deepStrictEqual(asked, ['a', 'b', 'c']);
});

// ---- a tab nobody looks at

const look = async (page: Page, hidden: boolean) => {
  await page.evaluate((away: boolean) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => away });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (away ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
  await page.clock.runFor(600);
};
// GitHub's page goes on changing by itself
const minutes = async (page: Page, n: number) => { for (let i = 0; i < n; i++) { await page.evaluate(() => { document.body.append(document.createElement('i')); }); await page.clock.runFor(60000); } };
const failWith = (page: Page, state: string) => page.evaluate((why: string) => {
  const w = window as any, real = w.chrome.runtime.sendMessage;
  w.reads = 0;
  w.chrome.runtime.sendMessage = async (m: any) => (m.op === 'pr_comments' && !m.fields.cached ? (w.reads++, { ok: false, state: why }) : real(m));
}, state);
const reads = (page: Page) => page.evaluate(() => (window as any).reads);

it('comments that could not be read are not asked for again until the tab is looked at', {}, async (page) => {
  await failWith(page, 'github');
  await page.evaluate(() => { self.PRR.block.refresh(); });
  await page.clock.runFor(500);
  await look(page, true);
  const before = await reads(page);
  await minutes(page, 10);
  assert.strictEqual(await reads(page), before);
  await look(page, false);
  assert.strictEqual(await reads(page), before + 1, 'read once on coming back');
});

it('a helper too old for the question is not asked again and again', {}, async (page) => {
  await failWith(page, 'bad-op');
  await page.evaluate(() => { self.PRR.block.refresh(); });
  await page.clock.runFor(500);
  const before = await reads(page);
  await minutes(page, 10);
  assert.strictEqual(await reads(page), before);
});

it('a hidden tab reads nothing, and the same comments read again ask nothing about replies', {}, async (page) => {
  await A.arrange(page, 'waiting', {}, 3);
  await page.clock.runFor(1000);
  const asked = () => page.evaluate(() => ['pr_comments', 'since_check', 'reply_drafts', 'ai.hello'].map((op) => (window as any).fake.calls.filter((c: string) => c === op).length));
  const first = await asked();
  await look(page, true);
  await minutes(page, 30);
  assert.deepStrictEqual(await asked(), first);
  await look(page, false);
  await page.clock.runFor(1000);
  const back = await asked();
  assert.strictEqual(back[0], first[0]! + 1, 'the comments are read once on coming back');
  await page.evaluate(() => self.PRR.block.refresh());
  await page.clock.runFor(1000);
  assert.deepStrictEqual((await asked()).slice(1, 3), back.slice(1, 3), 'nothing changed, so nothing is asked');
});

it('drafts and new commits still show when the comments were read again meanwhile', {}, async (page, rows) => {
  await A.arrange(page, 'waiting', { drafts: { [rows[0].node_id]: { text: 'A saved draft' } } }, 3);
  await hold(page, 'reply_drafts');
  await page.evaluate(() => { self.PRR.block.reset(); self.PRR.loop.schedule(); });
  await page.waitForFunction(() => (window as any).waiting.length > 0);
  await page.evaluate(() => self.PRR.block.refresh());
  await letGo(page);
  await page.waitForFunction(() => Array.from(document.querySelectorAll('[data-prr-block]'), (n) => Array.from(n.shadowRoot!.querySelectorAll('textarea'), (t) => t.value)).flat().includes('A saved draft'), null, { timeout: 10000 });
  assert.strictEqual((await page.evaluate(() => (window as any).sent)).filter(([op]: string[]) => op === 'since_check').length, 1, 'the same comments are asked about once');
});

it('a comment that leaves the page is read again once', {}, async (page) => {
  const before = await page.evaluate(() => (window as any).fake.calls.filter((c: string) => c === 'pr_comments').length);
  await page.evaluate(() => { self.PRR.block.onPage().filter((p: any) => !p.issue).forEach((p: any) => p.container.remove()); });
  await page.clock.runFor(2000);
  const after = await page.evaluate(() => (window as any).fake.calls.filter((c: string) => c === 'pr_comments').length);
  assert.ok(after - before <= 1, after - before + ' reads');
});

for (const [badge, state] of [['<span class="State State--merged" title="Status: Merged">Merged</span>', 'closed'], ['<span class="State State--open" title="Status: Open">Open</span>', 'open']]) {
  it('without the helper, the state is the one GitHub shows: ' + state, { helper: 'absent' }, async (page) => {
    assert.strictEqual(await page.evaluate(() => self.PRR.block.state().data?.state), state);
  }, BAR + '<div class="gh-header-meta">' + badge + '</div>');
}
