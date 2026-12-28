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
const LONG = 'This needs a second look before it goes in, because the result is read without being checked and nobody would notice. '.repeat(4);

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

// runs in the page: everything that is wrong with what is on screen now
function faults(card: any) {
  const wrong = [];
  const box = (n: any) => n.getBoundingClientRect();
  const gap = (a: any, b: any) => Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom);
  const shown = (n: any) => box(n).width > 0 && box(n).height > 0 && n.checkVisibility({ visibilityProperty: true });
  const name = (n: any) => (n.textContent || n.getAttribute('aria-label') || n.className || n.localName).trim().slice(0, 30);
  const blocks = Array.from(document.querySelectorAll('[data-prr-block]'));
  const ours = blocks.flatMap((host) => Array.from(host.shadowRoot!.querySelectorAll('.prr-footer .prr-actions button'))
    .filter((b) => !b.closest('[popover]') && shown(b)).map((b) => ({ b, host })));
  const controls = Array.from(document.querySelectorAll('button, a[href], summary, input, textarea, select, [role="button"]'))
    .filter((n) => !n.closest('[data-prr-block], [class^="prr-"], [popover], details-menu') && shown(n));
  const edges = new Map();
  ours.forEach(({ b, host }, at) => {
    const r = box(b), c = host.closest(card);
    if (!c) { wrong.push(name(b) + ' is outside every card'); return; }
    const C = box(c);
    if (r.left < C.left - 0.5 || r.right > C.right + 0.5 || r.top < C.top - 0.5 || r.bottom > C.bottom + 0.5) wrong.push(name(b) + ' is outside its card');
    controls.forEach((n) => { if (gap(r, box(n)) < 7.5) wrong.push(name(b) + ' is ' + gap(r, box(n)).toFixed(1) + 'px from GitHub\'s ' + name(n)); });
    ours.slice(at + 1).forEach((o) => { if (gap(r, box(o.b)) < 7.5) wrong.push(name(b) + ' is ' + gap(r, box(o.b)).toFixed(1) + 'px from our ' + name(o.b)); });
    if (host.closest('[aria-hidden="true"]') || b.closest('[aria-hidden="true"]')) wrong.push(name(b) + ' is in an aria-hidden element');
    b.scrollIntoView({ block: 'center' });
    const s = box(b), hit = host.shadowRoot!.elementFromPoint(s.left + s.width / 2, s.top + s.height / 2);
    if (!hit || !b.contains(hit)) wrong.push(name(b) + ' does not take a click');
  });
  blocks.forEach((host) => {
    const root = host.shadowRoot;
    const mine = ours.filter((o) => o.host === host).map((o) => o.b);
    if (mine.length) {
      const right = Math.round(box(host.closest(card)).right - Math.max(...mine.map((b) => box(b).right)));
      edges.set(right, (edges.get(right) || []).concat((host as any).dataset.prrBlock));
      const seen = mine.slice().sort((a, b) => (Math.abs(box(a).top - box(b).top) > 4 ? box(a).top - box(b).top : box(a).left - box(b).left));
      if (seen.some((b, i) => b !== mine[i])) wrong.push('Tab order does not follow what is seen: ' + mine.map(name).join(', '));
      // one row wherever the buttons fit the width the block has
      const parts = Array.from(mine[0].closest('.prr-actions')!.children).filter((n) => box(n).width);
      const need = parts.reduce((sum, n) => sum + box(n).width, 8 * (parts.length - 1));
      const room = box(parts[0]!.parentElement!).width;
      if (need <= room && new Set(parts.map((n) => Math.round(box(n).top))).size > 1) wrong.push('two rows where one fits: ' + need + ' in ' + room);
    }
    // the convention box, the note and the AI boxes keep the block's width and stand clear of the buttons
    Array.from(root!.querySelectorAll('.prr-convention, .prr-note')).filter((n) => shown(n) && !(n.parentElement && n.parentElement.closest('.prr-note'))).forEach((n) => {
      const r = box(n), h = box(host);
      if (Math.abs(r.width - h.width) > 1) wrong.push(n.className + ' is not the width of the block: ' + r.width + ' of ' + h.width);
      mine.forEach((b) => { if (gap(r, box(b)) < 7.5) wrong.push(n.className + ' is ' + gap(r, box(b)).toFixed(1) + 'px from ' + name(b)); });
      controls.forEach((c) => { if (gap(r, box(c)) < -0.5) wrong.push(n.className + ' overlaps GitHub\'s ' + name(c)); });
    });
    const comment = host.closest('[data-marker-navigation-comment-id], .review-comment');
    const body = comment && comment.querySelector('.markdown-body');
    if (body && shown(body)) mine.forEach((b) => { if (gap(box(body), box(b)) < -0.5) wrong.push(name(b) + ' overlaps the text'); });
  });
  const lines = Array.from(edges.keys());
  if (lines.length && Math.max(...lines) - Math.min(...lines) > 1) wrong.push('the right edges differ: ' + JSON.stringify(Array.from(edges)));
  // every reaction and the emoji button still take a click, and stand where they would without us
  const reactions = Array.from(document.querySelectorAll('[aria-label="Reactions"] button, .comment-reactions button, .comment-reactions summary'))
    .filter((n) => !n.closest('[popover]') && shown(n));
  reactions.forEach((n) => {
    n.scrollIntoView({ block: 'center' });
    const r = box(n), hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!hit || !n.contains(hit)) wrong.push('GitHub\'s ' + name(n) + ' does not take a click: ' + (hit && (hit.localName + '.' + hit.className)));
  });
  window.scrollTo(0, 0);
  const at = () => reactions.map((n) => { const r = box(n), c = box(n.closest('[data-marker-navigation-comment-id], .review-comment')); return [r.left - c.left, r.top - c.top].map(Math.round).join(); });
  const withUs = at();
  const was = blocks.map((h) => (h as any).style.display);
  blocks.forEach((h) => { (h as any).style.display = 'none'; });
  const without = at();
  blocks.forEach((h, i) => { (h as any).style.display = was[i]; });
  if (withUs.join(' ') !== without.join(' ')) wrong.push('GitHub\'s reactions move with our block: ' + withUs + ' / ' + without);
  return wrong;
}

