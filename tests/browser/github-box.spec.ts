// content/github-box.js in the real extension's isolated world, on saved pages with a small script standing in for GitHub.
// Headless only. Nothing here reaches GitHub.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('./harness.ts');

const RAW = 'Saved words about the lamp.';
const NEW = 'Clearer words about the lamp.\n\nA second line.';
const TYPED = 'Half a thought of my own';

// Runs in the page. window.gh sets how GitHub behaves and records what was pressed.
function standIn(raw: any, setup: any) {
  const gh = ((window as any).gh = Object.assign({ pressed: [], cancelled: 0, delay: 60, canEdit: true, draft: '', frozen: false, state: new WeakMap() }, setup));
  const later = (run: any) => setTimeout(run, gh.delay);
  const make = (html: string) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstChild; };

  // React's controlled box: what an input event did not tell it about is put back
  function controlled(value: any) {
    const box = make('<textarea aria-label="Markdown value" rows="4"></textarea>');
    (box as HTMLInputElement)!.value = value;
    gh.state.set(box, value);
    box!.addEventListener('input', () => { if (!gh.frozen) gh.state.set(box, (box as HTMLInputElement)!.value); });
    const render = setInterval(() => { if ((box as HTMLInputElement)!.value !== gh.state.get(box)) (box as HTMLInputElement)!.value = gh.state.get(box); if (!box!.isConnected) clearInterval(render); }, 20);
    return box;
  }

  // a redraw: new elements, and React's box comes back with what it holds
  gh.redraw = (selector: string) => {
    const old = document.querySelector(selector), fresh = old!.cloneNode(true);
    const was = old!.querySelectorAll('textarea[aria-label="Markdown value"]');
    (fresh as HTMLElement).querySelectorAll('textarea[aria-label="Markdown value"]').forEach((box: any, i: number) => box.replaceWith(controlled(gh.state.get(was[i]))));
    old!.replaceWith(fresh);
  };

  window.addEventListener('click', (e) => {
    const button = (e.target as HTMLElement)!.closest('button, summary');
    if (!button) return;
    const label = button.textContent.trim();
    if (/^(update comment|update|comment|add review comment|add single comment|start a review|save|reply|submit.*)$/i.test(label)) gh.pressed.push(label);
    if (label === 'Cancel') gh.cancelled++;
    if (button.matches('.js-comment-edit-button')) {
      const comment = button.closest('.js-comment');
      later(() => {
        const form = comment!.querySelector('form.js-comment-update');
        let box = form!.querySelector('textarea');
        if (!box) box = form!.appendChild(document.createElement('textarea'));
        if (!(form as HTMLElement)!.dataset.open) { box.defaultValue = raw; box.value = gh.draft || raw; (form as HTMLElement)!.dataset.open = '1'; form!.insertAdjacentHTML('beforeend', '<button type="submit">Update comment</button><button type="button">Cancel</button>'); }
        box.hidden = false;
        (form as HTMLElement)!.style.display = 'block';
      });
    }
    if (button.matches('.js-toggle-inline-comment-form')) {
      const form = button.parentElement!.querySelector('form');
      later(() => { form!.hidden = false; form!.querySelector('textarea')!.value = gh.draft; (button as HTMLElement).hidden = true; });
    }
    if (label === 'Write a reply' && !button.matches('.js-toggle-inline-comment-form')) {
      const composer = button.parentElement;
      later(() => { button.remove(); composer!.append(controlled(gh.draft)!, make('<button type="button">Comment</button>')!, make('<button type="button">Cancel</button>')!); });
    }
  }, true);

  window.addEventListener('submit', (e) => { e.preventDefault(); gh.pressed.push('submit event'); }, true);

  // React's menu: Edit swaps the drawn text for the box. A comment the person cannot edit has no Edit.
  const root = document.getElementById('__primerPortalRoot__');
  if (root) {
    new MutationObserver(() => {
      if (gh.canEdit) return;
      root.querySelectorAll('li[role="menuitem"]').forEach((li) => { if (li.textContent.trim() === 'Edit') li.remove(); });
    }).observe(root, { childList: true, subtree: true });
    window.addEventListener('click', (e) => {
      const item = (e.target as HTMLElement)!.closest('#__primerPortalRoot__ [role="menuitem"]');
      if (!item || item.textContent.trim() !== 'Edit') return;
      const id = document.getElementById(item.closest('[role="menu"]')!.getAttribute('aria-labelledby')!)!.closest('[id^="r"]')!.id;
      const clicked = document.getElementById(id);
      later(() => {
        // a redraw drops what was about to open
        if (!clicked!.isConnected) return;
        const wrapper = clicked!.querySelector('[class*="ReviewThreadWrapper__"]');
        wrapper!.replaceChildren(controlled(gh.draft || raw)!, make('<button type="button">Cancel</button>')!, make('<button type="button">Update</button>')!);
      });
    }, true);
  }

  // the classic menu without Edit
  if (!gh.canEdit) document.querySelectorAll('template').forEach((t) => t.content.querySelectorAll('.js-comment-edit-button').forEach((n) => n.remove()));
  if (!gh.canEdit) document.querySelectorAll('.js-comment-edit-button').forEach((n) => n.remove());

  // the classic reply area: a button that shows the form
  document.querySelectorAll('.review-thread-reply').forEach((area) => {
    area.removeAttribute('data-fixture-cut');
    area.innerHTML = '<button type="button" class="js-toggle-inline-comment-form">Write a reply</button>' +
      '<form class="js-inline-comment-form" hidden><textarea name="comment[body]"></textarea><button type="submit">Comment</button><button type="button">Cancel</button></form>';
  });
}

