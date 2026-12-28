// How what we draw looks and where it sits, one test for each fault that has been seen. Headless, on saved and made-up pages.
// PRR_EXT_DIR loads another copy of the extension (with open shadow roots), to prove that a check can fail.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execSync } = require('node:child_process');
const S = require('./harness.ts');
const L = require('./layout.ts');
const tmp = require('./tmp.ts');
const V = require('./v3-support.ts');

const FROM = process.env.PRR_EXT_DIR || S.copyExtension();
const entry = JSON.parse(fs.readFileSync(path.join(FROM, 'manifest.json'), 'utf8')).content_scripts[0];
const SHOTS = process.env.PRR_SHOTS;
const SCHEMES = ['light', 'dark'];
const WIDTHS = [1280, 400];
const ORIGIN = 'https://github.com/acme/widgets/pull/42';

const PAGES = {
  'new Files changed': { fixture: 'react-pending-real.html', suffix: '/changes', card: '[data-marker-id]' },
  'classic Files changed': { fixture: 'classic-files-pending.html', suffix: '/files', card: '.js-comments-holder, .review-thread-component, .timeline-comment' },
  Conversation: { fixture: 'real-conversation.html', suffix: '', card: '.js-comment-container, .timeline-comment' }
};

const TITLE = 'Every `find` result is checked';
const TEXT = '`find` returns nothing when no item matches, so the answer is looked at before it is read. A missing item is an ordinary case here, not an error.\n\n' +
  'Check in the same function that calls it:\n\n- use `?.` with a default\n- or return early with a plain message\n\nThe test names the case where nothing matches.';
const BODY = '`find` can return nothing here.';

// runs in the page: the helper
function fake(setup: any) {
  const state = { rows: [], data: {}, jobs: {}, walkthrough: setup.walkthrough || null };
  let made = 0;
  const jobFor = (f: any) => {
    if (f.job) {
      const known = (state.jobs as any)[f.job];
      if (known) return known;
      return { ok: true, job: f.job, job_state: 'gone' };
    }
    if (!f.kind) return { ok: true, answer_command: 'ok' };
    const found = Object.values(state.jobs).find((j) => (j as any).kind + (j as any).comment === f.kind + f.comment);
    if (found) return found;
    return { ok: true, job: null };
  };
  const answer = (m: any) => {
    if (m.keys) return { ok: true, review: { key: 'r1' }, findings: [{ id: 'f1', convention: setup.title, convention_text: setup.text }] };
    if (m.type !== 'row.op') return { ok: false, state: 'no-review' };
    const f = m.fields;
    if (m.op === 'pr_comments') return { ok: true, viewer: 'me', author: 'sam-k', state: 'open', comments: JSON.parse(JSON.stringify(state.rows)), data: JSON.parse(JSON.stringify(state.data)), commands: 'ok' };
    if (m.op === 'comment_save') { (state.data as any)[f.node_id] = Object.assign({}, (state.data as any)[f.node_id], { status: f.status }); return Object.assign({ ok: true }, f); }
    if (m.op === 'ai_start') {
      const job = 'job' + (++made);
      const about = f.kind === 'improve' ? { body: f.body, instruction: f.instruction } : { question: f.question, head: f.head };
      (state.jobs as any)[job] = { ok: true, job, job_state: 'running', kind: f.kind, comment: f.comment, about: JSON.stringify(about), supplied: [] };
      return { ok: true, started: true, job, job_state: 'running' };
    }
    if (m.op === 'ai_result') return jobFor(f);
    if (m.op === 'walkthrough_get') return { ok: true, answer_command: 'ok', run: null, walkthrough: state.walkthrough, stale: false, since: 0 };
    return { ok: false, state: 'bad-op' };
  };
  const event = { addListener() {}, removeListener() {} };
  const get = (keys: any, done: any) => {
    if (keys === 'prr.consent') { const said = { [keys]: { version: 1 } }; if (done) done(said); return Promise.resolve(said); }
    const defaults = typeof keys === 'object' ? keys : null;
    const out = Array.isArray(keys) ? {} : Object.assign({}, defaults);
    if (done) done(out);
    return Promise.resolve(out);
  };
  window.fake = state;
  (window as any).chrome = {
    runtime: { id: 'fake', sendMessage: (m: any, done: any) => { const reply = answer(m); if (done) setTimeout(() => done(reply), 10); return Promise.resolve(reply); }, getManifest: (() => ({})) as any, onMessage: (event as any), getURL: (p: any) => p },
    storage: { local: { get: get as any, set: async () => {} }, sync: { get: get as any, set: async () => {} }, onChanged: (event as any) }
  };
}

let browser: import('playwright').Browser;
const held: any = [];
test.after(async () => { for (const ctx of held) await ctx.close(); if (browser) await browser.close(); });

async function load(html: string, suffix: string, scheme: string, extra = {}) {
  if (!browser) browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, colorScheme: (scheme as any) });
  held.push(ctx);
  const page = await ctx.newPage();
  page.setDefaultTimeout(8000);
  const url = ORIGIN + suffix;
  const body = html.replace(/data-color-mode="(light|dark|auto)"/, 'data-color-mode="' + scheme + '"');
  await page.route('**/*', (route: import('playwright').Route) => (route.request().url() === url ? route.fulfill({ contentType: 'text/html', body }) : route.abort()));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.evaluate('(' + fake + ')(' + JSON.stringify(Object.assign({ title: TITLE, text: TEXT }, extra)) + ')');
  for (const file of entry.js) {
    await page.addScriptTag({ content: fs.readFileSync(path.join(FROM, file), 'utf8') });
    if (file === 'lib/settings.js') await page.evaluate(() => { self.PRR_SETTINGS.read = async () => ({ walkthrough: true, picture: true } as any); });
  }
  for (const file of entry.css) await page.addStyleTag({ content: fs.readFileSync(path.join(FROM, file), 'utf8') });
  return page;
}