const labels = (page: import('playwright').Page) => page.evaluate(() => Array.from(document.querySelectorAll('.prr-thread[data-prr-block]'), (n) => Array.from(n.shadowRoot!.querySelectorAll('.prr-footer .prr-actions button'))
  .filter((b) => !b.closest('[popover]') && b.getBoundingClientRect().width).map((b) => b.textContent.trim()).join(' + ')));
const where = () => JSON.stringify(Array.from(document.querySelectorAll('[data-prr-block]'), (n) => [n.getAttribute('style'), n.getBoundingClientRect().top, n.getBoundingClientRect().height,
  Array.from(n.shadowRoot!.querySelectorAll('button'), (b) => [b.getBoundingClientRect().left, b.getBoundingClientRect().top])]));

async function holds(page: import('playwright').Page, when: any) {
  assert.deepEqual(await page.evaluate(faults, (page as any).spec.card), [], when);
  const first = await page.evaluate(where);
  const moved = await page.evaluate(() => new Promise((done) => {
    let n = 0;
    const seen = new MutationObserver((list) => { n += list.length; });
    document.querySelectorAll('[data-prr-block]').forEach((h) => { seen.observe(h, { attributes: true }); seen.observe((h.shadowRoot as any), { subtree: true, attributes: true, childList: true }); });
    setTimeout(() => { seen.disconnect(); done(n); }, 400);
  }));
  assert.equal(moved, 0, when + ': the block keeps being changed');
  assert.equal(await page.evaluate(where), first, when + ': the positions do not stay');
  assert.deepEqual((await page.evaluate(() => (window as any).loopErrors)).concat((page as any).errors), [], when);
}

