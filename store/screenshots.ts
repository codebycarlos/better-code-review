// Retakes store/images from the built extension on made-up pull requests, headless: node store/screenshots.ts
// Every name, title and line of code here is invented. Nothing is read from GitHub.
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

const require = createRequire(import.meta.url);
const H = require('../tests/browser/harness.ts');
import type { Page } from 'playwright';

const OUT = path.join(import.meta.dirname, 'images');
const URL_ = 'https://github.com/acme/parcels/pull/128';
const TITLE = 'Price a parcel by its weight band';
const LOGIN = 'sample-reviewer';

const CSS = fs.readFileSync(path.join(import.meta.dirname, '..', 'tests', 'browser', 'fixtures', 'real-page.css'), 'utf8') + `
*{box-sizing:border-box} body{font:14px/1.5 -apple-system,"Segoe UI",Helvetica,Arial,sans-serif}
.top{height:52px;padding:14px 32px;background:var(--bgColor-muted);border-bottom:1px solid var(--borderColor-default);font-weight:600}
.page{max-width:1120px;margin:0 auto;padding:16px 32px 600px}
h1{font-size:24px;font-weight:400;margin:0 0 8px} h1 span{color:var(--fgColor-muted)}
.tabnav-tabs{display:flex;gap:24px;border-bottom:1px solid var(--borderColor-default);margin-bottom:12px}
.tabnav-tab{padding:8px 0;color:var(--fgColor-default);text-decoration:none} .selected{font-weight:600;box-shadow:inset 0 -2px #fd8c73}
.pr-review-tools,.diffbar{display:flex;gap:8px;align-items:center;justify-content:flex-end;margin-bottom:12px}
.diffbar-item>button{height:32px;padding:0 12px;border:1px solid var(--button-default-borderColor-rest);border-radius:6px;background:var(--button-primary-bgColor-rest);color:#fff;font:inherit;font-weight:500}
html{scrollbar-width:none} .file{border:1px solid var(--borderColor-default);border-radius:6px;margin-top:12px}
.file-header{padding:8px 16px;background:var(--bgColor-muted);border-bottom:1px solid var(--borderColor-default);font:12px ui-monospace,Menlo,monospace}
table{width:100%;border-collapse:collapse;table-layout:fixed} td{padding:0 10px;font:12px/22px ui-monospace,Menlo,monospace;white-space:pre}
td.blob-num{width:52px;text-align:right;color:var(--fgColor-muted)} tr.add td{background:var(--diffBlob-additionLine-bgColor)}
tr.inline-comments>td{padding:8px 16px;white-space:normal;font:14px/1.5 -apple-system,"Segoe UI",sans-serif;border-block:1px solid var(--borderColor-default)}
.review-comment{max-width:780px;border:1px solid var(--borderColor-default);border-radius:6px}
.timeline-comment-header{display:flex;align-items:center;justify-content:space-between;padding:8px 16px 0} .timeline-comment-header h3{font-size:14px;margin:0;font-weight:600}
.Label{margin-left:8px;padding:0 8px;border:1px solid var(--borderColor-attention-emphasis);border-radius:2em;font-size:12px;font-weight:500;color:var(--fgColor-attention)}
.comment-body{padding:8px 16px} .comment-body p{margin:0} code{font:12px ui-monospace,Menlo,monospace;background:var(--bgColor-neutral-muted);padding:2px 5px;border-radius:6px}
.Counter{margin-left:4px;padding:0 6px;border-radius:2em;background:rgb(255 255 255/.2);font-size:12px}
form.js-comment-update,summary{display:none}
.comment-reactions{padding:0 16px 8px} .js-comment-reactions-options{display:flex;gap:6px;align-items:center}
.react{width:28px;height:28px;padding:0;display:grid;place-items:center;border-radius:50%;border:1px solid var(--borderColor-muted);background:var(--bgColor-muted);color:var(--fgColor-muted)}
.review-thread-component{max-width:780px} .review-thread-reply{padding:4px 0} .top{padding-block:8px!important} h1{margin-block:8px!important} .reply{width:100%;text-align:left;padding:5px 12px;font:inherit;color:var(--fgColor-muted);background:var(--bgColor-default);border:1px solid var(--borderColor-default);border-radius:6px}`;