// a made-up comment for one place on the page
function row(place: any, at: any, mine: boolean, ai: boolean) {
  const number = Number(place.id);
  const made = { id: number > 0 ? number : at + 1, node_id: place.nodeId, mine, pending: mine, ai, body: BODY, resolved: false, old: false };
  Object.assign(made, mine ? { author: 'me' } : { author: 'sam-k' });
  Object.assign(made, ai ? { review: 'r1', finding: 'f1' } : { review: '', finding: '' });
  Object.assign(made, place.issue ? { thread: '', path: '', line: null } : { thread: 'T' + at, path: 'src/a.ts', line: 12 });
  return made;
}

// your pending comments first (the first from AI), then someone else's, which wait for you
async function fill(page: import('playwright').Page) {
  const found = await page.evaluate(() => self.PRR.block.onPage().map((p) => ({ id: p.id, nodeId: p.nodeId || 'N' + p.id, issue: Boolean(p.issue) })));
  const inDiff = found.filter((p) => !p.issue);
  const rows = found.map((p) => {
    const nth = inDiff.indexOf(p);
    const mine = [0, 1, 2].includes(nth);
    return row(p, found.indexOf(p), mine, nth === 0);
  });
  await page.evaluate((list) => { window.fake.rows = list; self.PRR.block.reset(); self.PRR.loop.schedule(); }, rows);
  await page.locator('[data-prr-block]').first().waitFor({ state: 'attached' });
  return rows;
}

// the note, Ask and Improve boxes, each on a comment of its own where the page has enough
async function openBoxes(page: import('playwright').Page, rows: any) {
  const mine = rows.filter((r: any) => r.mine).map((r: any) => r.node_id);
  if (!mine.length) return;
  await page.evaluate((ids) => {
    const run = (id: string, key: string) => {
      const p = self.PRR.block.onPage().find((q) => (q.nodeId || 'N' + q.id) === id);
      if (!p) return;
      const item = self.PRR.actions.items(self.PRR.block.hit(p.container)!).find((i) => i.key === key);
      if (item) item.run();
    };
    run(ids[0], 'note');
    run(ids[1] || ids[0], 'ask');
    run(ids[2] || ids[0], 'improve');
  }, mine);
  await page.waitForTimeout(600);
}

// the saved Conversation page was cut without GitHub's header, where Actions stands
const HEADER = '<div class="gh-header-show"><div class="gh-header-actions"></div></div>';
const pageFor = (spec: any) => S.fixture(spec.fixture).replace(/<body[^>]*>/, (body: any) => body + (spec.suffix ? '' : HEADER));

const opened = new Map();
function open(name: string, scheme: string) {
  const key = name + ' ' + scheme;
  if (!opened.has(key)) {
    opened.set(key, (async () => {
      const spec = (PAGES as any)[name];
      const page = await load(pageFor(spec), spec.suffix, scheme);
      const rows = await fill(page);
      await page.waitForTimeout(900);
      await openBoxes(page, rows);
      return page;
    })());
  }
  return opened.get(key);
}

// every page, scheme and width in turn; a failure says which
async function everywhere(run: any, names = Object.keys(PAGES)) {
  const wrong = [];
  for (const name of names) {
    for (const scheme of SCHEMES) {
      const page = await open(name, scheme);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        await page.waitForTimeout(150);
        try { await run(page, { name, scheme, width }); } catch (e) { wrong.push(name + ', ' + scheme + ', ' + width + ': ' + (e as any).message.split('\n').slice(0, 6).join(' ')); }
      }
      await page.setViewportSize({ width: 1280, height: 900 });
    }
  }
  assert.deepEqual(wrong, []);
}

// runs in the page: every element of ours, the hosts and what is inside their shadow roots
const OURS = `(() => {
  const out = [];
  const walk = (node, mine) => {
    for (const n of node.children || []) {
      const marked = ['data-prr-block', 'data-prr-points', 'data-prr-row'].some((a) => n.hasAttribute(a));
      const named = /(^| )prr-/.test(n.getAttribute('class') || '');
      const ours = [mine, marked, named].includes(true);
      if (ours) if (n.localName !== 'style') out.push(n);
      if (n.shadowRoot) walk(n.shadowRoot, ours);
      walk(n, ours);
    }
  };
  walk(document.documentElement, false);
  return out;
})()`;

const check = (name: any, run: any) => test(name, { skip: S.skip, timeout: 300000 }, run);

// every block is inside its card; a block in a Conversation comment keeps 8px from the card's border
async function inCards(page: import('playwright').Page, spec: any, when: string) {
  const wrong = await page.evaluate((selector) => Array.from(document.querySelectorAll('[data-prr-block]')).flatMap((node) => {
    const card = node.closest(selector);
    if (!card) return ['the block of ' + (node as HTMLElement).dataset.prrBlock + ' is outside every card'];
    const c = card.getBoundingClientRect();
    const min = node.classList.contains('prr-in-comment') ? 8 : 0;
    const shown = Array.from(node.shadowRoot!.querySelectorAll('button, textarea, .prr-convention, .prr-note'))
      .filter((n) => !n.closest('[popover]'))
      .filter((n) => n.getBoundingClientRect().width > 0);
    return shown.filter((n) => {
      const b = n.getBoundingClientRect();
      return [b.left < c.left + min - 0.5, b.right > c.right - min + 0.5, b.top < c.top, b.bottom > c.bottom + 0.5].includes(true);
    }).map((n) => (n.className || n.localName) + ' is outside its card');
  }), spec.card);
  assert.deepEqual(wrong, [], when);
}

