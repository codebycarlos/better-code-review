// What the stories share: an invented pull request (acme/widgets) in a stand-in for GitHub's page. The comments are GitHub-shaped
// markup, and content/block.js finds them there and places the agent review label and its block, as it does on github.com.
import { seen } from './seen.ts';
export { seen };
const UI = self.PRRUI;
export const { el, icon } = UI.kit;

export const button = (label: string, kind?: string) => el('button', { type: 'button', class: 'prr-button' + (kind ? ' prr-button-' + kind : '') }, label);

export const handlers = {
  copy: () => Promise.resolve(true),
  set: () => {},
  openInEditor: () => {},
  close: () => {},
  save: () => true,
  runReview: () => {}
};

export const CONVENTION = {
  title: 'Return early on missing values',
  text: "When a lookup finds nothing, return at once. Don't nest the rest in an if, or force the type with `!`."
};
export const BODY = '`find` returns nothing when the item has left the cart, and the next line reads its price.';
const PATH = 'src/cart/total.ts';
// GitHub's own menu on your pending comment on the new pages: Octicon and words, null for a divider
const MENU: ([string, string] | null)[] = [
  ['M7.775 3.275a.75.75 0 0 0 1.06 1.06l1.25-1.25a2 2 0 1 1 2.83 2.83l-2.5 2.5a2 2 0 0 1-2.83 0 .75.75 0 0 0-1.06 1.06 3.5 3.5 0 0 0 4.95 0l2.5-2.5a3.5 3.5 0 0 0-4.95-4.95l-1.25 1.25Zm-4.69 9.64a2 2 0 0 1 0-2.83l2.5-2.5a2 2 0 0 1 2.83 0 .75.75 0 0 0 1.06-1.06 3.5 3.5 0 0 0-4.95 0l-2.5 2.5a3.5 3.5 0 0 0 4.95 4.95l1.25-1.25a.75.75 0 0 0-1.06-1.06l-1.25 1.25a2 2 0 0 1-2.83 0Z', 'Copy link'],
  ['M14.85 3c.63 0 1.15.52 1.14 1.15v7.7c0 .63-.51 1.15-1.15 1.15H1.15C.52 13 0 12.48 0 11.84V4.15C0 3.52.52 3 1.15 3ZM9 11V5H7L5.5 7 4 5H2v6h2V8l1.5 1.92L7 8v3Zm2.99.5L14.5 8H13V5h-2v3H9.5Z', 'Copy Markdown'],
  ['M1.75 2.5h10.5a.75.75 0 0 1 0 1.5H1.75a.75.75 0 0 1 0-1.5Zm4 5h8.5a.75.75 0 0 1 0 1.5h-8.5a.75.75 0 0 1 0-1.5Zm0 5h8.5a.75.75 0 0 1 0 1.5h-8.5a.75.75 0 0 1 0-1.5ZM2.5 7.75v6a.75.75 0 0 1-1.5 0v-6a.75.75 0 0 1 1.5 0Z', 'Quote reply'],
  null,
  ['M8 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM1.5 8a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0Z', 'Reference in a new issue'],
  null,
  ['M11.013 1.427a1.75 1.75 0 0 1 2.474 0l1.086 1.086a1.75 1.75 0 0 1 0 2.474l-8.61 8.61c-.21.21-.47.364-.756.445l-3.251.93a.75.75 0 0 1-.927-.928l.929-3.25c.081-.286.235-.547.445-.758l8.61-8.61Zm.176 4.823L9.75 4.81l-6.286 6.287a.253.253 0 0 0-.064.108l-.558 1.953 1.953-.558a.253.253 0 0 0 .108-.064Zm1.238-3.763a.25.25 0 0 0-.354 0L10.811 3.75l1.439 1.44 1.263-1.263a.25.25 0 0 0 0-.354Z', 'Edit'],
  ['M11 1.75V3h2.25a.75.75 0 0 1 0 1.5H2.75a.75.75 0 0 1 0-1.5H5V1.75C5 .784 5.784 0 6.75 0h2.5C10.216 0 11 .784 11 1.75ZM4.496 6.675l.66 6.6a.25.25 0 0 0 .249.225h5.19a.25.25 0 0 0 .249-.225l.66-6.6a.75.75 0 0 1 1.492.149l-.66 6.6A1.748 1.748 0 0 1 10.595 15h-5.19a1.75 1.75 0 0 1-1.741-1.575l-.66-6.6a.75.75 0 1 1 1.492-.15ZM6.5 1.75V3h3V1.75a.25.25 0 0 0-.25-.25h-2.5a.25.25 0 0 0-.25.25Z', 'Delete'],
  null,
  ['M0 1.75C0 .784.784 0 1.75 0h12.5C15.216 0 16 .784 16 1.75v9.5A1.75 1.75 0 0 1 14.25 13H8.06l-2.573 2.573A1.458 1.458 0 0 1 3 14.543V13H1.75A1.75 1.75 0 0 1 0 11.25Zm1.75-.25a.25.25 0 0 0-.25.25v9.5c0 .138.112.25.25.25h2a.75.75 0 0 1 .75.75v2.19l2.72-2.72a.749.749 0 0 1 .53-.22h6.5a.25.25 0 0 0 .25-.25v-9.5a.25.25 0 0 0-.25-.25Zm7 2.25v2.5a.75.75 0 0 1-1.5 0v-2.5a.75.75 0 0 1 1.5 0ZM9 9a1 1 0 1 1-2 0 1 1 0 0 1 2 0Z', 'Report content']
];
function openMenu(button: HTMLElement) {
  const doc = button.ownerDocument;
  let portal = doc.getElementById('__primerPortalRoot__');
  if (!portal) { portal = el('div', { id: '__primerPortalRoot__' }); doc.body.append(portal); }
  const items = MENU.map((item) => {
    if (!item) return el('li', { class: 'dropdown-divider', role: 'separator', 'data-component': 'ActionList.Divider' });
    const visual = el('span', { 'data-component': 'ActionList.LeadingVisual' });
    visual.innerHTML = '<svg class="octicon" viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="' + item[0] + '"/></svg>';
    return el('li', { class: 'dropdown-item gh-action', role: 'menuitem', tabindex: '-1', ...(item[1] === 'Delete' ? { 'data-variant': 'danger' } : {}) },
      el('div', { class: 'gh-action-row' }, visual, el('span', { 'data-component': 'ActionList.Item.Label' }, item[1])));   // GitHub wraps each row too
  });
  const box = button.getBoundingClientRect(), view = doc.defaultView!;
  const menu = el('ul', { class: 'gh-menu gh-action-menu', role: 'menu', 'aria-labelledby': button.id }, ...items);
  menu.style.top = box.bottom + view.scrollY + 4 + 'px';
  menu.style.right = doc.documentElement.clientWidth - box.right + 'px';
  portal.replaceChildren(menu);
  PRR.menu?.refresh();   // the stories have no page loop to notice the new menu
}
let number = 0;