const PAGES = {
  react: { fixture: 'react-menu-files.html', suffix: '/changes', comment: '#r5000001' },
  classic: { fixture: 'classic-files-pending.html', suffix: '/files', comment: '#r5000001' },
  conversation: { fixture: 'classic-menu-conversation.html', suffix: '', comment: '#discussion_r5000001' }
};

let ctx: any;
test.before(async () => { if (!S.skip) ctx = await S.launch(); });
test.after(async () => { if (ctx) await ctx.close(); });

// one page, with run(code) evaluating in the extension's isolated world
async function on(name: string, setup: any, body: any) {
  const at = (PAGES as any)[name];
  const script = '<script>(' + standIn + ')(' + JSON.stringify(RAW) + ',' + JSON.stringify(setup) + ')</script></body>';
  const html = S.fixture(at.fixture).replace(/<\/body>(?![\s\S]*<\/body>)/, () => script);
  const page = await S.open(ctx, 'https://github.com/acme/widgets/pull/42' + at.suffix, html);
  try {
    const cdp = await ctx.newCDPSession(page);
    const worlds: any[] = [];
    cdp.on('Runtime.executionContextCreated', (e: any) => worlds.push(e.context));
    await cdp.send('Runtime.enable');
    const world = worlds.find((w) => w.auxData.type === 'isolated' && w.name === 'Better Code Review');
    assert.ok(world, 'the extension has its own world');
    const run = async (expression: any) => {
      const out = await cdp.send('Runtime.evaluate', { contextId: world.id, expression, awaitPromise: true, returnByValue: true });
      assert.ok(!out.exceptionDetails, out.exceptionDetails && out.exceptionDetails.exception.description);
      return out.result.value;
    };
    const id = at.comment.replace(/\D/g, '');
    const pick = 'self.PRR.anchors.comments.all().find((c) => c.id === "' + id + '" && self.PRR.anchors.comments.surface(c) !== "panel")';
    const edit = (value = NEW, saved: any) => run('self.PRR.githubBox.edit(' + pick + ', ' + JSON.stringify(value) + (saved === undefined ? '' : ', ' + JSON.stringify(saved)) + ')');
    const reply = (value = NEW) => run('self.PRR.githubBox.reply(' + pick + ', ' + JSON.stringify(value) + ')');
    await body({ page, run, edit, reply, pick, at });
    assert.deepEqual(await page.evaluate(() => [(window as any).gh.pressed, (window as any).gh.cancelled]), [[], 0], 'no save, send, submit or cancel button was pressed');
  } finally { await page.close(); }
}

