// The "Your AI" row in Preferences with a fake native port in the service worker, then the whole way to providers/example,
// registered inside a throwaway browser profile only. Nothing reaches GitHub or a model. PRR_SHOTS: a folder for screenshots.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const tmp = require('./tmp.ts');
const H = require('./harness.ts');

const SHOTS = String(process.env.PRR_SHOTS ?? '');
const REPO = path.join(__dirname, '..', '..');
const URL = 'chrome-extension://' + H.extensionId() + '/options/options.html';
const AXE = String(process.env.PRR_AXE ?? path.join(REPO, 'extension', 'node_modules', 'axe-core', 'axe.min.js'));

// replaces connectNative in the service worker: what each does goes by the name
async function fakePorts(ctx: any) {
  await ctx.serviceWorkers()[0].evaluate(() => {
    self.asked = [];
    chrome.runtime.connectNative = (((name: any) => {
      let onMessage: any, onDisconnect: any;
      return {
        onMessage: { addListener: (fn: any) => { onMessage = fn; } },
        onDisconnect: { addListener: (fn: any) => { onDisconnect = fn; } },
        disconnect() {},
        postMessage(request: any) {
          self.asked.push([name.split('.').pop(), request.job]);
          const id = name.split('.').pop();
          const hello = { name: 'Fake <b>AI</b>', version: '2.1.0', jobs: ['improve', 'ask', 'telepathy'] };
          setTimeout(() => {
            if (id === 'claude') onMessage({ interface: 1, ok: true, output: hello });
            else if (id === 'codex') onMessage({ interface: 2, ok: true, output: hello });
            else onDisconnect();
          }, 20);
        },
        get error() { return { message: 'Specified native messaging host not found.' }; }
      };
    }) as any);
  });
}

async function openRow(ctx: any, init?: any) {
  const page = await ctx.newPage();
  if (init) await page.addInitScript(init);
  await page.goto(URL);
  await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
  return page;
}

const says = (page: import('playwright').Page, words: string) => page.waitForFunction((w: string) => document.getElementById('ai-status')!.textContent.includes(w), words);
const value = (page: import('playwright').Page) => page.locator('#value-ai').textContent();
async function connect(page: import('playwright').Page, name: string) {
  if (await page.locator('#ai-change').isVisible()) await page.click('#ai-change');
  if (name === 'Claude') await page.check('#ai-kind-claude');
  else if (name === 'Codex') await page.check('#ai-kind-codex');
  else { await page.check('#ai-kind-other'); await page.fill('#ai-name', name); }
  await page.click('#ai-connect');
}

test('Your AI: not connected, connected, wrong version, not found and Disconnect', { skip: H.skip }, async () => {
  const ctx = await H.launch('light', 'none');
  try {
    await fakePorts(ctx);
    const page = await openRow(ctx);
    assert.equal(await value(page), 'Not connected');
    assert.equal(await page.locator('#ai-disconnect').isHidden(), true);
    assert.deepEqual(await ctx.serviceWorkers()[0].evaluate(() => self.asked), [], 'nothing is asked until a name is connected');
    assert.equal(await page.locator('#ai-extension').textContent(), H.extensionId());

    await connect(page, 'not a name!');
    await says(page, 'only letters, digits and _');

    await connect(page, 'Claude');
    await says(page, 'Connected to Fake <b>AI</b>, version 2.1.0. It can: improve a comment, answer a question.');
    assert.equal(await value(page), 'Connected to Fake <b>AI</b>');
    assert.equal(await page.locator('#ai-status b').count(), 0, 'what a provider says is text');
    assert.equal((await page.locator('#ai-row').innerText()).split(/[ \n\t]+/).join(' '), 'Fake <b>AI</b> 2.1.0 Connected Change');
    assert.equal(await page.locator('#ai-connect').isVisible(), false);
    if (fs.existsSync(AXE)) {
      // a toast still fading in or out reads as low contrast
      await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect!.getTiming().iterations === Infinity));
      await page.evaluate(fs.readFileSync(AXE, 'utf8'));
      assert.deepEqual(await page.evaluate(async () => (await window.axe.run(document)).violations.map((v: any) => v.id)), []);
    }
    if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.locator('[aria-labelledby="h-ai"]').screenshot({ path: path.join(SHOTS, 'your-ai.png') }); }

    await page.reload();
    await page.waitForFunction(() => document.getElementById('value-ai')!.textContent.startsWith('Connected to'));
    assert.equal(await page.locator('#ai-kind-claude').isChecked(), true);
    assert.equal(await page.locator('#ai-commands code').last().textContent(), '/better-code-review:setup ' + H.extensionId());

    await page.click('#ai-change');
    await page.check('#ai-kind-codex');
    assert.match(await page.locator('#ai-codex code').first().innerText(), new RegExp('^git clone .*/providers/codex/setup\\.py ' + H.extensionId() + '$'));
    assert.equal(await page.locator('#ai-claude').isVisible(), false);
    await connect(page, 'Codex');
    await says(page, 'Wrong version.');
    assert.equal(await value(page), 'Wrong version');

    await connect(page, 'my_provider');
    await says(page, 'Not found. Nothing on this computer is registered for my_provider.');
    assert.equal(await value(page), 'Wrong version', 'a name nothing answers to is not saved');

    await page.click('#ai-disconnect');
    await page.waitForFunction(() => document.getElementById('value-ai')!.textContent === 'Not connected');
    assert.equal(await page.locator('#ai-name').inputValue(), '');
    assert.equal(await page.locator('#ai-disconnect').isHidden(), true);
  } finally { await ctx.close(); }
});