let loaded: Promise<void> | null = null;
export function product() {
  loaded = loaded || (async () => {
    self.chrome = self.chrome || {};
    self.chrome.runtime = self.chrome.runtime || {};
    self.chrome.runtime.getManifest = self.chrome.runtime.getManifest || (() => ({ version: '0' }));
    await import('../extension/lib/protocol.js' as string);
    await import('../extension/lib/render.js' as string);
    const PRR = self.PRR;
    // content scripts send through the switch, which here hands on to whatever chrome.runtime.sendMessage the story set up
    (self as { PRR_SWITCH?: unknown }).PRR_SWITCH = self.PRR_SWITCH || { send: (message: object) => self.chrome.runtime.sendMessage(message), gone: () => false, onGone() {}, watch() {}, read: async () => true, ready: Promise.resolve(true), agreed: async () => true };
    PRR.contract = self.PRR_CONTRACT;
    PRR.config.shadowMode = 'open';
    PRR.isOff = () => false;
    PRR.loop = PRR.loop || { watch() {}, schedule() {}, register() {}, own: () => false };
    await import('../extension/lib/prompts.js' as string);
    await import('../extension/lib/tracking.js' as string);
    await import('../extension/lib/editor-link.js' as string);
    await import('../extension/lib/marks.js' as string);
    await import('../extension/lib/tracking.js' as string);
    await import('../extension/lib/settings.js' as string);
    await import('../extension/ui/errors.js' as string);
    await import('../extension/content/anchors/page.js' as string);
    await import('../extension/content/anchors/comments.js' as string);
    await import('../extension/content/anchors/header.js' as string);
    await import('../extension/content/anchors/submit.js' as string);
    await import('../extension/content/anchors/files.js' as string);
    await import('../extension/content/anchors/resolve.js' as string);
    await import('../extension/content/anchors/unfinished.js' as string);
    await import('../extension/content/block.js' as string);
    await import('../extension/content/track-files.js' as string);
    await import('../extension/content/actions-menu.js' as string);
    await import('../extension/content/menu.js' as string);
  })();
  return loaded;
}

