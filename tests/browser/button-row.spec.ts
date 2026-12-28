// A thread's one row of buttons ends at the right of the thread, on the line of GitHub's Resolve conversation where the page has
// one. One row of the table is one state; every state is held to the same rules. Headless, on the saved pages, with made-up comments
// and reactions. PRR_EXT_DIR loads another copy of the extension (with open shadow roots). PRR_SHOTS keeps a picture of the rows marked shot, in PRR_SCHEME when set.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const S = require('./harness.ts');

const FROM = process.env.PRR_EXT_DIR || S.copyExtension();
const entry = JSON.parse(fs.readFileSync(path.join(FROM, 'manifest.json'), 'utf8')).content_scripts[0];
const SHOTS = process.env.PRR_SHOTS;
const ORIGIN = 'https://github.com/acme/widgets/pull/42';
const HEADER = '<div class="gh-header-show"><div class="gh-header-actions"></div></div>';
const COMMENT = '[data-marker-navigation-comment-id^="PRRC_"], .review-comment';

const PAGES = {
  react: { fixture: 'react-pending-real.html', suffix: '/changes', card: '[data-testid="review-thread"]' },
  classic: { fixture: 'classic-files-pending.html', suffix: '/files', card: '.review-thread-component' },
  conversation: { fixture: 'real-conversation.html', suffix: '', card: '.review-thread-component' },
  overview: { fixture: 'overview-thread.html', suffix: '', card: '.card' }
};

// Primer's own button styles, which the saved pages were cut without
const PRIMER = '.x-react, [aria-label="Reactions"] > button { box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; gap: 4px; height: 28px; min-width: 28px; margin: 0; padding: 0 8px; border: 1px solid #8884; border-radius: 99px; background: transparent; color: inherit; font: 12px sans-serif; list-style: none; }' +
  '.x-react::-webkit-details-marker { display: none; } [aria-label="Reactions"], .x-reactions { display: flex; flex-wrap: wrap; gap: 4px; } .x-reactions { padding: 0 0 8px; } .comment-reactions:not(:has(.x-reactions)) { display: none; }' +
  '.gap-2 { gap: 8px; } [popover]:not(:popover-open) { display: none; } .x-form { display: flex; flex-wrap: wrap; gap: 8px; margin: 8px; } .x-form textarea { flex-basis: 100%; }' +
  'html[data-color-mode="dark"] body { background: #0d1117; color: #f0f6fc; }';

// runs in the page: the helper
function fake(setup: any) {
  const state = { rows: [], data: {}, jobs: {} };
  let made = 0;
  const answer = (m: any) => {
    if (m.keys) return { ok: true, review: { key: 'r1' }, findings: [{ id: 'f1', convention: 'Every `find` result is checked', convention_text: 'A missing item is an ordinary case here.' }] };
    if (m.type === 'ai.hello') return { ok: true, ai: { state: 'ready', jobs: ['improve', 'ask'] } };
    if (m.type !== 'row.op') return { ok: false, state: 'no-review' };
    const f = m.fields;
    if (m.op === 'pr_comments') return { ok: true, viewer: 'me', author: setup.author, state: 'open', comments: JSON.parse(JSON.stringify(state.rows)), data: JSON.parse(JSON.stringify(state.data)), commands: 'ok' };
    if (m.op === 'comment_save') { (state.data as any)[f.node_id] = Object.assign({}, (state.data as any)[f.node_id], f.status === undefined ? { note: f.note } : { status: f.status }); return Object.assign({ ok: true }, (state.data as any)[f.node_id]); }
    if (m.op === 'reply_drafts') return { ok: true, drafts: setup.drafts };
    if (m.op === 'ai_start') { const job = 'job' + (++made); (state.jobs as any)[job] = { ok: true, job, job_state: 'running', kind: f.kind, comment: f.comment, about: JSON.stringify({ question: f.question, head: f.head }), supplied: [] }; return { ok: true, started: true, job, job_state: 'running' }; }
    if (m.op === 'ai_result') return f.job ? (state.jobs as any)[f.job] || { ok: true, job: f.job, job_state: 'gone' } : f.kind ? { ok: true, job: null } : { ok: true, answer_command: 'ok' };
    return { ok: false, state: 'bad-op' };
  };
  const event = { addListener() {}, removeListener() {} };
  const get = (keys: any, done: any) => { if (keys === 'prr.consent') { const said = { [keys]: { version: 1 } }; if (done) done(said); return Promise.resolve(said); } const out = Array.isArray(keys) || typeof keys !== 'object' ? {} : Object.assign({}, keys); if (done) done(out); return Promise.resolve(out); };
  window.fake = state;
  (window as any).chrome = {
    runtime: { id: 'fake', sendMessage: (m: any, done: any) => { const reply = answer(m); if (done) setTimeout(() => done(reply), 10); return Promise.resolve(reply); }, getManifest: () => ({}), onMessage: event, getURL: (p: any) => p },
    storage: { local: { get, set: async () => {} }, sync: { get, set: async () => {} }, onChanged: event }
  };
  (window as any).loopErrors = [];
  window.addEventListener('error', (e) => (window as any).loopErrors.push(e.message));
  // what our code watches, to find what it keeps watching after it has gone
  const Real = window.ResizeObserver;
  (window as any).watched = new Set();
  window.ResizeObserver = class extends Real {
    observe(n: any, o: any) { (window as any).watched.add(n); super.observe(n, o); }
    unobserve(n: any) { (window as any).watched.delete(n); super.unobserve(n); }
    disconnect() { (window as any).watched.clear(); super.disconnect(); }
  };
}

