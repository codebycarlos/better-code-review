// Draws the saved Files changed pages with things that stick, for sticky-shift.spec.ts and sticky-solid.spec.ts.
// Headless only. PRR_EXT_DIR loads another copy of the extension.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const S = require('./harness.ts');

const FROM = process.env.PRR_EXT_DIR || S.copyExtension();
const [entry, early] = JSON.parse(fs.readFileSync(path.join(FROM, 'manifest.json'), 'utf8')).content_scripts;
// tidy-github.ts and what it needs, which Chrome runs before the page is drawn
const first = early.js.filter((file: string) => !entry.js.includes(file)), css = [...early.css, ...entry.css];

interface StickyPage { fixture: string; suffix: string; head: string; css: string; prepare?: (late: boolean) => void }

// What GitHub's scripts do to the classic toolbar: is-stuck from an intersection observer, the height a frame after it changed.
// late: is-stuck never comes by itself, as on a busy page. The files get lines to scroll, in a colour nothing else has.
function classicScripts(late: boolean) {
  const bar = document.querySelector<HTMLElement>('.pr-toolbar')!, layout = bar.closest<HTMLElement>('diff-layout')!;
  layout.insertAdjacentHTML('beforebegin', '<div class="fixture-top">Fix label names #128</div>');
  const file = document.querySelector<HTMLElement>('copilot-diff-entry')!;
  const lines = Array.from({ length: 50 }, (_, i) => '<tr><td class="blob-code fixture-line">line ' + (i + 1) + ' of the made-up file, long enough to pass under every button of the bar</td></tr>').join('');
  file.querySelector('tbody')!.innerHTML = lines;
  for (const name of ['b', 'c', 'd']) {
    const next = file.cloneNode(true) as HTMLElement;
    next.querySelectorAll('[id]').forEach((n) => { n.id += name; });
    next.querySelector('.file')!.setAttribute('data-tagsearch-path', 'src/' + name + '.ts');
    file.parentElement!.append(next);
  }
  if (!late) new IntersectionObserver((all) => { for (const one of all) one.target.classList.toggle('is-stuck', one.intersectionRatio < 1); }, { threshold: 1, rootMargin: '-1px 0px 100% 0px' }).observe(bar);
  let turn = 0;
  new ResizeObserver(() => { cancelAnimationFrame(turn); turn = requestAnimationFrame(() => layout.style.setProperty('--observed-header-height', bar.clientHeight + 'px')); }).observe(bar);
}

const PAGES: Record<string, StickyPage> = {
  // this saved page lacks GitHub's rules for what sticks, and its files are too short to scroll
  'new Files changed': { fixture: 'react-files.html', suffix: 'changes', head: '[class*="diffHeaderWrapper__"]',
    css: 'section[class*="stickyHeader__"] { box-sizing: border-box; height: 60px; align-items: center; } section > .prc-Stack-Stack-UQ9k6 { display: flex; align-items: center; gap: 8px; } [class*="ReviewMenuButton"] { height: 32px; } [class*="diffHeaderWrapper__"] { position: sticky; top: 60px; z-index: 5; } [role="region"] { min-height: 900px; } header { height: 140px; }' },
  'classic Files changed': { fixture: 'classic-files-header.html', suffix: 'files', head: '.file-header',
    css: fs.readFileSync(path.join(__dirname, 'fixtures', 'classic-sticky.css'), 'utf8'), prepare: classicScripts }
};

function fake({ rows, slow, data, files, author }: { rows: unknown[]; slow: boolean; data: object; files: unknown[] | null; author: string }) {
  const event = { addListener() {}, removeListener() {} };
  const answer = (m: any) => (m.op === 'pr_comments' ? { ok: true, viewer: 'me', author, state: 'open', comments: rows, data, commands: 'ok' } : m.op === 'pr_files' && files ? { ok: true, head: 'h', files } : { ok: false, state: 'bad-op' });
  const send = (m: any, done: any) => {
    const reply = slow && m.op === 'pr_comments' ? (m.fields.cached ? Promise.resolve({ ok: true, last: null, data: {} }) : new Promise((go) => { (window as any).release = () => go(answer(m)); })) : Promise.resolve(answer(m));
    if (done) reply.then(done);
    return reply;
  };
  const get = (keys: any, done: any) => {
    const out = keys === 'prr.consent' ? { [keys]: { version: 1 } } : keys && typeof keys === 'object' && !Array.isArray(keys) ? keys : {};
    if (done) done(out);
    return Promise.resolve(out);
  };
  (window as any).chrome = {
    runtime: { id: 'x', getURL: (p: string) => p, sendMessage: send, onMessage: event, getManifest: () => ({ version: '0' }) },
    storage: { local: { get, set: async () => {} }, sync: { get, set: async () => {} }, onChanged: event }
  };
}

let browser: any;
const close = async () => { if (browser) await browser.close(); };

const ROWS = [1, 2, 3].map((n) => ({ id: n, node_id: 'PRRC_' + n, author: 'me', mine: true, pending: true, body: 'Comment ' + n, ai: false, thread: 'T' + n, resolved: false, path: 'src/app.ts', line: n, old: false, outdated: false }));

async function on(name: string, run: (tab: any) => Promise<any>, { rows = ROWS as unknown[], slow = false, add = '', width = 1470, scale = 1, scheme = 'dark', late = false, css: more = '', data = {}, files = null as unknown[] | null, author = 'sam' } = {}): Promise<any> {
  const spec = PAGES[name]!;
  browser = browser || await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true });
  const ctx = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: scale, colorScheme: scheme });
  try {
    const tab = await ctx.newPage();
    const url = 'https://github.com/acme/widgets/pull/42/' + spec.suffix;
    const body = S.fixture(spec.fixture).replace(/data-color-mode="\w+"/, 'data-color-mode="' + scheme + '"').replace('</head>', () => '<style>' + spec.css + more + '</style></head>');
    await tab.route('**/*', (route: any) => (route.request().url() === url ? route.fulfill({ contentType: 'text/html', body }) : route.abort()));
    await tab.goto(url, { waitUntil: 'domcontentloaded' });
    if (spec.prepare) await tab.evaluate('(' + spec.prepare + ')(' + late + ')');
    await tab.evaluate((html: string) => document.querySelector('[role="region"], .file')!.insertAdjacentHTML('beforeend', html), add);
    await tab.evaluate('(' + fake + ')(' + JSON.stringify({ rows, slow, data, files, author }) + ')');
    for (const file of css) await tab.addStyleTag({ content: fs.readFileSync(path.join(FROM, file), 'utf8') });
    for (const file of [...entry.js.filter((name: string) => early.js.includes(name)), ...first, ...entry.js.filter((name: string) => !early.js.includes(name))]) await tab.addScriptTag({ content: fs.readFileSync(path.join(FROM, file), 'utf8') });
    await tab.evaluate(() => { self.PRR.block.reset(); self.PRR.loop.schedule(); });
    if (!slow && rows.length) await tab.locator('.prr-tracker').waitFor({ timeout: 8000 });
    await tab.waitForTimeout(800);
    return await run(tab);
  } finally { await ctx.close(); }
}

module.exports = { PAGES, ROWS, on, close };