check('editing the only pending comment never says that GitHub changed its layout', async () => {
  const spec = PAGES['new Files changed'];
  const page = await load(pageFor(spec), spec.suffix, 'dark');
  await fill(page);
  await page.waitForTimeout(900);
  // GitHub takes the drawn text away and puts a text box in its place
  const edited = await page.evaluate(() => {
    const C = self.PRR.anchors.comments;
    const pending = C.all().filter((c) => C.isPending(c));
    pending.forEach((c) => { const box = document.createElement('textarea'); box.value = 'being edited'; c.bodyEl!.replaceWith(box); });
    return pending.length;
  });
  assert.ok(edited > 0, 'the page has a pending comment');
  await page.waitForTimeout(1500);
  assert.equal(await page.locator('.prr-notice').count(), 0);
  assert.notEqual(await page.evaluate(() => document.documentElement.dataset.prrState), 'off');
});

check('each block is inside its comment from the first paint, staying put through an AI action', async () => {
  const wrong = [];
  for (const [name, spec] of Object.entries(PAGES)) {
    for (const scheme of SCHEMES) {
      const page = await load(pageFor(spec), spec.suffix, scheme);
      try {
        const rows = await fill(page);
        await inCards(page, spec, 'first paint');
        await page.waitForTimeout(900);
        // where each block starts, measured from the card it is in
        const places = () => page.evaluate((selector) => Array.from(document.querySelectorAll('[data-prr-block]'), (n) => {
          const card = n.closest(selector);
          return (n as HTMLElement).dataset.prrBlock + ' ' + (card ? Math.round(n.getBoundingClientRect().left - card.getBoundingClientRect().left) : 'has no card');
        }), spec.card);
        const before = await places();
        assert.ok(before.length, 'blocks are drawn');
        await openBoxes(page, rows);
        for (const hidden of ['true', 'false']) {
          await page.evaluate((h: string) => document.querySelectorAll('[data-inline-markers][aria-hidden], [data-inline-markers] [aria-hidden]:not(svg):not([data-component="Tooltip"]):not([data-prr-block])').forEach((n) => n.setAttribute('aria-hidden', h)), hidden);
          await page.waitForTimeout(300);
        }
        await inCards(page, spec, 'after an AI action');
        await page.setViewportSize({ width: 1920, height: 900 });
        await page.waitForTimeout(300);
        await inCards(page, spec, 'on a wide screen');
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.waitForTimeout(300);
        assert.deepEqual(await places(), before);
      } catch (e) { wrong.push(name + ', ' + scheme + ': ' + (e as any).message); }
    }
  }
  assert.deepEqual(wrong, []);
});

check('AI review, Pending, then the three dots stand in that order, with the dots last', async () => {
  await everywhere(async (page: import('playwright').Page) => {
    const header = page.locator('[data-testid="comment-header"], .timeline-comment-header, .timeline-comment-group > div:has(> h3)').filter({ has: page.locator('.prr-label-ai') }).first();
    const ai = header.locator('.prr-label-ai');
    const pending = header.locator('[data-testid="pending-badge"], .Label:text-is("Pending")').first();
    const dots = header.locator('[data-testid="comment-header-hamburger"], .timeline-comment-actions summary').filter({ visible: true }).last();
    // on a narrow screen GitHub's badges wrap under the name, so Pending may stand below the label instead of right of it
    const [a, p] = [await ai.boundingBox(), await pending.boundingBox()];
    assert.ok(a!.x + a!.width <= p!.x || a!.y + a!.height <= p!.y, 'the AI review label comes before Pending');
    await L.inOrder({ Pending: pending, dots });
    assert.equal(Math.round((await ai.boundingBox())!.height), 20, 'the AI review pill is 20px high');
    const [all, last] = [await header.boundingBox(), await dots.boundingBox()];
    assert.ok(all!.x + all!.width - (last!.x + last!.width) < 24, 'the dots end the header');
  }, ['new Files changed', 'classic Files changed']);
});

check('the progress strip stands 16px above the first file, and 16px under a block drawn over it', async () => {
  await everywhere(async (page: import('playwright').Page) => {
    const below = () => page.evaluate(() => {
      const strip = document.querySelector('.prr-strip-host');
      return strip ? self.PRR.anchors.header.firstFile()!.getBoundingClientRect().top - strip.getBoundingClientRect().bottom : 'no strip';
    });
    const gap = await below();
    assert.ok((gap as number) >= 15.5 && (gap as number) <= 16.5, 'the gap under the strip is ' + gap);
    for (const margin of [8, 24]) {
      const over = await page.evaluate((px: any) => {
        const strip = document.querySelector('.prr-strip-host');
        const block = document.getElementById('over') || document.createElement('div');
        block.id = 'over';
        block.style.cssText = 'height:20px;margin:0 0 ' + px + 'px';
        strip!.before(block);
        strip!.remove();
        self.PRR.block.redrawBar();
        const drawn = document.querySelector('.prr-strip-host');
        return drawn!.getBoundingClientRect().top + parseFloat(getComputedStyle(drawn!).paddingTop) - block.getBoundingClientRect().bottom;
      }, margin);
      assert.ok(Math.abs(over - 16) <= 0.5, 'under a block with ' + margin + 'px the gap over the strip is ' + over);
    }
  }, ['new Files changed', 'classic Files changed']);
});

