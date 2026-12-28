// Choosing Resolved, Open or Addressed presses GitHub's own Resolve button, and nothing changes until the page says so. Headless,
// on the saved threads, with a made-up helper and a button that answers as each test asks.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./harness.ts');

const FROM = S.copyExtension();
const entry = JSON.parse(fs.readFileSync(path.join(FROM, 'manifest.json'), 'utf8')).content_scripts[0];
const PAGES: any = {
  overview: { fixture: 'overview-thread.html', suffix: '', card: '.card', github: '.card .gh', words: ['Resolve', 'Unresolve'] },
  classic: { fixture: 'classic-files-thread.html', suffix: '/files', card: '.review-thread-component', github: '.resolve-row button', words: ['Resolve conversation', 'Unresolve conversation'] }
};
let browser: any;
test.after(async () => { await browser?.close(); });

// how: 'works', 'ignored' (GitHub refuses), 'folds' (the thread folds away once resolved), 'none' (no button on the page)
async function load(name: string, { how = 'works', resolved = false, helper = true } = {}) {
  browser ??= await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true });
  const spec = PAGES[name], url = 'https://github.com/acme/widgets/pull/42' + spec.suffix;
  const page = await (await browser.newContext({ viewport: { width: 1300, height: 900 } })).newPage();
  page.setDefaultTimeout(8000);
  const html = S.fixture(spec.fixture).replace(/<span data-testid="pending-badge">Pending<\/span>/, '');
  await page.route('**/*', (route: any) => (route.request().url() === url ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort()));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.evaluate(({ how, resolved, helper, spec }: any) => {
    const w = window as any, button = document.querySelector(spec.github) as HTMLButtonElement;
    w.presses = 0; w.resolved = resolved; w.kept = {}; w.rows = [];
    button.id = 'theirs';
    button.textContent = spec.words[Number(resolved)];
    button.addEventListener('click', () => {
      w.presses++;
      if (how === 'ignored') return;
      setTimeout(() => {
        w.resolved = !w.resolved;
        button.textContent = spec.words[Number(w.resolved)];
        if (how === 'folds') {
          const card = document.querySelector(spec.card) as HTMLElement, fold = document.createElement('details');
          fold.innerHTML = '<summary>Show resolved</summary>';
          card.before(fold);
          fold.append(card);
        }
      }, 300);
    });
    if (how === 'none') button.remove();
    const answer = (m: any) => {
      if (m.type !== 'row.op') return { ok: false, state: 'no-review' };
      if (m.op === 'pr_comments') return helper ? { ok: true, viewer: 'me', author: 'sam-k', state: 'open', comments: w.rows.map((r: any) => ({ ...r, resolved: w.resolved })), data: structuredClone(w.kept), commands: 'ok' } : { ok: false, state: 'host-missing', data: {} };
      if (m.op === 'comment_save') { w.kept[m.fields.node_id] = { status: m.fields.status }; return { ok: true, status: m.fields.status }; }
      return { ok: false, state: 'bad-op' };
    };
    const event = { addListener() {}, removeListener() {} };
    const get = (keys: any, done: any) => { const out = keys === 'prr.consent' ? { [keys]: { version: 1 } } : Array.isArray(keys) || typeof keys !== 'object' ? {} : { ...keys }; if (done) done(out); return Promise.resolve(out); };
    w.chrome = {
      runtime: { id: 'fake', sendMessage: (m: any, done: any) => { const reply = answer(m); if (done) setTimeout(() => done(reply), 10); return Promise.resolve(reply); }, getManifest: () => ({}), onMessage: event, getURL: (p: any) => p },
      storage: { local: { get, set: async () => {} }, sync: { get, set: async () => {} }, onChanged: event }
    };
  }, { how, resolved, helper, spec });
  for (const file of entry.css) await page.addStyleTag({ content: fs.readFileSync(path.join(FROM, file), 'utf8') });
  for (const file of entry.js) {
    await page.addScriptTag({ content: fs.readFileSync(path.join(FROM, file), 'utf8') });
    // before the loop's first read
    if (file === 'content/block.js') await page.evaluate(() => {
      self.PRR.anchors.resolve.WAIT_MS = 1200;
      (window as any).rows = self.PRR.block.onPage().filter((p) => !p.issue).map((p, at) => ({ id: Number(p.id) || 900 + at, node_id: p.nodeId || p.id, author: 'me', mine: true, pending: false, body: 'An invented comment.', ai: false, thread: 'T1', path: 'src/a.ts', line: 3 }));
    });
  }
  const status = page.locator('.prr-thread [data-act="status"]');
  const said = async () => { await page.waitForFunction(() => document.querySelector('body > [role="status"]')?.textContent); return page.locator('body > [role="status"]').innerText(); };
  return {
    page, status, said, github: page.locator('#theirs'), get: (key: string) => page.evaluate((k: string) => (window as any)[k], key),
    choose: async (words: string) => { await status.click(); await page.getByRole('menuitemradio', { name: words, exact: true }).click(); },
    shows: (words: string) => page.waitForFunction((w: string) => Array.from(document.querySelectorAll('.prr-thread')).some((n) => n.shadowRoot!.querySelector('[data-act="status"]')?.textContent === w), 'Status: ' + words),
    focused: () => status.evaluate((n: Element) => (n.getRootNode() as ShadowRoot).activeElement === n),
    done: () => page.context().close()
  };
}

