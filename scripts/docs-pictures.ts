// Retakes every picture in the README and docs/ from the stories on their made-up data, in light and dark, headless.
// All of them, the store's in store/images included: npm run pictures. Some: npm run pictures -- improve readme/hero
// --check takes nothing: it fails if a page shows a picture that is not made here, or one made here is not shown. npm test runs it.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { Browser, Page } from 'playwright';

const require = createRequire(import.meta.url);

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'docs', 'images');
const SITE = 'https://stories.test/';
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png' };
const THEMES = ['light', 'dark'] as const;
type Theme = typeof THEMES[number];
const SCALE = 2;
const AT_ONCE = 8;
// so the same page is drawn to the same pixels every time
const STEADY = ['--disable-gpu', '--disable-partial-raster', '--disable-skia-runtime-opts', '--disable-lcd-text', '--force-color-profile=srgb'];

// from and to: the elements the picture starts and ends at. crop: only as wide as `from`, with this much room around it.
// tallest: where a long story stops. press: a button to press first. whole: the whole page in its frame.
interface ShotOptions { from?: string; to?: string; crop?: number; tallest?: number; press?: string | string[]; hover?: string; height?: number; width?: number; whole?: boolean; alone?: boolean; above?: number }
type Story = [title: string, story: string, opts?: ShotOptions];
const card: ShotOptions = { from: 'section.file' };
// no helper and no agent: what the extension shows on its own
const only: ShotOptions = { alone: true };
const onlyCard: ShotOptions = { ...card, ...only };
const SHOTS: [name: string, ...story: Story][] = [
  ['changes-since-narrow', 'New features/Changes since my review', 'OverviewOff', { ...only, width: 420 }],
  ['files-viewed-bar-narrow', '5a/4 Tracker', 'FilesViewed', { ...only, width: 420 }],
  ['submit-check-narrow', '5a/5 Submit review', 'NotAllReady', { ...only, width: 360 }],
  ['drafting', '5b/1 Edit', 'DraftingNeutral', card],
  ['drafting-narrow', '5b/1 Edit', 'DraftingNeutral', { ...card, width: 360 }],
  ['agent-menu', '5b/1 Edit', 'TheirSparkleMenu', card],
  ['agent-menu-narrow', '5b/1 Edit', 'TheirSparkleMenu', { ...card, width: 360 }],
  ['annotate-alone', '5a/3 Annotations', 'HighlightEditor', onlyCard],
  ['annotate-alone-narrow', '5a/3 Annotations', 'HighlightEditor', { ...onlyCard, width: 360 }],
  ['comment-narrow', '5a/1 Comment blocks', 'StatusReady', { ...onlyCard, width: 360 }],
  ['drafted-reply', '5b/1 Edit', 'DraftedReply', card],
  ['drafted-reply-narrow', '5b/1 Edit', 'DraftedReply', { ...card, width: 360 }],
  ['status-menu-narrow', '5a/1 Comment blocks', 'SetStatusMenu', { ...onlyCard, width: 360 }],
  ['annotations', '5a/3 Annotations', 'Highlighted', card],
  ['files-viewed-bar', '5a/4 Tracker', 'FilesViewed', only],
  ['status-submitted', '5a/1 Status', 'OpenMenu', only],
  ['submitted-progress-bar', '5a/4 Tracker', 'CommentsToAddress'],
  ['changes-since', 'New features/Changes since my review', 'OverviewOff', only],
  ['finish-warning', 'New features/Unsubmitted comments warning', 'OverviewOff', only],
  ['hide-copilot', 'Preferences', 'GitHubButtons', { height: 128, above: 16 }],
  ['status-menu', '5a/1 Comment blocks', 'SetStatusMenu', onlyCard],
  ['coming-back', '6 and 7/Replies and coming back', 'ActionsComingBack', {}],
  ['comment-menu', '5b/1 Edit', 'CommentMenu', { ...card, to: '.gh-action-menu', hover: '[data-prr-item="editor"]' }],
  ['comment', '5a/1 Comment blocks', 'StatusReady', onlyCard],
  ['comment-number', '5a/1 Comment blocks', 'YourPendingAiComment', card],
  ['comment-ai', '5a/1 Comment blocks', 'WithAgent', card],
  ['comment-copy-prompt', '5a/1 Comment blocks', 'ButtonsCopyPrompt', card],
  ['copy-prompt', '5a/2 Top of the pull request', 'CopyPromptForCommentsOnThisPage', { alone: true, press: '.gh-header-actions .prr-agent-button' }],
  ['improve', '5b/1 Edit', 'Edited', card],
  ['looks-addressed', '6 and 7/Replies and coming back', 'LooksAddressed'],
  ['panel', 'Side panel page', 'NotSubmittedNoHelper', { width: 360, height: 580 }],
  ['preferences', 'Preferences', 'NoHelper', { whole: true }],
  ['progress', 'New features/Next and previous comment', 'NewPendingAi', { to: '.gh-comment', from: '.gh-bar, [class*="Toolbar"], [class*="toolbar"]' }],
  ['review-row', 'Reviewers row', 'Reviewed', { width: 340 }],
  ['review-running', 'Reviewers row', 'Reviewing', { width: 340 }],
  ['side-panel', 'Side panel', 'Listed', { width: 360 }],
  ['submit-check', '5a/5 Submit review', 'NotAllReady', only],
  ['summary-points', '6 and 7/Replies and coming back', 'HiddenPoints'],
  ['tour', 'Tour', 'RunAnAgentReview', { width: 1040 }]
];