const settle = (page: import('playwright').Page) => page.evaluate(() => self.PRR.loop.schedule()).then(() => page.waitForTimeout(700));
const act = (page: import('playwright').Page, at: any, key: any) => page.evaluate(({ at, key }: any) => {
  const p = self.PRR.block.onPage().filter((q) => !q.issue)[at];
  self.PRR.actions.items((self.PRR.block.hit(p.container) as any)).find((i) => i.key === key)!.run();
}, { at, key }).then(() => page.waitForTimeout(700));
const resize = (page: import('playwright').Page, width: any) => page.evaluate(({ card, width }: any) => document.querySelectorAll(card).forEach((c) => { c.style.width = c.style.minWidth = c.style.maxWidth = width + 'px'; }),
  { card: (page as any).spec.card, width }).then(() => page.waitForTimeout(500));

const STEPS = {
  note: (page: import('playwright').Page) => act(page, 0, 'note'),
  saved: async (page: import('playwright').Page) => {
    await act(page, 0, 'note');
    await page.locator('[data-prr-block] .prr-note textarea').first().fill('Ask about the caller.');
    await page.locator('[data-prr-block] .prr-note button', { hasText: 'Save' }).first().click();
    await page.waitForTimeout(700);
  },
  ask: (page: import('playwright').Page) => act(page, 0, 'ask'),
  improve: (page: import('playwright').Page) => act(page, 0, 'improve'),
  // GitHub takes the drawn text away and puts its form there
  edit: async (page: import('playwright').Page) => {
    await page.evaluate((selector: string) => {
      const comment = document.querySelector(selector);
      const gone = Array.from(comment!.querySelectorAll('[class*="BodyHTMLContainer"], .edit-comment-hide, [class*="ReactionViewerContainer"]'));
      const form = document.createElement('div');
      form.className = 'x-form';
      form.innerHTML = '<textarea aria-label="Comment body">being edited</textarea><button type="button">Cancel</button><button type="button">Update comment</button>';
      (gone[0] as any).before(form);
      (window as any).undo = () => { form.remove(); gone.forEach((n) => { (n as any).style.display = ''; }); };
      gone.forEach((n) => { (n as any).style.display = 'none'; });
    }, COMMENT);
    await settle(page);
  },
  cancel: async (page: import('playwright').Page) => { await page.evaluate(() => (window as any).undo()); await settle(page); },
  reply: async (page: import('playwright').Page) => {
    await page.evaluate((card: any) => {
      const form = document.createElement('div');
      form.className = 'x-form inline-comment-form-container open';
      form.innerHTML = '<textarea aria-label="Reply"></textarea><button type="button">Cancel</button><button type="button">Comment</button>';
      const thread = document.querySelector(card);
      (thread.querySelector('.js-inline-comments-container') || thread).append(form);
    }, (page as any).spec.card);
    await settle(page);
  },
  remove: async (page: import('playwright').Page) => {
    await page.evaluate((selector: string) => {
      const comment = document.querySelector(selector);
      let next = comment!.nextSibling;
      while (next && next.nodeType === 1 && (next as any).matches('[data-prr-block]')) next = next.nextSibling;     // GitHub does not place by ours
      const parent = comment!.parentNode;
      comment!.remove();
      (window as any).undo = () => parent!.insertBefore((comment as any), next);
    }, COMMENT);
    await settle(page);
    assert.deepEqual(await page.evaluate(() => Array.from((window as any).watched).filter((n) => !(n as any).isConnected).map((n) => (n as any).localName + '.' + (n as any).className)), [], 'nothing that left the page is still watched');
    await page.evaluate(() => (window as any).undo());
    await settle(page);
  },
  fold: async (page: import('playwright').Page) => {
    const set = (hidden: any) => page.evaluate(({ card, hidden }: any) => document.querySelectorAll(card).forEach((t) => Array.from(t.children).forEach((n) => { if ((n as any).dataset.target) (n as any).hidden = hidden; })), { card: (page as any).spec.card, hidden });
    await set(true);
    await settle(page);
    await set(false);
    await settle(page);
  },
  // reactions that arrive after our buttons are drawn
  more: async (page: import('playwright').Page) => { await reactOn(page, 0, 2); await settle(page); },
  most: async (page: import('playwright').Page) => { await reactOn(page, 0, 14); await settle(page); },
  none: async (page: import('playwright').Page) => { await reactOn(page, 0, 0); await settle(page); },
  // React draws the reaction row again, as new elements
  redraw: async (page: import('playwright').Page) => {
    await page.evaluate(() => { const row = document.querySelector('[aria-label="Reactions"], .x-reactions'); row!.replaceWith(row!.cloneNode(true)); });
    await settle(page);
    await reactOn(page, 0, 5);
    await settle(page);
  },
  // a font that arrives late makes our buttons wider, with nothing else changing
  font: async (page: import('playwright').Page) => {
    await page.evaluate(() => document.querySelectorAll('[data-prr-block]').forEach((h) => {
      const style = document.createElement('style');
      style.textContent = '.prr-button { letter-spacing: 3px; }';
      h.shadowRoot!.append(style);
    }));
    await page.waitForTimeout(500);
  },
  narrow: (page: import('playwright').Page) => resize(page, 300),
  wide: (page: import('playwright').Page) => resize(page, 720)
};

