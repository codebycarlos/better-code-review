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
