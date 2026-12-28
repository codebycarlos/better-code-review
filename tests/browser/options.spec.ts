// The preferences page against the real helper code (helper/host.py, run by python3 for each message) in a temporary HOME:
// the AI review prompt and each of its messages, each state of the Conventions section, and the reviewer setup help.
// Nothing reaches GitHub or a model. PRR_SHOTS: a folder for light and dark screenshots.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tmp = require('./tmp.ts');
const { execFileSync } = require('node:child_process');
const H = require('./harness.ts');

const SHOTS = String(process.env.PRR_SHOTS ?? '');
const SCRIPTS = path.join(H.EXT, '..', 'helper');
const URL = 'chrome-extension://' + H.extensionId() + '/options/options.html';
const RUN = 'import sys, json; sys.path.insert(0, sys.argv[1]); import host as ext_host; print(json.dumps(ext_host.answer(json.loads(sys.stdin.read()))))';
const AXE = String(process.env.PRR_AXE ?? path.join(__dirname, '..', '..', 'extension', 'node_modules', 'axe-core', 'axe.min.js'));
const skip = H.skip || (fs.existsSync(AXE) ? false : 'axe-core is not installed');

function sandbox() {
  const dir = tmp.mk('prr-opt-');
  const reviews = path.join(dir, '.local', 'share', 'ai-pr-review', 'reviews');
  fs.mkdirSync(reviews, { recursive: true });
  const env = { PATH: '/usr/bin:/bin', HOME: dir };
  const host = (msg: any) => JSON.parse(execFileSync('python3', ['-I', '-c', RUN, SCRIPTS], { input: JSON.stringify(msg), env }).toString());
  const review = (name: any, repo: any, daysAgo: any, conventions: any) => fs.writeFileSync(path.join(reviews, name + '.json'), JSON.stringify({ format: 1, id: name,
    pr: 'https://github.com/' + repo + '/pull/1', head_sha: 'a'.repeat(40), created_at: new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 19) + 'Z',
    state: 'done', findings: [], conventions }));
  const commands = (text: any) => {
    fs.mkdirSync(path.join(dir, '.config', 'ai-pr-review'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.config', 'ai-pr-review', 'commands.json'), text);
  };
  return { host, review, commands, settings: path.join(dir, '.config', 'ai-pr-review', 'settings.json') };
}

async function openOptions(ctx: any, sb: any) {
  const page = await ctx.newPage();
  await page.exposeFunction('prrHost', (msg: any) => sb.host(msg));
  await page.addInitScript(() => { chrome.runtime.sendNativeMessage = (((name: any, msg: any, cb: any) => { window.prrHost(msg).then((r: any) => cb(r)); }) as any); });
  await page.goto(URL);
  await page.waitForFunction(() => document.documentElement.dataset.ready === 'true' && document.getElementById('value-conventions')!.textContent !== 'Looking for the last reviews');
  return page;
}

// opens the folded part a section is in, if it is in one
// the confirmation of something just done
const toasted = (page: any, words: string) => page.locator('.prrui-toast[data-open] .prrui-toast-text').getByText(words, { exact: true }).waitFor();

const toggle = (page: import('playwright').Page, key: string) => page.evaluate((id: string) => { for (let fold = document.getElementById(id)!.closest('details'); fold; fold = fold.parentElement!.closest('details')) fold.open = true; }, 'h-' + key);

async function axe(page: import('playwright').Page) {
  await page.evaluate(fs.readFileSync(AXE, 'utf8'));
  const found = await page.evaluate(async () => (await window.axe.run(document)).violations.map((v: any) => v.id + ' ' + v.nodes.map((n: any) => n.target.join(' ')).join(', ')));
  assert.deepEqual(found, []);
}

async function shot(page: import('playwright').Page, name: any, selector?: any) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  const file = path.join(SHOTS, name + '.png');
  if (selector) await page.locator(selector).screenshot({ path: file });
  else await page.screenshot({ path: file, fullPage: true });
}