const STATES = [
  { name: 'new page, pending, emoji button only, 720', page: 'react', width: 720, shot: true },
  { name: 'new page, pending, a few reactions, dark, 720', page: 'react', scheme: 'dark', width: 720, reactions: [3, 1, 0], shot: true },
  { name: 'new page, many reactions that wrap, 400', page: 'react', width: 400, reactions: [14, 9, 6] },
  { name: 'new page, reactions, 300', page: 'react', width: 300, reactions: [3, 2, 1], shot: true },
  { name: 'new page, reactions, 400, dark', page: 'react', scheme: 'dark', width: 400, reactions: [3, 2, 1], shot: true },
  { name: 'new page, posted AI review, status set, 1200', page: 'react', width: 1200, kinds: ['posted'], ai: true, status: 'addressed', reactions: [2] },
  { name: 'new page, posted on someone else\'s pull request', page: 'react', width: 720, kinds: ['posted'], theirs: true, reactions: [2] },
  { name: 'new page, someone else\'s, draft reply saved, dark', page: 'react', scheme: 'dark', width: 720, kinds: ['other'], draft: true, reactions: [2, 0, 1] },
  { name: 'new page, someone else\'s, 400', page: 'react', width: 400, kinds: ['other'], reactions: [2] },
  { name: 'new page, AI review with the convention and a note, dark', page: 'react', scheme: 'dark', width: 720, ai: true, status: 'ready', reactions: [3], steps: ['note'], shot: true },
  { name: 'new page, long text, note saved, 400', page: 'react', width: 400, ai: true, text: LONG, steps: ['saved'] },
  { name: 'new page, AI boxes open', page: 'react', width: 720, reactions: [3], steps: ['ask', 'improve'] },
  { name: 'new page, edit then cancel', page: 'react', width: 720, reactions: [3, 1, 2], steps: ['edit', 'cancel'] },
  { name: 'new page, being edited', page: 'react', width: 720, reactions: [3], steps: ['edit'] },
  { name: 'new page, comment gone and back', page: 'react', width: 720, reactions: [3, 1], steps: ['remove'] },
  { name: 'new page, reactions added later', page: 'react', width: 400, steps: ['more', 'most'] },
  { name: 'new page, reaction row drawn again', page: 'react', width: 720, steps: ['redraw'] },
  { name: 'new page, font arrives late', page: 'react', width: 400, reactions: [2], steps: ['font'] },
  { name: 'new page, narrowed then widened', page: 'react', width: 720, reactions: [3, 1, 2], steps: ['narrow', 'wide'] },
  { name: 'new page at 200%, dark', page: 'react', scheme: 'dark', viewport: { width: 640, height: 500 }, zoom: 2, reactions: [3, 1] },
  { name: 'new page, three in a thread with different reactions', page: 'react', width: 720, thread: true, reactions: [6, 0, 2], shot: true },
  { name: 'older page, no reactions, 720', page: 'classic', width: 720 },
  { name: 'older page, reactions, 720, dark', page: 'classic', scheme: 'dark', width: 720, reactions: [3], shot: true },
  { name: 'older page, many reactions, 400', page: 'classic', width: 400, reactions: [14] },
  { name: 'older page, reactions, 300, AI', page: 'classic', width: 300, ai: true, reactions: [2] },
  { name: 'older page, reactions, 400', page: 'classic', width: 400, reactions: [3], status: 'improve' },
  { name: 'older page, reactions added later', page: 'classic', width: 720, steps: ['more'] },
  { name: 'older page, reactions taken away', page: 'classic', width: 720, reactions: [3], steps: ['none'] },
  { name: 'older page, reply box open', page: 'classic', width: 1200, reactions: [3], steps: ['reply'] },
  { name: 'older page, edit then cancel', page: 'classic', width: 720, reactions: [3], steps: ['edit', 'cancel'] },
  { name: 'older page, being edited', page: 'classic', width: 720, reactions: [3], steps: ['edit'] },
  { name: 'older page, collapsed then expanded', page: 'classic', width: 720, reactions: [3], steps: ['fold'] },
  { name: 'older page, three in a thread, note, dark', page: 'classic', scheme: 'dark', width: 720, thread: true, ai: true, reactions: [2, 0, 5], steps: ['note'] },
  { name: 'older page, resolved, yours pending', page: 'classic', width: 720, resolved: true, reactions: [2] },
  { name: 'older page, resolved, someone else\'s', page: 'classic', width: 720, kinds: ['resolved'], resolved: true, reactions: [2], none: true },
  { name: 'Conversation, reactions, 720', page: 'conversation', width: 720, reactions: [3], shot: true },
  { name: 'Conversation, no reactions, dark, 1200', page: 'conversation', scheme: 'dark', width: 1200 },
  { name: 'Conversation, many reactions, AI, 300', page: 'conversation', width: 300, ai: true, reactions: [9] }
];

