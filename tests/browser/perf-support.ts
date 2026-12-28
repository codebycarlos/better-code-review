// A made-up Files changed page with 300 files and 300 comments, and what the extension costs on it. Headless only.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const S = require('./harness.ts');

const FILES = 300, THREADS = 150;
const NAMES = Array.from({ length: FILES }, (_, i) => 'src/part-' + String(i).padStart(3, '0') + '/item.ts');
const sha = (name: string) => crypto.createHash('sha256').update(name).digest('hex');
// two comments a thread, a thread in every other file. A third of the threads are not submitted yet
const ROWS = Array.from({ length: THREADS * 2 }, (_, i) => {
  const thread = Math.floor(i / 2), pending = thread % 3 === 0, mine = pending || i % 2 === 1;
  return { id: 1000 + i, node_id: 'N' + (1000 + i), author: mine ? 'me' : 'sam', mine, pending, body: 'Made-up comment ' + i + ' about **this** line.', ai: false, thread: 'T' + thread, resolved: false, path: NAMES[thread * 2], line: 3 };
});

const comment = (row: any) => `<div id="r${row.id}" data-marker-navigation-comment-id="${row.node_id}" class="ReviewThreadContainer__a"><div class="ReviewThreadInnerContainer__a"><div data-testid="comment-header"><a data-testid="avatar-link" href="#">${row.author}</a>${row.pending ? '<span data-testid="pending-badge">Pending</span>' : ''}<button type="button" data-testid="comment-header-hamburger" aria-haspopup="true" aria-label="Actions">...</button></div></div>
  <div class="ReviewThreadWrapper__a"><div class="BodyHTMLContainer__a"><div><div class="markdown-body">${row.body}</div></div></div><div role="toolbar" aria-label="Reactions"><button type="button">+1</button></div></div></div>`;
// one thread in four has a long button in GitHub's row, so ours joins it on some threads and not on others
const thread = (rows: any[], hash: string, at: number) => `<tr><td colspan="2" data-diff-cell="text" data-line-anchor="diff-${hash}R3" data-diff-side="right" data-diff-line-key="b:0-l:null-r:3"><div data-testid="review-thread">${rows.map(comment).join('')}<div class="foot"><button type="button"${at % 8 === 4 ? ' style="width: 300px"' : ''}>Write a reply</button><button type="button">Resolve conversation</button></div></div></td></tr>`;
const file = (name: string, at: number) => `<div id="diff-${sha(name)}" role="region" class="box"><div class="diffHeaderWrapper__a"><h3>${name}</h3><button type="button" aria-pressed="false" aria-label="Not Viewed">Viewed</button></div><table><tbody>
  ${Array.from({ length: 12 }, (_, i) => `<tr class="diffLineRow__a"><td data-diff-cell="num">${i + 1}</td><td data-diff-cell="text"><code>const value${i} = ${i};</code></td></tr>`).join('')}${at % 2 ? '' : thread(ROWS.slice(at, at + 2), sha(name), at)}</tbody></table></div>`;
const PAGE = () => `<!doctype html><html><head><meta charset="utf-8"><meta name="user-login" content="me"><style>
  body { margin: 0; font: 14px/20px sans-serif } section { position: sticky; top: 0; z-index: 2; height: 52px; display: flex; align-items: center; gap: 8px; background: #fff } main { margin-left: 260px } nav { float: left; width: 240px } nav a { display: block }
  .box { border: 1px solid #ccc; margin: 0 0 16px } .diffHeaderWrapper__a { position: sticky; top: 52px; display: flex; background: #eee } table { width: 100% } .foot { padding: 8px }
</style></head><body><header style="height:140px">A made-up pull request</header>
<section class="stickyHeader__a"><span>Add a total #42</span><button type="button" class="ReviewMenuButton__a">Submit review</button></section>
<nav>${NAMES.map((name) => `<a href="#diff-${sha(name)}">${name}</a>`).join('')}</nav><main>${NAMES.map(file).join('')}</main></body></html>`;

