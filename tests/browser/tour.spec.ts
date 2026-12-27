// The side panel tour in a real panel page. It has to draw with the real components, so each builder it names is watched.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness.ts');

const skip = H.skip;
const PANEL = 'chrome-extension://' + H.extensionId() + '/panel/panel.html';
const SHOTS = process.env.PRR_SHOTS || '';

async function open(t: any, { scheme = 'light', width = 360, broken = '' } = {}) {
  const ctx = await H.launch(scheme);
  t.after(() => ctx.close());
  const panel = await ctx.newPage();
  const errors: string[] = [];
  panel.on('pageerror', (e: any) => errors.push(String(e)));
  panel.on('console', (m: any) => { if (m.type() === 'error') errors.push(m.text()); });
  await panel.emulateMedia({ reducedMotion: 'reduce', colorScheme: scheme });
  await panel.setViewportSize({ width, height: 900 });
  await panel.goto(PANEL);
  await panel.evaluate((name: string) => {
    const w = window as any;
    w.__seen = new Set<string>();
    const UI = w.PRRUI;
    for (const id of new Set<string>(UI.tour.STEPS.flatMap((s: any) => s.uses))) {
      const [part, fn] = id.split('.');
      const real = UI[part][fn];
      UI[part] = { ...UI[part], [fn]: (...args: any[]) => {
        if (id === name) throw new Error('broken on purpose');
        const made = real(...args);
        // walkthrough draws into its argument, reviews and inbox into their first argument
        const node = part === 'walkthrough' || part === 'reviews' || part === 'inbox' ? args[0] : made instanceof Node ? made : made.root || made.element;
        const step = Number(/\d+/.exec(document.querySelector('.tour h2')!.getAttribute('aria-label') || '')) - 1;
        setTimeout(() => { if (node.isConnected) w.__seen.add(step + ':' + id); }, 0);
        return made;
      } };
    }
  }, broken);
  await panel.evaluate(() => chrome.storage.local.set({ 'prr.tour': 'due' }));
  await panel.locator('.tour').waitFor();
  return { panel, errors };
}

// the builders a step names that have not put anything in the page during it
const undrawn = (panel: any, step: number) => panel.evaluate((i: number) => {
  const w = window as any;
  return w.PRRUI.tour.STEPS[i].uses.filter((id: string) => !w.__seen.has(i + ':' + id));
}, step);
const overflow = (panel: any) => panel.evaluate(() => {
  const wide: string[] = [];
  const look = (root: ParentNode) => root.querySelectorAll('*').forEach((node: any) => {
    const box = node.getBoundingClientRect();
    if (box.width > 1 && box.right > window.innerWidth + 0.5 && !node.closest('.prr-menu')) wide.push(node.tagName + '.' + node.getAttribute('class'));
    if (node.shadowRoot) look(node.shadowRoot);
  });
  look(document);
  return wide;
});

const button = (panel: any, name: string | RegExp) => panel.getByRole('button', { name, exact: typeof name === 'string' });
const next = (panel: any) => button(panel, 'Next').click();

async function walk(panel: any, shot = '') {
  const count = await panel.evaluate(() => (window as any).PRRUI.tour.STEPS.length);
  for (let i = 0; i < count; i++) {
    await panel.waitForTimeout(350);
    assert.equal(await panel.locator('[data-failed]').count(), 0, 'step ' + (i + 1) + ' could be drawn');
    assert.deepEqual(await undrawn(panel, i), [].concat(i === 3 ? ['privateNote.build', 'privateNote.line'] as never[] : []), 'step ' + (i + 1) + ' draws with the real components');
    assert.deepEqual(await overflow(panel), [], 'step ' + (i + 1) + ' fits');
    if (shot && SHOTS) await panel.screenshot({ path: path.join(SHOTS, shot + '-' + (i + 1) + '.png'), fullPage: true });
    if (i < count - 1) await next(panel);
  }
}

const to = async (panel: any, step: number) => { for (let i = 1; i < step; i++) await next(panel); };
const said = (panel: any) => panel.locator('.tour-said').innerText();
// what the extension has stored, which no example may change
const stored = (panel: any) => panel.evaluate(async () => JSON.stringify(await chrome.storage.local.get(null)));

for (const [scheme, width] of [['light', 320], ['dark', 320], ['light', 400], ['dark', 600], ['light', 600]] as const) {
  test('every step draws and fits, ' + scheme + ' at ' + width, { skip }, async (t: any) => {
    const { panel, errors } = await open(t, { scheme, width });
    await walk(panel, scheme + '-' + width);
    assert.deepEqual(errors, []);
  });
}

