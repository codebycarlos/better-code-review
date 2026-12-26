// The preferences page against the real helper code (helper/host.py, run by python3 for each message) in a temporary HOME:
// the AI review prompt and each of its messages, each state of the Conventions section, and the reviewer setup help.
// Nothing reaches GitHub or a model. PRR_SHOTS: a folder for light and dark screenshots.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const tmp = require('./tmp.js');
const { execFileSync } = require('node:child_process');
const H = require('./harness');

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
  const host = (msg) => JSON.parse(execFileSync('python3', ['-I', '-c', RUN, SCRIPTS], { input: JSON.stringify(msg), env }).toString());
  const review = (name, repo, daysAgo, conventions) => fs.writeFileSync(path.join(reviews, name + '.json'), JSON.stringify({ format: 1, id: name,
    pr: 'https://github.com/' + repo + '/pull/1', head_sha: 'a'.repeat(40), created_at: new Date(Date.now() - daysAgo * 86400000).toISOString().slice(0, 19) + 'Z',
    state: 'done', findings: [], conventions }));
  const commands = (text) => {
    fs.mkdirSync(path.join(dir, '.config', 'ai-pr-review'), { recursive: true });
    fs.writeFileSync(path.join(dir, '.config', 'ai-pr-review', 'commands.json'), text);
  };
  return { host, review, commands };
}

async function openOptions(ctx, sb) {
  const page = await ctx.newPage();
  await page.exposeFunction('prrHost', (msg) => sb.host(msg));
  await page.addInitScript(() => { chrome.runtime.sendNativeMessage = (name, msg, cb) => { window.prrHost(msg).then((r) => cb(r)); }; });
  await page.goto(URL);
  await page.waitForFunction(() => document.documentElement.dataset.ready === 'true' && document.querySelector('#conventions li'));
  return page;
}

// opens the group or the Advanced block a row is in first
const toggle = async (page, key) => {
  const head = '[aria-controls="panel-' + key + '"]';
  await page.evaluate((selector) => { const group = document.querySelector(selector).closest('details'); if (group) group.open = true; }, head);
  await page.click(head);
};
const advanced = (page) => page.evaluate(() => { document.getElementById('advanced').open = true; });

async function axe(page) {
  await page.evaluate(fs.readFileSync(AXE, 'utf8'));
  const found = await page.evaluate(async () => (await window.axe.run(document)).violations.map((v) => v.id + ' ' + v.nodes.map((n) => n.target.join(' ')).join(', ')));
  assert.deepEqual(found, []);
}

