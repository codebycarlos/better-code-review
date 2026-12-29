// Retakes docs/images from the stories on their made-up data, dark theme, headless: node scripts/docs-pictures.ts [name ...]
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const tmp = require('../tests/browser/tmp.ts');
const { playwright, chromePath } = require('../tests/browser/harness.ts');

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'docs', 'images');
const SITE = 'https://stories.test/';
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };

// file name, story title, story, then: width, fixed height, the element the picture starts at and the one it ends at, a button to press
interface ShotOptions { from?: string; to?: string; press?: string; height?: number; width?: number; whole?: boolean; alone?: boolean; above?: number }
const card: ShotOptions = { from: 'section.file' };
// no helper and no AI: the pictures under "Only the extension"
const only: ShotOptions = { alone: true };
const onlyCard: ShotOptions = { ...card, ...only };
const SHOTS: [name: string, title: string, story: string, opts?: ShotOptions][] = [
  ['what-should-change', '5a/3 What should change', 'Filled', card],
  ['files-viewed-bar', '5a/4 Tracker', 'FilesViewed', only],
  ['status-submitted', '5a/1 Status', 'OpenMenu', only],
  ['submitted-progress-bar', '5a/4 Tracker', 'CommentsToAddress'],
  ['changes-since', 'New features/Changes since my review', 'OverviewOff', only],
  ['finish-warning', 'New features/Unsubmitted comments warning', 'OverviewOff', only],
  ['hide-copilot', 'Preferences', 'GitHubButtons', { height: 152, above: 16 }],
  ['status-menu', '5a/1 Comment blocks', 'SetStatusMenu', onlyCard],
  ['coming-back', '6 and 7/Replies and coming back', 'ActionsComingBack', { press: '.prr-page-actions .prr-copy > .prr-anchor > button' }],
  ['comment-menu', '5b/1 Improve with AI', 'ThreeDotsWithAi', card],
  ['comment', '5a/1 Comment blocks', 'StatusReady', onlyCard],
  ['comment-number', '5a/1 Comment blocks', 'YourPendingAiComment', card],
  ['copy-prompt', '5a/2 Top of the pull request', 'CopyPromptForCommentsOnThisPage', { alone: true, press: '.gh-header-actions .prr-copy > .prr-anchor > button' }],
  ['improve', '5b/1 Improve with AI', 'Suggestion', card],
  ['looks-addressed', '6 and 7/Replies and coming back', 'LooksAddressed'],
  ['panel', 'Side panel page', 'NotSubmittedNoHelper', { width: 360, height: 520 }],
  ['preferences', 'Preferences', 'NoHelper', { whole: true }],
  ['progress', 'New features/Next and previous comment', 'NewPendingAi', { to: '.gh-comment', from: '.gh-bar, [class*="Toolbar"], [class*="toolbar"]' }],
  ['reply-draft', '6 and 7/Replies and coming back', 'Draft'],
  ['review-row', 'Reviewers row', 'Reviewed', { width: 340 }],
  ['review-running', 'Reviewers row', 'Reviewing', { width: 340 }],
  ['side-panel', 'Side panel', 'Listed', { width: 360 }],
  ['submit-check', '5a/5 Submit review', 'NotAllReady', only],
  ['summary-points', '6 and 7/Replies and coming back', 'HiddenPoints'],
  ['tour', 'Side panel/Tour', 'StartWithCopyPrompt', { width: 360 }]
];