const words = (line: string) => line.split('`').map((part, i) => (i % 2 ? el('code', {}, part) : part));

// GitHub's emoji reaction row, shaped as on its two pages. With no reaction yet the classic page draws the box empty.
// Primer's smiley-16, as GitHub draws it on the button
const SMILEY = '<svg viewBox="0 0 16 16" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M8 0a8 8 0 1 1 0 16A8 8 0 0 1 8 0ZM1.5 8a6.5 6.5 0 1 0 13 0 6.5 6.5 0 0 0-13 0Zm3.82 1.636a.75.75 0 0 1 1.038.175l.007.009c.103.118.22.222.35.31.264.178.683.37 1.285.37.602 0 1.02-.192 1.285-.371.13-.088.247-.192.35-.31l.007-.008a.75.75 0 0 1 1.222.87l-.022-.015c.02.013.021.015.021.015v.001l-.001.002-.002.003-.005.007-.014.019a2.066 2.066 0 0 1-.184.213c-.16.166-.338.316-.53.445-.63.418-1.37.638-2.127.629-.946 0-1.652-.308-2.126-.63a3.331 3.331 0 0 1-.715-.657l-.014-.02-.005-.006-.002-.003v-.002h-.001l.613-.432-.614.43a.75.75 0 0 1 .183-1.044ZM12 7a1 1 0 1 1-2 0 1 1 0 0 1 2 0ZM5 8a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z"></path></svg>';

function reactions(list: Reaction[], react?: boolean) {
  const chips = list.map(([emoji, count]) => el('button', { type: 'button', class: 'gh-reaction', 'aria-haspopup': 'false' }, emoji + ' ' + count));
  const add = el('button', { type: 'button', class: 'gh-reaction', 'aria-haspopup': 'true', 'aria-label': 'Add or remove reactions' });
  add.innerHTML = SMILEY;
  if (react) {
    return el('div', { class: 'ReactionViewerContainer__story' },
      el('div', { role: 'toolbar', 'aria-label': "Reactions for you's comment, Dec 1, 2026, 10:00 AM", class: 'gh-reactions' }, add, ...chips));
  }
  return el('div', { class: 'edit-comment-hide' }, el('div', { class: 'comment-reactions js-reactions-container d-flex' },
    el('form', { class: 'js-pick-reaction' }, el('div', { class: 'js-comment-reactions-options gh-reactions' }, ...(list.length ? [add, ...chips] : [])))));
}

type Reaction = [emoji: string, count: number];
export interface CommentOptions {
  kind?: 'pending' | 'waiting' | 'posted' | 'quiet'; aiReview?: boolean; convention?: typeof CONVENTION | null; status?: string | null; author?: string; when?: string;
  number?: number | null; body?: string; nitpick?: boolean; file?: boolean; ownPullRequest?: boolean; check?: unknown; draft?: unknown; ai?: { improve?: boolean }; agent?: string;
  request?: string; saveFails?: boolean; rewrite?: 'running' | 'suggested';
  under?: () => Element | null; copy?: false | (() => Promise<boolean>); reactions?: Reaction[]; react?: boolean;
}
type Drawn = CommentOptions & { id: number; mine: boolean; pending: boolean; author: string; body: string; thread?: string };
export interface TopOptions {
  sticky?: boolean; own?: boolean; state?: string; reviewed?: boolean; editor?: string; offers?: Record<string, unknown>; improve?: boolean; preview?: boolean; unsent?: number; unread?: boolean;
  oneRow?: boolean; files?: PrrTrackerFile[]; track?: PrrTrackerMode;
  more?: (string | null | { posted: true; outdated?: boolean; resolved?: boolean })[];
}

