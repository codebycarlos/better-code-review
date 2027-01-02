// Explain and Address from the agent menu, against the stand-in agent.
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const A = require('./reply-support.ts');
const { S } = A;

let browser: import('playwright').Browser;
const launch = async () => browser || (browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true }));
test.after(async () => { if (browser) await browser.close(); });
const open = async (page: import('playwright').Page, item: string) => {
  await A.arrange(page, 'waiting');
  await page.getByRole('button', { name: / actions, / }).first().click();
  await page.locator('.prr-agent:popover-open [data-item="' + item + '"]').click();
};

test('Explain shows the answer under the comment, and Dismiss removes it', { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), {}, async (page: import('playwright').Page) => {
  await open(page, 'explain');
  await page.getByText(/is explaining/).waitFor();
  await A.started(page);
  await page.evaluate(() => {
    const job = Object.values((window as any).fake.jobs).at(-1) as any;
    Object.assign(job.reply, { state: 'done', result: { ok: true, output: { results: [{ key: job.input.comments[0].key, text: 'It guards an empty list.' }] } } });
  });
  await page.clock.runFor(600);
  await page.getByText('It guards an empty list.').waitFor();
  assert.ok(await page.getByText('only visible to you').isVisible());
  await page.getByRole('button', { name: /^Dismiss: Explanation/ }).click();
  await page.getByText('It guards an empty list.').waitFor({ state: 'detached' });
}));

// the shipped build's roots are closed, where host.shadowRoot reads null; Playwright reads from its own world and still sees in
test('Explain draws its box when the shadow roots read as closed', { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  await page.getByRole('button', { name: / actions, / }).first().click();
  await page.evaluate(() => { Object.defineProperty(Element.prototype, 'shadowRoot', { configurable: true, get: () => null }); });
  await page.locator('.prr-agent:popover-open [data-item="explain"]').click();
  await page.getByText(/is explaining/).waitFor({ timeout: 5000 });
  await A.started(page);
}));

test('Address runs once, leaves the status alone and shows the commit', { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), {}, async (page: import('playwright').Page) => {
  await open(page, 'address');
  await page.getByText(/is addressing this/).waitFor();
  await page.waitForFunction(() => (window as any).fake.run);
  await page.evaluate(() => {
    const run = (window as any).fake.run;
    Object.assign(run, { state: 'done', results: [{ key: run.keys[0], outcome: 'addressed', note: 'Guarded the empty list.', reply: null, error: null }],
      commits: [{ hash: 'a'.repeat(40), title: 'Guard the empty list', description: '', url: 'https://github.com/o/r/commit/' + 'a'.repeat(40) }] });
  });
  await page.clock.runFor(6000);
  await page.getByText('Guarded the empty list.').waitFor();
  assert.ok(await page.getByRole('link', { name: 'Guard the empty list' }).isVisible());
  assert.equal(await page.getByRole('button', { name: /Status: Addressed/ }).count(), 0);
}));

test('Stop before a commit changes nothing', { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), {}, async (page: import('playwright').Page) => {
  await open(page, 'address');
  await page.waitForFunction(() => (window as any).fake.run);
  await page.getByRole('button', { name: 'Stop: Address' }).click();
  await page.clock.runFor(6000);
  await page.getByText('Stopped. Nothing changed').waitFor();
}));

test('Stop after a commit offers Revert, which undoes it', { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), {}, async (page: import('playwright').Page) => {
  await open(page, 'address');
  await page.waitForFunction(() => (window as any).fake.run);
  await page.evaluate(() => Object.assign((window as any).fake.run, { commits: [{ hash: 'a'.repeat(40), title: 'Guard the empty list', description: '', url: 'https://github.com/o/r/commit/' + 'a'.repeat(40) }] }));
  await page.getByRole('button', { name: 'Stop: Address' }).click();
  // the dialog's buttons sit in a closed shadow root: the keyboard reaches them, from Leave it to Revert
  await page.waitForSelector('[data-prr-confirm="open"]', { state: 'attached' });
  await page.clock.runFor(200);
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await page.clock.runFor(2000);
  await page.getByText('Reverted', { exact: true }).first().waitFor();
  assert.equal(await page.evaluate(() => (window as any).fake.calls.filter((c: string) => c === 'revert').length), 1);
}));