test('the AI review prompt: each message, the preview, save, reset and the saved value', { skip }, async () => {
  const sb = sandbox();
  sb.commands('{"review": ["true"], "answer": ["true"]}');
  const ctx = await H.launch('light');
  try {
    const page = await openOptions(ctx, sb);
    assert.equal(await (page as any).locator('#more').getAttribute('open'), null, 'only Advanced is folded');
    await (page as any).locator('#h-prompt-review').click();
    const box = (page as any).locator('#prompt-review');
    const error = (page as any).locator('#prompt-review-error');
    assert.equal(await box.inputValue(), 'Please do a PR review of {{pr_url}}');
    const says = async (text: string, words: string) => { await box.fill(text); assert.equal(await error.innerText(), words); };
    await says('  ', 'The prompt is empty. Write one, or select Reset to default.');
    const missing = 'Add {{pr_url}}, so the reviewer knows which pull request to review. Select Insert PR link.';
    await says('Review it', missing);
    await says('Review {pr_url}', missing + ' {pr_url} needs two braces on each side.');
    for (const name of ['pr_ulr', 'PR_URL']) {
      await says('{{pr_url}} {{' + name + '}}', '{{' + name + '}} is not a placeholder. The only one is {{pr_url}}. To send it as plain text, write \\{{' + name + '}}.');
    }
    await says('{{pr_url}}' + 'a'.repeat(3993), 'The prompt is too long by 3 characters. Shorten it, then save.');
    await says('/review {{pr_url}}', 'The prompt cannot start with /. Start with a word.');
    await says('{{pr_url}} \u0007', 'The prompt has a hidden character that cannot be sent. Retype that part.');
    await (page as any).click('#prompt-review-save');
    assert.equal(await (page as any).locator('.prrui-toast[data-open]').count(), 0, 'a prompt with a problem is not saved');

    await box.fill('Review {{pr_url}} then {{ pr_url }} \\{{title}} { "a": 1 } ${{ a.b }}');
    const url = 'https://github.com/owner/repo/pull/123';
    assert.equal(await (page as any).locator('#preview').innerText(), 'Review ' + url + ' then ' + url + ' {{title}} { "a": 1 } ${{ a.b }}');
    await (page as any).click('#prompt-review-save');
    await toasted(page, 'Saved.');
    await (page as any).click('#prompt-review-reset');
    await toasted(page, 'Default text restored. Select Save to use it.');
    const stored = () => (page as any).evaluate(() => new Promise((r) => chrome.storage.local.get('prr.settings', (got) => r(got['prr.settings']))));
    assert.match((await stored()).prompts.review, /^Review /, 'Reset does not save');
    await box.fill('');
    await (page as any).click('#prompt-review-insert-pr_url');
    assert.equal(await box.inputValue(), '{{pr_url}}');
    assert.equal(await (page as any).locator('#prompt-review-count').innerText(), '10 / 4,000');

    const real = sb.host;
    sb.host = (msg) => (msg.op === 'conventions' ? Object.assign(real(msg), { running: 1 }) : real(msg));
    const second = await openOptions(ctx, sb);
    await toggle(second, 'prompt-review');
    await (second as any).fill('#prompt-review', 'Look at {{pr_url}}');
    await (second as any).click('#prompt-review-save');
    await toasted(second, 'Saved. An AI review is running and keeps the old prompt. The next one uses this.');

    await toggle(second, 'editor');
    await (second as any).selectOption('#editor', 'cursor');
    await (second as any).waitForFunction(() => document.getElementById('value-editor')!.textContent === 'Open in Cursor');
    await (second as any).selectOption('#editor', 'vscode');
    await (second as any).waitForFunction(() => document.getElementById('value-editor')!.textContent === 'Open in VS Code');
    await toggle(second, 'folder');
    await (second as any).fill('#new-repo', 'acme/widgets');
    await (second as any).fill('#new-folder', '/home/you/code/widgets');
    await (second as any).click('#folder-save');
    await (second as any).waitForFunction(() => document.getElementById('value-folder')!.textContent === '1 folder set');
    const folders = { 'acme/widgets': '/home/you/code/widgets' };
    assert.deepEqual(await stored(), { prompts: { review: 'Look at {{pr_url}}' }, editor: 'vscode', link: '', folders });

    // no program is registered for the test's AI, and the row says what that means for the features
    await (second as any).waitForFunction(() => document.getElementById('value-ai')!.textContent === 'Not found');
    assert.equal(await (second as any).locator('#value-features').textContent(), 'Needs an AI');
    // from here as if it answered
    await (second as any).evaluate(() => { self.PRR_AI_STATE = 'ready'; document.dispatchEvent(new CustomEvent('prr:ai')); });
    assert.equal(await (second as any).locator('#value-features').textContent(), 'All on');
    assert.equal(await (second as any).locator('#value-sounds').textContent(), 'For Improve with AI and Draft reply');
    await toggle(second, 'sounds');
    assert.equal(await (second as any).locator('#sounds-help').innerText(), 'Describe how you write, for example “Short and friendly. Say why it matters.” It is saved on your computer and sent to your AI when it writes for you.');
    assert.equal(await (second as any).locator('#sounds_like').getAttribute('maxlength'), '3000');
    await (second as any).fill('#sounds_like', 'Short and friendly.');
    assert.equal(await (second as any).locator('#sounds-count').innerText(), '19 of 3,000');
    await (second as any).click('#sounds-save');
    await (second as any).waitForFunction(() => document.getElementById('value-sounds')!.textContent === 'Short and friendly.');
    await toggle(second, 'features');
    assert.deepEqual([await (second as any).isChecked('#improve'), await (second as any).isChecked('#ask')], [true, true], 'on by default');
    await (second as any).uncheck('#improve');
    await (second as any).waitForFunction(() => document.getElementById('value-features')!.textContent === 'On: Ask AI, Draft reply with AI, Check changes with AI');
    assert.equal(await (second as any).locator('#picture').count(), 0, 'no switch for the diagram');
    await (second as any).uncheck('#check_ai');
    await (second as any).check('#check_ai');
    await toasted(second, 'Saved.');
    assert.deepEqual(await stored(), { prompts: { review: 'Look at {{pr_url}}' }, editor: 'vscode', link: '', folders, sounds_like: 'Short and friendly.', improve: false, check_ai: true });
    // one switch for all of them: off unless every one is on
    const each = () => Promise.all(['improve', 'ask', 'draft_reply', 'check_ai'].map((id) => (second as any).isChecked('#' + id)));
    assert.equal(await (second as any).isChecked('#all_ai'), false);
    for (const on of [true, false]) {
      await (second as any).setChecked('#all_ai', on);
      await (second as any).waitForFunction((want: string) => document.getElementById('value-features')!.textContent === want, on ? 'All on' : 'All off');
      assert.deepEqual(await each(), Array(4).fill(on));
    }
    await (second as any).check('#ask');
    await (second as any).check('#draft_reply');
    await (second as any).check('#check_ai');
    await (second as any).waitForFunction(() => document.getElementById('value-features')!.textContent === 'On: Ask AI, Draft reply with AI, Check changes with AI');
    const third = await openOptions(ctx, sb);
    assert.deepEqual([await (third as any).inputValue('#sounds_like'), await (third as any).isChecked('#improve'), await (third as any).isChecked('#ask')], ['Short and friendly.', false, true]);
  } finally {
    await ctx.close();
  }
});