export const extensionAlone = () => new URLSearchParams(location.search).has('alone');

// a row as the helper answers it for the pull request's comments
interface Row {
  id: number; node_id: string; author: string; mine: boolean; pending: boolean; body: string; ai?: boolean; finding?: string; review?: string;
  thread: string; resolved: boolean; outdated?: boolean; path: string; line: number | null; status?: string | null; number?: number;
}

// One review comment as GitHub draws it. options: kind ('pending' | 'waiting' | 'posted' | 'quiet'), aiReview, convention,
// status, author, when, body, nitpick, file, ownPullRequest, check, draft, ai: { improve }, under: () => element,
// copy: () => Promise<boolean>, reactions: [[emoji, count]] for GitHub's reaction row, react: the new Files changed markup.
export function comment(options: CommentOptions = {}) {
  const data: CommentOptions = { kind: 'pending', aiReview: true, convention: CONVENTION, status: null, file: true, ownPullRequest: false, react: new URLSearchParams(location.search).has('new'), ...options };
  const mine = data.kind === 'pending' || data.kind === 'posted';
  const pending = data.kind === 'pending';
  const author = data.author || (mine ? 'you' : 'sam-k');
  const id = ++number;
  const body = data.body || (data.nitpick ? 'Nitpick\n\n' + BODY : BODY);
  const dots = el('details', { class: 'gh-dots' }, el('summary', { 'aria-label': 'Comment actions', 'aria-haspopup': 'menu' }, icon('kebab')),
    el('details-menu' as 'div', { class: 'gh-menu', role: 'menu' }, ...(mine ? ['Edit', 'Delete'] : ['Copy link', 'Quote reply'])
      .map((label) => el('button', { type: 'button', class: 'dropdown-item', role: 'menuitem' }, label))));
  const text = () => body.split('\n\n').flatMap((line, n) => [n ? '\n' : '', el('p', {}, ...words(line))]);
  const name = () => [el('span', { class: 'gh-avatar', 'aria-hidden': 'true' }), el('a', { class: 'author' }, author),
    el('span', { class: 'prr-muted' }, data.when || 'now')];
  if (data.react) {
    const node = el('div', { class: 'gh-comment ReviewThreadContainer__story', id: 'r' + id, 'data-marker-navigation-comment-id': 'c' + id },
      el('div', { class: 'ReviewThreadInnerContainer__story' }, el('div', { class: 'gh-head', 'data-testid': 'comment-header' },
        el('button', { type: 'button', class: 'gh-kebab', id: 'kebab' + id, 'data-testid': 'comment-header-hamburger', 'aria-haspopup': 'true', 'aria-label': 'Actions' }, icon('kebab')),
        el('h3', {}, ...name(), pending ? el('span', { class: 'Label gh-pending', 'data-testid': 'pending-badge' }, 'Pending') : null))),
      el('div', { class: 'ReviewThreadWrapper__story' }, el('div', { class: 'BodyHTMLContainer__story' }, el('div', {}, el('div', { class: 'markdown-body gh-body' }, ...text())),
        reactions(data.reactions || [], true))));
    node.story = { ...data, id, mine, pending, author, body };
    const kebab = node.querySelector<HTMLElement>('.gh-kebab')!;
    kebab.addEventListener('click', () => openMenu(kebab));
    return node;
  }
  const node = el('div', { class: 'gh-comment' + (pending ? ' js-pending-review-comment' : ''), id: 'r' + id },
    el('div', { class: 'timeline-comment-header gh-head' }, el('div', { class: 'timeline-comment-actions' }, dots),
      el('h3', {}, ...name(), pending ? el('span', { class: 'Label gh-pending' }, 'Pending') : null)),
    el('div', { class: 'comment-body js-comment-body gh-body' }, ...text()),
    data.reactions ? reactions(data.reactions) : null);
  node.story = { ...data, id, mine, pending, author, body };
  return node;
}

export const file = (path: string, ...comments: HTMLElement[]) => el('section', { class: 'gh-box' + (path ? ' file' : ''), ...(path ? { 'data-tagsearch-path': path } : {}) },
  path ? el('div', { class: 'gh-file' }, path) : null, ...(path ? comments.map((c) => (c.classList.contains('gh-thread') ? c : thread([c]))) : comments));