// The README's pictures: stories laid on a green backdrop.
// Each panel has its place on the 880 wide backdrop, which ends below the lowest panel, or at `height` to run off the bottom.
interface Panel { x: number; y: number; story: Story }
interface Scene { height?: number; panels: Panel[] }
const WIDE = 880, BELOW = 28;
const box = (width: number, more?: ShotOptions): ShotOptions => ({ from: 'section.file', crop: 12, width, ...more });
const page = (width: number, tallest: number): ShotOptions => ({ from: '.gh-header-show', crop: 0, width, tallest, alone: true });
const SCENES: Record<string, Scene> = {
  hero: { height: 1042, panels: [{ x: 72, y: 44, story: ['New features/Next and previous comment', 'NewPendingHero', { ...page(768, 1104), alone: false, press: ['mark[data-prr-ann]', '.gh-thread .prr-agent-button'] }] }] },
  reply: { panels: [{ x: 120, y: 28, story: ['5a/1 Comment blocks', 'OthersCommentWithAgent', box(640)] }] },
  track: { panels: [
    { x: 24, y: 28, story: ['5a/1 Comment blocks', 'SetStatusMenu', box(420)] },
    { x: 464, y: 110, story: ['5a/5 Submit review', 'NotAllReady', { from: '.gh-box', crop: 6, width: 420 }] }] },
  annotate: { panels: [{ x: 104, y: 36, story: ['5a/3 Annotations', 'HighlightEditor', box(680)] }] },
  address: { height: 430, panels: [
    { x: 20, y: 28, story: ['5a/2 Top of the pull request', 'CopyPromptForCommentsOnThisPage', { from: '.gh-page', crop: 0, width: 420, tallest: 420, press: '.gh-header-actions .prr-agent-button' }] },
    { x: 456, y: 170, story: ['6 and 7/Replies and coming back', 'HiddenPoints', { from: '.prr-ai-box', crop: 8, width: 420 }] }] },
  since: { panels: [{ x: 132, y: 40, story: ['New features/Changes since my review', 'OverviewOff', page(648, 270)] }] },
  'ai-review': { panels: [
    { x: 30, y: 130, story: ['Reviewers row', 'Reviewed', { from: '#storybook-root > *', to: '#storybook-root > *', crop: 0, width: 288 }] },
    { x: 332, y: 28, story: ['5a/1 Comment blocks', 'YourPendingAiComment', box(540)] }] },
  improve: { panels: [{ x: 84, y: 28, story: ['5b/1 Edit', 'Edited', box(720)] }] },
  follow: { panels: [{ x: 180, y: 28, story: ['6 and 7/Replies and coming back', 'LooksAddressed', box(520)] }] }
};
const README = 'readme/';
const NAMES = [...SHOTS.map(([name]) => name), ...Object.keys(SCENES).map((name) => README + name)];
const fileOf = (name: string, theme: Theme) => name + '-' + theme + '.png';