test('AI features the AI does not offer are disabled and keep their setting; a failed hello disables none', { skip }, async () => {
  const sb = sandbox();
  const ctx = await H.launch('light');
  try {
    const page: any = await openOptions(ctx, sb);
    await page.waitForFunction(() => document.getElementById('value-ai')!.textContent === 'Not found');
    await toggle(page, 'features');
    const ids = ['improve', 'ask', 'draft_reply', 'check_ai', 'all_ai'];
    const disabled = () => Promise.all(ids.map((id) => page.isDisabled('#' + id)));
    assert.deepEqual(await disabled(), Array(5).fill(false), 'a failed hello says nothing about what is offered');
    const hello = (offers?: object) => page.evaluate((said: any) => { self.PRR_AI_STATE = said ? 'ready' : 'timeout'; self.PRR_AI_OFFERS = said; document.dispatchEvent(new CustomEvent('prr:ai')); }, offers);
    await hello({ name: 'Codex', jobs: ['improve'] });
    assert.deepEqual(await disabled(), [false, true, true, true, false]);
    assert.equal(await page.isChecked('#ask'), true, 'still shows what was saved');
    assert.deepEqual(await page.locator('.opt-why:visible').allInnerTexts(), Array(3).fill('Codex doesn’t offer this.'));
    assert.equal(await page.getAttribute('#ask', 'aria-describedby'), 'ask-why');
    assert.equal(await page.getAttribute('#improve', 'aria-describedby'), null);
    await page.uncheck('#all_ai');
    await toasted(page, 'Saved.');
    const held = await page.evaluate(async () => (await chrome.storage.local.get('prr.settings'))['prr.settings']);
    assert.deepEqual([held.improve, held.ask, held.draft_reply, held.check_ai], [false, undefined, undefined, undefined]);
    await hello();
    assert.deepEqual(await disabled(), Array(5).fill(false));
    assert.equal(await page.locator('.opt-why:visible').count(), 0);
  } finally {
    await ctx.close();
  }
});

