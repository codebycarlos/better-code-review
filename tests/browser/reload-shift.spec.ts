// A reload of Files changed: the page is drawn once before the extension's main scripts run, as GitHub's is. Nothing that is
// later taken over may show, and the bar and the first file stay where they are from that first frame to the last.
// Headless only. PRR_EXT_DIR loads another copy of the extension.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./harness.ts');

const FROM = process.env.PRR_EXT_DIR || S.copyExtension();
const [main, early] = JSON.parse(fs.readFileSync(path.join(FROM, 'manifest.json'), 'utf8')).content_scripts;
const read = (file: string) => fs.readFileSync(path.join(FROM, file), 'utf8');
const CODESPACE = 'a[aria-label="Review this pull request in a codespace"]';
const URL = 'https://github.com/acme/widgets/pull/42/files';
const ROWS = [1, 2, 3].map((n) => ({ id: n, node_id: 'PRRC_' + n, author: 'me', mine: true, pending: true, body: 'Comment ' + n, ai: false, thread: 'T' + n, resolved: false, path: 'src/app.ts', line: n, old: false, outdated: false }));

function fake({ rows, stored }: { rows: unknown[]; stored: object }) {
  const event = { addListener() {}, removeListener() {} };
  const send = (m: any, done: any) => {
    const reply = Promise.resolve(m.op !== 'pr_comments' ? { ok: false, state: 'bad-op' } : m.fields.cached ? { ok: true, last: null, data: {} }
      : { ok: true, viewer: 'me', author: 'sam', state: 'open', comments: rows, data: {}, commands: 'ok' });
    if (done) reply.then(done);
    return reply;
  };
  const get = (keys: any, done: any) => {
    const out = keys === 'prr.consent' ? { [keys]: { version: 1 } } : keys === 'prr.settings' ? { [keys]: stored } : {};
    if (done) done(out);
    return Promise.resolve(out);
  };
  (window as any).chrome = {
    runtime: { id: 'x', getURL: (p: string) => p, sendMessage: send, onMessage: event, getManifest: () => ({ version: '0' }) },
    storage: { local: { get, set: async () => {} }, sync: { get, set: async () => {} }, onChanged: event }
  };
}

const frames = (tab: any) => tab.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
const look = (tab: any) => tab.evaluate((selector: string) => {
  const box = (s: string) => document.querySelector(s)!.getBoundingClientRect();
  return { bar: box('.pr-toolbar').height, file: box('.file').top, button: [box('.js-reviews-toggle').left, box('.js-reviews-toggle').top], codespace: document.querySelector(selector)!.checkVisibility({ visibilityProperty: true }) };
}, CODESPACE);

async function visit(run: (load: (again?: boolean) => Promise<any>, tab: any) => Promise<void>, { rows = ROWS as unknown[], stored = {} as object, width = 1470 } = {}) {
  const browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true });
  try {
    const tab = await browser.newPage({ viewport: { width, height: 800 } });
    const body = S.fixture('classic-files-header.html').replace('</head>', () => '<style>' + early.css.map(read).join('\n') + '</style></head>');
    await tab.route('**/*', (route: any) => (route.request().url() === URL ? route.fulfill({ contentType: 'text/html', body }) : route.abort()));
    // what Chrome does at document_start; Playwright's scripts run a step sooner, before there is an <html>
    const start = '(' + fake + ')(' + JSON.stringify({ rows, stored }) + ');\n' + early.js.map(read).join('\n;\n');
    await tab.addInitScript('new MutationObserver((_, o) => { if (!document.documentElement) return; o.disconnect(); (0, eval)(' + JSON.stringify(start) + '); }).observe(document, { childList: true });');
    const load = async (again = false) => {
      if (again) await tab.reload({ waitUntil: 'domcontentloaded' }); else await tab.goto(URL, { waitUntil: 'domcontentloaded' });
      await frames(tab);
      const first = await look(tab);
      for (const file of main.js) await tab.addScriptTag({ content: read(file) });
      for (const file of main.css) await tab.addStyleTag({ content: read(file) });
      await tab.locator('.prr-page-actions').waitFor({ timeout: 8000 });
      await tab.waitForTimeout(800);
      return { first, last: await look(tab) };
    };
    await run(load, tab);
  } finally { await browser.close(); }
}

for (const [width, rows] of [[1470, ROWS], [900, ROWS], [1470, []]] as const) {
  test(width + 'px, ' + rows.length + ' comments: a reload neither flashes GitHub\'s button nor moves the page', { skip: S.skip, timeout: 60000 }, () => visit(async (load, tab) => {
    const before = await load();
    assert.equal(before.first.codespace, false, 'first visit');
    const { first, last } = await load(true);
    assert.deepEqual(first, last);
    assert.equal(last.codespace, false);
    assert.equal(await tab.locator('html[data-prr-boot]').count(), 0);
    // with no comments it shows the viewed files, which this page states in full
    assert.equal(await tab.locator('.prr-tracker-host:not([hidden])').count(), 1);
  }, { width, rows: rows as unknown[] }));
}

test('with the option off, GitHub\'s button is there after a reload', { skip: S.skip, timeout: 60000 }, () => visit(async (load) => {
  await load();
  const { first, last } = await load(true);
  assert.deepEqual([first.codespace, last.codespace], [true, true]);
}, { stored: { codespace_menu: false } }));

test('when the main scripts never run, nothing stays hidden', { skip: S.skip, timeout: 60000 }, () => visit(async (_, tab) => {
  await tab.goto(URL);
  await tab.locator(CODESPACE).waitFor({ state: 'visible', timeout: 8000 });
}));

test('an in-page move to Files changed hides the button before the new page is drawn', { skip: S.skip, timeout: 60000 }, () => visit(async (load, tab) => {
  await load();
  const seen = await tab.evaluate(() => {
    document.dispatchEvent(new Event('turbo:before-render'));
    return document.documentElement.hasAttribute('data-prr-boot');
  });
  assert.ok(seen);
}));
