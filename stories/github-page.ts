// A pull request page drawn like GitHub's, in each of its layouts: classic and new Files changed, and the first tab with the
// Overview preview off (Conversation) and on (Overview). The class names the extension looks for are GitHub's shapes.
import { el, comment, thread } from './page.ts';
import type { CommentOptions, TopOptions } from './page.ts';

export type Layout = 'classic' | 'new' | 'conversation' | 'overview';
import { VARIANT_CSS } from './variants.ts';
import { code } from './sample-code';
import '../extension/content/tidy-github.css';

const CSS = VARIANT_CSS + `
.gh-column:has(> .gh-shell) { max-width: 1080px; }
.gh-shell { font-size: 14px; }
.gh-repo { display: flex; flex-wrap: wrap; gap: 16px; align-items: center; padding: 8px 16px; background: var(--bgColor-muted); border-bottom: 1px solid var(--borderColor-default); }
.gh-shell h1 { margin: 0; font-size: 24px; font-weight: 400; }
.gh-state { display: inline-block; padding: 4px 12px; border-radius: 2em; background: var(--bgColor-success-emphasis); color: #fff; font-weight: 500; }
.gh-meta { padding: 0 16px 8px; color: var(--fgColor-muted); }
.gh-tabs { display: flex; flex-wrap: wrap; gap: 0 16px; padding: 0 16px; margin-bottom: 16px; border-bottom: 1px solid var(--borderColor-default); }
.gh-tabs a { padding: 8px 4px; color: var(--fgColor-default); text-decoration: none; }
.gh-tabs a[aria-current] { font-weight: 600; box-shadow: inset 0 -2px #fd8c73; }
.gh-shell .gh-bar { border-bottom: 1px solid var(--borderColor-default); margin-bottom: 16px; }
.gh-shell .gh-bar .pr-review-tools { flex-wrap: nowrap; max-width: none; }
.gh-view { display: flex; align-items: center; gap: 16px; margin-right: auto; }
.gh-view button { padding: 0; border: 0; background: none; color: var(--fgColor-muted); font: inherit; white-space: nowrap; }
[class*="submitTextShort__"] { display: none; }
.gh-shell .gh-files .file, .gh-shell .gh-diff { height: auto; margin-bottom: 16px; border: 1px solid var(--borderColor-default); border-radius: 6px; }
.gh-shell .file-header, .gh-shell [class*="diffHeaderWrapper__"] { position: sticky; top: 45px; padding: 8px 12px; background: var(--bgColor-muted); border-bottom: 1px solid var(--borderColor-default); font: 12px ui-monospace, Menlo, monospace; }
.gh-shell [class*="diffHeaderWrapper__"] h3 { margin: 0; font: inherit; }
.gh-shell table { width: 100%; border-collapse: collapse; font: 12px/20px ui-monospace, Menlo, monospace; }
.gh-shell table td { padding: 0 8px; }
.gh-shell table td:first-child { width: 40px; color: var(--fgColor-muted); text-align: right; }
.gh-shell table td[colspan] { padding: 8px 16px; font: 14px/20px -apple-system, sans-serif; text-align: left; }
.gh-shell table .gh-comment { border: 1px solid var(--borderColor-default); border-radius: 6px; max-width: 760px; }
.gh-timeline { display: flex; flex-direction: column; gap: 16px; padding: 0 16px; max-width: 800px; }
.gh-timeline > .gh-comment { border: 1px solid var(--borderColor-default); border-radius: 6px; }
.gh-shell .gh-timeline a { color: var(--fgColor-accent, #0969da); text-decoration: none; }
.gh-timeline .TimelineItem { padding: 8px 16px; border: 1px solid var(--borderColor-default); border-radius: 6px; }
.gh-note { margin: 16px; color: var(--fgColor-muted); }
`;

const TITLE = 'Keep the cart total right';
const BASE = '/acme/widgets/pull/42';

function head(layout: Layout) {
  const tab = (name: string, path: string, on?: boolean) => '<a href="' + BASE + path + '"' + (on ? ' aria-current="page"' : '') + '>' + name + '</a>';
  const files = layout === 'classic' || layout === 'new';
  const first = layout === 'overview' ? 'Overview' : 'Conversation';
  const tabs = tab(first, '', !files) + tab('Commits', '/commits') + tab('Checks', '/checks') + tab('Files changed', layout === 'classic' ? '/files' : '/changes', files);
  const title = '<h1>' + TITLE + ' <span class="prr-muted">#42</span></h1>';
  const meta = '<div class="gh-meta"><span class="gh-state">Open</span> sam-k wants to merge 3 commits into <code>main</code> from <code>cart-total</code></div>';
  const repo = '<div class="gh-repo"><strong>acme / widgets</strong><span>Code</span><span>Issues</span><strong>Pull requests</strong><span>Actions</span></div>';
  const button = (label: string, cls?: string) => '<button type="button" class="btn gh-btn ' + (layout === 'overview' ? '' : 'btn-sm gh-btn-small ') + (cls || '') + '">' + label + '</button>';
  if (layout === 'overview') {
    return repo + '<header class="prc-PageLayout-Header-story"><div class="constrainedHeader__story gh-head-row">' + title + '<div data-component="PH_Actions" class="gh-actions">' + button('Code') + '</div></div>' + meta +
      '<nav class="prc-UnderlineNav-UnderlineWrapper-story gh-tabs" aria-label="Pull request">' + tabs + '</nav></header>';
  }
  const header = '<div class="gh-header-show"><div class="gh-head-row">' + title + '<div class="gh-header-actions">' + button('Edit') + button('Code') + '</div></div></div>';
  return repo + header + meta + '<nav class="tabnav-tabs gh-tabs" aria-label="Pull request">' + tabs + '</nav>';
}