check('the buttons of one block are one height, 8px apart', async () => {
  await everywhere(async (page: import('playwright').Page) => {
    const wrong = await page.evaluate(() => Array.from(document.querySelectorAll('[data-prr-block]')).flatMap((node) => {
      const buttons = Array.from(node.shadowRoot!.querySelectorAll('button.prr-button')).filter((n) => !n.closest('[popover]')).filter((n) => n.getBoundingClientRect().width);
      const heights = Array.from(new Set(buttons.map((b) => Math.round(b.getBoundingClientRect().height))));
      const named = buttons.map((b) => b.textContent.trim()).join(', ');
      const uneven = heights.slice(1).map((h) => 'heights ' + heights[0] + ', ' + h + ': ' + named);
      const close = buttons.flatMap((a, i) => buttons.slice(i + 1).map((b) => {
        const p = a.getBoundingClientRect(), q = b.getBoundingClientRect();
        const gap = Math.max(q.left - p.right, p.left - q.right, q.top - p.bottom, p.top - q.bottom);
        return { gap, text: a.textContent.trim() + ' / ' + b.textContent.trim() + ': ' + gap.toFixed(1) + 'px apart' };
      })).filter((pair) => pair.gap < 7.5).map((pair) => pair.text);
      return uneven.concat(close);
    }));
    assert.deepEqual(wrong, []);
  });
});

check('no button that wraps to a new line sits alone at the left', async () => {
  await everywhere(async (page: import('playwright').Page) => {
    const wrong = await page.evaluate((ours: string) => eval(ours).filter((n: any) => n.classList.contains('prr-actions')).flatMap((bar: any) => {
      const lines = new Map();
      Array.from(bar.querySelectorAll('button')).filter((b) => !(b as any).closest('[popover]')).filter((b) => (b as any).getBoundingClientRect().width).forEach((b) => {
        const top = Math.round((b as any).getBoundingClientRect().top);
        lines.set(top, (lines.get(top) || []).concat(b));
      });
      const box = bar.getBoundingClientRect();
      return Array.from(lines.entries()).sort((a, b) => a[0] - b[0]).slice(1).map((l) => l[1])
        .filter((l) => l.length === 1)
        .filter((l) => l[0].getBoundingClientRect().width < box.width - 8)
        .filter((l) => l[0].getBoundingClientRect().left - box.left < 4)
        .map((l) => l[0].textContent.trim());
    }), OURS);
    assert.deepEqual(wrong, []);
  });
});

check('the convention title is shown once, above real paragraphs with a list', async () => {
  await everywhere(async (page: import('playwright').Page) => {
    const found = await page.evaluate((ours: string) => {
      const box = eval(ours).find((n: any) => n.classList.contains('prr-convention'));
      if (!box) return null;
      const body = box.querySelector('.prr-convention-body');
      return {
        titles: box.textContent.split('result is checked').length - 1,
        paragraphs: body ? body.querySelectorAll('p').length : 0, items: body ? body.querySelectorAll('li').length : 0
      };
    }, OURS);
    assert.ok(found, 'the convention box is drawn');
    assert.equal(found!.titles, 1, 'times the title is shown');
    assert.ok(found!.paragraphs >= 3, 'paragraphs: ' + found!.paragraphs);
    assert.equal(found!.items, 2, 'list items');
  });
});

check('no more than two borders are nested inside one another', async () => {
  await everywhere(async (page: import('playwright').Page) => {
    const wrong = await page.evaluate((ours: string) => {
      const all = new Set(eval(ours));
      const boxed = (n: any) => {
        if (n.matches('button, textarea, input, select, code, kbd, svg')) return false;
        if (n.getBoundingClientRect().height <= 24) return false;
        const s = getComputedStyle(n);
        return ['Top', 'Right', 'Bottom', 'Left']
          .filter((e) => parseFloat((s as any)['border' + e + 'Width']) > 0)
          .filter((e) => !/rgba\(.*, 0\)|transparent/.test((s as any)['border' + e + 'Color'])).length === 4;
      };
      return Array.from(all).filter(boxed).filter((n) => {
        let count = 0;
        for (let at = n; at; at = (at as any).parentElement || (at as any).getRootNode().host) {
          if (!all.has(at)) continue;
          if (boxed(at)) count += 1;
        }
        return count > 2;
      }).map((n) => (n as any).className);
    }, OURS);
    assert.deepEqual(wrong, []);
  });
});

check('no backticks are shown as text', async () => {
  await everywhere(async (page: import('playwright').Page) => {
    const wrong = await page.evaluate((ours: string) => eval(ours).filter((n: any) => !n.matches('textarea, style'))
      .filter((n: any) => Array.from(n.childNodes).filter((c) => (c as any).nodeType === 3).some((c) => (c as any).textContent.includes('`')))
      .map((n: any) => n.textContent.slice(0, 80)), OURS);
    assert.deepEqual(wrong, []);
  });
});

