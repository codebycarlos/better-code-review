// Replay tour in Preferences, pressed once, with Chrome's real side panel. Other panels may be open, and each hears the request.
const test = require('node:test');
const assert = require('node:assert');
const H = require('./harness.ts');
import type { BrowserContext, Page } from 'playwright';

const skip = H.skip;
const BASE = 'chrome-extension://' + H.extensionId() + '/';
const PREFERENCES = BASE + 'options/options.html';
const OTHER = BASE + 'consent/consent.html';

type Panel = { tab: number; visible: boolean; tour: boolean };
const panels = (page: Page): Promise<Panel[]> => page.evaluate(() => chrome.extension.getViews()
  .filter((view) => view.location.pathname === '/panel/panel.html' && view.document.readyState === 'complete')
  .map((view) => ({ tab: Number(new URLSearchParams(view.location.search).get('tab')), visible: view.document.visibilityState === 'visible', tour: !!view.document.querySelector('.tour') })));
const tabOf = (page: Page) => page.evaluate(async () => (await chrome.tabs.getCurrent())!.id!);

async function until(page: Page, what: string, right: (all: Panel[]) => boolean) {
  let all: Panel[] = [];
  for (let i = 0; i < 50; i++) {
    all = await panels(page);
    if (right(all)) return;
    await page.waitForTimeout(100);
  }
  assert.fail(what + ': ' + JSON.stringify(all));
}

// Opens the panel beside a page with a real press, as Chrome asks for one
async function openPanel(page: Page) {
  await page.evaluate(async () => {
    const tabId = (await chrome.tabs.getCurrent())!.id!;
    const button = document.createElement('button');
    button.id = 'open-panel';
    button.textContent = 'Open';
    button.style.cssText = 'position:fixed;top:0;left:0;z-index:9999';
    button.onclick = () => { chrome.sidePanel.open({ tabId }); };
    document.body.append(button);
  });
  await page.locator('#open-panel').click();
  const tab = await tabOf(page);
  await until(page, 'the panel opens', (all) => all.some((p) => p.tab === tab));
  await page.evaluate(() => document.getElementById('open-panel')!.remove());
}

async function goTo(ctx: BrowserContext, url: string) {
  const page = await ctx.newPage();
  await page.goto(url);
  return page;
}

// One press: the tour is in the panel of the Preferences tab, and in no other
async function pressOnce(page: Page) {
  await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
  await page.locator('#replay-tour').click();
  const tab = await tabOf(page);
  await until(page, 'the tour starts beside Preferences', (all) => all.some((p) => p.tab === tab && p.visible && p.tour));
  // time for another panel to take it as well
  await page.waitForTimeout(500);
  assert.deepEqual((await panels(page)).filter((p) => p.tour).map((p) => p.tab), [tab]);
  await page.locator('.prrui-toast[data-open] .prrui-toast-text').getByText('The tour is in the side panel.', { exact: true }).waitFor();
  assert.deepEqual(await page.evaluate(() => chrome.storage.local.get('prr.tour')), {}, 'the request is used up');
}

async function run(t: any, body: (ctx: BrowserContext) => Promise<void>) {
  const ctx = await H.launch('light');
  t.after(() => ctx.close());
  await body(ctx);
}

test('no panel is open, and the service worker is asleep', { skip }, (t: any) => run(t, async (ctx) => {
  const page = await goTo(ctx, PREFERENCES);
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('ServiceWorker.enable');
  await cdp.send('ServiceWorker.stopAllWorkers');
  await pressOnce(page);
}));

test('the panel of the Preferences tab is open already, and a second press starts the tour again', { skip }, (t: any) => run(t, async (ctx) => {
  const page = await goTo(ctx, PREFERENCES);
  await openPanel(page);
  await pressOnce(page);
  await page.evaluate(() => {
    const panel = chrome.extension.getViews().find((view) => view.document.querySelector('.tour'))!;
    Array.from(panel.document.querySelectorAll<HTMLElement>('.tour button')).find((b) => b.textContent === 'Skip tour')!.click();
  });
  await until(page, 'the tour is skipped', (all) => all.every((p) => !p.tour));
  await pressOnce(page);
}));

test('a panel is open on another tab', { skip }, (t: any) => run(t, async (ctx) => {
  await openPanel(await goTo(ctx, OTHER));
  await pressOnce(await goTo(ctx, PREFERENCES));
}));

test('Preferences was opened with the button in the panel', { skip }, (t: any) => run(t, async (ctx) => {
  const other = await goTo(ctx, OTHER);
  await openPanel(other);
  const [page] = await Promise.all([ctx.waitForEvent('page'), other.evaluate(() => {
    chrome.extension.getViews().find((view) => view.location.pathname === '/panel/panel.html')!.document.getElementById('preferences')!.click();
  })]);
  await pressOnce(page);
}));

test('a panel is open in another window', { skip }, (t: any) => run(t, async (ctx) => {
  const page = await goTo(ctx, PREFERENCES);
  const [other] = await Promise.all([ctx.waitForEvent('page'), page.evaluate(async (url: string) => { await chrome.windows.create({ url }); }, OTHER)]);
  await other.waitForLoadState();
  await openPanel(other);
  await pressOnce(page);
}));

test('a tab without a panel of its own is given one for the tour', { skip }, (t: any) => run(t, async (ctx) => {
  const page = await goTo(ctx, PREFERENCES);
  await page.waitForFunction(() => document.documentElement.dataset.ready === 'true');
  await page.evaluate(async () => { await chrome.sidePanel.setOptions({ tabId: (await chrome.tabs.getCurrent())!.id!, path: 'panel/panel.html', enabled: true }); });
  await page.locator('#replay-tour').click();
  const own = await tabOf(page);
  await until(page, 'the tour starts', (all) => all.some((p) => p.tab === own && p.visible && p.tour));
}));

test('the tour due after agreeing waits for a panel on screen', { skip }, (t: any) => run(t, async (ctx) => {
  const other = await goTo(ctx, OTHER);
  await openPanel(other);
  const page = await goTo(ctx, PREFERENCES);
  const tab = await tabOf(other);
  await page.evaluate(() => chrome.storage.local.set({ 'prr.tour': 'due' }));
  await page.waitForTimeout(800);
  const left = (await panels(page)).find((p) => p.tab === tab);
  assert.equal(left && left.tour, false, 'the panel of a tab in the background leaves it');
}));