const line = (n: number, code: string, add = true) => `<tr${add ? ' class="add"' : ''}><td class="blob-num" data-line-number="${n}">${n}</td><td class="blob-code">${code}</td></tr>`;
// GitHub's add-reaction button: the extension's buttons stand beside it
const REACT = '<div class="comment-reactions js-reactions-container"><div class="js-comment-reactions-options"><button type="button" class="react" aria-haspopup="true" aria-label="Add or remove reactions"><svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><path d="M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM1.5 8a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0Zm3.82 1.636a.75.75 0 0 1 1.038.175l.007.009c.103.118.22.222.35.31.264.178.683.37 1.285.37.602 0 1.02-.192 1.285-.371.13-.088.247-.192.35-.31l.007-.008a.75.75 0 0 1 1.222.87l-.022-.015c.02.013.021.015.021.015v.001l-.001.002-.002.003-.005.007-.014.019a2.066 2.066 0 0 1-.184.213c-.16.166-.338.316-.53.445-.63.418-1.37.638-2.127.629-.946 0-1.652-.308-2.126-.63a3.331 3.331 0 0 1-.715-.657l-.014-.02-.005-.006-.002-.003v-.002h-.001l.613-.432-.614.43a.75.75 0 0 1 .183-1.044ZM12 7a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM5 8a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z"></path></svg></button></div></div>';
const comment = (id: number, html: string, raw: string) => `<tr class="inline-comments"><td colspan="2"><div class="js-resolvable-timeline-thread-container review-thread-component"><div class="review-comment js-comment js-pending-review-comment is-pending js-comment-container" id="r${id}">
<div class="timeline-comment-header"><h3><div><strong>${LOGIN}</strong><span class="Label Label--warning">Pending</span></div></h3></div>
<div class="edit-comment-hide"><div class="comment-body markdown-body js-comment-body">${html}</div>${REACT}</div>
<form class="js-comment-update"><textarea name="body">${raw}</textarea></form></div><div class="review-thread-reply"><div class="inline-comment-form-container"><button type="button" class="reply">Reply...</button></div></div></div></td></tr>`;
const file = (name: string, rows: string) => `<div class="file js-file" data-tagsearch-path="${name}"><div class="file-header js-file-header" data-path="${name}"><div class="file-info">${name}</div></div><div class="js-file-content"><table class="diff-table"><tbody>${rows}</tbody></table></div></div>`;

const HTML = `<!doctype html><html lang="en" data-color-mode="light" data-light-theme="light" data-dark-theme="dark"><head><meta charset="utf-8"><title>${TITLE}</title><meta name="user-login" content="${LOGIN}"><style>${CSS}</style></head><body>
<div class="top">acme / parcels</div><div class="page">
<div class="gh-header-show"><h1><bdi class="js-issue-title">${TITLE}</bdi> <span>#128</span></h1><div class="gh-header-actions"></div></div>
<nav class="tabnav-tabs" aria-label="Pull request tabs"><a class="tabnav-tab" href="/acme/parcels/pull/128">Conversation</a><a class="tabnav-tab" href="/acme/parcels/pull/128/commits">Commits</a><a class="tabnav-tab selected" href="/acme/parcels/pull/128/files">Files changed</a></nav>
<div class="pr-toolbar"><div class="diffbar"><div class="diffbar-item"><button type="button" class="js-reviews-toggle">Review changes <span class="Counter js-pending-review-comment-count">2</span></button></div></div></div>
<div id="files" class="diff-view js-diff-container">
${file('src/pricing/bands.ts', line(12, '  const band = BANDS.find((b) =&gt; weight &lt;= b.upTo);') + line(13, '  return band.pence;') +
  comment(5000001, '<p><code>find</code> returns nothing when the parcel is over the top band. Could this say so instead of throwing?</p>', '`find` returns nothing when the parcel is over the top band. Could this say so instead of throwing?'))}
${file('src/pricing/label.ts', line(5, 'const total = priceFor(parcel.weight) / 100;') +
  comment(5000002, '<p>Keep money in whole pence until it is shown.</p>', 'Keep money in whole pence until it is shown.') + line(6, 'return `£${total}`;', false))}
${file('src/pricing/bands.test.ts', line(1, "import { priceFor } from './bands';"))}
</div></div></body></html>`;

// stands in for the helper, inside the service worker or an extension page, so it can use nothing from outside itself
function helper(login: string) {
  const row = (id: number, body: string, path: string, line: number) => ({ id, node_id: String(id), author: login, mine: true, pending: true, body, ai: false, thread: 't' + id, resolved: false, path, line, number: id - 5000000 });
  const comments = [row(5000001, '`find` returns nothing when the parcel is over the top band. Could this say so instead of throwing?', 'src/pricing/bands.ts', 13),
    row(5000002, 'Keep money in whole pence until it is shown.', 'src/pricing/label.ts', 5)];
  (chrome.runtime as any).sendNativeMessage = (_name: string, msg: any, done: (reply: unknown) => void) => {
    const replies: Record<string, object> = {
      hello: {}, settings: { features: [] }, 'sync.push': {}, 'sync.pull': { entries: {}, more: false },
      pr_comments: { viewer: login, author: 'sample-author', state: 'open', comments, ai: 'on' },
      pending_comments: { key: 'k', comments, total: comments.length },
      review_status: { running: null, last: null, review: null, comments: null, unreadable: [], commands: 'ok' },
      list_reviews: { reviews: [], pick: '', pick_matches_head: false, unreadable: [], cards: [], error: '', checked_at: '' }
    };
    setTimeout(() => done(replies[msg.op] ? { v: 3, ok: true, ...replies[msg.op] } : { v: 3, ok: false, state: 'bad-op' }), 5);
  };
}
const shot = (p: Page, name: string) => p.screenshot({ path: path.join(OUT, name + '.png'), animations: 'disabled' });
const uri = (png: Buffer) => 'data:image/png;base64,' + png.toString('base64');