test('Marked comments addresses every marked comment in one run, with one row', { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), {}, async (page: import('playwright').Page) => {
  await A.arrange(page, 'waiting');
  await page.getByRole('button', { name: 'Test agent actions', exact: true }).click();
  await page.locator('[data-item="marked"]').click();
  await page.waitForFunction(() => (window as any).fake.run);
  await page.locator('[data-prr-bulk]').getByText('is working on the marked comments').waitFor();
  const keys = await page.evaluate(() => (window as any).fake.run.keys.length);
  assert.ok(keys > 0);
  assert.equal(await page.evaluate(() => (window as any).fake.calls.filter((c: string) => c === 'ai.address').length), 1);
}, { extra: '<div class="pr-toolbar"><button type="button" class="js-reviews-toggle">Submit review</button></div>' }));

// runs in the page: storage that keeps what is set, a reply_pending that can fail, and requests that wait for `release`
function extras() {
  const w = window as any, kept: Record<string, unknown> = {};
  const local = w.chrome.storage.local, get = local.get, first = w.chrome.runtime.sendMessage;
  local.get = (key: any, done?: (value: unknown) => void) => {
    if (typeof key !== 'string' || !(key in kept)) return get(key, done);
    const out = { [key]: kept[key] };
    if (done) done(out);
    return Promise.resolve(out);
  };
  local.set = async (items: object) => { Object.assign(kept, items); };
  w.chrome.runtime.sendMessage = async (m: any) => {
    if ((m.type === w.fake.hold || m.op === w.fake.hold) && !w.release) await new Promise<void>((next) => { w.release = next; });
    if (m.op === 'reply_pending') { w.fake.calls.push(m.op); return w.fake.refuse ? { ok: false, message: 'GitHub refused.' } : { ok: true, added: true }; }
    return first(m);
  };
}
type Page = import('playwright').Page;
const prepare = async (page: Page, hold = '') => {
  await A.arrange(page, 'waiting');
  await page.evaluate('(' + extras + ')(); window.fake.hold = ' + JSON.stringify(hold));
};
const address = async (page: Page) => {
  await page.getByRole('button', { name: / actions, / }).first().click();
  await page.locator('.prr-agent:popover-open [data-item="address"]').click();
};
const held = (page: Page) => page.waitForFunction(() => !!(window as any).release);
const release = (page: Page) => page.evaluate(() => (window as any).release());
const end = async (page: Page, more: object) => {
  await page.waitForFunction(() => (window as any).fake.run);
  await page.evaluate((fields: any) => Object.assign((window as any).fake.run, fields, { results: fields.results?.map((r: object) => Object.assign({ key: (window as any).fake.run.keys[0], note: null, reply: null, error: null }, r)) || [] }), more);
  await page.clock.runFor(6000);
};
// what a reload does to Address: the page forgets its boxes and reads the saved job and the runs again
const forget = async (page: Page) => {
  await page.evaluate(() => self.PRR.agent.open({ owner: 'other', repo: 'other', pr: 1 } as unknown as PrrPageContext));
  await A.reload(page);
  await page.clock.runFor(1000);
};
const marked = { extra: '<div class="pr-toolbar"><button type="button" class="js-reviews-toggle">Submit review</button></div>' };

test('Stop before the run is sent starts no run', { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), {}, async (page: Page) => {
  await prepare(page, 'reply_facts');
  await address(page);
  await held(page);
  await page.getByRole('button', { name: 'Stop: Address' }).click();
  await release(page);
  await page.getByText('Stopped. Nothing changed').waitFor();
  assert.equal(await A.calls(page, 'ai.address'), 0);
}));