async function shot(page, name, selector) {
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
    const head = page.locator('[aria-controls="panel-prompt"]');
    assert.equal(await head.getAttribute('aria-expanded'), 'false');
    await head.press('Enter');
    assert.equal(await head.getAttribute('aria-expanded'), 'true');
    assert.equal(await head.evaluate((n) => n === document.activeElement), true, 'focus stays on the row');
    const box = page.locator('#prompt');
    const error = page.locator('#prompt-error');
    const saved = page.locator('#prompt-saved');
    assert.equal(await box.inputValue(), 'Please do a PR review of {{pr_url}}');
    const says = async (text, words) => { await box.fill(text); assert.equal(await error.innerText(), words); };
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
    await page.click('#prompt-save');
    assert.equal(await saved.innerText(), '', 'a prompt with a problem is not saved');

    await box.fill('Review {{pr_url}} then {{ pr_url }} \\{{title}} { "a": 1 } ${{ a.b }}');
    const url = 'https://github.com/owner/repo/pull/123';
    assert.equal(await page.locator('#preview').innerText(), 'Review ' + url + ' then ' + url + ' {{title}} { "a": 1 } ${{ a.b }}');
    await page.click('#prompt-save');
    await page.waitForFunction(() => document.getElementById('prompt-saved').textContent === 'Saved.');
    await page.click('#reset');
    assert.equal(await saved.innerText(), 'Default text restored. Select Save to use it.');
    const stored = () => page.evaluate(() => new Promise((r) => chrome.storage.local.get('prr.settings', (got) => r(got['prr.settings']))));
    assert.match((await stored()).prompt, /^Review /, 'Reset does not save');
    await box.fill('');
    await page.click('#insert');
    assert.equal(await box.inputValue(), '{{pr_url}}');
    assert.equal(await page.locator('#count').innerText(), '10 / 4,000');

    const real = sb.host;
    sb.host = (msg) => (msg.op === 'conventions' ? Object.assign(real(msg), { running: 1 }) : real(msg));
    const second = await openOptions(ctx, sb);
    await toggle(second, 'prompt');
    await second.fill('#prompt', 'Look at {{pr_url}}');
    await second.click('#prompt-save');
    await second.waitForFunction(() => document.getElementById('prompt-saved').textContent === 'Saved. An AI review is running and keeps the old prompt. The next one uses this.');

    await toggle(second, 'editor');
    await second.selectOption('#editor', 'cursor');
    await second.click('#editor-save');
    await second.waitForFunction(() => document.getElementById('value-editor').textContent === 'Open in Cursor');
    await second.selectOption('#editor', 'vscode');
    await second.click('#editor-save');
    await second.waitForFunction(() => document.getElementById('value-editor').textContent === 'Open in VS Code');
    await toggle(second, 'folder');
    await second.fill('#new-repo', 'acme/widgets');
    await second.fill('#new-folder', '/home/you/code/widgets');
    await second.click('#folder-save');
    await second.waitForFunction(() => document.getElementById('value-folder').textContent === '1 folder set');
    const folders = { 'acme/widgets': '/home/you/code/widgets' };
    assert.deepEqual(await stored(), { prompt: 'Look at {{pr_url}}', editor: 'vscode', link: '', folders });

    // no program is registered for the test's AI, and the row says what that means for the features
    await second.waitForFunction(() => document.getElementById('value-ai').textContent === 'Not found');
    assert.equal(await second.locator('#value-features').textContent(), 'Needs an AI');
    // from here as if it answered
    await second.evaluate(() => { self.PRR_AI_STATE = 'ready'; document.dispatchEvent(new CustomEvent('prr:ai')); });
    assert.equal(await second.locator('#value-features').textContent(), 'All on');
    assert.equal(await second.locator('#value-sounds').textContent(), 'For Improve with AI and Draft reply');
    await toggle(second, 'sounds');
    assert.equal(await second.locator('#sounds-help').innerText(), 'Describe how you write, for example “Short and friendly. Say why it matters.” It is saved on your computer and sent to your AI when it writes for you.');
    assert.equal(await second.locator('#sounds_like').getAttribute('maxlength'), '3000');
    await second.fill('#sounds_like', 'Short and friendly.');
    assert.equal(await second.locator('#sounds-count').innerText(), '19 of 3,000');
    await second.click('#sounds-save');
    await second.waitForFunction(() => document.getElementById('value-sounds').textContent === 'Short and friendly.');
    await toggle(second, 'features');
    assert.deepEqual([await second.isChecked('#improve'), await second.isChecked('#ask')], [true, true], 'on by default');
    await second.uncheck('#improve');
    await second.waitForFunction(() => document.getElementById('value-features').textContent === 'On: Ask AI, Draft reply with AI, Check with AI, Walkthrough, Picture');
    await second.uncheck('#walkthrough');
    assert.equal(await second.isDisabled('#picture'), true, 'no picture without the walkthrough');
    await second.check('#walkthrough');
    await second.waitForFunction(() => !document.getElementById('picture').disabled);
    assert.deepEqual(await stored(), { prompt: 'Look at {{pr_url}}', editor: 'vscode', link: '', folders, sounds_like: 'Short and friendly.', improve: false, walkthrough: true });
    const third = await openOptions(ctx, sb);
    assert.deepEqual([await third.inputValue('#sounds_like'), await third.isChecked('#improve'), await third.isChecked('#ask')], ['Short and friendly.', false, true]);
  } finally {
    await ctx.close();
  }
});