// a saved draft's box brings its own buttons, and the footer's are hidden
const WANTED = {
  pending: () => /^Copy prompt \+ (Improve with AI \+ )?(Set status|Status: [\w ]+)$/,
  posted: (s: any) => (s.ai && !s.theirs ? /^Copy prompt \+ .*Status: (Open|Addressed)$/ : /^Status: (Open|Addressed)$/),
  other: (s: any) => (s.draft ? /^$/ : /^Copy prompt( \+ Draft reply with AI)?( \+ Status: Open)?$/)
};

for (const state of STATES) {
  test(state.name, { skip: S.skip, timeout: 90000 }, async () => {
    const page = await load(state);
    try {
      if (state.resolved) await page.evaluate((card: any) => document.querySelectorAll(card).forEach((c) => { c.dataset.resolved = 'true'; }), page.spec.card);
      await holds(page, 'first');
      // one order at every width: the buttons, then the convention
      assert.ok(await page.evaluate(() => Array.from(document.querySelectorAll('.prr-block:not(.prr-thread)')).every((host) => {
        const footer = host.shadowRoot!.querySelector('.prr-footer'), convention = host.shadowRoot!.querySelector('.prr-convention');
        return !footer || !convention || !!(footer.compareDocumentPosition(convention) & Node.DOCUMENT_POSITION_FOLLOWING);
      })), 'the buttons come before the convention');
      if (state.width) assert.equal(await page.evaluate((card: any) => Math.round(document.querySelector(card).getBoundingClientRect().width), page.spec.card), state.width);
      for (const step of state.steps || []) {
        await (STEPS as any)[step](page);
        await holds(page, 'after ' + step);
      }
      const editing = (state.steps || []).at(-1) === 'edit';
      if (state.none) assert.deepEqual((await labels(page)).filter(Boolean), []);
      else if (!editing) assert.match((await labels(page))[0], (WANTED as any)[(state.kinds || ['pending'])[0]](state));
      // we leave GitHub's elements as they were
      if (!state.steps && !state.resolved) assert.deepEqual(await page.evaluate(snapshot, page.spec.card), page.github);
      if (SHOTS && state.shot) await page.locator(page.spec.card).first().screenshot({ path: path.join(SHOTS, state.name.replace(/[^a-z0-9]+/gi, '-') + '-' + (process.env.PRR_SCHEME || state.scheme || 'light') + '.png') });
    } finally { await page.done(); }
  });
}