// runs in the page before the extension: the thread, the text and the width of this state
function arrange(spec: any) {
  const threadOf = (body: any) => body.closest(spec.card);
  const bodies = () => Array.from(document.querySelectorAll('.markdown-body')).filter(threadOf);
  if (spec.thread) {
    const first = bodies()[0].closest(spec.comment);
    let after = first;
    for (let i = 1; i < 3; i++) {
      const copy = first.cloneNode(true);
      copy.id = (first.id.startsWith('discussion_r') ? 'discussion_r' : 'r') + (900 + i);
      if (copy.dataset.markerNavigationCommentId) copy.dataset.markerNavigationCommentId = 'PRRC_copy' + i;
      after.after(copy);
      after = copy;
    }
  }
  document.querySelectorAll('[aria-hidden="true"]:not(svg):not([data-component="Tooltip"])').forEach((n) => n.setAttribute('aria-hidden', 'false'));
  if (spec.text) bodies().forEach((b) => { b.innerHTML = '<p>' + spec.text + '</p>'; });
  if (spec.width) document.querySelectorAll(spec.card).forEach((c) => { c.style.display = 'block';    // an inline element on the saved pages, which ignores a width
    c.style.width = c.style.minWidth = c.style.maxWidth = spec.width + 'px'; });
}

// runs in the page: n reactions on the at-th review comment, drawn the way each GitHub page draws them
function react([at, n, selector]: any) {
  const comment = document.querySelectorAll(selector)[at];
  if (!comment) return;
  const button = (words: any) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'x-react'; b.textContent = words; return b; };
  const words = Array.from({ length: n }, (_, i) => ['+1', 'tada', 'heart', 'rocket', 'eyes', 'laugh'][i % 6] + ' ' + (i + 1));
  const toolbar = comment.querySelector('[aria-label="Reactions"]');
  if (toolbar) {
    toolbar.querySelectorAll('.x-react').forEach((b: any) => b.remove());
    toolbar.append(...words.map(button));
    return;
  }
  let holder = comment.querySelector('.comment-reactions');
  if (!holder) {                                         // the saved Conversation page was cut without it
    holder = document.createElement('div');
    holder.className = 'comment-reactions';
    comment.querySelector('.edit-comment-hide').after(holder);
  }
  holder.querySelectorAll('.x-reactions').forEach((b: any) => b.remove());
  if (!n) return;
  const row = document.createElement('div');
  row.className = 'x-reactions';
  const add = document.createElement('details');
  add.innerHTML = '<summary class="x-react">:)</summary>';
  row.append(add, ...words.map(button));
  holder.append(row);
}
const reactOn = (page: import('playwright').Page, at: any, n: any) => page.evaluate(react, [at, n, COMMENT]);