// runs in the page: the box of everything drawn, inside shadow roots and frames too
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
  const start = from && document.querySelector(from)?.getBoundingClientRect();
  const end = to && document.querySelector(to)?.getBoundingClientRect();
  if ((from && !start) || (to && !end)) throw new Error('nothing matches ' + (start ? to : from));
  return { left: start ? start.left : 0, right: start ? start.right : innerWidth, top: start ? start.top : top, bottom: end ? end.bottom : bottom };
}

let site = '';
let stories: { id: string; title: string; name: string; exportName?: string }[] = [];

async function open(browser: Browser, theme: Theme, width: number, height: number) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: SCALE, colorScheme: theme, reducedMotion: 'reduce', locale: 'en-GB', timezoneId: 'UTC' });
  await context.route('**/*', (route) => {
    const url = new URL(route.request().url());
    const file = path.join(site, decodeURIComponent(url.pathname));
    if (!url.href.startsWith(SITE) || !fs.existsSync(file)) return route.abort();
    return route.fulfill({ path: file, contentType: TYPES[path.extname(file)] });
  });
  return { context, page: await context.newPage() };
}

// runs in the page: what is drawn and where, inside shadow roots and frames too
function drawing() {
  const out: unknown[] = [];
  const walk = (root: ParentNode) => {
    for (const node of root.querySelectorAll('*')) {
      const { x, y, width, height } = node.getBoundingClientRect();
      out.push(node.tagName, node.className, x, y, width, height, node.childElementCount ? '' : node.textContent);
      if (node.shadowRoot) walk(node.shadowRoot);
      if (node.tagName === 'IFRAME') walk((node as HTMLIFrameElement).contentDocument!);
    }
  };
  walk(document);
  return document.fonts.status + out.join();
}

// a story is ready once nothing in it has moved for half a second
async function settled(page: Page) {
  let last = '', same = 0;
  for (let i = 0; i < 100; i++) {
    const now = await page.evaluate(drawing);
    same = now === last ? same + 1 : 0;
    if (same === 5) return;
    last = now;
    await page.waitForTimeout(100);
  }
  throw new Error('the story never stopped changing');
}

async function shoot(browser: Browser, theme: Theme, [title, story, opts = {}]: Story) {
  const entry = stories.find((s) => s.title === title && s.exportName === story) ||
    stories.find((s) => s.title === title && s.name.replace(/ /g, '').toLowerCase() === story.toLowerCase());
  if (!entry) throw new Error('no story ' + title + ', ' + story);
  const width = opts.width || 800;
  const { context, page } = await open(browser, theme, width, opts.height || 1400);
  try {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.clock.setFixedTime(new Date('2026-01-05T10:00:00Z'));      // so "2 hours ago" never moves on
    await page.goto(SITE + 'iframe.html?viewMode=story&new=1&globals=files:new;theme:' + theme + '&id=' + entry.id + (opts.alone ? '&alone=1' : ''));
    await page.waitForFunction(() => ['completed', 'finished'].includes((window as Window & { __STORYBOOK_PREVIEW__?: { currentRender?: { phase: string } } }).__STORYBOOK_PREVIEW__?.currentRender?.phase!));
    await settled(page);
    for (const one of [opts.press || []].flat()) await page.locator(one).click();
    if (opts.hover) await page.locator(opts.hover).hover({ timeout: 5000 });
    // room above a section the story scrolled to, so its heading is not against the edge
    if (opts.above) await page.evaluate((by: number) => document.querySelector('iframe')!.contentWindow!.scrollBy(0, -by), opts.above);
    // a page in a frame fills the picture
    if (opts.height) await page.evaluate(() => { document.querySelector('iframe')!.style.width = '100%'; });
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
    await settled(page);
    if (!opts.height && !opts.whole) {
      const { left, right, top, bottom } = await page.evaluate(edges, [opts.from, opts.to]);
      const room = opts.crop ?? 16;
      const x = opts.crop === undefined ? 0 : Math.max(0, Math.floor(left) - room);
      const y = Math.max(0, Math.floor(top) - room);
      const wide = opts.crop === undefined ? width : Math.min(width, Math.ceil(right) + room) - x;
      clip = { x, y, width: wide, height: Math.min(opts.tallest || Infinity, Math.ceil(bottom) + room - y) };
    }
    const png = await page.screenshot({ clip, animations: 'disabled' });
    // a story that threw is half drawn, and its picture would look like a real one
    if (errors.length) throw new Error(errors.join('; '));
    return png;
  } finally { await context.close(); }
}