test('AI features say they need an AI until one can run', { skip }, async () => {
  const sb = sandbox();
  const ctx = await H.launch('light');
  try {
    const page = await openOptions(ctx, sb);
    await (page as any).waitForFunction(() => document.getElementById('value-features')!.textContent === 'Needs an AI');
  } finally { await ctx.close(); }
});

const release = () => 'https://github.com/codebycarlos/better-code-review/releases/download/v' + JSON.parse(fs.readFileSync(path.join(H.EXT, 'manifest.json'), 'utf8')).version + '/better-code-review-helper.sh';

// Preferences with a helper that is whatever window.prrHelper says at the time
async function helperPage(ctx: any, how: { release?: number; missing?: string; version?: string; id?: string; os?: string }) {
  const page = await ctx.newPage();
  await page.addInitScript((given: any) => {
    (window as any).prrHelper = given;
    (window as any).prrFetched = [];
    if (given.release) window.fetch = (async (url: string) => { (window as any).prrFetched.push(url); return new Response(null, { status: given.release }); }) as any;
    chrome.runtime.sendNativeMessage = (((name: any, msg: any, cb: any) => {
      const now = (window as any).prrHelper;
      Object.defineProperty(chrome.runtime, 'lastError', { configurable: true, value: now.missing ? { message: now.missing } : undefined });
      cb(now.missing ? undefined : { v: 2, ok: true, host_version: now.version, commands: 'ok', signed_in: true, repos: [], tools: {} });
      Object.defineProperty(chrome.runtime, 'lastError', { configurable: true, value: undefined });
    }) as any);
    if (given.os) chrome.runtime.getPlatformInfo = (() => Promise.resolve({ os: given.os })) as any;
    if (given.id) {
      // Chrome ignores a new value for runtime.id alone, so the whole of runtime is wrapped
      const real: any = chrome.runtime;
      Object.defineProperty(chrome, 'runtime', { configurable: true, value: new Proxy({}, { get: (_, k) => k === 'id' ? given.id : typeof real[k] === 'function' ? real[k].bind(real) : real[k] }) });
    }
  }, how);
  await page.goto(URL);
  await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
  await toggle(page, 'helper');
  return page;
}
const value = (page: any, word: string, version = '') => page.waitForFunction(([w, v]: string[]) => document.querySelector('#helper-label .opt-state-word')?.textContent === w
  && document.getElementById('value-helper')!.textContent === v, [word, version]);
const NOT_FOUND = 'Specified native messaging host not found.';

