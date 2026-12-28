// The convention box under a comment: a short title, then the explanation as formatted text.
'use strict';
const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const H = require('./harness.ts');
const L = require('./layout.ts');

const SCRIPTS = ['kit', 'markdown', 'styles', 'menu', 'set-status', 'textbox', 'comment-block', 'private-note'];
const SHOTS = process.env.PRR_SHOTS;
// GitHub's dark colours, which the bare page has to define itself
const DARK = ':root { --fgColor-default: #f0f6fc; --fgColor-muted: #9198a1; --fgColor-accent: #4493f8; --bgColor-default: #0d1117; --bgColor-muted: #151b23; --bgColor-neutral-muted: #656c7633; --borderColor-default: #3d444d; --borderColor-muted: #3d444db3; --button-default-bgColor-rest: #212830; --button-default-borderColor-rest: #3d444d; --button-default-fgColor-rest: #f0f6fc; }';
let browser: any;
after(async () => { await browser?.close(); });

// the parts in a block the way content/block.js holds them: a shadow root on a host of class prr-block
async function draw(convention: any, { width = 760, scheme = 'light', closed = false } = {}) {
  browser ??= await H.playwright.chromium.launch({ executablePath: H.chromePath, args: ['--headless=new'] });
  const page = await browser.newPage({ viewport: { width, height: 700 }, colorScheme: scheme });
  await page.setContent('<!doctype html><style>' + fs.readFileSync(path.join(__dirname, 'fixtures', 'real-page.css'), 'utf8') + (scheme === 'dark' ? DARK : '') + '</style><body style="padding: 16px">');
  for (const name of SCRIPTS) await page.addScriptTag({ content: fs.readFileSync(path.join(H.EXT, 'ui', name + '.js'), 'utf8') });
  await page.evaluate(({ convention, closed }: any) => {
    window.PRR = (({ config: (({ shadowMode: 'open' }) as any) }) as any);
    (window as any).toggled = [];
    const view = { kind: 'pending', aiReview: true, convention, conventionClosed: closed, status: null };
    const box = PRRUI.commentBlock.convention((view as any), { conventionToggled: (now) => (window as any).toggled.push(now) });
    const status = PRRUI.setStatus.build(view, { set() {} }).root;
    const footer = PRRUI.kit.el('div', { class: 'prr-footer' }, PRRUI.kit.el('div', { class: 'prr-actions' }, status));
    const { host } = PRRUI.shadow('div', 'prr-block', box, footer, PRRUI.kit.el('div', {}), PRRUI.privateNote.build({ text: '' }, (({}) as any)).root);
    document.body.append(host);
  }, { convention, closed });
  return page;
}
const shot = async (page: import('playwright').Page, name: string) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name + '.png'), fullPage: true }); };
const height = (locator: import('playwright').Locator) => locator.evaluate((n: any) => n.getBoundingClientRect().height);

const TITLE = 'Test names read as one `sentence`';
const TEXT = 'Each name completes the one above it.\n\n- Open with `given` or `when`.\n- See [the guide](https://example.com/guide).';
const LONG = { title: TITLE, text: 'Start here.\n\n' + Array.from({ length: 7 }, (_, i) => '- Point ' + (i + 1) + ' has a [link](https://example.com/' + i + ').').join('\n') };

test('a convention with no explanation shows its title once, with no button and no arrow', async () => {
  for (const text of ['', TITLE, 'Test names read as one sentence.']) {
    const page = await draw({ title: TITLE, text });
    const box = page.locator('.prr-convention');
    assert.equal(await box.locator('button, svg, .prr-convention-body').count(), 0, text);
    assert.equal((await box.innerText()).split('Test names').length, 2);
    assert.equal(await box.locator('code').innerText(), 'sentence');
    await page.close();
  }
});