const COLOURS = { light: ['#cce3ce', '#e5f1e2', '#c5dfc8', '#b0d5b7'], dark: ['#0f2a19', '#112d1b', '#153822', '#1b472b'] };

// a diff with its words blanked out. The same name always draws the same lines.
function backdrop(name: string, [, , line, changed]: string[]) {
  let seed = [...name].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) >>> 0, 7);
  const next = (from: number, to: number) => { seed = (seed * 1664525 + 1013904223) >>> 0; return from + Math.floor((seed / 2 ** 32) * (to - from)); };
  let bars = '';
  for (let y = 16; y < 700; y += 38) {
    const fill = next(0, 5) === 0 ? changed : line;
    for (let x = 24 + 34 * next(0, 4), end = next(320, 860); x < end;) {
      const wide = Math.min(next(40, 170), 856 - x);
      if (wide > 20) bars += `<rect x="${x}" y="${y}" width="${wide}" height="14" rx="7" fill="${fill}"/>`;
      x += wide + 14;
    }
  }
  return `<svg width="${WIDE}" height="700" aria-hidden="true">${bars}</svg>`;
}

async function compose(browser: Browser, theme: Theme, name: string, { height, panels }: Scene) {
  const pngs = await Promise.all(panels.map((panel) => shoot(browser, theme, panel.story)));
  // a PNG keeps its size at bytes 16 to 23
  const size = pngs.map((png) => ({ width: png.readUInt32BE(16) / SCALE, height: png.readUInt32BE(20) / SCALE }));
  const tall = height || Math.max(...panels.map((panel, i) => panel.y + size[i]!.height)) + BELOW;
  const colours = COLOURS[theme];
  const { context, page } = await open(browser, theme, WIDE, Math.ceil(tall));
  try {
    await page.setContent(`<!doctype html><style>
      body { margin: 0; }
      main { position: relative; height: ${tall}px; overflow: hidden; border-radius: 16px; background: linear-gradient(160deg, ${colours[0]}, ${colours[1]}); }
      svg { position: absolute; }
      img { position: absolute; border-radius: 12px; box-shadow: 0 0 0 1px ${theme === 'dark' ? '#ffffff26' : '#1f23281f'}, 0 12px 28px ${theme === 'dark' ? '#00000080' : '#1f23282e'}; }
      </style><main>${backdrop(name, colours)}${panels.map(({ x, y }, i) =>
      `<img style="left:${x}px;top:${y}px;width:${size[i]!.width}px" src="data:image/png;base64,${pngs[i]!.toString('base64')}">`).join('')}</main>`);
    await page.evaluate(() => Promise.all([...document.images].map((image) => image.decode())));
    return await page.screenshot({ omitBackground: true });
  } finally { await context.close(); }
}