let browser: any;
test.after(async () => { if (browser) await browser.close(); });

// the comments the helper knows: kinds[i] is pending, posted, other or resolved, for the i-th review comment
async function load(state: any) {
  if (!browser) browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true });
  const spec = (PAGES as any)[state.page];
  const scheme = process.env.PRR_SCHEME || state.scheme || 'light';
  const ctx = await browser.newContext({ viewport: state.viewport || { width: 1500, height: 1000 }, colorScheme: scheme, deviceScaleFactor: state.zoom || (SHOTS ? 2 : 1) });
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  const url = ORIGIN + spec.suffix;
  const html = S.fixture(spec.fixture).replace(/<body[^>]*>/, (body: any) => body + (spec.suffix ? '' : HEADER))
    .replace(/data-color-mode="(light|dark|auto)"/, 'data-color-mode="' + scheme + '"');
  await page.route('**/*', (route: any) => (route.request().url() === url ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort()));
  page.errors = [];
  page.on('pageerror', (e: any) => page.errors.push(e.message));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.addStyleTag({ content: PRIMER });
  await page.evaluate(arrange, { card: spec.card, comment: COMMENT, thread: !!state.thread, text: state.text, width: state.width });
  if (state.foot) await page.evaluate(footOf, { card: spec.card, react: state.page === 'react', foot: state.foot });
  const reactions = state.reactions || [];
  for (let at = 0; at < reactions.length; at++) await reactOn(page, at, reactions[at]);
  const github = await page.evaluate(snapshot, spec.card);
  const kinds = state.kinds || ['pending'];
  const drafts = {};
  if (state.draft) (drafts as any).PRRC_a = 'It is checked in the caller.';
  await page.evaluate('(' + fake + ')(' + JSON.stringify({ author: state.theirs ? 'sam-k' : 'me', drafts }) + ')');
  for (const file of entry.js) {
    await page.addScriptTag({ content: fs.readFileSync(path.join(FROM, file), 'utf8') });
    if (file === 'lib/settings.js') await page.evaluate(() => { self.PRR_SETTINGS.read = async () => ((({ improve: true, ask: true, draft_reply: true, check_ai: true, folders: {} })) as any); });
  }
  for (const file of entry.css) await page.addStyleTag({ content: fs.readFileSync(path.join(FROM, file), 'utf8') });
  await page.evaluate(({ kinds, ai, status }: any) => {
    window.fake.rows = self.PRR.block.onPage().filter((p) => !p.issue).map((p, at) => {
      const kind = kinds[at] || kinds[kinds.length - 1];
      const mine = kind === 'pending' || kind === 'posted';
      const node = p.nodeId || 'N' + at;
      if (status) window.fake.data[node] = { status };
      return { id: Number(p.id) || at + 1, node_id: node, mine, pending: kind === 'pending', ai: !!ai, review: ai ? 'r1' : '', finding: ai ? 'f1' : '',
        author: mine ? 'me' : 'sam-k', body: '`find` can return nothing here.', resolved: kind === 'resolved', old: false, thread: 'T' + at, path: 'src/a.ts', line: 12 };
    });
    self.PRR.block.reset();
    self.PRR.loop.schedule();
  }, { kinds, ai: state.ai, status: state.status });
  if (!state.none) await page.locator('[data-prr-block]').first().waitFor({ state: 'attached' });
  await page.waitForTimeout(600);
  page.spec = spec;
  page.github = github;
  page.done = () => ctx.close();
  return page;
}

// runs in the page: GitHub's own cards without anything of ours
function snapshot(card: any) {
  return Array.from(document.querySelectorAll(card), (node) => {
    const copy = node.cloneNode(true);
    copy.querySelectorAll('[data-prr-block], .prr-label-ai').forEach((n: any) => n.remove());
    return copy.innerHTML.replace(/\s+/g, ' ');
  });
}

