'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..', 'extension');
const read = (file: any) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const sandbox = { self: {} };
vm.runInNewContext(read('lib/protocol.js'), sandbox);
const CONTRACT = (sandbox.self as any).PRR_CONTRACT;
(sandbox.self as any).PRR = { contract: CONTRACT };
vm.runInNewContext(read('ui/errors.js'), sandbox);
const E = (sandbox.self as any).PRRUI.errors;
const UNKNOWN = 'Could not do that. Reload the page and try again.';

test('every state the helper can answer with has words that end in a full stop and never the old "That did not work"', () => {
  for (const state of CONTRACT.state) {
    const words = E.words({ ok: false, state, detail: '' });
    assert.match(words, /\.$/, state);
    assert.ok(words.split('. ').length >= 2, state + ' says what to do next: ' + words);
    assert.doesNotMatch(words, /That did not work|undefined/, state);
  }
});

test('the words for the failures a reviewer meets', () => {
  const words = (state: any, detail?: any) => E.words({ ok: false, state, detail });
  assert.equal(words('host-missing'), 'The helper is not installed. The setup guide says how to set it up.');
  assert.equal(words('not-allowed', 'Better Code Review is switched off.'), 'Better Code Review is switched off. Switch it on from the toolbar icon.');
  assert.equal(words('not-allowed', 'note is not open to this caller.'), UNKNOWN);
  assert.equal(words('protocol', 'The helper speaks contract 1, this extension speaks 2.'), 'The extension and its helper are different versions. To update, run git pull and ./install in the Better Code Review folder, then reload the GitHub page.');
  assert.equal(words('host-error', 'The extension was reloaded. Reload this page.'), 'Reload this page to finish the update.');
  assert.equal(words('host-error', 'Traceback (most recent call last)'), 'The helper did not answer. Reload the page and try again.');
  assert.equal(words('review-missing'), 'That review is no longer saved. Reload the page to load the newest one.');
});

test('a state nobody knows, and no reply at all, get the general words', () => {
  for (const reply of [{ state: 'something-new', detail: 'secret detail' }, { state: 'constructor' }, {}, null, undefined]) assert.equal(E.words(reply), UNKNOWN);
});

// menus, the confirm dialog and notices, drawn by the real modules on a blank page
const H = require('./harness.ts');
const L = require('./layout.ts');

async function drawn(width: any, run: any) {
  const browser = await H.playwright.chromium.launch({ executablePath: H.chromePath });
  try {
    const page = await browser.newPage({ viewport: { width, height: 700 } });
    await page.setContent('<!doctype html><html><head></head><body style="margin:16px"></body></html>');
    await page.evaluate(() => { self.PRR = (({ config: (({ shadowMode: 'open' }) as any) }) as any); });
    for (const name of ['kit', 'markdown', 'styles', 'menu', 'notice', 'confirm', 'textbox', 'private-note', 'set-status']) await page.addScriptTag({ path: path.join(ROOT, 'ui', name + '.js') });
    await page.evaluate(() => {
      const UI = self.PRRUI;
      const menu = UI.menu.build({ label: 'Set status', menuName: 'Set status', groups: [{ items: [{ label: 'Improve', hint: 'You want better wording' }, { label: 'Ready', hint: 'You are happy to post it' }] }] });
      const long = 'Could not save the status. The extension and its helper are different versions. Update the helper.';
      const boxes = [['error', 'It failed.', 'Try again'], ['warning', 'It is gone.'], ['error', long, 'Try again']]
        .map(([tone, text, label]) => UI.notice.build({ tone, text, action: ((label && { label, onSelect: () => {} }) as any) }).root);
      const made = UI.shadow('div', 'prr-block', menu.root, ...boxes);
      made.host.id = 'made';
      document.body.append(made.host);
    });
    await run(page);
  } finally { await browser.close(); }
}

const active = (page: import('playwright').Page) => page.evaluate(() => { const n = document.getElementById('made')!.shadowRoot!.activeElement; return n ? n.getAttribute('role') + ' ' + n.textContent.slice(0, 7) : ''; });

test('a menu opened by pointer lights no row; opened by keyboard it starts on the first', { skip: H.skip }, () => drawn(700, async (page: import('playwright').Page) => {
  const button = page.locator('#made button[aria-haspopup]');
  await button.click();
  assert.match(await active(page), /^menu /);
  await page.keyboard.press('ArrowUp');
  assert.equal(await active(page), 'menuitem ReadyYo');
  await page.keyboard.press('Escape');
  await button.click();
  await page.keyboard.press('ArrowDown');
  assert.equal(await active(page), 'menuitem Improve');
  await page.keyboard.press('Escape');
  await page.keyboard.press('Enter');
  assert.equal(await active(page), 'menuitem Improve');
  const rows = page.locator('#made [role=menuitem]');
  await L.apart({ first: rows.nth(0), second: rows.nth(1) }, 4);
}));