async function take(names: string[]) {
  const started = Date.now();
  const tmp = require('../tests/browser/tmp.ts');
  const { playwright, chromePath } = require('../tests/browser/harness.ts') as { playwright: typeof import('playwright'); chromePath: string };
  site = tmp.mk('prr-stories-');
  execFileSync(path.join(ROOT, 'node_modules', '.bin', 'storybook'), ['build', '--test', '-o', site, '--quiet'], { cwd: ROOT, stdio: ['ignore', 'ignore', 'inherit'] });
  stories = Object.values(JSON.parse(fs.readFileSync(path.join(site, 'index.json'), 'utf8')).entries);
  fs.mkdirSync(path.join(OUT, README), { recursive: true });
  const browser = await playwright.chromium.launch({ executablePath: chromePath, headless: true, args: STEADY });
  const jobs = names.flatMap((name) => THEMES.map((theme) => ({ name, theme })));
  const count = jobs.length;
  const worker = async () => {
    for (let job = jobs.shift(); job; job = jobs.shift()) {
      const { name, theme } = job;
      try {
        const shot = SHOTS.find((s) => s[0] === name);
        const scene = name.slice(README.length);
        const png = shot ? await shoot(browser, theme, [shot[1], shot[2], shot[3]]) : await compose(browser, theme, scene, SCENES[scene]!);
        fs.writeFileSync(path.join(OUT, fileOf(name, theme)), png);
      } catch (error) { jobs.length = 0; throw new Error(name + ', ' + theme, { cause: error }); }
    }
  };
  const done = await Promise.allSettled(Array.from({ length: AT_ONCE }, worker));
  await browser.close();
  const failed = done.find((d) => d.status === 'rejected');
  if (failed) throw failed.reason;
  console.log(count + ' pictures in ' + ((Date.now() - started) / 1000).toFixed(1) + 's');
}

// every picture a Markdown page shows, as a path from the top of the repository
function shown() {
  const pages = (fs.readdirSync(ROOT, { recursive: true }) as string[]).filter((f) => f.endsWith('.md') && !/(^|\/)(node_modules|\.git|release|storybook-static)\//.test(f));
  const found = new Map<string, string>();
  for (const from of pages) {
    for (const [, , href] of fs.readFileSync(path.join(ROOT, from), 'utf8').matchAll(/(\]\(|\bsrc=["']|\bsrcset=["'])([^)"'\s]+\.(?:png|jpe?g|gif|webp|svg))\b/gi)) {
      if (!/^https?:/.test(href!)) found.set(path.relative(ROOT, path.resolve(ROOT, path.dirname(from), href!)), from);
    }
  }
  return found;
}

function check() {
  const made = new Set(NAMES.flatMap((name) => THEMES.map((theme) => path.join('docs', 'images', fileOf(name, theme)))));
  const pages = shown();
  const kept = (fs.readdirSync(OUT, { recursive: true }) as string[]).filter((f) => /\.\w+$/.test(f) && !f.endsWith('.DS_Store')).map((f) => path.join('docs', 'images', f));
  const wrong = [
    ...[...pages].filter(([file]) => !file.endsWith('.svg') && !made.has(file)).map(([file, from]) => from + ' shows ' + file + ', which npm run pictures does not make'),
    ...[...pages].filter(([file]) => !fs.existsSync(path.join(ROOT, file))).map(([file, from]) => from + ' shows ' + file + ', which is not there'),
    ...[...made].filter((file) => !pages.has(file)).map((file) => 'npm run pictures makes ' + file + ', which no page shows'),
    ...kept.filter((file) => !pages.has(file) && !made.has(file)).map((file) => 'no page shows ' + file + ': delete it')
  ];
  wrong.forEach((line) => console.error(line));
  if (!wrong.length) console.log(made.size + ' pictures, all made by npm run pictures and all shown');
  return !wrong.length;
}

const asked = process.argv.slice(2);
const unknown = asked.filter((name) => name !== '--check' && !NAMES.includes(name));
if (unknown.length) {
  console.error('no picture called ' + unknown.join(', ') + '. There are: ' + NAMES.join(', '));
  process.exitCode = 1;
} else if (asked.includes('--check')) process.exitCode = check() ? 0 : 1;
else take(asked.length ? asked : NAMES)
  // all of them takes the Chrome Web Store's too
  .then(() => { if (!asked.length) execFileSync(process.execPath, [path.join(ROOT, 'store', 'screenshots.ts')], { stdio: 'inherit' }); })
  .catch((error) => { console.error(error); process.exitCode = 1; });