check('"only you see" is said nowhere', async () => {
  await everywhere(async (page: import('playwright').Page) => {
    const wrong = await page.evaluate((ours: string) => eval(ours).filter((n: any) => Array.from(n.childNodes).filter((c) => (c as any).nodeType === 3).some((c) => /only you (can )?see/i.test((c as any).textContent)))
      .map((n: any) => n.textContent.trim()), OURS);
    assert.deepEqual(Array.from(new Set(wrong)), []);
  });
});

check('the rows of an open menu do not touch', async () => {
  for (const name of Object.keys(PAGES)) {
    for (const scheme of SCHEMES) {
      const page = await open(name, scheme);
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 900 });
        const where = name + ', ' + scheme + ', ' + width;
        let seen = 0;
        for (const button of await page.locator('[data-prr-block] .prr-actions > .prr-anchor:last-child > button, .prr-page-actions .prr-anchor > button').all()) {
          if (!await button.isVisible()) continue;
          if (!await button.isEnabled()) continue;
          await button.click();
          const rows = page.locator('.prr-menu:popover-open [role^="menuitem"]');
          if (await rows.count() > 1) {
            await L.apart(Object.fromEntries((await rows.all()).map((r: number, at: number) => [where + ' row ' + (at + 1), r])), 2);
            seen += 1;
          }
          await page.keyboard.press('Escape');
          if (seen > 1) break;
        }
        assert.ok(seen, 'a menu was opened: ' + where);
      }
      await page.setViewportSize({ width: 1280, height: 900 });
    }
  }
});

check('nothing of ours floats over the page; the walkthrough starts from the Actions menu', async () => {
  await everywhere(async (page: import('playwright').Page) => {
    const floating = await page.evaluate((ours: string) => eval(ours).filter((n: any) => !n.matches('[popover], dialog, .prr-sr-only'))
      .filter((n: any) => ['fixed', 'sticky'].includes(getComputedStyle(n).position))
      .filter((n: any) => n.getBoundingClientRect().width > 1).filter((n: any) => n.getBoundingClientRect().height > 1).map((n: any) => n.className), OURS);
    assert.deepEqual(floating, []);
    const box = await page.evaluate(() => { const n = document.querySelector('.prr-wt-host'); return n ? n.getBoundingClientRect().height : 0; });
    assert.equal(box, 0, 'no walkthrough box before one is asked for');
    assert.ok(await page.locator('.prr-page-actions [role^="menuitem"]', { hasText: 'walkthrough' }).count(), 'Actions offers the walkthrough');
  }, ['Conversation']);
});

const WALKTHROUGH = {
  head: 'b'.repeat(40), files: [{ path: 'src/cart/total.ts', status: 'changed', lines: [['@', 1, '@@ -1,3 +1,3 @@'], ['+', 2, 'return find(i)?.price ?? 0;']] }], commits: [{ sha: 'a'.repeat(40), title: 'Guard the lookup' }],
  ticket: { state: 'none', title: '', url: '', answer: '', points: [] }, not_read: [],
  answers: [JSON.stringify({ summary: 'The cart total no longer fails when an item has left the shop.', changes: [{ title: 'A missing item no longer breaks the total', files: [{ path: 'src/cart/total.ts' }], commits: ['aaaaaaa'] }], points: [], out_of_scope: [] })]
};

check('no line of GitHub\u2019s crosses the walkthrough box', async () => {
  for (const scheme of SCHEMES) {
    const page = await load(S.fixture('walkthrough-conversation.html'), '', scheme, { walkthrough: WALKTHROUGH });
    await page.evaluate(() => self.PRR.loop.schedule());
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(200);
      await L.notCrossed(page.locator('.prr-wt-host'), 'the walkthrough (' + scheme + ', ' + width + ')');
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'walkthrough-' + scheme + '-' + width + '.png') });
    }
  }
});

check('the AI review row has its actions in one dropdown, nothing called Read findings', async () => {
  for (const scheme of SCHEMES) {
    const s = await V.session(scheme, (fx: any) => { fx.status.review.matches_head = true; fx.status.review.head_sha = fx.head; });
    try {
      const line = s.github.locator('[data-prr-row="claude"]');
      await s.github.waitForFunction(() => (document.querySelector('[data-prr-row="claude"]') as HTMLElement)?.dataset.prrState === 'reviewed');
      assert.equal(await line.locator('.prr-rr-btn').count(), 0, 'no button beside the dropdown');
      assert.equal(await line.locator('.prr-rr-menu button.prr-button').count(), 1);
      assert.equal(await s.github.getByText('Read findings').count(), 0);
    } finally { await s.ctx.close(); }
  }
});

check('no two neighbouring controls of the AI review row are closer than 8px', async () => {
  const widths = [545, 767, 768, 1012, 1469];
  for (let w = 400; w <= 1469; w += 37) widths.push(w);
  for (const scheme of SCHEMES) {
    for (const decision of ['Request changes', 'Approve', 'Comment']) {
      const s = await V.session(scheme, (fx: any) => Object.assign(fx.status.review, { matches_head: true, head_sha: fx.head, decision }));
      try {
        await s.github.waitForFunction(() => document.querySelector('[data-prr-row="claude"] .prr-rr-pill'));
        const row = s.github.locator('[data-prr-row="claude"]');
        const controls = row.locator('.prr-rr-pill, a:visible, button:visible');
        const sizes = widths.map((w) => [w, null]).concat([220, 256, 272, 296, 320, 344, 384].map((w) => [1280, w]));
        for (const [width, side] of sizes) {
          await s.github.setViewportSize({ width, height: 900 });
          await row.evaluate((n: string, px: string) => { (n as any).style.width = px ? px + 'px' : ''; }, side);
          const parts = {};
          const n = await controls.count();
          assert.ok(n >= 2, 'the pill and Actions are drawn at ' + width);
          for (let i = 0; i < n; i++) (parts as any)[decision + ' ' + scheme + ' ' + width + '/' + side + ', control ' + i] = controls.nth(i);
          await L.apart(parts, 8);
        }
      } finally { await s.ctx.close(); }
    }
  }
});