test('Your AI: Copy prompt gives one prompt that points at the interface and carries the extension id', { skip: H.skip }, async () => {
  const ctx = await H.launch('light', 'none');
  try {
    await fakePorts(ctx);
    const page = await openRow(ctx, () => {
      navigator.clipboard.writeText = async (text: string) => { if ((window as any).refuse) throw new Error('refused'); (window as any).copied = text; };
    });
    assert.equal(await page.locator('#ai-prompt').isVisible(), false, 'only for an AI of your own');
    await page.check('#ai-kind-other');
    await page.focus('#ai-prompt');
    await page.keyboard.press('Enter');
    await page.getByText('Prompt copied.').first().waitFor();
    const copied = await page.evaluate(() => (window as any).copied);
    assert.ok(copied.includes(H.extensionId()));
    for (const file of copied.match(/interface\/\w+\.\w+/g)) assert.ok(fs.existsSync(path.join(REPO, file)), file);
    assert.ok(copied.includes('interface/INTERFACE.md'));
    assert.deepEqual(await ctx.serviceWorkers()[0].evaluate(() => self.asked), [], 'copying connects nothing');
    if (fs.existsSync(AXE)) {
      // the toast is still fading in
      await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
      await page.evaluate(fs.readFileSync(AXE, 'utf8'));
      assert.deepEqual(await page.evaluate(async () => (await window.axe.run(document)).violations.map((v: any) => v.id)), []);
    }
    await page.evaluate(() => { (window as any).refuse = true; });
    await page.click('#ai-prompt');
    await page.getByText('Could not copy. Try again.').first().waitFor();
  } finally { await ctx.close(); }
});

test('Your AI: Chrome is asked from the click, and a refusal connects nothing', { skip: H.skip }, async () => {
  const ctx = await H.launch('dark', 'none');
  try {
    await fakePorts(ctx);
    const page = await openRow(ctx, () => {
      chrome.permissions.request = async (wanted) => { window.wanted = [wanted, navigator.userActivation.isActive]; return false; };
    });
    await connect(page, 'Claude');
    await says(page, 'Chrome did not allow it, so nothing was connected.');
    assert.deepEqual(await page.evaluate(() => window.wanted), [{ permissions: ['nativeMessaging'] }, true]);
    assert.equal(await value(page), 'Not connected');
    assert.deepEqual(await ctx.serviceWorkers()[0].evaluate(() => self.asked), []);
  } finally { await ctx.close(); }
});