// A review thread as GitHub cards it: its comments, the Reply button and, for who may resolve it, the Resolve conversation row
export function thread(comments: HTMLElement[], { resolve, reply }: { resolve?: boolean; reply?: boolean } = {}) {
  comments.forEach((c) => { if (c.story) c.story.thread = 't' + comments[0].story.id; });
  return el('div', { class: 'gh-thread js-line-comments js-resolvable-timeline-thread-container' }, ...comments,
    reply ? el('div', { class: 'review-thread-reply gh-reply' }, el('span', { class: 'gh-avatar avatar', 'aria-hidden': 'true' }),
      el('div', { class: 'inline-comment-form-container' }, el('button', { type: 'button', class: 'btn gh-btn gh-reply-button review-thread-reply-button' }, 'Reply\u2026'))) : null,
    resolve ? el('div', { class: 'gh-resolve' }, el('form', { class: 'gh-resolve-form js-resolvable-timeline-thread-form' }, el('button', { type: 'button', class: 'btn btn-sm gh-btn gh-btn-small' }, 'Resolve conversation'))) : null);
}

// The top of the pull request as GitHub draws it, for content/actions-menu.js to add to. sticky: the Files changed bar.
// options: own, state, reviewed, offers, improve, preview, unsent (the Conversation tab), more (rows not drawn: 'waiting' | 'ai' | a status or null of a pending comment).
export function top(options: TopOptions = {}) {
  const title = el('h1', {}, 'Keep the cart total right #42');
  const node = options.sticky
    ? el('div', { class: 'pr-toolbar gh-toolbar gh-sticky' }, title, el('div', { class: 'diffbar-item' }, el('button', { type: 'button', class: 'btn btn-sm gh-btn gh-btn-small js-reviews-toggle', style: 'background:#238636;border-color:#238636;color:#fff;gap:6px' }, 'Submit review', el('span', { style: 'padding:0 6px;border-radius:10px;background:#0003' }, '2'), el('span', { 'aria-hidden': 'true' }, '▾'))))
    : el('div', { class: 'gh-header-show' }, el('div', { class: 'gh-toolbar' }, title, el('div', { class: 'gh-header-actions gh-toolbar' }, el('button', { type: 'button', class: 'btn btn-sm gh-btn gh-btn-small' }, 'Code'))));
  node.dataset.storyTop = '';
  node.story = options;
  return node;
}

// A story that drives a state: `answer` replies to some of the messages itself (undefined leaves one to the stand-in below),
// and `real` draws with content/reply.js, ai.js and agent.js in place of their stand-ins.
export interface Sent { type?: string; op?: string; fields: any; job?: string }
export type Answer = (message: Sent, rows: { id: number; node_id: string; pending: boolean; resolved: boolean; body: string }[]) => unknown;
type Wired = HTMLElement & { answer?: Answer; real?: boolean };
export const wired = (root: HTMLElement, answer: Answer, real = false) => Object.assign(root as Wired, { answer, real });

let parts: object | null = null;
async function realParts() {
  const PRR = self.PRR as unknown as Record<string, unknown>;
  const chrome = self.chrome as unknown as { storage?: unknown };
  chrome.storage = chrome.storage || { local: { get: async () => ({}), set: async () => {} } };
  delete PRR.reply; delete PRR.ai; delete PRR.agent;
  if (!parts) {
    await import('../extension/content/reply.js' as string);
    await import('../extension/content/ai.js' as string);
    await import('../extension/content/agent.js' as string);
    parts = { reply: PRR.reply, ai: PRR.ai, agent: PRR.agent };
  }
  Object.assign(PRR, parts);
}