// GitHub's bar on Files changed: its view controls, then the review button. content/tidy-github.ts makes it one row.
const VIEW = ['Changes from all commits', 'File filter', 'Conversations'].map((name) => '<button type="button">' + name + '</button>').join('');
const bar = (layout: Layout) => (layout === 'classic'
  ? '<div class="pr-toolbar gh-bar"><div class="diffbar"><div class="flex-auto"><div class="d-flex gh-view">' + VIEW + '</div></div><div class="pr-review-tools"><div class="diffbar-item js-reviews-container">' +
    '<button type="button" class="btn btn-sm gh-btn gh-btn-small js-reviews-toggle" style="background:#238636;border-color:#238636;color:#fff;gap:6px"><span class="js-review-changes">Review<span class="hide-sm">&nbsp;changes</span></span><span style="padding:0 6px;border-radius:10px;background:#0003">3</span><span aria-hidden="true">▾</span></button></div></div></div></div>'
  : '<section class="stickyHeader__story gh-bar"><div class="gh-view">' + VIEW + '</div><span class="hide-viewed-progress__story">2 / 5 viewed</span>' +
    '<button type="button" class="btn btn-sm gh-btn gh-btn-small ReviewMenuButton__story" style="background:#238636;border-color:#238636;color:#fff;gap:6px"><span class="submitTextFull__story">Submit review</span><span class="submitTextShort__story">Review</span><span style="padding:0 6px;border-radius:10px;background:#0003">3</span><span aria-hidden="true">▾</span></button></section>');

const line = (layout: Layout, n: number) => {
  const cell = layout === 'new' ? { 'data-diff-cell': '' } : {};
  return el('tr', { class: 'diffLineRow__story' }, el('td', { ...cell, class: 'blob-num' }, String(n)), el('td', { ...cell, class: 'blob-code', style: 'white-space:pre-wrap' }, ...code(n)));
};
const lines = (layout: Layout, from: number, count: number) => Array.from({ length: count }, (_, i) => line(layout, from + i));

// One file of the diff, with a comment after every few lines, or after the line numbers given. comments: the options page.js's comment() takes, or a list of them for a conversation.
type Placed = CommentOptions | CommentOptions[];
function diff(layout: Layout, path: string, comments: Placed[], gap: number | number[] = 20) {
  const after = Array.isArray(gap) ? gap : comments.map((_, i) => 6 + i * gap);
  const tail = Array.isArray(gap) ? 20 : gap;
  const one = (options: CommentOptions) => comment({ ...options, react: layout === 'new' });
  // the classic page puts every comment in a thread's card
  const placed = (options: Placed) => (Array.isArray(options) ? thread(options.map(one)) : layout === 'new' ? one(options) : thread([one(options)]));
  const rows = [...lines(layout, 1, after[0] ?? 6)];
  comments.forEach((options, i) => rows.push(
    el('tr', {}, el('td', { colspan: '2' }, placed(options))), ...lines(layout, after[i]! + 1, (after[i + 1] ?? after[i]! + tail) - after[i]!)));
  const table = el('table', { class: 'diff-table' }, el('tbody', {}, ...rows));
  if (layout === 'classic') return el('div', { class: 'file', 'data-tagsearch-path': path }, el('div', { class: 'file-header' }, path), table);
  return el('div', { id: 'diff-' + 'a'.repeat(64), role: 'region', class: 'gh-diff' },
    el('div', { class: 'diffHeaderWrapper__story' }, el('h3', {}, path)), table);
}

// layout: 'classic' | 'new' | 'conversation' | 'overview'. options go to page.js's draw (see top()). body: nodes under the head.
export function github(layout: Layout, options: TopOptions, ...body: Node[]) {
  const node = el('div', { class: 'gh-shell' });
  const style = document.createElement('style');
  style.textContent = CSS;
  node.innerHTML = head(layout);
  node.prepend(style);
  node.dataset.storyTop = '';
  node.story = { own: false, preview: layout === 'overview', ...options };
  node.append(...body);
  return node;
}

export function filesChanged(layout: Layout, options: TopOptions, comments: Placed[], gap?: number | number[]) {
  const holder = document.createElement('div');
  holder.innerHTML = bar(layout);
  const list = el('div', { class: 'gh-files', 'data-testid': 'progressive-diffs-list' }, diff(layout, 'src/cart/total.ts', comments, gap));
  return github(layout, { oneRow: true, ...options }, holder.firstChild!, list);
}

export const filesLayout = (globals: { files?: string }): Layout => (globals.files === 'new' ? 'new' : 'classic');
export const tabLayout = (globals: { overview?: string }): Layout => (globals.overview === 'on' ? 'overview' : 'conversation');