test('as shipped, without the permission: Preferences asks nothing of this computer and nags about nothing', { skip: H.skip }, async () => {
  const profile = tmp.mk('prr-profile-');
  const ext = H.copyExtension({ asShipped: true });
  const ctx = await H.playwright.chromium.launchPersistentContext(profile, { executablePath: H.chromePath, headless: false, args: ['--headless=new', '--disable-extensions-except=' + ext, '--load-extension=' + ext] });
  try {
    if (!ctx.serviceWorkers().length) await ctx.waitForEvent('serviceworker', { timeout: 15000 });
    await H.agree(ctx);
    const page = await openRow(ctx);
    const manifest = await page.evaluate(() => chrome.runtime.getManifest());
    if (!manifest.optional_permissions) return;    // only once the permission is optional
    assert.equal(await value(page), 'Not connected');
    assert.equal(await page.locator('#helper-label .opt-state-word').innerText(), 'Not allowed yet');
    assert.match(await page.locator('#helper-status').innerText(), /^First, let the extension talk to the helper\./);
    assert.equal(await page.locator('#recheck').isVisible(), false, 'there is nothing to check yet');
    await page.waitForFunction(() => document.getElementById('value-file')!.textContent === 'Needs the helper');
  } finally { await ctx.close(); }
});

test('end to end: the service worker, native messaging and providers/example', { skip: H.skip || (process.platform === 'win32' && 'a shell script starts the example') }, async () => {
  const profile = tmp.mk('prr-profile-');
  const ext = H.copyExtension();
  const hosts = path.join(profile, 'NativeMessagingHosts');
  fs.mkdirSync(hosts);
  const program = path.join(tmp.mk('prr-host-'), 'host.sh');
  const python = require('node:child_process').execFileSync('python3', ['-c', 'import sys; print(sys.executable)']).toString().trim();
  fs.writeFileSync(program, '#!/bin/sh\nexec "' + python + '" -I "' + path.join(REPO, 'providers', 'example', 'provider.py') + '"\n', { mode: 0o755 });
  const registration = JSON.parse(fs.readFileSync(path.join(REPO, 'providers', 'example', 'com.better_code_review.example.json'), 'utf8'));
  Object.assign(registration, { path: program, allowed_origins: ['chrome-extension://' + H.extensionId() + '/'] });
  fs.writeFileSync(path.join(hosts, registration.name + '.json'), JSON.stringify(registration));
  const ctx = await H.playwright.chromium.launchPersistentContext(profile, { executablePath: H.chromePath, headless: false, args: ['--headless=new', '--disable-extensions-except=' + ext, '--load-extension=' + ext] });
  try {
    if (!ctx.serviceWorkers().length) await ctx.waitForEvent('serviceworker', { timeout: 15000 });
    await H.agree(ctx);
    const page = await openRow(ctx);
    await connect(page, 'example');
    await says(page, 'Connected to Tidy spaces, version 1.0.0. It can: improve a comment.');

    // from the content script's side of a pull request page
    const url = 'https://github.com/acme/app/pull/12';
    const github = await ctx.newPage();
    await github.route('https://github.com/**', (route: import('playwright').Route) => route.fulfill({ contentType: 'text/html', body: '<!doctype html><title>pull</title>' }));
    await github.goto(url);
    const cdp = await ctx.newCDPSession(github);
    const worlds: any = [];
    cdp.on('Runtime.executionContextCreated', (e: any) => worlds.push(e.context));
    await cdp.send('Runtime.enable');
    await github.waitForTimeout(500);
    const world = worlds.find((w: any) => w.origin === 'chrome-extension://' + H.extensionId());
    assert.ok(world, 'the content script runs on the page');
    const send = async (msg: any) => (await cdp.send('Runtime.evaluate', { contextId: world.id, awaitPromise: true, returnByValue: true,
      expression: 'chrome.runtime.sendMessage(' + JSON.stringify(Object.assign({ v: 2 }, msg)) + ')' })).result.value;

    const started = await send({ type: 'ai.improve', input: { pr: { url }, comments: [{ key: 'a', thread: [{ author: 'sam', mine: true, body: 'Reset   the  `total`   here.' }] }] } });
    assert.equal(started.ok, true, JSON.stringify(started));
    let got = started;
    for (let i = 0; i < 50 && got.state !== 'done'; i++) { await github.waitForTimeout(100); got = await send({ type: 'ai.job', job: started.job }); }
    assert.deepEqual(got.result, { ok: true, output: { results: [{ key: 'a', text: 'Reset the `total` here.' }] } });
    assert.equal((await send({ type: 'ai.ask', input: { pr: { url }, request: 'Why?', comments: [{ key: 'a', thread: [{ author: 'sam', mine: true, body: 'x' }] }] } })).state, 'unsupported');
  } finally { await ctx.close(); }
});