async function draw(root: Wired) {
  await product();
  const PRR = self.PRR;
  const list = [...root.querySelectorAll<HTMLElement>('.gh-comment')].map((node): Drawn => node.story);
  const byNode = new Map(list.map((c) => ['c' + c.id, c]));
  // ?alone: the extension with no helper and no agent, for the pictures of what it does by itself
  const alone = extensionAlone();
  if (alone) list.forEach((c) => { c.aiReview = false; c.convention = null; c.ai = undefined; c.draft = false; c.check = undefined; });
  const head = root.querySelector<HTMLElement>('[data-story-top]');
  const at: TopOptions = (head && head.story) || {};
  const own = at.own !== undefined ? at.own : list.some((c) => c.ownPullRequest);
  const more = (at.more || []).map((kind, i): Row => {
    // { posted: true, outdated, resolved }: someone else's comment, already submitted
    if (kind && typeof kind === 'object') {
      const id = 1000 + i;
      return { id, node_id: 'c' + id, author: 'sam-k', mine: false, pending: false, body: BODY, ai: false, thread: 't' + id,
        resolved: !!kind.resolved, outdated: !!kind.outdated, path: PATH, line: 20 + i, status: null };
    }
    const waiting = kind === 'waiting', id = 1000 + i;
    return { id, node_id: 'c' + id, author: waiting ? 'sam-k' : 'you', mine: !waiting, pending: !waiting, body: BODY, ai: kind === 'ai',
      review: 'r1', finding: 'f' + id, thread: 't' + id, resolved: false, path: PATH, line: 20 + i, status: waiting || kind === 'ai' ? null : kind };
  });
  // the helper's numbers: a story can give one, or null for a comment that has none
  const rows = list.map((c, i): Row => ({
    number: alone || c.number === null ? undefined : c.number || i + 1,
    id: c.id, node_id: 'c' + c.id, author: c.author, mine: c.mine, pending: c.pending, body: c.body, ai: c.aiReview, finding: 'f' + c.id,
    review: 'r1', thread: c.thread || 't' + c.id, resolved: c.kind === 'quiet', path: c.file ? PATH : '', line: c.file ? 12 : null
  })).concat(more);
  const marks = Object.fromEntries(list.map((c) => ['c' + c.id, c.status]).concat(more.map((r) => [r.node_id, r.status]))
    .filter(([, status]) => status).map(([id, status]) => [id, { status }])) as Record<string, { status: unknown; request?: string }>;
  list.forEach((c) => { if (c.request && marks['c' + c.id]) marks['c' + c.id].request = c.request; });
  (self as { PRR_SETTINGS: unknown }).PRR_SETTINGS = { track: async () => at.track || null, setTrack: async () => {}, watch() {}, read: async () => ({ hide_copilot: true, codespace_menu: true, editor: at.editor || 'vscode', link: '' }) };
  (self.chrome.runtime as { sendMessage: unknown }).sendMessage = async (message: { type?: string; op?: string; fields: { status?: string; note?: string } }) => {
    const said = root.answer && await root.answer(message as Sent, rows);
    if (said !== undefined) return said;
    if (message.type === PRR.contract.message.LOAD) {
      if (at.reviewed === false) return { ok: false };
      return { ok: true, review: { key: 'r1' }, older: [], findings: list.filter((c) => c.convention)
        .map((c) => ({ id: 'f' + c.id, convention: c.convention!.title, convention_text: c.convention!.text })) };
    }
    // at.unread: GitHub could not be asked, so only what the page shows is counted
    if (message.op === PRR.contract.op.PR_COMMENTS && at.unread) return { ok: false, state: 'host-error' };
    if (message.op === PRR.contract.op.PR_COMMENTS) return { ok: true, viewer: 'you', author: own ? 'you' : 'sam-k', state: at.state || 'open', comments: rows, data: marks, ai: 'on' };
    // at.files: every changed file, as only the helper knows them
    if (message.op === PRR.contract.op.PR_FILES && at.files && !alone) return { ok: true, files: at.files };
    if (message.op === PRR.contract.op.COMMENT_SAVE && list.some((c) => c.saveFails)) return { ok: false, state: 'host-error' };
    if (message.op === PRR.contract.op.FIND_CHECKOUTS) return { ok: true, folders: ['/home/you/code/widgets', '/home/you/work/widgets'] };
    if (message.op === PRR.contract.op.COMMENT_SAVE) return { ok: true, status: message.fields.status || undefined };
    return { ok: true };
  };
  // at.oneRow: the page has GitHub's whole bar, which this makes one row
  if (at.oneRow) await import('../extension/content/tidy-github.js' as string);
  const copies = () => (list.every((c) => c.copy !== false) ? Promise.resolve() : Promise.reject(new Error('blocked')));
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write: copies, writeText: copies } });
  const nothing = () => {};
  const extra = (name: 'under') => (id: string) => { const c = byNode.get(id); return c && !c.rewrite && c[name] ? c[name]!() : null; };
  const boxes = new Map();
  const box = extra('under');
  const under = (id: string) => { if (!boxes.has(id)) boxes.set(id, box(id)); return boxes.get(id); };
  delete (PRR as unknown as { agent?: unknown }).agent;
  PRR.agentName = alone ? '' : list.find((c) => c.agent)?.agent || 'Claude';
  PRR.reply = {
    posted: () => list.filter((c) => c.kind === 'posted').map((c) => 'c' + c.id), openPoints: () => [], openPointKeys: () => [], busy: () => false, stop: nothing,
    flags: () => at.offers || {},
    offers: () => at.offers || {}, footer: (row: { node_id: string }) => { const c: Partial<Drawn> = byNode.get(row.node_id) || {}; return { posted: c.kind === 'posted', draft: c.draft !== undefined ? c.draft : !alone && c.kind === 'waiting' && !c.under, check: !!c.check }; },
    box: (id: string) => (improveOf(id) ? null : under(id)),
    sig: () => '', draft: nothing, check: nothing, synced: nothing, refresh: nothing, reset: nothing, remove: nothing
  } as unknown as Prr['reply'];
  const flags = () => ({ improve: list.some((c) => c.ai && c.ai.improve) });
  const suggestions = new Map(list.filter((c) => c.rewrite).map((c) => ['c' + c.id, c.under!()]));
  // the agent panel under a comment, whose buttons content/ai.js moves into the comment's row
  const improveOf = (id: string): Element | null => (suggestions.get(id) || under(id))?.querySelector('[data-kind="improve"]') || null;
  PRR.ai = { stage: (id: string) => (byNode.get(id) || {} as Partial<Drawn>).rewrite || '', rewrite: nothing, box: (id: string) => suggestions.get(id) || (improveOf(id) ? under(id) : null), improving: (id: string) => !!improveOf(id), actions: (id: string) => { const slot = improveOf(id)?.querySelector('[data-slot="actions"]'); return slot ? el('div', { class: 'prr-ai-actions', 'data-kind': 'improve' }, ...slot.childNodes) : null; }, notReady: () => '', flags: () => (at.improve != null ? { improve: true } : flags()), marked: () => at.improve, improveAll: nothing, open: nothing, openImprove: nothing, refresh: nothing, reset: nothing } as unknown as Prr['ai'];
  if (root.real) { PRR.agentName = ''; await realParts(); }
  // at.preview: the Overview preview. A story's address is not a pull request's, so the product cannot tell the layout itself
  PRR.anchors.layout = (at.preview ? { kind: () => 'preview' } : undefined) as Prr['anchors']['layout'];
  // at.unsent: the Conversation tab, with that many comments not submitted
  PRR.seen = (at.unsent ? { pending: () => at.unsent } : null) as Prr['seen'];
  PRR.block.reset();
  // only Files changed has a bar that stays at the top; a comment on its own is drawn as it is there
  const onFiles = !at.unsent && (!root.querySelector('[data-story-top]') || !!PRR.anchors.header.stickyBar());
  const ctx = { owner: 'acme', repo: 'widgets', pr: '42', onFiles, onConversation: !onFiles, wholeDiff: onFiles } as PrrPageContext;
  await PRR.block.apply(ctx);
  // the stories have no redraw loop: read and draw again, so what the saved review adds (the convention box) is drawn
  await PRR.block.refresh();
  await PRR.block.apply(ctx);
  root.dataset.storyDrawn = 'true';
}

export function screen(name: string, ...children: (Node | null)[]) {
  const root = el('div', { class: 'gh-page prr-part', 'data-prr-screen': name }, el('div', { class: 'gh-column' }, ...children));
  if (!root.querySelector('.gh-comment, [data-story-top]')) return root;
  const start = () => (root.isConnected ? draw(root) : requestAnimationFrame(start));
  requestAnimationFrame(start);
  return root;
}

// An element anywhere in the story, inside the extension's shadow roots too. Waits for it to be drawn.
export const press = (...selectors: string[]) => async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  for (const selector of selectors) (await seen(canvasElement, selector) as HTMLElement).click();
};