test('Conventions: each state, newest first, five at most; setup help for a missing and a broken commands file', { skip }, async () => {
  const sb = sandbox();
  const ctx = await H.launch('light');
  try {
    let page = await openOptions(ctx, sb);
    assert.match(await page.locator('#value-helper').innerText(), /^(Working|Needs attention), version /);
    assert.equal(await page.locator('#value-conventions').innerText(), 'No AI review yet');
    await toggle(page, 'conventions');
    assert.equal((await page.locator('#conventions li').innerText()).replace(/\n+/g, ' | '), 'No AI review yet | Run an AI review to see if your reviewer finds any');
    await advanced(page);
    assert.equal(await page.locator('#setup').isVisible(), true);
    assert.equal(await page.locator('#setup-broken').isHidden(), true, 'a file never written is not a warning');
    assert.match(await page.locator('#setup-why').innerText(), /^No AI reviewer is set up/);
    sb.commands('{');
    await toggle(page, 'helper');
    await page.click('#recheck');
    await page.waitForFunction(() => /cannot be read/.test(document.getElementById('setup-why').textContent));
    assert.match(await page.locator('#setup-broken').innerText(), /^The commands file cannot be read\. See Advanced/);
    sb.commands('{"review": ["true"]}');
    sb.review('counted', 'acme/app', 2, { state: 'used', count: 42 });
    sb.review('older', 'acme/app', 9, { state: 'none' });
    sb.review('uncounted', 'acme/web', 3, { state: 'used' });
    sb.review('none', 'acme/site', 4, { state: 'none' });
    sb.review('unloaded', 'acme/docs', 5, { state: 'not_loaded', note: 'docs/tests.md could not be read.' });
    sb.review('one', 'acme/one', 6, { state: 'used', count: 1 });
    sb.review('sixth', 'acme/six', 7, { state: 'none' });
    await page.close();
    page = await openOptions(ctx, sb);
    assert.equal(await page.locator('#setup').isHidden(), true);
    assert.equal(await page.locator('#value-conventions').innerText(), 'acme/app: 42 conventions checked, 2 days ago');
    await toggle(page, 'conventions');
    const lines = (await page.locator('#conventions li').allInnerTexts()).map((t) => t.replace(/\s*\n\s*/g, ' | '));
    assert.deepEqual(lines, ['acme/app | 42 conventions checked, 2 days ago', 'acme/web | Conventions checked, 3 days ago', 'acme/site | None set up. AI reviews still work',
      'acme/docs | Set up, but the last review could not read them | docs/tests.md could not be read.', 'acme/one | 1 convention checked, 6 days ago']);
  } finally {
    await ctx.close();
  }
});

test('the conventions guide the button opens is in this repository', () => {
  assert.ok(fs.existsSync(path.join(H.EXT, '..', 'docs', 'guides', 'conventions.md')));
});

test('the rows are in order, one column, evenly spaced, and fit 400px', { skip }, async () => {
  const sb = sandbox();
  sb.review('counted', 'acme/app', 2, { state: 'used', count: 42 });
  for (const scheme of ['light', 'dark']) {
    const ctx = await H.launch(scheme);
    try {
      const page = await openOptions(ctx, sb);
      await page.evaluate(() => { document.getElementById('ai-group').open = true; });
      assert.deepEqual(await page.locator('.opt-name').allInnerTexts(), ['Editor', 'Repository folders', 'Your AI', 'AI review prompt', 'Conventions', 'How your comments should sound', 'AI features', 'Your data', 'Helper']);
      for (const width of [900, 400]) {
        await page.setViewportSize({ width, height: 900 });
        for (const key of ['ai', 'prompt', 'conventions', 'sounds', 'features', 'editor', 'folder', 'data', 'helper']) {
          const head = page.locator('[aria-controls="panel-' + key + '"]');
          if (await head.getAttribute('aria-expanded') !== 'true') await head.click();
        }
        const found = await page.evaluate(() => [...document.querySelectorAll('.opt-panel')].map((panel) => {
          const box = panel.getBoundingClientRect();
          const title = panel.closest('.opt-item').querySelector('.opt-title').getBoundingClientRect();
          const inside = [...panel.querySelectorAll('input, textarea, button, p, ul, label')].map((n) => n.getBoundingClientRect()).filter((r) => r.width > 1);
          const lefts = [...panel.querySelectorAll('input, textarea, p, ul, label')].map((n) => n.getBoundingClientRect()).filter((r) => r.width > 1).map((r) => r.left);
          return { indent: lefts.length ? Math.min(...lefts) - title.left : 0, right: box.right - Math.max(...inside.map((r) => r.right)) };
        }));
        found.forEach((f) => { assert.ok(Math.abs(f.indent) < 1, 'lines up with the title: ' + f.indent); assert.ok(f.right >= 15.5, 'inside: ' + f.right); });
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
        await shot(page, 'preferences-all-' + scheme + '-' + width);
      }
    } finally { await ctx.close(); }
  }
});

