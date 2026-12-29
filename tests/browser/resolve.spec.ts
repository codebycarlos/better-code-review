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
async function load(name: string, { how = 'works', resolved = false, helper = true, pending = false, open = false, needsWork = false, dark = false, width = 1300 } = {}) {
  browser ??= await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true });
  const spec = PAGES[name], url = 'https://github.com/acme/widgets/pull/42' + spec.suffix;
  const page = await (await browser.newContext({ viewport: { width, height: 900 }, colorScheme: dark ? 'dark' : 'light' })).newPage();
  page.setDefaultTimeout(8000);
  let html = S.fixture(spec.fixture).replace(/<span data-testid="pending-badge">Pending<\/span>/, '');
  // classic Files changed with the reply form open, as GitHub draws it: a bordered editor, then its two buttons in .form-actions
  if (open) html = html.replace('<div class="inline-comment-form-container"><button type="button" class="review-thread-reply-button">Reply&hellip;</button></div>',
    '<div class="inline-comment-form-container open"><form class="js-inline-comment-form"><div class="CommentBox" style="border:1px solid #d1d9e0;border-radius:6px"><div class="CommentBox-container" style="margin:4px;border:1px solid #d1d9e0"><textarea style="box-sizing:border-box;width:100%;height:80px;border:0"></textarea></div></div><div class="form-actions" style="margin-top:8px;text-align:right"><div class="float-right" style="float:right"><button type="button" style="height:32px">Cancel</button> <div style="display:inline-block"><button type="submit" style="height:32px">Add review comment</button></div></div></div></form></div>');
  // as on the saved pending pages: classic draws no Resolve row until the review is submitted
  if (pending && name === 'classic') html = html.replace(/<div class="resolve-row">.*?<\/div>/, '<div class="resolve-row" hidden><button type="button"></button></div>');
  await page.route('**/*', (route: any) => (route.request().url() === url ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort()));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.evaluate(({ how, resolved, helper, spec, pending, needsWork }: any) => {
    const w = window as any, button = document.querySelector(spec.github) as HTMLButtonElement;
    w.presses = 0; w.resolved = resolved; w.kept = {}; w.rows = []; w.pending = pending; w.needsWork = needsWork;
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
      if (m.op === 'pr_comments') return helper ? { ok: true, viewer: 'me', author: 'sam-k', state: 'open', comments: w.rows.map((r: any) => ({ ...r, resolved: w.resolved })), data: structuredClone(w.needsWork ? Object.fromEntries(w.rows.map((r: any) => [r.node_id, { status: 'improve' }])) : w.kept), commands: 'ok' } : { ok: false, state: 'host-missing', data: {} };
      if (m.op === 'comment_save') { w.kept[m.fields.node_id] = { status: m.fields.status }; return { ok: true, status: m.fields.status }; }
      return { ok: false, state: 'bad-op' };
    };
    const event = { addListener() {}, removeListener() {} };
    const get = (keys: any, done: any) => { const out = keys === 'prr.consent' ? { [keys]: { version: 1 } } : Array.isArray(keys) || typeof keys !== 'object' ? {} : { ...keys }; if (done) done(out); return Promise.resolve(out); };
    w.chrome = {
      runtime: { id: 'fake', sendMessage: (m: any, done: any) => { const reply = answer(m); if (done) setTimeout(() => done(reply), 10); return Promise.resolve(reply); }, getManifest: () => ({}), onMessage: event, getURL: (p: any) => p },
      storage: { local: { get, set: async () => {} }, sync: { get, set: async () => {} }, onChanged: event }
    };
  }, { how, resolved, helper, spec, pending, needsWork });
  for (const file of entry.css) await page.addStyleTag({ content: fs.readFileSync(path.join(FROM, file), 'utf8') });
  for (const file of entry.js) {
    await page.addScriptTag({ content: fs.readFileSync(path.join(FROM, file), 'utf8') });
    // before the loop's first read
    if (file === 'content/block.js') await page.evaluate(() => {
      self.PRR.anchors.resolve.WAIT_MS = 1200;
      (window as any).rows = self.PRR.block.onPage().filter((p) => !p.issue).map((p, at) => ({ id: Number(p.id) || 900 + at, node_id: p.nodeId || p.id, author: 'me', mine: true, pending: (window as any).pending, body: 'An invented comment.', ai: false, thread: 'T1', path: 'src/a.ts', line: 3, number: 4 + at }));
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
    // the helper's number, still in the header once resolved and after GitHub draws the header again
    const number = at.page.locator('.prr-label-number').first();
    assert.equal(await number.innerText(), 'Comment 4');
    await number.evaluate((n: Element) => n.closest('.prr-label')!.remove());
    await number.waitFor();
    assert.equal(await at.github.isVisible(), false);
    await at.done();
  });

  test(name + ': when nothing changes the status stays and Resolved can be tried again', { skip: S.skip }, async () => {
    const at = await load(name, { how: 'ignored' });
    await at.shows('Open');
    await at.choose('Resolved');
    await at.page.getByText('Not resolved.').first().waitFor({ state: 'attached' });
    assert.equal(await at.status.innerText(), 'Status: Open');
    assert.equal(await at.github.isVisible(), false, 'GitHub\'s button is never shown beside ours');
    await at.status.click();
    assert.deepEqual(await at.page.locator('[role="menuitemradio"] .prr-menu-label').allInnerTexts(), ['Open', 'Addressed', 'Resolved']);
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

test('a pending comment is not offered Resolved, and GitHub\'s own Resolve stays in view', { skip: S.skip }, async () => {
  const at = await load('overview', { pending: true });
  await at.status.click();
  assert.deepEqual(await at.page.locator('[role="menuitemradio"] .prr-menu-label').allInnerTexts(), ['Needs work', 'Ready']);
  assert.equal(await at.github.isVisible(), true);
  await at.done();
});

// One card and one row: the field for what should change joins GitHub's row, its buttons on the line of GitHub's own
for (const open of [false, true]) {
  test('classic, ' + (open ? 'reply open' : 'reply closed') + ': Needs work keeps one row of buttons, no Resolve row and no box in a box', { skip: S.skip }, async () => {
    const at = await load('classic', { pending: true, needsWork: true, open });
    await at.page.locator('.prr-change textarea').waitFor();
    await at.page.waitForTimeout(600);
    const seen = await at.page.evaluate(() => {
      const shown = (n: Element) => n.getClientRects().length > 0, middle = (n: Element) => { const r = n.getBoundingClientRect(); return r.top + r.height / 2; };
      const card = document.querySelector('.review-thread-component')!;
      const hosts = Array.from(card.querySelectorAll('[data-prr-block]')), inside = (s: string) => hosts.flatMap((h) => Array.from(h.shadowRoot?.querySelectorAll(s) || []));
      const buttons = [...inside('.prr-actions button:not([role^="menuitem"])'), ...Array.from(card.querySelectorAll('.form-actions button'))].filter(shown);
      const field = inside('.prr-change')[0] as HTMLElement, style = getComputedStyle(field);
      const reply = card.querySelector('.inline-comment-form-container')!.getBoundingClientRect(), box = inside('.prr-change .prr-editor')[0]!.getBoundingClientRect();
      const cancel = card.querySelector('.form-actions button');
      // Tab follows what is seen: our buttons come before GitHub's in the page, as they do on screen
      const inOrder = !cancel || Array.from(card.querySelectorAll('[data-prr-block]')).some((h) => h.shadowRoot!.querySelector('.prr-actions') && !!(h.compareDocumentPosition(cancel) & Node.DOCUMENT_POSITION_FOLLOWING));
      return { inOrder, edges: [box.left - reply.left, box.right - reply.right].map((v) => Math.round(Math.abs(v))), rows: new Set(buttons.map((b) => Math.round(middle(b) / 8))).size, sides: [style.borderLeftWidth, style.borderRightWidth], above: field.getBoundingClientRect().bottom <= Math.min(...buttons.map((b) => b.getBoundingClientRect().top)),
        resolve: Array.from(card.querySelectorAll('.resolve-row')).some((n) => n.getBoundingClientRect().height > 0) };
    });
    if (process.env.PRR_SHOTS) await at.page.locator('.review-thread-component').screenshot({ path: path.join(process.env.PRR_SHOTS, 'card-classic-' + (open ? 'open' : 'closed') + '.png') });
    assert.deepEqual(seen, { inOrder: true, edges: [0, 0], rows: 1, sides: ['0px', '0px'], above: true, resolve: false });
    await at.done();
  });
}

// What is painted right after GitHub opens or closes its reply box is already the final layout: nothing jumps a moment later
for (const removed of [false, true]) {
  test('classic: opening and cancelling a reply moves the card once' + (removed ? ', with the box taken out of the page' : ''), { skip: S.skip }, async () => {
    const at = await load('classic', { pending: true, needsWork: true, open: true });
    await at.page.addStyleTag({ content: '.inline-comment-form-container:not(.open) form { display: none; }' });
    await at.page.locator('.prr-change textarea').waitFor();
    const seen = await at.page.evaluate(async (removed: boolean) => {
      const card = document.querySelector('.review-thread-component')!, box = card.querySelector('.inline-comment-form-container')!, form = box.querySelector('form')!, cancel = form.querySelector('.form-actions button')!;
      const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
      // a message sent from a frame arrives once that frame is painted
      const painted = () => new Promise((done) => requestAnimationFrame(() => { const channel = new MessageChannel(); channel.port1.onmessage = done; channel.port2.postMessage(0); }));
      const look = () => {
        const top = card.getBoundingClientRect().top, note = card.querySelector('.prr-thread')?.shadowRoot!.querySelector('.prr-change');
        const y = (n?: Element | null) => (n?.getClientRects().length ? Math.round(n.getBoundingClientRect().top - top) : null);
        return JSON.stringify({ card: Math.round(card.getBoundingClientRect().height), note: y(note), cancel: y(cancel) });
      };
      const turn = async (open: boolean) => {
        if (removed) { if (open) box.append(form); else form.remove(); }
        box.classList.toggle('open', open);
        const looks: string[] = [];
        for (const from = performance.now(); performance.now() - from < 700;) { await painted(); looks.push(look()); }
        const settled = looks[looks.length - 1]!;
        return { settled: JSON.parse(settled), wrong: looks.filter((l) => l !== settled).length, painted: [...new Set(looks)] };
      };
      await wait(600);
      await turn(false);
      return { open: await turn(true), cancel: await turn(false) };
    }, removed);
    if (process.env.PRR_SHOTS) console.log(JSON.stringify(seen));
    assert.ok(seen.open.settled.note !== null && seen.open.settled.cancel > seen.open.settled.note, 'the note is above Cancel');
    assert.ok(seen.cancel.settled.note !== null && seen.cancel.settled.cancel === null, 'the note stays after Cancel');
    assert.equal(seen.open.wrong, 0, 'opened: ' + seen.open.painted.join(' then '));
    assert.equal(seen.cancel.wrong, 0, 'cancelled: ' + seen.cancel.painted.join(' then '));
    await at.done();
  });
}