test('Stop while the run is starting stops it once it has an id', { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), {}, async (page: Page) => {
  await prepare(page, 'ai.address');
  await address(page);
  await held(page);
  await page.getByRole('button', { name: 'Stop: Address' }).click();
  await release(page);
  await page.getByText('Stopped. Nothing changed').waitFor();
  assert.equal(await A.calls(page, 'ai.stop'), 1);
}));

test('Bulk Stop during startup stops the run before it says so', { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), {}, async (page: Page) => {
  await prepare(page, 'ai.address');
  await page.getByRole('button', { name: 'Test agent actions', exact: true }).click();
  await page.locator('[data-item="marked"]').click();
  await held(page);
  await page.getByRole('button', { name: 'Stop Test agent' }).click();
  await page.clock.runFor(1000);
  assert.equal(await page.locator('[data-prr-bulk]').getByText(/Stopped\./).count(), 0);
  await release(page);
  await page.clock.runFor(2000);
  await page.locator('[data-prr-bulk]').getByText(/Stopped\./).waitFor();
  assert.equal(await A.calls(page, 'ai.stop'), 1);
}, marked));

test('A reload during Address brings back its box and Stop', { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), {}, async (page: Page) => {
  await prepare(page);
  await address(page);
  await page.waitForFunction(() => Object.values((window as any).fake.data).some((d: any) => d.job === 'address:run1'));
  await forget(page);
  await page.getByRole('button', { name: 'Stop: Address' }).click();
  await page.getByText('Stopped. Nothing changed').waitFor();
}));

test('A reply that cannot be saved keeps its draft, and a dismissed result stays away', { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), {}, async (page: Page) => {
  await prepare(page);
  await page.evaluate(() => { (window as any).fake.refuse = true; });
  await address(page);
  await end(page, { state: 'done', results: [{ outcome: 'answered', reply: 'Because `total` is rounded later.' }] });
  await page.getByText('GitHub refused.').waitFor();
  assert.ok(await page.getByText('is rounded later.').isVisible());
  await page.evaluate(() => { (window as any).fake.refuse = false; });
  await page.getByRole('button', { name: 'Save as pending reply' }).click();
  await page.getByText('Saved as a pending reply.', { exact: true }).first().waitFor();
  await page.getByRole('button', { name: /^Dismiss: No code changed/ }).click();
  await forget(page);
  assert.equal(await page.getByText('No code changed').count(), 0);
  assert.equal(await A.calls(page, 'reply_pending'), 2);
}));

test('Answers render as Markdown and never as HTML', { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), {}, async (page: Page) => {
  await prepare(page);
  await address(page);
  await end(page, { state: 'done', results: [{ outcome: 'addressed', note: 'Use `sum`:\n\n```\nsum(a)\n```\n\n<img src=x onerror=alert(1)>' }] });
  await page.locator('.prr-result-text pre').waitFor();
  assert.equal(await page.locator('.prr-result-text code').first().textContent(), 'sum');
  assert.equal(await page.locator('.prr-result-text img').count(), 0);
}));

test('Choosing an action by keyboard keeps the focus on the agent button', { skip: S.skip, timeout: 60000 }, async () => A.withPage(await launch(), {}, async (page: Page) => {
  await prepare(page);
  await page.getByRole('button', { name: / actions, / }).first().focus();
  await page.keyboard.press('Enter');
  await page.locator('.prr-agent:popover-open [data-item="address"]').focus();
  await page.keyboard.press('Enter');
  await page.getByText(/is addressing this/).waitFor();
  await page.clock.runFor(1000);
  assert.ok(await page.getByRole('button', { name: / actions, / }).first().evaluate((b: Element) => (b.getRootNode() as ShadowRoot).activeElement === b));
}));