// GitHub's reply box shut and open, with and without its Resolve button, at a phone's, a split window's and a full width. Runs in
// the page before the extension: the boxes as each layout nests them, laid out by hand.
function footOf({ card, react, foot }: any) {
  const [reply, resolve] = foot.split(' + ');
  const b = (words: string, cls = '') => '<button type="button" class="x-foot ' + cls + '">' + words + '</button>';
  const style = document.createElement('style');
  style.textContent = '.x-foot { box-sizing: border-box; height: 32px; padding: 0 12px; border: 1px solid #8886; border-radius: 6px; font: 500 14px sans-serif; white-space: nowrap; }' +
    '.x-input { width: 100%; text-align: left; } .x-box { padding: 8px 16px; background: #f6f8fa; border-top: 1px solid #d1d9e0; } .x-box textarea { display: block; box-sizing: border-box; width: 100%; height: 70px; margin-bottom: 8px; }' +
    '.x-line { display: flex; gap: 8px; align-items: center; } .x-line.x-end { justify-content: flex-end; flex-wrap: wrap; } .x-resolve { padding: 8px 16px; border-top: 1px solid #d1d9e0; }';
  document.head.append(style);
  const node = document.querySelector(card);
  node.querySelectorAll('#react-issue-comment-composer, .review-thread-reply').forEach((n: Element) => n.remove());
  const own = resolve ? b('Resolve conversation') : '';
  const open = (inside: string) => '<textarea aria-label="Reply text"></textarea><div class="x-line x-end">' + b('Cancel') + inside + b('Add review comment') + '</div>';
  const input = b('Write a reply', 'x-input CompactCommentInputContainer__x');
  node.insertAdjacentHTML('beforeend', react
    ? '<div class="x-box composer__x">' + (reply === 'open' ? open(own) : own ? '<div class="x-line">' + input + '<div>' + own + '</div></div>' : input) + '</div>'
    : '<div class="x-box review-thread-reply"><div class="inline-comment-form-container' + (reply === 'open' ? ' open' : '') + '">' + (reply === 'open' ? open('') : b('Reply\u2026', 'x-input')) + '</div></div>' + (own ? '<div class="x-resolve"><form>' + own + '</form></div>' : ''));
}

test('ours moves into the reply form when it opens and back below the input when it shuts, and its keys stay out of the form', { skip: S.skip, timeout: 90000 }, async () => {
  for (const name of ['react', 'classic']) {
    const page = await load({ page: name, width: 600, foot: 'shut' });
    try {
      const inside = () => page.evaluate((card: string) => !!document.querySelector(card + ' .x-end > .prr-thread'), page.spec.card);
      assert.equal(await inside(), false);
      await page.evaluate(({ card, react }: any) => {
        const box = document.querySelector(card + (react ? ' .composer__x' : ' .inline-comment-form-container'))!;
        const kept = box.querySelector('.x-input')!;
        kept.remove();
        box.classList.add('open');
        box.insertAdjacentHTML('afterbegin', '<div id="x-form"><textarea aria-label="Reply text"></textarea><div class="x-line x-end"><button type="button" class="x-foot">Cancel</button><button type="button" class="x-foot">Add review comment</button></div></div>');
        (window as any).undo = () => { document.getElementById('x-form')!.remove(); box.classList.remove('open'); box.prepend(kept); };
      }, { card: page.spec.card, react: name === 'react' });
      await page.waitForTimeout(900);
      assert.equal(await inside(), true, name + ': in the open form');
      const heard = await page.evaluate((card: string) => {
        const host = document.querySelector(card + ' .prr-thread')!, typed = document.createElement('textarea');
        let n = 0;
        host.parentElement!.addEventListener('keydown', () => { n++; });
        host.shadowRoot!.append(typed);
        typed.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', metaKey: true, bubbles: true, composed: true }));
        typed.remove();
        return n;
      }, page.spec.card);
      assert.equal(heard, 0, 'Cmd+Enter in a box of ours is not for GitHub\u2019s form');
      await page.evaluate(() => (window as any).undo());
      await page.waitForTimeout(900);
      assert.equal(await inside(), false);
      assert.equal(await page.locator(page.spec.card).first().locator('.prr-thread').count(), 1, name + ': drawn again once shut');
      assert.equal(await page.locator('[data-prr-foot]').count(), 0, 'nothing is left on GitHub\u2019s row');
      assert.deepEqual(page.errors, []);
    } finally { await page.done(); }
  }
});