test('keyboard focus stays on its button when the layout changes, and Tab goes on from the reactions', { skip: S.skip, timeout: 90000 }, async () => {
  const page = await load({ page: 'react', width: 720, reactions: [3] });
  const focused = () => page.evaluate(() => { let n = document.activeElement; while (n && n.shadowRoot && n.shadowRoot.activeElement) n = n.shadowRoot.activeElement; return n!.textContent.trim(); });
  try {
    for (const name of ['Copy prompt', 'Set status']) {
      await page.locator('[data-prr-block] button', { hasText: name }).first().focus();
      for (const step of ['narrow', 'wide']) {
        await (STEPS as any)[step](page);
        assert.equal(await focused(), name, 'after ' + step);
      }
    }
    await page.evaluate(() => Array.from(document.querySelector('[aria-label="Reactions"]')!.querySelectorAll('button')).at(-1)!.focus());
    await page.keyboard.press('Tab');
    assert.equal(await focused(), 'Copy prompt');
  } finally { await page.done(); }
});

// GitHub's muted reply row below ours: the two read as one surface
for (const page of ['react', 'classic', 'conversation']) {
  for (const [scheme, muted] of [['light', 'rgb(246, 248, 250)'], ['dark', 'rgb(21, 27, 35)']]) {
    test('the row takes the colour of a darker reply row below it, with no line between: ' + page + ', ' + scheme, { skip: S.skip, timeout: 90000 }, async () => {
      const shown = await load({ name: 'surface', page, scheme, width: 300, reactions: [0] });
      try {
        // with GitHub's reply box in the thread, ours goes in it and shows its background
        await shown.evaluate(() => { document.querySelectorAll('#react-issue-comment-composer').forEach((n) => n.remove()); self.PRR.block.reset(); self.PRR.loop.schedule(); });
        await shown.waitForTimeout(600);
        const host = shown.locator('.prr-thread[data-prr-block]').last();
        const own = () => host.evaluate((n: HTMLElement) => n.style.background);
        assert.equal(await own(), '', 'nothing of its own with no darker row below');
        await host.evaluate((n: HTMLElement, bg: string) => {
          n.insertAdjacentHTML('afterend', '<div id="their-reply" style="background:' + bg + ';border-top:1px solid #888"><textarea></textarea></div>');
          self.PRR.loop.schedule();
        }, muted!);
        await shown.waitForTimeout(600);
        assert.equal(await host.evaluate((n: HTMLElement) => getComputedStyle(n).backgroundColor), muted);
        const gap = await host.evaluate((n: HTMLElement) => document.getElementById('their-reply')!.getBoundingClientRect().top + 1 - n.getBoundingClientRect().bottom);
        assert.ok(gap <= 0.5, 'their border is covered: ' + gap);
      } finally { await shown.context().close(); }
    });
  }
}