test('with no helper the row offers the download and the command, then connects by itself', { skip }, async () => {
  const ctx = await H.launch('light');
  try {
    const page = await helperPage(ctx, { missing: NOT_FOUND });
    await value(page, 'Not installed');
    assert.match(await page.locator('#panel-helper').innerText(), /Optional\. The extension works without it\.[^]*How to install it/);
    assert.equal(await page.locator('#advanced').isHidden(), true);
    await shot(page, 'helper-step', '[aria-labelledby="h-helper"]');
    const link = page.getByRole('link', { name: 'Download the helper' });
    assert.equal(await link.getAttribute('href'), release());
    const command = () => page.locator('#helper-help code').allInnerTexts();
    assert.deepEqual(await command(), ['sh ~/Downloads/better-code-review-helper.sh']);
    assert.equal(await page.getByRole('link', { name: 'If there is no download yet' }).count(), 1, 'GitHub could not be asked');
    await page.getByRole('radio', { name: 'Another AI' }).check();
    assert.deepEqual(await command(), ['sh ~/Downloads/better-code-review-helper.sh']);
    assert.match(await page.locator('#helper-help').innerText(), /press Copy prompt/);
    await page.locator('#helper-ai-codex').check();
    assert.deepEqual(await command(), ['sh ~/Downloads/better-code-review-helper.sh']);
    assert.equal(await page.evaluate(() => document.activeElement!.id), 'helper-ai-codex');
    assert.doesNotMatch(await page.locator('body').innerText(), /\.\/install|git pull/);
    await axe(page);
    await page.evaluate(() => { (window as any).prrHelper = { version: '99.0' }; });
    await value(page, 'Connected', 'Version 99.0');
    assert.match(await page.locator('#helper-status').innerText(), /^The helper is connected\./);
    assert.equal(await page.locator('#helper-help').isHidden(), true);
    assert.match(await page.locator('#helper-checks').innerText(), /Connected to Chrome[^]*GitHub/);
    await axe(page);
  } finally { await ctx.close(); }
});

test('Delete all data asks first, offers an export, then empties the browser store', { skip }, async () => {
  const ctx = await H.launch('light');
  try {
    const page = await openOptions(ctx, sandbox());
    await (page as any).evaluate(() => chrome.storage.local.set({ 'prr.comments.acme/widgets#1': { schema: 1, comments: { PRRC_1: { status: 'improve' } } } }));
    await toggle(page, 'data');
    // the dialog's shadow root is closed: open the ones made from here on, to read its buttons
    await (page as any).evaluate(() => { const real = Element.prototype.attachShadow; Element.prototype.attachShadow = function (o) { return real.call(this, Object.assign({}, o, { mode: 'open' })); }; });
    await (page as any).click('#delete-data');
    const dialog = (page as any).getByRole('alertdialog', { name: 'Delete all data?' });
    assert.equal(await dialog.getByRole('button', { name: 'Export first' }).count(), 1);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    assert.ok(Object.keys(await (page as any).evaluate(() => chrome.storage.local.get(null))).length, 'Cancel keeps the data');
    await (page as any).click('#delete-data');
    await dialog.getByRole('button', { name: 'Delete all data' }).click();
    await toasted(page, 'All data deleted.');
    assert.equal(await (page as any).evaluate(async () => (await chrome.storage.local.get('prr.comments.acme/widgets#1'))['prr.comments.acme/widgets#1']), undefined);
  } finally { await ctx.close(); }
});

test('the helper’s AI buttons are shown by agreeing and hidden again by the same button', { skip }, async () => {
  const sb = sandbox();
  sb.commands('{"review": ["true"], "answer": ["true"]}');
  const ctx = await H.launch('light');
  try {
    const page = await openOptions(ctx, sb);
    const button = (page as any).locator('#helper-ai');
    await (page as any).evaluate(() => { document.querySelectorAll('details').forEach((d) => { d.open = true; }); });
    await toggle(page, 'helper');
    const reads = (words: string) => (page as any).waitForFunction((w: string) => document.getElementById('helper-ai')!.textContent === w, words);
    await reads('Show the helper’s AI buttons on GitHub');
    await (page as any).evaluate(() => self.PRR_SWITCH.agreeHelperAi());
    await (page as any).reload();
    await (page as any).waitForFunction(() => document.documentElement.dataset.ready === 'true');
    await toggle(page, 'helper');
    await reads('Hide the helper’s AI buttons on GitHub');
    await button.click();
    await reads('Show the helper’s AI buttons on GitHub');
    assert.equal(await (page as any).evaluate(() => self.PRR_SWITCH.helperAiAgreed()), false);
  } finally {
    await ctx.close();
  }
});