// the inbox and the unfinished list the side panel shows, as this browser would have kept them
async function seed(login: string) {
  const at = Date.now();
  const record = (repo: string, pr: string, title: string, pending: number, ago: number) => ({ schema: 1, login, owner: 'acme', repo, pr, title, pending, ids: [], kept: 0, seen: at - ago });
  const row = (repo: string, pr: number, title: string, author: string, reason?: string) => ({ owner: 'acme', repo, pr, title, author, reason: reason || '' });
  await chrome.storage.local.set({ 'prr.login': login, 'prr.seen.sample-reviewer acme/parcels#128': record('parcels', '128', 'Price a parcel by its weight band', 2, 60000), 'prr.seen.sample-reviewer acme/storefront#57': record('storefront', '57', 'Show delivery dates in the basket', 3, 3600000) });
  await new Promise((done) => setTimeout(done, 1500));
  await chrome.storage.session.set({ 'prr.inbox': { state: 'ok', login, at, listAt: at, waitUntil: 0, sections: [
    { key: 'review-requested', rows: [row('parcels', 131, 'Retry a label that failed to print', 'sample-author')] },
    { key: 'needs-action', rows: [row('parcels', 119, 'Read postcodes without spaces', login, 'Checks failing')] },
    { key: 'ready-to-merge', rows: [] }] } });
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  // as set up: a helper answers and an agent adapter is connected
  const ctx = await H.launch('light', 'ready');
  try {
    const worker = ctx.serviceWorkers()[0];
    await worker.evaluate(helper, LOGIN);
    // statuses and annotations are the extension's own to keep
    await worker.evaluate(async () => {
      const keep = (self as any).PRR_KEEP, at = { owner: 'acme', repo: 'parcels', pr: '128' };
      await keep.save({ ...at, node_id: '5000001', status: 'ready' });
      await keep.save({ ...at, node_id: '5000002', status: 'improve', request: '- "until it is shown": Say where it is turned into pounds.' });
    });
    const p: Page = await H.open(ctx, URL_ + '/files', HTML);
    await p.setViewportSize({ width: 1280, height: 800 });
    await p.waitForTimeout(1500);
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.mouse.move(0, 0);
    await p.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    await p.waitForTimeout(4000);
    await shot(p, 'screenshot-1-progress');

    await p.locator('#r5000001 .prr-agent-button').click();
    await p.locator('#r5000001 .prr-agent-row').first().hover();
    await p.waitForTimeout(400);
    await shot(p, 'screenshot-3-copy-prompt');
    await p.keyboard.press('Escape');

    await worker.evaluate(seed, LOGIN);
    await p.evaluate(() => (document.activeElement as HTMLElement)?.blur());
    await p.setViewportSize({ width: 880, height: 800 });
    await p.waitForTimeout(800);
    const beside = await p.screenshot();
    const panel = await ctx.newPage();
    await panel.setViewportSize({ width: 400, height: 800 });
    await panel.addInitScript(helper, LOGIN);   // the panel asks the helper itself
    await panel.goto('chrome-extension://' + H.extensionId() + '/panel/panel.html');
    await panel.waitForTimeout(1500);
    const side = await panel.screenshot();
    const frame = await ctx.newPage();
    await frame.setViewportSize({ width: 1280, height: 800 });
    await frame.setContent(`<body style="margin:0;display:flex;background:#d1d9e0;gap:1px"><img width="879" height="800" style="object-fit:cover;object-position:left" src="${uri(beside)}"><img width="400" height="800" src="${uri(side)}"></body>`);
    await shot(frame, 'screenshot-4-side-panel');

    const drawing = await ctx.newPage();
    await drawing.setViewportSize({ width: 1280, height: 800 });
    for (const [name, file] of [['screenshot-2-how-it-works', 'how-it-works.svg'], ['screenshot-5-what-you-need', 'what-you-need.svg']] as const) {
      await drawing.setContent('<body style="margin:0">' + fs.readFileSync(path.join(import.meta.dirname, '..', 'docs', 'images', file), 'utf8'));
      await shot(drawing, name);
    }

    const tile = await ctx.newPage();
    await tile.setViewportSize({ width: 440, height: 280 });
    const icon = fs.readFileSync(path.join(import.meta.dirname, '..', 'extension', 'icons', 'icon.svg'), 'utf8').replace('width="128" height="128"', 'width="96" height="96"').replace('fill="#238636"', 'fill="none"');
    await tile.setContent(`<body style="margin:0;width:440px;height:280px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;background:#238636;color:#fff;font:600 30px -apple-system,Helvetica,Arial,sans-serif">${icon}<div>Better Code Review</div></body>`);
    await shot(tile, 'promo-tile-440x280');
    fs.copyFileSync(path.join(import.meta.dirname, '..', 'extension', 'icons', 'icon-128.png'), path.join(OUT, 'icon-128.png'));
  } finally { await ctx.close(); }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