for (const name of Object.keys(PAGES)) {
  test(name + ': Resolved presses GitHub\'s button once and shows only when the page confirms', { skip: S.skip }, async () => {
    const at = await load(name);
    await at.shows('Open');
    assert.equal(await at.github.isVisible(), false, 'ours stands in for it');
    assert.equal(await at.get('presses'), 0);
    if (process.env.PRR_SHOTS) await at.page.locator(PAGES[name].card).first().screenshot({ path: path.join(process.env.PRR_SHOTS, 'resolve-' + name + '.png') });
    await at.choose('Resolved');
    assert.equal(await at.status.innerText(), 'Status: Open', 'not before the page says so');
    await at.shows('Resolved');
    assert.equal(await at.get('presses'), 1);
    assert.equal(await at.said(), 'Conversation resolved.');
    assert.ok(await at.focused());
    assert.equal(await at.github.isVisible(), false);
    await at.done();
  });

  test(name + ': when nothing changes the status stays and GitHub\'s button is back', { skip: S.skip }, async () => {
    const at = await load(name, { how: 'ignored' });
    await at.shows('Open');
    await at.choose('Resolved');
    await at.github.waitFor({ state: 'visible' });
    await at.page.waitForTimeout(300);
    assert.equal(await at.status.innerText(), 'Status: Open');
    assert.ok(await at.github.isVisible());
    assert.ok(await at.focused());
    assert.equal(await at.said(), 'Not resolved.');
    assert.equal(await at.page.locator('.prr-notice').count(), 0);
    await at.status.click();
    assert.deepEqual(await at.page.locator('[role="menuitemradio"] .prr-menu-label').allInnerTexts(), ['Open', 'Addressed', 'Resolved']);
  assert.equal(await at.page.getByRole('menuitemradio', { name: 'Resolved', exact: true }).getAttribute('aria-disabled'), 'true');
    await at.done();
  });

  test(name + ': Addressed on a resolved thread unresolves it and is kept', { skip: S.skip }, async () => {
    const at = await load(name, { resolved: true });
    await at.shows('Resolved');
    await at.choose('Addressed');
    await at.shows('Addressed');
    assert.equal(await at.get('presses'), 1);
    assert.equal(await at.get('resolved'), false);
    assert.equal(Object.values(await at.get('kept') as any).map((k: any) => k.status).join(), 'addressed');
    await at.done();
  });
}

test('GitHub\'s row leaves no gap once its only button is covered, and is as it was when ours go', { skip: S.skip }, async () => {
  const at = await load('classic');
  await at.shows('Open');
  const row = () => at.page.evaluate(() => { const css = getComputedStyle(document.querySelector('#gap')!); return [css.marginTop, css.marginBottom, css.paddingTop, css.paddingBottom]; });
  await at.page.evaluate(() => {
    const theirs = document.getElementById('theirs')!, box = document.createElement('div');
    box.id = 'gap';
    box.style.cssText = 'display: flex; margin: 8px 16px; padding: 4px 0';
    theirs.before(box);
    box.append(theirs);
    self.PRR.block.redraw();
  });
  await at.page.waitForFunction(() => document.querySelector('[data-prr-emptied]'));
  await at.page.waitForTimeout(300);
  assert.equal(await at.page.evaluate(() => document.querySelector('[data-prr-emptied]')!.getBoundingClientRect().height), 0);
  await at.page.evaluate(() => { document.getElementById('theirs')!.removeAttribute('data-prr-covered'); });
  assert.deepEqual(await row(), ['8px', '8px', '4px', '4px']);
  await at.done();
});

test('a thread that folds away leaves the keyboard on it', { skip: S.skip }, async () => {
  const at = await load('overview', { how: 'folds' });
  await at.shows('Open');
  await at.choose('Resolved');
  await at.page.waitForFunction(() => document.querySelector('body > [role="status"]')?.textContent === 'Conversation resolved.');
  assert.equal(await at.page.evaluate(() => document.activeElement!.textContent), 'Show resolved');
  await at.done();
});

test('a status that changes while its button has the focus keeps it', { skip: S.skip }, async () => {
  const at = await load('overview');
  await at.shows('Open');
  await at.status.focus();
  await at.page.evaluate(() => { const w = window as any; w.kept[w.rows[0].node_id] = { status: 'addressed' }; return self.PRR.block.refresh(); });
  await at.shows('Addressed');
  assert.ok(await at.focused());
  await at.done();
});

test('no GitHub button, Resolved is disabled', { skip: S.skip }, async () => {
  const at = await load('overview', { how: 'none' });
  await at.shows('Open');
  await at.status.click();
  assert.deepEqual(await at.page.locator('[role="menuitemradio"] .prr-menu-label').allInnerTexts(), ['Open', 'Addressed', 'Resolved']);
  assert.equal(await at.page.getByRole('menuitemradio', { name: 'Resolved', exact: true }).getAttribute('aria-disabled'), 'true');
  await at.done();
});

test('GitHub\'s button comes back when ours leaves the page', { skip: S.skip }, async () => {
  const at = await load('classic');
  await at.shows('Open');
  await at.page.evaluate(() => self.PRR.block.remove());
  assert.ok(await at.github.isVisible());
  await at.done();
});

test('without the helper GitHub\'s button says where the thread stands', { skip: S.skip }, async () => {
  const at = await load('overview', { helper: false, resolved: true });
  await at.shows('Resolved');
  assert.equal(await at.github.isVisible(), false);
  await at.done();
});

test('nothing is said about a thread once its page has been left', { skip: S.skip }, async () => {
  const at = await load('classic', { how: 'ignored' });
  await at.shows('Open');
  await at.choose('Resolved');
  await at.page.evaluate(() => { history.pushState(null, '', '/acme/widgets/pull/43/files'); document.querySelector('.review-thread-component')!.remove(); });
  await at.page.waitForTimeout(1800);
  assert.equal(await at.page.evaluate(() => document.querySelector('body > [role="status"]')?.textContent || ''), '');
  await at.done();
});