test('a success toast goes by itself and waits while held; an error stays until closed; neither moves the page', { skip }, async () => {
  const ctx = await H.launch('light');
  try {
    const page: any = await openOptions(ctx, sandbox());
    await toggle(page, 'data');
    await page.locator('#export').scrollIntoViewIfNeeded();
    const before = await page.locator('#export').boundingBox();
    // the toast's timers run on a fake clock from here
    await page.clock.install();
    const download = page.waitForEvent('download');
    await page.click('#export');
    await download;
    await toasted(page, 'Exported.');
    assert.deepEqual(await page.locator('#export').boundingBox(), before, 'no layout shift');
    assert.equal(await page.getByRole('status').filter({ hasText: 'Exported.' }).count(), 1);
    await page.waitForTimeout(300);   // it slides in
    const box = await page.locator('.prrui-toast[data-open]').boundingBox();
    assert.ok(box.x === 16 && Math.round(page.viewportSize().height - box.y - box.height) === 16, 'bottom left ' + JSON.stringify([box, page.viewportSize()]));
    const shut = await page.getByRole('button', { name: 'Dismiss' }).boundingBox();
    assert.ok(shut.width >= 24 && shut.height >= 24);
    await axe(page);
    await shot(page, 'your-data-exported', '#panel-data');
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'toast-success.png') });
    await page.hover('.prrui-toast[data-open]');
    await page.clock.runFor(5600);
    assert.equal(await page.locator('.prrui-toast[data-open]').count(), 1, 'the pointer holds it');
    await page.mouse.move(600, 10);
    await page.getByRole('button', { name: 'Dismiss' }).focus();
    await page.clock.runFor(5600);
    assert.equal(await page.locator('.prrui-toast[data-open]').count(), 1, 'focus holds it');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.prrui-toast[data-open]').count(), 0);
    await page.click('#export');
    await toasted(page, 'Exported.');
    await page.clock.runFor(5600);
    await page.locator('.prrui-toast[data-open]').waitFor({ state: 'detached' });

    await page.locator('#import-file').setInputFiles({ name: 'export.json', mimeType: 'application/json', buffer: Buffer.from('"no"') });
    await toasted(page, 'This file is not a Better Code Review export.');
    assert.equal(await page.getByRole('alert').filter({ hasText: 'not a Better Code Review export' }).count(), 1);
    await page.clock.runFor(5600);
    assert.equal(await page.locator('.prrui-toast[data-open]').count(), 1, 'an error stays');
    await axe(page);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'toast-error.png') });
    await page.setViewportSize({ width: 320, height: 700 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await page.getByRole('button', { name: 'Dismiss' }).click();
    assert.equal(await page.locator('.prrui-toast[data-open]').count(), 0);
    await toggle(page, 'helper');
    await axe(page);
    await shot(page, 'helper-connected', 'section[aria-labelledby="h-helper"]');
  } finally { await ctx.close(); }
});