test('a menu of choices says which is chosen, opens on it by keyboard, and takes a letter', { skip: H.skip }, () => drawn(700, async (page: import('playwright').Page) => {
  await page.evaluate(() => {
    const menu = self.PRRUI.menu.build({ label: 'Step through', menuName: 'Step through', groups: [{ items: [{ label: 'Pending comments', selected: false }, { label: 'Unresolved conversations', selected: true }] }] });
    document.getElementById('made')!.shadowRoot!.append(menu.root);
  });
  await page.locator('#made button[aria-haspopup]').nth(1).focus();
  await page.keyboard.press('Enter');
  assert.equal(await active(page), 'menuitemradio Unresol');
  await page.keyboard.press('p');
  assert.equal(await active(page), 'menuitemradio Pending');
  assert.equal(await page.locator('#made [role=menuitemradio][aria-checked=true]').count(), 1);
}));

test('dialog buttons are 12px apart and no focus ring reaches the other one', { skip: H.skip }, () => drawn(400, async (page: import('playwright').Page) => {
  await page.evaluate(() => {
    const attach = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function () { return ((self as any).__root = attach.call(this, { mode: 'open' })); };
    self.PRRUI.confirm.ask({ title: 'Delete 17 AI comments?', lines: ['You cannot undo this.'], confirmLabel: 'Delete 17 comments', danger: true });
  });
  const seen = () => page.evaluate(() => {
    const [cancel, go] = (self as any).__root.querySelectorAll('.foot button');
    const look = getComputedStyle((self as any).__root.activeElement);
    return { gap: go.getBoundingClientRect().left - cancel.getBoundingClientRect().right, ring: parseFloat(look.outlineWidth) + parseFloat(look.outlineOffset), height: cancel.offsetHeight };
  });
  for (const key of ['', 'Tab']) {
    if (key) await page.keyboard.press(key);
    const now = await seen();
    assert.equal(now.gap, 12);
    assert.equal(now.height, 32);
    assert.ok(now.ring < 12, 'the ring reaches ' + now.ring + 'px');
  }
}));

for (const width of [700, 400]) {
  test('a notice keeps its button on the right and its icon on the first line, ' + width, { skip: H.skip }, () => drawn(width, async (page: import('playwright').Page) => {
    const boxes = page.locator('#made .prr-notice-box');
    for (let at = 0; at < 3; at++) {
      const seen = await boxes.nth(at).evaluate((n: any) => {
        const b = n.getBoundingClientRect();
        const icon = n.querySelector(':scope > .prr-icon').getBoundingClientRect();
        const text = n.querySelector('p');
        const line = parseFloat(getComputedStyle(text).lineHeight);
        const press = n.querySelector('button');
        return {
          height: b.height, lines: Math.round(text.clientHeight / line),
          off: Math.abs((icon.top + icon.bottom) / 2 - (text.getBoundingClientRect().top + parseFloat(getComputedStyle(text).paddingTop) + line / 2)),
          right: press ? b.right - press.getBoundingClientRect().right : null
        };
      });
      assert.ok(seen.off <= 1.5, 'the icon is ' + seen.off + 'px off the first line');
      if (seen.right !== null) assert.equal(Math.round(seen.right), 13);
      if (seen.lines === 1) assert.equal(seen.height, 46, 'one line notices are one height');
    }
    await L.fits(page, width);
  }));
}

test('a private note and the status menu say where they are kept', { skip: H.skip }, () => drawn(700, async (page: import('playwright').Page) => {
  const said = await page.evaluate(() => {
    const note = (copy: any) => self.PRRUI.privateNote.build({ text: '', copy }, (({}) as any)).root.querySelector('.prr-help')!.textContent;
    return [note(true), note(false), self.PRRUI.setStatus.build({ status: null }, (({}) as any)).root.querySelector('.prr-menu-header')!.textContent];
  });
  assert.deepEqual(said, ['Saved in this browser, never posted to GitHub. To show an AI agent, use Copy prompt on this comment and paste it in.',
    'Saved in this browser, never posted to GitHub.', 'Not shown on GitHub.']);
}));