test('preferences pass axe in light and dark', { skip }, async () => {
  for (const scheme of ['light', 'dark']) {
    const sb = sandbox();
    sb.review('counted', 'acme/app', 2, { state: 'used', count: 42 });
    sb.review('none', 'acme/site', 4, { state: 'none' });
    const ctx = await H.launch(scheme);
    try {
      const page = await openOptions(ctx, sb);
      await axe(page);
      await shot(page, 'preferences-' + scheme);
      await toggle(page, 'conventions');
      await axe(page);
      await shot(page, 'conventions-open-' + scheme);
      await toggle(page, 'prompt');
      await page.fill('#prompt', 'Review {pr_url}');
      await axe(page);
      const popup = await ctx.newPage();
      await popup.goto('chrome-extension://' + H.extensionId() + '/popup/popup.html');
      await popup.setViewportSize({ width: 360, height: 420 });
      await popup.waitForTimeout(800);
      await shot(popup, 'popup-' + scheme);
    } finally {
      await ctx.close();
    }
  }
});

test('the rows: a wrong link pattern is tied to its field, a long note stays one line, and buttons end at the right', { skip }, async () => {
  const sb = sandbox();
  const ctx = await H.launch('light');
  try {
    const page = await openOptions(ctx, sb);
    await page.setViewportSize({ width: 360, height: 800 });
    await toggle(page, 'editor');
    await page.selectOption('#editor', 'custom');
    await page.fill('#link', 'javascript:alert({path})');
    await page.press('#link', 'Enter');
    assert.equal(await page.getAttribute('#link', 'aria-invalid'), 'true');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'link');
    await page.fill('#link', 'myeditor://open?file={path}&line={line}');
    await page.press('#link', 'Enter');
    await page.waitForFunction(() => document.getElementById('link').getAttribute('aria-invalid') === 'false');
    await toggle(page, 'sounds');
    await page.fill('#sounds_like', 'Short and friendly. '.repeat(120));
    await page.click('#sounds-save');
    await page.waitForFunction(() => document.getElementById('sounds-saved').textContent === 'Saved.');
    assert.ok((await page.locator('#value-sounds').boundingBox()).height < 24);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true);
    assert.equal(await page.getByText('How your comments should sound', { exact: true }).count(), 1);
    assert.equal(await page.locator('.opt-lead, #helper-facts').count(), 0);
    assert.equal(await page.locator('#helper-status').isHidden(), true);
    await toggle(page, 'prompt');
    const [save, reset] = [await page.locator('#prompt-save').boundingBox(), await page.locator('#reset').boundingBox()];
    const field = await page.locator('#prompt').boundingBox();
    assert.ok(Math.abs(save.x + save.width - field.x - field.width) < 1, 'Save ends where the field ends');
    assert.equal(Math.round(save.x - reset.x - reset.width), 8);
  } finally { await ctx.close(); }
});

test('in forced colours a switch still looks different on and off', { skip }, async () => {
  const ctx = await H.launch('light');
  try {
    const page = await ctx.newPage();
    await page.emulateMedia({ forcedColors: 'active' });
    await page.goto('chrome-extension://' + H.extensionId() + '/popup/popup.html');
    await page.waitForSelector('.prrui-switch');
    const look = (on) => page.evaluate((checked) => {
      const node = document.querySelector('.prrui-switch');
      node.setAttribute('aria-checked', checked);
      const track = node.querySelector('.prrui-switch-track');
      track.style.transition = 'none';
      return [getComputedStyle(track).backgroundColor, getComputedStyle(node.querySelector('.prrui-switch-knob')).backgroundColor];
    }, String(on));
    const off = await look(false), on = await look(true);
    assert.notEqual(on[0], off[0]);
    assert.notEqual(off[1], off[0], 'the knob shows on its track');
  } finally { await ctx.close(); }
});

test('AI features say they need an AI until one can run', { skip }, async () => {
  const sb = sandbox();
  const ctx = await H.launch('light');
  try {
    const page = await openOptions(ctx, sb);
    await page.waitForFunction(() => document.getElementById('value-features').textContent === 'Needs an AI');
  } finally { await ctx.close(); }
});