test('every example can be used, and none of them stores or opens anything', { skip }, async (t: any) => {
  const { panel, errors } = await open(t);
  const before = await stored(panel);
  const pages = panel.context().pages().length;

  await panel.getByRole('link', { name: /Keep the cart total right/ }).click();
  assert.match(await said(panel), /opens pull request #42/);
  await button(panel, /^Remove/).first().click();
  await button(panel, /Undo/).click();
  await panel.getByRole('link', { name: /Show a note with each order/ }).waitFor();
  await next(panel);

  await button(panel, /^Run AI review/).click();
  // the question is in a closed shadow root, so it is answered from the keyboard: Cancel has the focus
  await panel.locator('[data-prr-confirm]').waitFor({ state: 'attached' });
  await panel.keyboard.press('Tab');
  await panel.keyboard.press('Enter');
  await panel.getByText('Checking the conventions').first().waitFor();
  await panel.getByText('AI suggests changes').first().waitFor({ timeout: 15000 });
  await button(panel, 'Reset').click();
  await button(panel, /^Run AI review/).waitFor();
  await next(panel);

  await panel.locator('.prr-convention button').first().click();
  await panel.getByText('A lookup that can find nothing').waitFor();
  await panel.locator('[data-act="status"]').click();
  await panel.getByRole('menuitemradio', { name: /^Ready/ }).or(panel.getByRole('menuitem', { name: /^Ready/ })).first().click();
  assert.match(await panel.locator('[data-act="status"]').innerText(), /Ready/);
  await next(panel);

  await button(panel, 'Comment options').click();
  await panel.getByRole('menuitem', { name: 'Add private note' }).click();
  await panel.getByRole('textbox').fill('Ask Sam about an empty cart.');
  await button(panel, /^Save/).click();
  await button(panel, 'Edit private note').waitFor();
  await panel.waitForTimeout(100);
  assert.deepEqual(await undrawn(panel, 3), []);
  await next(panel);

  await button(panel, /^Next comment/).click();
  await panel.getByText('Delivery is added here').waitFor();
  await next(panel);

  await button(panel, 'Write again').click();
  await panel.getByText('Delivery is added once').first().waitFor({ timeout: 10000 });
  await next(panel);

  await button(panel, 'Insert AI summary').click();
  assert.match(await panel.getByRole('textbox', { name: 'Review summary' }).inputValue(), /The total can be wrong/);
  await button(panel, 'Submit review').click();
  assert.match(await said(panel), /in this example only/);
  await panel.getByRole('link', { name: /Show prices with two decimals/ }).waitFor();

  assert.equal(await stored(panel), before);
  assert.equal(panel.context().pages().length, pages);
  assert.deepEqual(errors, []);
});

test('Escape closes a menu in an example without ending the tour', { skip }, async (t: any) => {
  const { panel } = await open(t);
  await to(panel, 4);
  await button(panel, 'Comment options').press('Enter');
  await panel.keyboard.press('Escape');
  assert.equal(await panel.locator('.tour').count(), 1);
  assert.equal(await panel.getByRole('menuitem', { name: 'Add private note' }).isVisible(), false);
});

test('a component that cannot build is reported, not hidden', { skip }, async (t: any) => {
  const { panel } = await open(t, { broken: 'reviews.mount' });
  assert.equal(await panel.locator('[data-failed]').count(), 1);
  assert.deepEqual(await undrawn(panel, 0), ['reviews.mount', 'inbox.mount']);
});

test('keyboard: the heading takes focus, and Escape skips', { skip }, async (t: any) => {
  const { panel } = await open(t);
  const heading = () => panel.evaluate(() => document.activeElement!.getAttribute('aria-label'));
  assert.match(await heading(), /^Step 1 of 7/);
  await button(panel, 'Next').press('Enter');
  assert.match(await heading(), /^Step 2 of 7/);
  await button(panel, 'Back').press('Enter');
  assert.match(await heading(), /^Step 1 of 7/);
  await panel.keyboard.press('Escape');
  assert.equal(await panel.locator('.tour').count(), 0);
  assert.equal(await panel.locator('#inbox').isVisible(), true);
});

test('the tour writes no styles for the components it shows', () => {
  for (const file of ['tour.ts', 'tour.css']) {
    const source = fs.readFileSync(path.join(__dirname, '..', '..', 'extension', 'panel', file), 'utf8');
    // the one rule that names the panel's own frame: it hides what the tour replaces
    assert.doesNotMatch(source.replace(/^\.prr-main\.tour-on .*$/m, ''), /(^|[\s,}])\.(prr|prrv|prrui)-[\w-]+[^'"\n]*\{[^}\n]*:/m, file);
  }
});

const AXE = String(process.env.PRR_AXE ?? path.join(__dirname, '..', '..', 'extension', 'node_modules', 'axe-core', 'axe.min.js'));
for (const scheme of ['light', 'dark']) {
  test('every step passes axe, ' + scheme, { skip: skip || (!fs.existsSync(AXE) && 'axe-core is not installed (set PRR_AXE to its axe.min.js)') }, async (t: any) => {
    const { panel } = await open(t, { scheme });
    // evaluated through the protocol, so the panel's content security policy does not block it
    await panel.evaluate(fs.readFileSync(AXE, 'utf8'));
    const count = await panel.evaluate(() => (window as any).PRRUI.tour.STEPS.length);
    for (let i = 0; i < count; i++) {
      await panel.waitForTimeout(350);
      const found = await panel.evaluate(async () => (await (window as any).axe.run(document.querySelector('#tour'), { runOnly: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] }))
        .violations.map((v: any) => v.id + ' ' + v.nodes.map((n: any) => n.target.join(' ')).join(', ')));
      assert.deepEqual(found, [], 'step ' + (i + 1));
      if (i < count - 1) await panel.getByRole('button', { name: 'Next', exact: true }).click();
    }
  });
}