// The Overview page: GitHub's reply box is beside the thread. The input takes a line, then Copy prompt, Set status and Resolve
// share one row on GitHub's own darker background, and the same row when the box is open.
const OPEN = '<textarea aria-label="Reply"></textarea><div class="d-flex gap-2 end"><button type="button" class="gh">Cancel</button><button type="button" class="gh">Resolve</button><button type="button" class="gh primary">Add review comment</button></div>';
for (const scheme of ['light', 'dark']) {
  for (const width of [800, 340]) {
    test('the Overview footer is the input, then one row of buttons on GitHub\u2019s background: ' + scheme + ', ' + width, { skip: S.skip, timeout: 90000 }, async () => {
      const shown = await load({ name: 'overview', page: 'overview', scheme, width });
      try {
        for (const state of ['shut', 'open']) {
          if (state === 'open') await shown.evaluate((html: string) => { document.querySelector('.composer__x')!.innerHTML = html; self.PRR.loop.schedule(); }, OPEN);
          await shown.waitForTimeout(700);
          if (SHOTS) await shown.locator('.card').screenshot({ path: path.join(SHOTS, 'footer-' + state + '-' + scheme + '-' + width + '.png') });
          const at = await shown.evaluate(() => {
            const box = document.querySelector('.composer__x')!, host = box.querySelector('.prr-thread');
            if (!host) return null;
            const rect = (n: Element) => n.getBoundingClientRect();
            const ours = Array.from(host.shadowRoot!.querySelectorAll('.prr-footer .prr-actions button')).filter((b) => !b.closest('[popover]') && rect(b).width);
            const theirs = Array.from(box.querySelectorAll('button, textarea'));
            const all = ours.concat(theirs).map(rect);
            const gaps = all.flatMap((a, i) => all.slice(i + 1).map((b) => Math.max(b.left - a.right, a.left - b.right, b.top - a.bottom, a.top - b.bottom)));
            const resolve = theirs.find((n) => n.textContent === 'Resolve')!;
            const input = theirs.find((n) => n.textContent === 'Write a reply' || n.localName === 'textarea')!;
            return { names: ours.map((b) => b.textContent!.trim()), colour: getComputedStyle(host).backgroundColor, closest: Math.min(...gaps),
              heights: ours.concat(theirs.filter((n) => n.localName === 'button' && n !== input)).map((b) => rect(b).height),
              words: ours.map((b) => Array.from(b.querySelectorAll(':scope > span')).some((n) => rect(n).width > 1)), tips: ours.map((b) => (b as HTMLElement).title),
              green: theirs.filter((n) => n.textContent === 'Add review comment').map((n) => getComputedStyle(n).backgroundColor),
              middles: ours.concat(resolve).map((b) => rect(b).top + rect(b).height / 2), inputFills: rect(box).width - rect(input).width,
              below: Math.min(...ours.map((b) => rect(b).top)) - rect(input).bottom, right: rect(box).right - Math.max(...theirs.map((n) => rect(n).right)) };
          });
          assert.ok(at, state + ': our buttons are not in GitHub\u2019s reply box');
          assert.deepEqual(at.names, ['Copy prompt', 'Improve with AI', 'Set status']);
          assert.deepEqual(at.words, [false, false, true], 'Copy prompt and Improve with AI are icons alone');
          assert.deepEqual(at.tips.slice(0, 2), ['Copy prompt', 'Improve with AI']);
          assert.equal(new Set(at.heights).size, 1, 'one height: ' + at.heights);
          if (state === 'open') assert.deepEqual(at.green, [scheme === 'dark' ? 'rgb(35, 134, 54)' : 'rgb(31, 136, 61)']);
          assert.equal(at.colour, 'rgba(0, 0, 0, 0)', 'nothing of its own over GitHub\u2019s background');
          assert.ok(at.closest >= 7.5, state + ': buttons ' + at.closest + 'px apart');
          assert.ok(at.below >= 7.5 && at.inputFills <= 17 && at.right <= 9, state + ': ' + JSON.stringify(at));
          if (width === 800) assert.ok(Math.max(...at.middles) - Math.min(...at.middles) <= 1, state + ': not one row ' + at.middles);
        }
        assert.deepEqual(shown.errors, []);
      } finally { await shown.done(); }
    });
  }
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
// in the page: the buttons at the foot of the thread, ours and GitHub's
function footNow(card: string) {
  const node = document.querySelector(card)!, host = node.querySelector('.prr-thread')!, from = node.getBoundingClientRect();
  const at = (n: Element) => { const r = n.getBoundingClientRect(); return { words: n.textContent!.trim(), left: r.left - from.left, right: r.right - from.left, middle: r.top + r.height / 2, width: r.width }; };
  const seen = (n: Element) => n.getClientRects().length > 0;
  return { ours: Array.from(host.shadowRoot!.querySelectorAll('.prr-actions button')).filter((n) => !n.closest('[popover]') && seen(n)).map(at),
    input: Array.from(node.querySelectorAll('.x-input, .x-box textarea')).filter(seen).map(at), theirs: Array.from(node.querySelectorAll('.x-foot:not(.x-input)')).filter(seen).map(at), under: host.className };
}
for (const name of ['react', 'classic', 'conversation']) {
  for (const foot of ['shut', 'shut + resolve', 'open', 'open + resolve']) {
    test('the foot of a thread at 340, 600 and 1100: ' + name + ', reply box ' + foot, { skip: S.skip, timeout: 120000 }, async () => {
      for (const kind of ['pending', 'posted']) for (const width of [340, 600, 1100]) {
        const page = await load({ page: name, width, viewport: { width: Math.max(width + 60, 400), height: 900 }, foot, kinds: [kind], ai: true });
        const when = kind + ' at ' + width;
        try {
          // the page's other threads have no reply box, so only the first one is held to the rules
          assert.deepEqual((await page.evaluate(faults, page.spec.card)).filter((f: string) => !/^the right edges differ/.test(f)), [], when);
          const now = await page.evaluate(footNow, page.spec.card), told = when + ': ' + JSON.stringify(now);
          const bottom = Math.max(...now.theirs.map((n: any) => n.middle), -Infinity), line = now.theirs.filter((n: any) => Math.abs(n.middle - bottom) <= 1);
          assert.ok(now.ours.every((n: any) => n.middle > Math.max(...now.input.map((i: any) => i.middle))), 'ours are below the reply input, ' + told);
          assert.ok(new Set(now.ours.map((n: any) => Math.round(n.middle))).size === 1, 'ours are on one line, ' + told);
          const all = now.ours.concat(line), need = all.reduce((sum: number, n: any) => sum + n.width + 8, -8), room = now.input[0].right - now.input[0].left;
          if (line.length === now.theirs.length && need <= room) assert.ok(all.every((n: any) => Math.abs(n.middle - all[0].middle) <= 1), 'one row where there is room, ' + told);
          // with no room, GitHub's own buttons are not split up by ours
          else if (line.length === now.theirs.length) assert.ok(now.ours.every((n: any) => line.every((t: any) => Math.abs(n.middle - t.middle) > 28)), told);
          if (width === 1100 && !(foot === 'open + resolve' && name !== 'react' && kind === 'pending')) assert.equal(line.length, now.theirs.length, told);
          const before = await page.evaluate((card: string) => {
            const root = document.querySelector(card)!;
            const theirs = Array.from(root.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === 'Cancel' && b.getBoundingClientRect().width > 0);
            if (!theirs) return [];
            const cancel = theirs.getBoundingClientRect();
            return Array.from(root.querySelectorAll('.prr-thread')).map((n) => n.getBoundingClientRect())
              .filter((r) => r.width > 0 && r.top < cancel.bottom && r.bottom > cancel.top && r.left < cancel.left).map((r) => r.left);
          }, page.spec.card);
          assert.deepEqual(before, [], 'Cancel is leftmost in its line, ' + told);
          assert.deepEqual(page.errors, [], when);
        } finally { await page.done(); }
      }
    });
  }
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