function fake({ rows, files, ai }: any) {
  const w = window as any;
  w.kept = {};
  w.long = [];
  new PerformanceObserver((list) => list.getEntries().forEach((e) => w.long.push(Math.round(e.duration)))).observe({ entryTypes: ['longtask'] });
  const answer = (m: any) => {
    if (ai && m.type === 'ai.hello') return { ok: true, ai: { state: 'ready', jobs: ['improve', 'ask', 'reply', 'check'] } };
    if (m.type !== 'row.op') return { ok: false, state: 'no-review' };
    if (m.op === 'pr_files') return { ok: true, head: 'a', files };
    if (m.op === 'pr_comments') return { ok: true, viewer: 'me', author: 'me', state: 'open', comments: structuredClone(rows), data: structuredClone(w.kept), commands: 'missing' };
    if (m.op === 'comment_save') { w.kept[m.fields.node_id] = { status: m.fields.status }; return { ok: true, status: m.fields.status }; }
    return { ok: false, state: 'bad-op' };
  };
  const event = { addListener() {}, removeListener() {} };
  const get = (keys: any, done: any) => { const out = keys === 'prr.consent' ? { [keys]: { version: 1 } } : keys && !Array.isArray(keys) && typeof keys === 'object' ? { ...keys } : {}; if (done) done(out); return Promise.resolve(out); };
  w.chrome = { runtime: { id: 'x', getURL: (p: any) => p, sendMessage: (m: any) => Promise.resolve(answer(m)), onMessage: event, getManifest: () => ({ version: '0' }) },
    storage: { local: { get, set: async () => {} }, sync: { get, set: async () => {} }, onChanged: event } };
}

// The page with the extension on it, and cost(run): what the browser did while `run` ran and the page settled after it.
// waiting: every submitted thread ends with someone else's comment, and an AI is connected to draft replies.
async function big(browser: any, waiting = false) {
  // both entries of the manifest, the one Chrome runs at document_start first
  const from = S.copyExtension(), [late, early] = JSON.parse(fs.readFileSync(path.join(from, 'manifest.json'), 'utf8')).content_scripts;
  const entry = { css: [...early.css, ...late.css], js: [...early.js, ...late.js.filter((name: string) => !early.js.includes(name))] };
  const url = 'https://github.com/acme/widgets/pull/42/changes', html = PAGE(), errors: string[] = [];
  const tab = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  tab.on('pageerror', (e: any) => errors.push(String(e)));
  await tab.route('**/*', (route: any) => (route.request().url() === url ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort()));
  await tab.goto(url, { waitUntil: 'load' });
  await tab.evaluate('(' + fake + ')(' + JSON.stringify({ rows: waiting ? ROWS.map((row) => (row.pending ? row : { ...row, author: 'sam', mine: false })) : ROWS, ai: waiting, files: NAMES.map((name) => ({ path: name, state: 'unviewed' })) }) + ')');
  for (const css of entry.css) await tab.addStyleTag({ content: fs.readFileSync(path.join(from, css), 'utf8') });
  const cdp = await tab.context().newCDPSession(tab);
  await cdp.send('Performance.enable');
  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m: any) => [m.name, m.value]));
  async function cost(run: () => Promise<unknown>, settle = 1500) {
    await tab.evaluate(() => { (window as any).long.length = 0; });
    const before = await metrics();
    await run();
    await tab.waitForTimeout(settle);
    const after = await metrics(), diff = (name: string) => after[name] - before[name];
    return { layouts: diff('LayoutCount'), styles: diff('RecalcStyleCount'), script: Math.round(diff('ScriptDuration') * 1000), task: Math.round(diff('TaskDuration') * 1000), longest: Math.max(0, ...await tab.evaluate(() => (window as any).long)) };
  }
  const start = () => tab.addScriptTag({ content: entry.js.map((name: string) => fs.readFileSync(path.join(from, name), 'utf8') + '\n//# sourceURL=' + name).join('\n;\n') });
  return { tab, cdp, cost, start, errors };
}
module.exports = { big, FILES, COMMENTS: ROWS.length, THREADS };