// the Checks page, with the real helper reading a made-up saved review
const CHECKS_URL = 'https://github.com/acme/widgets/pull/12/checks';
const REVIEWED = '1234567890abcdef1234567890abcdef12345678';
async function checksPage(scheme: string) {
  const profile = tmp.mk('prr-profile-');
  const home = fs.realpathSync(tmp.mk('prr-runs-'));
  const runs = path.join(home, '.local', 'share', 'ai-pr-review', 'reviews');
  fs.mkdirSync(runs, { recursive: true });
  const report = JSON.parse(fs.readFileSync(path.join(S.EXT, '..', 'tests', 'fixtures', 'extension', 'review-parts.json'), 'utf8'));
  report.pr = 'https://github.com/acme/widgets/pull/12';
  report.head_sha = REVIEWED;
  fs.writeFileSync(path.join(runs, 'fixture-parts.json'), JSON.stringify(report));
  const launcher = path.join(profile, 'host.sh');
  const python = execSync('command -v python3').toString().trim();
  fs.writeFileSync(launcher, '#!/bin/sh\nexec /usr/bin/env -i PATH=/var/empty HOME=' + JSON.stringify(home) + ' ' + JSON.stringify(python) + ' ' + JSON.stringify(path.join(S.EXT, '..', 'helper', 'host.py')) + '\n', { mode: 0o755 });
  fs.mkdirSync(path.join(profile, 'NativeMessagingHosts'));
  fs.writeFileSync(path.join(profile, 'NativeMessagingHosts', 'com.ai_pr_review.helper.json'), JSON.stringify({
    name: 'com.ai_pr_review.helper', description: 'test', path: launcher, type: 'stdio', allowed_origins: ['chrome-extension://' + S.extensionId() + '/'] }));
  const ctx = await S.playwright.chromium.launchPersistentContext(profile, { executablePath: S.chromePath, headless: false, colorScheme: scheme,
    viewport: { width: 1280, height: 900 }, args: ['--headless=new', '--disable-extensions-except=' + FROM, '--load-extension=' + FROM] });
  held.push(ctx);
  if (!ctx.serviceWorkers().length) await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  await S.agree(ctx);
  const html = S.fixture('checks-page.html').replace('__MODE__', scheme).replace('__COMMIT__', '<a href="/acme/widgets/pull/12/commits/' + REVIEWED + '">1234567</a>');
  const page = await ctx.newPage();
  page.setDefaultTimeout(10000);
  await page.route('https://github.com/**', (route: import('playwright').Route) => (route.request().url().split('?')[0].split('#')[0] === CHECKS_URL ? route.fulfill({ contentType: 'text/html', body: html }) : route.abort()));
  await page.goto(CHECKS_URL + '#ai-review', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !['', 'loading', 'idle'].includes(document.documentElement.dataset.prrChecksState || ''));
  return page;
}