// the boxes of a kind that the person can see: their text, what React holds, focus and whether they are on screen
const boxes = (page: import('playwright').Page, kind: string) => page.evaluate((k: any) => Array.from(document.querySelectorAll('textarea'))
  .filter((t) => t.checkVisibility() && (k === 'reply' ? !!t.closest('.review-thread-reply, #react-issue-comment-composer, [data-marker-navigation-thread-reply]') : !!t.closest('.js-comment-update, [class*="ReviewThreadWrapper__"]')))
  .map((t) => { const r = t.getBoundingClientRect(); return { value: t.value, held: (window as any).gh.state.get(t), focused: document.activeElement === t, onScreen: r.bottom > 0 && r.top < innerHeight }; }), kind);
const menus = (page: import('playwright').Page) => page.evaluate(() => document.querySelectorAll('details[open] > [role="menu"], #__primerPortalRoot__ [role="menu"]').length);
const ok = { ok: true };
const no = (result: any, pattern: any) => { assert.equal(result.ok, false); assert.match(result.reason, pattern); assert.match(result.reason, /Copy the text instead\.$/); };
const one = async (page: import('playwright').Page, kind: string, value: any) => {
  const found = await boxes(page, kind);
  assert.equal(found.length, 1);
  assert.equal(found[0].value, value);
  return found[0];
};
const spec = (name: string, run: any) => test(name, { skip: S.skip, timeout: 60000 }, run);

for (const name of Object.keys(PAGES)) {
  for (const kind of ['edit', 'reply']) {
    spec(name + ': ' + kind + ' opens the box, fills it, focuses it and closes its own menu', () => on(name, {}, async (t: any) => {
      assert.deepEqual(await t[kind](), ok);
      const box = await one(t.page, kind, NEW);
      assert.ok(box.focused && box.onScreen);
      if (name === 'react') assert.equal(box.held, NEW, 'React was told');
      assert.equal(await menus(t.page), 0);
      assert.deepEqual(await t[kind]('A third wording.'), ok, 'what it put there may be replaced');
      await one(t.page, kind, 'A third wording.');
    }));

    spec(name + ': ' + kind + ' never overwrites typed text', () => on(name, {}, async (t: any) => {
      assert.deepEqual(await t[kind](), ok);
      await t.page.locator('textarea:focus').fill(TYPED);
      no(await t[kind]('Another wording.'), /changes|text of your own/);
      await one(t.page, kind, TYPED);
    }));

    spec(name + ': ' + kind + ' leaves a draft that GitHub restores', () => on(name, { draft: TYPED }, async (t: any) => {
      no(await t[kind](NEW, RAW), /text of your own/);
      await one(t.page, kind, TYPED);
    }));
  }

  spec(name + ': a comment the person cannot edit', () => on(name, { canEdit: false }, async (t: any) => {
    no(await t.edit(), /does not let you edit/);
    assert.equal(await menus(t.page), 0);
  }));
}

spec('react: a box already open with the saved text is filled only when the saved text is known', () => on('react', {}, async (t: any) => {
  await t.page.click('#r5000001 [data-testid="comment-header-hamburger"]');
  await t.page.locator('#__primerPortalRoot__ [role="menuitem"]', { hasText: /^\s*Edit\s*$/ }).click();
  await t.page.waitForSelector('textarea[aria-label="Markdown value"]');
  no(await t.edit(), /already open/);
  await one(t.page, 'edit', RAW);
  assert.deepEqual(await t.edit(NEW, RAW), ok);
  await one(t.page, 'edit', NEW);
}));

spec('a slow box is waited for', () => on('react', { delay: 2500 }, async (t: any) => {
  assert.deepEqual(await t.edit(), ok);
  await one(t.page, 'edit', NEW);
}));