// runs in the page: the top and bottom of everything drawn, inside shadow roots and frames too
function edges([from, to]: (string | undefined)[]) {
  let top = Infinity, bottom = 0;
  const walk = (root: ParentNode, offset: number) => {
    for (const node of root.querySelectorAll('*')) {
      if (node.shadowRoot) walk(node.shadowRoot, offset);
      if (node.tagName === 'IFRAME') { walk((node as HTMLIFrameElement).contentDocument!, offset + node.getBoundingClientRect().top); continue; }
      const box = node.getBoundingClientRect();
      const style = node.ownerDocument.defaultView!.getComputedStyle(node);
      const drawn = [...node.childNodes].some((c) => c.nodeType === 3 && c.textContent!.trim()) ||
        /^(svg|input|textarea|button)$/i.test(node.tagName) || parseFloat(style.borderBottomWidth) > 0;
      if (!drawn || box.width < 2 || box.height < 2 || !node.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      top = Math.min(top, offset + box.top);
      bottom = Math.max(bottom, offset + box.bottom);
    }
  };
  walk(document.querySelector('#storybook-root')!, 0);
  const start = from && document.querySelector(from);
  const end = to && document.querySelector(to);
  return { top: start ? start.getBoundingClientRect().top : top, bottom: end ? end.getBoundingClientRect().bottom : bottom };
}

async function main() {
  const only = process.argv.slice(2);
  const site = tmp.mk('prr-stories-');
  execFileSync(path.join(ROOT, 'node_modules', '.bin', 'storybook'), ['build', '-o', site, '--quiet'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
  const index = JSON.parse(fs.readFileSync(path.join(site, 'index.json'), 'utf8')) as { entries: Record<string, { id: string; title: string; name: string; exportName?: string }> };
  const stories = Object.values(index.entries);
  const browser = await playwright.chromium.launch({ executablePath: chromePath, headless: true });
  try {
    for (const [name, title, story, opts = {}] of SHOTS.filter((s) => !only.length || only.includes(s[0]))) {
      const entry = stories.find((s) => s.title === title && s.exportName === story);
      const id = entry ? entry.id : stories.find((s) => s.title === title && s.name.replace(/ /g, '').toLowerCase() === story.toLowerCase())!.id;
      const width = opts.width || 800;
      const context = await browser.newContext({ viewport: { width, height: opts.height || 1400 }, deviceScaleFactor: 2, colorScheme: 'dark', reducedMotion: 'reduce' });
      await context.route('**/*', (route: import('playwright-core').Route) => {
        const url = new URL(route.request().url());
        const file = path.join(site, decodeURIComponent(url.pathname));
        if (!url.href.startsWith(SITE) || !fs.existsSync(file)) return route.abort();
        return route.fulfill({ path: file, contentType: TYPES[path.extname(file)] });
      });
      const page = await context.newPage();
      const errors: string[] = [];
      page.on('pageerror', (error: Error) => errors.push(error.message));
      await page.goto(SITE + 'iframe.html?viewMode=story&globals=theme:dark&id=' + id + (opts.alone ? '&alone=1' : ''));
      await page.waitForFunction(() => ['completed', 'finished'].includes((window as Window & { __STORYBOOK_PREVIEW__?: { currentRender?: { phase: string } } }).__STORYBOOK_PREVIEW__?.currentRender?.phase!));
      await page.waitForTimeout(1200);
      if (name === 'panel') await page.evaluate(() => { document.querySelector('iframe')!.style.width = '100%'; });
      if (opts.press) await page.locator(opts.press).click();
      // room above a section the story scrolled to, so its heading is not against the edge
      if (opts.above) await page.evaluate((by: number) => document.querySelector('iframe')!.contentWindow!.scrollBy(0, -by), opts.above);
      // the whole page in its frame: the frame and the window grow to it, so no card is cut off
      if (opts.whole) {
        const height = await page.evaluate(() => {
          const frame = document.querySelector('iframe')!;
          frame.style.height = '0';      // else a short page is as tall as its frame
          const tall = frame.contentDocument!.documentElement.scrollHeight;
          frame.style.height = tall + 'px';
          return Math.ceil(frame.getBoundingClientRect().top * 2 + tall);
        });
        await page.setViewportSize({ width, height });
      }
      let clip: { x: number; y: number; width: number; height: number } | undefined;
      if (!opts.height && !opts.whole) {
        const { top, bottom } = await page.evaluate(edges, [opts.from, opts.to]);
        const y = Math.max(0, Math.floor(top) - 16);
        clip = { x: 0, y, width, height: Math.ceil(bottom) + 16 - y };
      }
      await page.screenshot({ path: path.join(OUT, name + '.png'), clip, animations: 'disabled' });
      await context.close();
      // a story that threw is half drawn, and its picture would look like a real one
      if (errors.length) throw new Error(name + ': ' + errors.join('; '));
      console.log(name);
    }
  } finally { await browser.close(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