test('with no helper the row says it is optional, and nothing asks for ./install', { skip }, async () => {
  const ctx = await H.launch('light');
  try {
    const page = await ctx.newPage();
    await page.addInitScript(() => { chrome.runtime.sendNativeMessage = (name, msg, cb) => cb({ v: 2, ok: false, state: 'host-missing' }); });
    await page.goto(URL);
    await page.waitForFunction(() => document.getElementById('value-helper').textContent === 'Not installed, optional');
    await toggle(page, 'helper');
    await shot(page, 'no-helper', 'main');
    assert.match(await page.locator('#panel-helper').innerText(), /it is optional\. How to install it/);
    assert.doesNotMatch(await page.locator('body').innerText(), /\.\/install|not answering/i);
    assert.equal(await page.locator('#advanced').isHidden(), true);
  } finally { await ctx.close(); }
});

test('Delete all data asks first, offers an export, then empties the browser store', { skip }, async () => {
  const ctx = await H.launch('light');
  try {
    const page = await openOptions(ctx, sandbox());
    await page.evaluate(() => chrome.storage.local.set({ 'prr.comments.acme/widgets#1': { schema: 1, comments: { PRRC_1: { status: 'improve' } } } }));
    await toggle(page, 'data');
    // the dialog's shadow root is closed: open the ones made from here on, to read its buttons
    await page.evaluate(() => { const real = Element.prototype.attachShadow; Element.prototype.attachShadow = function (o) { return real.call(this, Object.assign({}, o, { mode: 'open' })); }; });
    await page.click('#delete-data');
    const dialog = page.getByRole('alertdialog', { name: 'Delete all data?' });
    assert.equal(await dialog.getByRole('button', { name: 'Export first' }).count(), 1);
    await dialog.getByRole('button', { name: 'Cancel' }).click();
    assert.ok(Object.keys(await page.evaluate(() => chrome.storage.local.get(null))).length, 'Cancel keeps the data');
    await page.click('#delete-data');
    await dialog.getByRole('button', { name: 'Delete all data' }).click();
    await page.getByText('All data deleted.').waitFor();
    assert.equal(await page.evaluate(async () => (await chrome.storage.local.get('prr.comments.acme/widgets#1'))['prr.comments.acme/widgets#1']), undefined);
  } finally { await ctx.close(); }
});

test('a folder saved elsewhere while the page is open is neither lost nor hidden', { skip }, async () => {
  const sb = sandbox();
  const ctx = await H.launch('light');
  try {
    const page = await openOptions(ctx, sb);
    await page.evaluate(() => new Promise((done) => chrome.storage.local.set({ 'prr.settings': { folders: { 'acme/gadgets': '/home/you/code/gadgets' } } }, done)));
    await page.waitForFunction(() => document.getElementById('value-folder').textContent === '1 folder set');
    await toggle(page, 'folder');
    await page.fill('#new-repo', 'acme/widgets');
    await page.fill('#new-folder', '/home/you/code/widgets');
    await page.click('#folder-save');
    await page.waitForFunction(() => document.getElementById('value-folder').textContent === '2 folders set');
  } finally {
    await ctx.close();
  }
});

test('the helper’s AI buttons are shown by agreeing and hidden again by the same button', { skip }, async () => {
  const sb = sandbox();
  sb.commands('{"review": ["true"], "answer": ["true"]}');
  const ctx = await H.launch('light');
  try {
    const page = await openOptions(ctx, sb);
    const button = page.locator('#helper-ai');
    await page.evaluate(() => { document.querySelectorAll('details').forEach((d) => { d.open = true; }); });
    await toggle(page, 'helper');
    const reads = (words) => page.waitForFunction((w) => document.getElementById('helper-ai').textContent === w, words);
    await reads('Show the helper’s AI buttons on GitHub');
    await page.evaluate(() => self.PRR_SWITCH.agreeHelperAi());
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
    await toggle(page, 'helper');
    await reads('Hide the helper’s AI buttons on GitHub');
    await button.click();
    await reads('Show the helper’s AI buttons on GitHub');
    assert.equal(await page.evaluate(() => self.PRR_SWITCH.helperAiAgreed()), false);
  } finally {
    await ctx.close();
  }
});