check('Conventions on the Checks page opens to one convention per row, the one not followed first, formatted', async () => {
  for (const scheme of SCHEMES) {
    const page = await checksPage(scheme);
    const pane = page.locator('#prr-checks-pane');
    await pane.locator('.prr-toggle', { hasText: 'Conventions' }).click();
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      if (width === 400) await page.addStyleTag({ content: 'aside[aria-label="Check suites"] { display: none !important; }' });
      const folded = pane.locator('h2 > button[aria-expanded="false"]');
      while (await folded.count()) await folded.first().click();
      const heads = pane.locator('.prr-item-head').filter({ visible: true });
      await heads.first().waitFor();
      assert.ok(await heads.count() >= 2, 'the list is open');
      const boxes: any = [];
      for (const head of await heads.all()) boxes.push(await head.boundingBox());
      boxes.slice(1).forEach((b: any, i: any) => assert.ok(b.y >= boxes[i].y + boxes[i].height - 0.5, 'row ' + (i + 2) + ' is on a line of its own'));
      assert.match(await pane.locator('.prr-group').filter({ visible: true }).first().textContent(), /^Not followed/);
      const first = heads.first();
      if (await first.getAttribute('aria-expanded') !== 'true') await first.click();
      assert.equal(await first.getAttribute('aria-expanded'), 'true');
      assert.ok(await pane.locator('.prr-item-text p, .prr-item-text li').filter({ visible: true }).count(), 'the explanation is formatted');
      assert.doesNotMatch(await pane.innerText(), /`|only you see/i);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'checks-' + scheme + '-' + width + '.png') });
    }
  }
});

// a made-up Files changed page with the bar GitHub keeps at the top
const FILE = 'src/cart/total.ts';
const DIFF = 'diff-' + crypto.createHash('sha256').update(FILE).digest('hex');
const LOOK = fs.readFileSync(path.join(__dirname, 'fixtures', 'real-page.css'), 'utf8');
const BAR_PAGE = `<!doctype html><html data-color-mode="light"><head><meta charset="utf-8"><meta name="user-login" content="me"><style>${LOOK}
  section[class*="stickyHeader__"] { box-sizing: border-box; position: sticky; top: 0; z-index: 10; height: 60px; display: flex; align-items: center; gap: 8px; padding: 0 16px; white-space: nowrap; }
  section .title { flex: 1; min-width: 0; overflow: hidden; } section > button { flex: none; height: 32px; }
</style></head><body><header style="height:140px">A made-up pull request</header>
<section class="stickyHeader__a"><span class="title">Add a basket total #42</span><button type="button" class="ReviewMenuButton__a">Submit review</button></section>
<div data-testid="progressive-diffs-list"><div id="${DIFF}" class="diffTargetable__a" role="region"><div class="diffHeaderWrapper__a"><h3><a href="#${DIFF}">${FILE}</a></h3></div>
<table><tbody>${[10, 19, 28].map((line, i) => `<tr><td style="height:500px" class="diffTextCell__a" data-diff-side="right" data-diff-line-key="b:${line}-l:null-r:${line}" data-line-anchor="${DIFF}R${line}" data-line-number="${line}">
<div class="markersWrapper__a"><div class="border"><div data-testid="review-thread"><div id="r${i + 1}" data-marker-navigation-comment-id="PRRC_${i + 1}" class="ReviewThreadContainer__a">
<div data-testid="comment-header"><a data-testid="avatar-link">me</a> <span data-testid="pending-badge" class="prc-Label-Label">Pending</span></div>
<div class="BodyHTMLContainer__a"><div class="markdown-body"><p>Comment ${i + 1}</p></div></div></div></div></div></div></td></tr>`).join('')}</tbody></table></div></div>
<div style="height:900px"></div></body></html>`;

check('scrolled down, the strip stays under the bar with its count, Previous and Next', async () => {
  for (const scheme of SCHEMES) {
    const page = await load(BAR_PAGE, '/changes', scheme);
    await fill(page);
    await page.locator('.prr-strip').first().waitFor();
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await page.evaluate(() => window.scrollTo(0, 900));
      await page.locator('.prr-strip-host[data-prr-stuck]').waitFor({ state: 'attached' });
      const parts = { Previous: page.locator('.prr-strip-previous'), Next: page.locator('.prr-strip-next'), strip: page.locator('.prr-strip') };
      for (const [name, part] of Object.entries(parts)) await L.staysInView(page, part, name + ' (' + scheme + ', ' + width + ')', 1100);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'bar-' + scheme + '-' + width + '.png') });
      await page.evaluate(() => window.scrollTo(0, 0));
    }
  }
});

// classic GitHub loads files in batches, each file in a box of its own
check('on classic Files changed, the strip stays under the toolbar past the first file and the first batch', async () => {
  const bar = '<div class="pr-toolbar"><div class="diffbar"><div class="pr-review-tools"><button type="button" class="js-reviews-toggle">Submit review</button></div></div></div>';
  const page = await load(S.fixture('classic-files-pending.html').replace('<div id="files"', () => bar + '<div id="files"'), '/files', 'light');
  await page.addStyleTag({ content: '.pr-toolbar { position: sticky; top: 0; z-index: 10; box-sizing: border-box; min-height: 60px; padding: 8px; display: flex; } .diffbar { flex: 1; } .pr-review-tools { display: flex; } .js-reviews-toggle { height: 28px; }' });
  await page.evaluate(() => {
    const next = document.createElement('div');
    next.style.height = '4000px';
    document.querySelector('.js-diff-container')!.append(next);
  });
  await fill(page);
  await page.locator('.prr-strip').first().waitFor();
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight - window.innerHeight - 200));
  await page.locator('.prr-strip-host[data-prr-stuck]').waitFor({ state: 'attached' });
  await L.staysInView(page, page.locator('.prr-strip'), 'strip', 1100);
  const under = (await page.locator('.pr-toolbar').boundingBox())!;
  const strip = (await page.locator('.prr-strip').boundingBox())!;
  // the last row of the toolbar, over its line
  assert.ok(Math.abs(strip.y + strip.height + 1 - under.y - under.height) <= 0.5, 'the strip is the foot of the toolbar: ' + JSON.stringify([under, strip]));
  const toggle = (await page.locator('.js-reviews-toggle').boundingBox())!;
  const first = (await page.locator('.prr-strip button').last().boundingBox())!;
  assert.ok(first.y - toggle.y - toggle.height <= 9, 'the two rows are as close as the buttons in them: ' + JSON.stringify([toggle, first]));
});

// a general comment on classic Files changed has its text in a table cell
const SUMMARY = '<div class="timeline-comment" id="issuecomment-99"><a class="author">coderabbitai</a><table><tbody><tr><td class="d-block comment-body markdown-body js-comment-body">' +
  '<p>Summary.</p><details><summary>Nitpick comments (1)</summary><details><summary>src/a.ts (1)</summary><p><code>12</code> <strong>Name the unit</strong></p></details></details></td></tr></tbody></table></div>';

check('the points list above a general comment is never put inside a table row', async () => {
  const page = await load(S.fixture('classic-files-pending.html').replace('</body>', () => SUMMARY + '</body>'), '/files', 'light');
  await fill(page);
  await page.locator('[data-prr-points]').waitFor({ state: 'attached' });
  assert.equal(await page.evaluate(() => document.querySelector('[data-prr-points]')!.parentElement!.localName), 'div');
});

test('the modal dialog sits in the middle of the window, clear of every edge', { skip: S.skip, timeout: 60000 }, async () => {
  if (!browser) browser = await S.playwright.chromium.launch({ executablePath: S.chromePath, headless: true });
  const ctx = await browser.newContext();
  held.push(ctx);
  const page = await ctx.newPage();
  await page.setContent('<!doctype html><body>');
  // the dialog's shadow root is closed: opened here so that it can be measured
  await page.evaluate(() => { const attach = Element.prototype.attachShadow; Element.prototype.attachShadow = function () { return attach.call(this, { mode: 'open' }); }; });
  await page.addScriptTag({ path: path.join(FROM, 'ui', 'confirm.js') });
  for (const [width, height, lines] of [[360, 700, 2], [360, 400, 30], [767, 700, 2], [1280, 900, 2]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate((n) => { (window as any).PRRUI.confirm.ask({ lines: Array(n).fill('It costs one run of your AI.') }); }, lines);
    const box = await page.locator('dialog').evaluate((d) => {
      const r = d.getBoundingClientRect(), body = d.querySelector('.body')!, foot = d.querySelector('.foot')!.getBoundingClientRect();
      return { left: r.left, right: innerWidth - r.right, top: r.top, bottom: innerHeight - r.bottom, scrolls: body.scrollHeight > body.clientHeight, footBelow: foot.bottom - r.bottom };
    });
    const at = width + 'x' + height + ' ' + JSON.stringify(box);
    for (const gap of [box.left, box.right, box.top, box.bottom]) assert.ok(gap >= 16, 'clear of the edges at ' + at);
    assert.ok(Math.abs(box.left - box.right) <= 1 && Math.abs(box.top - box.bottom) <= 1, 'centred at ' + at);
    assert.equal(box.scrolls, lines > 2, 'a tall one scrolls inside at ' + at);
    assert.ok(box.footBelow <= 0, 'the buttons stay inside at ' + at);
    await page.keyboard.press('Escape');
    await page.locator('dialog').waitFor({ state: 'detached' });
  }
});

test('pictures of the three pages', { skip: S.skip || (SHOTS ? false : 'set PRR_SHOTS to take screenshots'), timeout: 300000 }, async () => {
  fs.mkdirSync(SHOTS, { recursive: true });
  await everywhere(async (page: import('playwright').Page, at: any) => {
    await page.screenshot({ path: path.join(SHOTS, at.name.replace(/ /g, '-') + '-' + at.scheme + '-' + at.width + '.png'), fullPage: true });
  });
});

// GitHub's signed-in classic thread, with invented words: the text and the reactions are indented under the author's name, and the
// thread ends in a reply box. No saved page has this shape.
const INDENTED = '<!doctype html><html data-color-mode="light"><head><meta charset="utf-8"><style>' +
  '.thread { border: 1px solid #d1d9e0; margin: 16px; } .comment { padding: 8px 16px; } .ml { margin-left: 32px; }</style></head><body>' +
  '<div class="js-line-comments"><div class="thread"><div class="comment review-comment js-comment" id="discussion_r7000000101">' +
  '<div class="timeline-comment-header"><strong class="author">me</strong> <span class="Label">Pending</span></div>' +
  '<div class="ml"><div class="edit-comment-hide"><div class="comment-body js-comment-body"><p>' + BODY + '</p></div></div></div>' +
  '<form class="js-comment-update"></form><div class="ml edit-comment-hide"><div class="comment-reactions">+1</div></div>' +
  '</div></div><div class="inline-comment-form-container"><button>Reply</button></div></div></body></html>';

check('the convention box keeps to the left and right edge of the comment text', async () => {
  const shapes = Object.entries(PAGES).map(([name, spec]) => [name, pageFor(spec), spec.suffix]);
  shapes.push(['saved classic Files changed', S.pluginFixture('files-changed-classic.html').replace(/<\/tr>/,
    () => '</tr><tr class="inline-comments"><td colspan="4"><div class="review-comment js-comment" id="r7000000102"><div class="comment-body js-comment-body"><p>' + BODY + '</p></div></div></td></tr>'), '/files']);
  shapes.push(['indented thread with a reply box', INDENTED, '']);
  const wrong = [];
  for (const [name, html, suffix] of shapes) {
    const page = await load(html, suffix, 'light');
    await fill(page).catch((e) => { throw new Error(name + ': ' + e.message); });
    await page.waitForTimeout(600);
    for (const width of [1440, 400]) {
      await page.setViewportSize({ width, height: 900 });
      await page.waitForTimeout(150);
      const gaps = await page.evaluate(() => self.PRR.block.onPage().flatMap((p) => {
        const node = p.container.querySelector('[data-prr-block]');
        const box = node && node.shadowRoot!.querySelector('.prr-convention');
        const text = p.bodyEl!.getBoundingClientRect(), style = getComputedStyle(p.bodyEl!);
        const left = text.left + parseFloat(style.paddingLeft), right = text.right - parseFloat(style.paddingRight);
        const out = [];
        if (box) { const b = box.getBoundingClientRect(); out.push({ what: 'convention', left: b.left - left, right: right - b.right }); }
        return out;
      }));
      if (!gaps.length) wrong.push(name + ', ' + width + ': no convention measured');
      for (const g of gaps) if (Math.abs(g.left) > 0.5 || Math.abs(g.right) > 0.5) wrong.push(name + ', ' + width + ': ' + g.what + ' is off the text by ' + g.left.toFixed(1) + ' left and ' + g.right.toFixed(1) + ' right');
    }
  }
  assert.deepEqual([...new Set(wrong)], []);
});