test('the explanation is formatted, without the title again', async () => {
  const page = await draw({ title: TITLE, text: 'Test names read as one sentence.\n' + TEXT });
  const body = page.locator('.prr-convention-body');
  assert.equal(await body.locator('li').count(), 2);
  assert.equal(await body.locator('code').count(), 2);
  assert.equal(await body.locator('a').count(), 1);
  assert.doesNotMatch(await body.innerText(), /Test names|`|\]\(/);
  assert.equal(await body.evaluate((n: any) => getComputedStyle(n).padding), '12px');
  assert.equal(await body.locator('ul').evaluate((n: any) => getComputedStyle(n).paddingLeft), '20px');
  await L.apart({ first: body.locator('li').nth(0), second: body.locator('li').nth(1) }, 8);
  assert.equal(await page.locator('.prr-convention-head strong').evaluate((n: any) => getComputedStyle(n).fontWeight), '600');
  await shot(page, 'convention-light');
});

test('open by default, the header closes it and says so', async () => {
  const page = await draw({ title: TITLE, text: TEXT });
  const head = page.getByRole('button', { name: /Convention/ });
  assert.equal(await head.getAttribute('aria-expanded'), 'true');
  await head.click();
  assert.equal(await page.locator('.prr-convention-body').isVisible(), false);
  assert.equal(await head.getAttribute('aria-expanded'), 'false');
  await head.click();
  assert.deepEqual(await page.evaluate(() => (window as any).toggled), [true, false]);
  const shut = await draw({ title: TITLE, text: TEXT }, { closed: true });
  assert.equal(await shut.locator('.prr-convention-body').isVisible(), false);
});

test('over six blocks, five show and the rest wait behind a button', async () => {
  const page = await draw(LONG);
  const body = page.locator('.prr-convention-body');
  const shown = () => body.locator('li:visible').count();
  assert.equal(await shown(), 4);
  assert.equal(await body.getByRole('link').count(), 4);
  const more = body.getByRole('button', { name: 'Show 3 more' });
  assert.equal(await more.getAttribute('aria-expanded'), 'false');
  await more.click();
  assert.equal(await shown(), 7);
  const less = body.getByRole('button', { name: 'Show less' });
  assert.equal(await less.getAttribute('aria-expanded'), 'true');
  await less.click();
  assert.equal(await shown(), 4);
  await shot(page, 'convention-long');
  const six = await draw({ title: TITLE, text: Array.from({ length: 6 }, (_, i) => 'Paragraph ' + i).join('\n\n') });
  assert.equal(await six.locator('.prr-convention-body button').count(), 0);
});

test('in a block every button is 28px, the parts are 12px apart and the editor has one border', async () => {
  const page = await draw({ title: TITLE, text: TEXT });
  for (const button of await page.locator('.prr-button').all()) assert.equal(await height(button), 28);
  await L.apart({ box: page.locator('.prr-convention'), row: page.locator('.prr-footer'), note: page.locator('.prr-note') }, 12);
  const gap = await page.evaluate(() => { const r = document.querySelector('.prr-block')!.shadowRoot; return r!.querySelector('.prr-footer')!.getBoundingClientRect().top - r!.querySelector('.prr-convention')!.getBoundingClientRect().bottom; });
  assert.equal(gap, 12);
  const border = (selector: string) => page.locator(selector).evaluate((n: any) => getComputedStyle(n).borderTopWidth);
  assert.equal(await border('.prr-editor .prr-textarea'), '0px');
  assert.equal(await page.locator('.prr-editor-body').evaluate((n: any) => getComputedStyle(n).padding), '0px');
  await page.locator('textarea').focus();
  assert.equal(await page.locator('.prr-editor').evaluate((n: any) => getComputedStyle(n).outlineWidth), '2px');
  assert.equal(await page.locator('textarea').evaluate((n: any) => getComputedStyle(n).outlineStyle), 'none');
});

test('dark and 400px wide: a long title wraps beside its label and nothing spills', async () => {
  for (const [scheme, width] of [['dark', 760], ['light', 400], ['dark', 400]]) {
    const page = await draw({ title: 'A lookup that can find nothing is checked with `findOrThrow` before its result is read', text: TEXT + '\n\n```\nconst item = cart.find((entry) => entry.identifier === wantedIdentifier);\n```' }, { scheme: scheme as string, width: width as number });
    await L.fits(page, width);
    await L.inside(page.locator('.prr-convention'), { title: page.locator('.prr-convention-head strong'), code: page.locator('pre') });
    await L.inOrder({ label: page.locator('.prr-convention-head .prr-muted'), title: page.locator('.prr-convention-head strong') });
    await shot(page, 'convention-' + scheme + '-' + width);
  }
});

test('where the convention comes from sits under it, linked when there is an address', async () => {
  const page = await draw({ title: TITLE, text: TEXT, url: 'https://example.com/c', source: 'AGENTS.md' });
  const from = page.locator('.prr-convention .prr-from');
  assert.equal(await from.innerText(), 'From AGENTS.md');
  assert.equal(await from.locator('a').getAttribute('href'), 'https://example.com/c');
  const plain = await draw({ title: TITLE, source: 'AGENTS.md' });
  assert.equal(await plain.locator('.prr-from a').count(), 0);
  assert.equal(await plain.locator('.prr-from').innerText(), 'From AGENTS.md');
});