test('Prompts: every prompt is listed, a Copy prompt text is saved and reset', { skip }, async () => {
  const ctx = await H.launch('light');
  try {
    const page = await openOptions(ctx, sandbox()) as import('playwright').Page;
    const stored = () => page.evaluate(async () => ((await chrome.storage.local.get('prr.settings'))['prr.settings'] as { prompts?: object } | undefined)?.prompts);
    assert.equal(await page.locator('#prompts details, #ai-prompts details').count(), await page.evaluate(() => PRR_PROMPTS.list.length));
    assert.equal(await page.locator('#prompts details[open], #ai-prompts details[open]').count(), 0);
    await toggle(page, 'prompt-address-many');
    const box = page.locator('#prompt-address-many');
    await box.fill('Address these.');
    await page.click('#prompt-address-many-save');
    assert.equal(await page.locator('#prompt-address-many-error').isVisible(), true);
    await box.fill('Address these {{count}}:\n{{comments}}');
    await page.click('#prompt-address-many-save');
    await toasted(page, 'Saved.');
    assert.deepEqual(await stored(), { 'address-many': 'Address these {{count}}:\n{{comments}}' });
    assert.equal(await page.locator('#prompt-address-many-changed').isVisible(), true);
    await axe(page);
    await shot(page, 'prompts', '[aria-labelledby="g-prompts"]');
    await page.setViewportSize({ width: 400, height: 700 });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    await page.click('#prompt-address-many-reset');
    await page.click('#prompt-address-many-save');
    await page.locator('#prompt-address-many-changed').waitFor({ state: 'hidden' });
    assert.deepEqual(await stored() ?? {}, {});
  } finally { await ctx.close(); }
});

test('the settings file: written from Preferences, read back, a new prompt asked about, a bad file left alone', { skip }, async () => {
  const sb = sandbox();
  sb.commands('{"review": ["true"], "answer": ["true"]}');
  const ctx = await H.launch('light');
  try {
    const page = await openOptions(ctx, sb) as import('playwright').Page;
    const says = (words: string) => page.waitForFunction((w) => document.getElementById('value-file')!.textContent === w, words);
    const focus = () => page.evaluate(() => { window.dispatchEvent(new Event('focus')); });
    await says('In step');
    const file = sb.settings;
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).ask, true);
    // the AI switches show once an AI answers
    await page.evaluate(() => { self.PRR_AI_STATE = 'ready'; document.dispatchEvent(new CustomEvent('prr:ai')); });
    await page.locator('#ask').click();
    await toasted(page, 'Saved.');
    await assert.doesNotReject(async () => { for (let i = 0; i < 50 && JSON.parse(fs.readFileSync(file, 'utf8')).ask !== false; i++) await page.waitForTimeout(100); });
    assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).ask, false);

    const held = JSON.parse(fs.readFileSync(file, 'utf8'));
    fs.writeFileSync(file, JSON.stringify({ ...held, ask: true, folders: { 'acme/widgets': '/home/you/code/widgets' }, prompts: { review: 'Check {{pr_url}} closely' } }));
    await focus();
    await says('Waiting for your answer');
    assert.equal(await page.locator('#ask').isChecked(), true);
    assert.equal(await page.locator('#folders input').inputValue(), '/home/you/code/widgets');
    assert.equal(await page.locator('#prompt-review').inputValue(), 'Please do a PR review of {{pr_url}}');
    await shot(page, 'settings-file-waiting', '[aria-labelledby="h-file"]');
    // the dialog's shadow root is closed: open the ones made from here on, to read its buttons
    await page.evaluate(() => { const real = Element.prototype.attachShadow; Element.prototype.attachShadow = function (o) { return real.call(this, Object.assign({}, o, { mode: 'open' })); }; });
    await page.getByRole('button', { name: 'Review the new AI review prompt from the settings file' }).click();
    await page.getByRole('button', { name: 'Use this prompt' }).click();
    await says('In step');
    assert.equal(await page.locator('#prompt-review').inputValue(), 'Check {{pr_url}} closely');

    fs.writeFileSync(file, '{ "ask": false,');
    await focus();
    await says('Not used');
    assert.match(await page.locator('#file-problems').innerText(), /not valid JSON/);
    assert.equal(await page.locator('#ask').isChecked(), true);
    await axe(page);
    await shot(page, 'settings-file-invalid', '[aria-labelledby="h-file"]');
    assert.equal(fs.readFileSync(file, 'utf8'), '{ "ask": false,');
  } finally { await ctx.close(); }
});