spec('a box that never comes ends at the time limit, with its own menu closed', () => on('conversation', { delay: 60000 }, async (t: any) => {
  const started = Date.now();
  no(await t.edit(), /did not open in time/);
  assert.ok(Date.now() - started < 12000);
  assert.equal(await menus(t.page), 0);
}));

spec('a box that does not keep the text is reported', () => on('react', { frozen: true }, async (t: any) => {
  no(await t.reply(), /did not keep/);
}));

const redraw = (page: import('playwright').Page, selector: string) => page.evaluate((s: any) => (window as any).gh.redraw(s), selector);
for (const name of Object.keys(PAGES)) {
  spec(name + ': the page redraws the comment while the box is opening, and after it is filled', () => on(name, { delay: 600 }, async (t: any) => {
    const first = t.edit();
    await t.page.waitForTimeout(350);
    await redraw(t.page, t.at.comment);
    assert.deepEqual(await first, ok);
    await one(t.page, 'edit', NEW);

    const second = t.edit('A third wording.');
    await t.page.waitForTimeout(100);
    await redraw(t.page, t.at.comment);
    assert.deepEqual(await second, ok);
    await one(t.page, 'edit', 'A third wording.');
  }));
}

spec('two calls at once take turns', () => on('react', { delay: 300 }, async (t: any) => {
  const both = await t.run('Promise.all([self.PRR.githubBox.edit(' + t.pick + ', "one"), self.PRR.githubBox.reply(' + t.pick + ', "two"), self.PRR.githubBox.edit(' + t.pick + ', "three")])');
  assert.deepEqual(both, [ok, ok, ok]);
  await one(t.page, 'edit', 'three');
  await one(t.page, 'reply', 'two');
}));

spec('text typed just after the box is filled is left alone', () => on('react', {}, async (t: any) => {
  const result = t.reply();
  await t.page.waitForFunction((v: any) => Array.from(document.querySelectorAll('textarea')).some((b) => b.value === v), NEW, { polling: 10 });
  await t.page.locator('textarea:focus').fill(TYPED);
  no(await result, /text of your own/);
  await one(t.page, 'reply', TYPED);
}));

spec('a comment that disappears', () => on('react', { delay: 600 }, async (t: any) => {
  const result = t.edit();
  await t.page.waitForTimeout(200);
  await t.page.evaluate(() => document.querySelector('#r5000001')!.remove());
  no(await result, /no longer on the page/);
}));

for (const name of ['react', 'conversation']) {
  spec(name + ': a menu the person opened is left open', () => on(name, {}, async (t: any) => {
    // another comment's menu, or for the page with one comment a menu of its own
    await t.page.evaluate((kind: string) => {
      if (kind === 'react') return (document.querySelectorAll('[data-testid="comment-header-hamburger"]')[1] as HTMLElement).click();
      document.body.insertAdjacentHTML('afterbegin', '<details open><summary>Mine</summary><div role="menu">Item</div></details>');
    }, name);
    const before = await menus(t.page);
    assert.ok(before);
    no(await t.edit(), /Another menu is open/);
    assert.equal(await menus(t.page), before);
  }));
}

spec('conversation: an ordinary comment is edited, and has no reply box', () => on('conversation', {}, async (t: any) => {
  await t.page.evaluate(() => document.body.insertAdjacentHTML('afterbegin', '<div id="issuecomment-7" class="js-comment">' +
    '<div class="timeline-comment-actions"><details><summary>...</summary><div role="menu"><button type="button" role="menuitem" class="js-comment-edit-button">Edit</button></div></details></div>' +
    '<div class="js-comment-body">Words</div><form class="js-comment-update" style="display:none"></form></div>'));
  const issue = 'self.PRR.block.onPage().find((p) => p.issue && p.id === "7").comment';
  assert.deepEqual(await t.run('self.PRR.githubBox.edit(' + issue + ', "Better words")'), ok);
  await one(t.page, 'edit', 'Better words');
  no(await t.run('self.PRR.githubBox.reply(' + issue + ', "x")'), /no reply box/);
}));
