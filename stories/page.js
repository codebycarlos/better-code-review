// What the stories share: an invented pull request (acme/widgets) in a stand-in for GitHub's page. The comments are GitHub-shaped
// markup, and content/block.js finds them there and places the AI review label and its block, as it does on github.com.
import { seen } from './seen.js';
export { seen };
const UI = self.PRRUI;
export const { el, icon } = UI.kit;

export const button = (label, kind) => el('button', { type: 'button', class: 'prr-button' + (kind ? ' prr-button-' + kind : '') }, label);

export const handlers = {
  copy: () => Promise.resolve(true),
  set: () => {},
  note: () => {},
  openInEditor: () => {},
  close: () => {},
  save: () => true,
  deleteAll: () => {},
  runReview: () => {}
};

export const CONVENTION = {
  title: 'Check a result before using it',
  text: 'A lookup that can find nothing is checked before its result is read.'
};
export const BODY = '`find` returns nothing when the item has left the cart, and the next line reads its price.';
const PATH = 'src/cart/total.ts';
let number = 0;

let loaded = null;
export function product() {
  loaded = loaded || (async () => {
    self.chrome = self.chrome || {};
    self.chrome.runtime = self.chrome.runtime || {};
    self.chrome.runtime.getManifest = self.chrome.runtime.getManifest || (() => ({ version: '0' }));
    await import('../extension/lib/protocol.js');
    await import('../extension/lib/render.js');
    const PRR = self.PRR;
    PRR.contract = self.PRR_CONTRACT;
    PRR.config.shadowMode = 'open';
    PRR.isOff = () => false;
    PRR.loop = PRR.loop || { watch() {}, schedule() {}, register() {} };
    await import('../extension/lib/prompts.js');
    await import('../extension/lib/editor-link.js');
    await import('../extension/ui/errors.js');
    await import('../extension/content/anchors/page.js');
    await import('../extension/content/anchors/comments.js');
    await import('../extension/content/anchors/header.js');
    await import('../extension/content/block.js');
    await import('../extension/content/actions-menu.js');
    await import('../extension/content/menu.js');
  })();
  return loaded;
}

const words = (line) => line.split('`').map((part, i) => (i % 2 ? el('code', {}, part) : part));

// GitHub's emoji reaction row, shaped as on its two pages. With no reaction yet the classic page draws the box empty.
function reactions(list, react) {
  const chips = list.map(([emoji, count]) => el('button', { type: 'button', class: 'gh-reaction', 'aria-haspopup': 'false' }, emoji + ' ' + count));
  const add = el('button', { type: 'button', class: 'gh-reaction', 'aria-haspopup': 'true', 'aria-label': 'Add or remove reactions' }, '\u263a');
  if (react) {
    return el('div', { class: 'd-flex flex-column gap-2' }, el('div', { class: 'ReactionViewerContainer__story' },
      el('div', { role: 'toolbar', 'aria-label': 'Reactions', class: 'gh-reactions' }, add, ...chips)));
  }
  return el('div', { class: 'edit-comment-hide' }, el('div', { class: 'comment-reactions js-reactions-container gh-reactions' }, ...(list.length ? [add, ...chips] : [])));
}

// One review comment as GitHub draws it. options: kind ('pending' | 'waiting' | 'posted' | 'quiet'), aiReview, convention,
// status, author, when, body, nitpick, file, ownPullRequest, check, draft, ai: { improve, ask }, under: () => element,
// copy: () => Promise<boolean>, reactions: [[emoji, count]] for GitHub's reaction row, react: the new Files changed markup.
export function comment(options = {}) {
  const data = { kind: 'pending', aiReview: true, convention: CONVENTION, status: null, file: true, ownPullRequest: false, ...options };
  const mine = data.kind === 'pending' || data.kind === 'posted';
  const pending = data.kind === 'pending';
  const author = data.author || (mine ? 'you' : 'sam-k');
  const id = ++number;
  const body = data.body || (data.nitpick ? 'Nitpick\n\n' + BODY : BODY);
  const dots = el('details', { class: 'gh-dots' }, el('summary', { 'aria-label': 'Comment actions', 'aria-haspopup': 'menu' }, icon('kebab')),
    el('details-menu', { class: 'gh-menu', role: 'menu' }, ...(mine ? ['Edit', 'Delete'] : ['Copy link', 'Quote reply'])
      .map((label) => el('button', { type: 'button', class: 'dropdown-item', role: 'menuitem' }, label))));
  const text = () => body.split('\n\n').map((line) => el('p', {}, ...words(line)));
  const name = () => [el('span', { class: 'gh-avatar', 'aria-hidden': 'true' }), el('a', { class: 'author' }, author),
    el('span', { class: 'prr-muted' }, data.when || 'now')];
  if (data.react) {
    const node = el('div', { class: 'gh-comment ReviewThreadContainer__story', id: 'r' + id, 'data-marker-navigation-comment-id': 'c' + id },
      el('div', { class: 'ReviewThreadInnerContainer__story' }, el('div', { class: 'gh-head', 'data-testid': 'comment-header' },
        el('button', { type: 'button', class: 'gh-kebab', 'data-testid': 'comment-header-hamburger', 'aria-haspopup': 'true', 'aria-label': 'Actions' }, icon('kebab')),
        el('h3', {}, ...name(), pending ? el('span', { class: 'Label gh-pending', 'data-testid': 'pending-badge' }, 'Pending') : null))),
      el('div', { class: 'ReviewThreadWrapper__story' }, el('div', { class: 'BodyHTMLContainer__story' }, el('div', {}, el('div', { class: 'markdown-body gh-body' }, ...text()))),
        data.reactions ? reactions(data.reactions, true) : null));
    node.story = { ...data, id, mine, pending, author, body };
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

export const file = (path, ...comments) => el('section', { class: 'gh-box' + (path ? ' file' : ''), ...(path ? { 'data-tagsearch-path': path } : {}) },
  path ? el('div', { class: 'gh-file' }, path) : null, ...(path ? comments.map((c) => (c.classList.contains('gh-thread') ? c : thread([c]))) : comments));

// A review thread as GitHub cards it: its comments, the Reply button and, for who may resolve it, the Resolve conversation row
export function thread(comments, { resolve } = {}) {
  comments.forEach((c) => { if (c.story) c.story.thread = 't' + comments[0].story.id; });
  return el('div', { class: 'gh-thread js-resolvable-timeline-thread-container' }, ...comments,
    resolve ? el('div', { class: 'gh-resolve' }, el('button', { type: 'button', class: 'gh-btn gh-btn-small' }, 'Resolve conversation')) : null);
}

// The top of the pull request as GitHub draws it, for content/actions-menu.js to add to. sticky: the Files changed bar.
// options: own, state, reviewed, offers, improve, preview, unsent (the Conversation tab), more (rows not drawn: 'waiting' | 'ai' | a status or null of a pending comment).
export function top(options = {}) {
  const title = el('h1', {}, 'Send the event only after the guard passes #42');
  const node = options.sticky
    ? el('div', { class: 'pr-toolbar gh-toolbar gh-sticky' }, title, el('div', { class: 'diffbar-item' }, el('button', { type: 'button', class: 'gh-btn gh-btn-small js-reviews-toggle' }, 'Submit review')))
    : el('div', { class: 'gh-header-show' }, el('div', { class: 'gh-toolbar' }, title, el('div', { class: 'gh-header-actions gh-toolbar' }, el('button', { type: 'button', class: 'gh-btn gh-btn-small' }, 'Code'))));
  node.dataset.storyTop = '';
  node.story = options;
  return node;
}

async function draw(root) {
  await product();
  const PRR = self.PRR;
  const list = [...root.querySelectorAll('.gh-comment')].map((node) => node.story);
  const byNode = new Map(list.map((c) => ['c' + c.id, c]));
  const head = root.querySelector('[data-story-top]');
  const at = (head && head.story) || {};
  const own = at.own !== undefined ? at.own : list.some((c) => c.ownPullRequest);
  const more = (at.more || []).map((kind, i) => {
    // { posted: true, outdated, resolved }: someone else's comment, already submitted
    if (kind && kind.posted) {
      const id = 1000 + i;
      return { id, node_id: 'c' + id, author: 'sam-k', mine: false, pending: false, body: BODY, ai: false, thread: 't' + id,
        resolved: !!kind.resolved, outdated: !!kind.outdated, path: PATH, line: 20 + i, status: null };
    }
    const waiting = kind === 'waiting', id = 1000 + i;
    return { id, node_id: 'c' + id, author: waiting ? 'sam-k' : 'you', mine: !waiting, pending: !waiting, body: BODY, ai: kind === 'ai',
      review: 'r1', finding: 'f' + id, thread: 't' + id, resolved: false, path: PATH, line: 20 + i, status: waiting || kind === 'ai' ? null : kind };
  });
  const rows = list.map((c) => ({
    id: c.id, node_id: 'c' + c.id, author: c.author, mine: c.mine, pending: c.pending, body: c.body, ai: c.aiReview, finding: 'f' + c.id,
    review: 'r1', thread: c.thread || 't' + c.id, resolved: c.kind === 'quiet', path: c.file ? PATH : '', line: c.file ? 12 : null
  })).concat(more);
  const marks = Object.fromEntries(list.map((c) => ['c' + c.id, c.status]).concat(more.map((r) => [r.node_id, r.status]))
    .filter(([, status]) => status).map(([id, status]) => [id, { status }]));
  self.PRR_SETTINGS = { read: async () => ({ editor: 'zed', link: '', folders: { 'acme/widgets': '/home/you/code/widgets' } }) };
  self.chrome.runtime.sendMessage = async (message) => {
    if (message.type === PRR.contract.message.LOAD) {
      if (at.reviewed === false) return { ok: false };
      return { ok: true, review: { key: 'r1' }, older: [], findings: list.filter((c) => c.convention)
        .map((c) => ({ id: 'f' + c.id, convention: c.convention.title, convention_text: c.convention.text })) };
    }
    // at.unread: GitHub could not be asked, so only what the page shows is counted
    if (message.op === PRR.contract.op.PR_COMMENTS && at.unread) return { ok: false, state: 'host-error' };
    if (message.op === PRR.contract.op.PR_COMMENTS) return { ok: true, viewer: 'you', author: own ? 'you' : 'sam-k', state: at.state || 'open', comments: rows, data: marks, commands: 'ok' };
    if (message.op === PRR.contract.op.COMMENT_SAVE) return { ok: true, status: message.fields.status || undefined, note: message.fields.note };
    return { ok: true };
  };
  const copies = () => (list.every((c) => c.copy !== false) ? Promise.resolve() : Promise.reject(new Error('blocked')));
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { write: copies, writeText: copies } });
  const nothing = () => {};
  const extra = (name) => (id) => { const c = byNode.get(id); return c && c[name] ? c[name]() : null; };
  const boxes = new Map();
  const box = extra('under');
  PRR.reply = {
    offers: () => at.offers || {}, footer: (row) => { const c = byNode.get(row.node_id) || {}; return { posted: c.kind === 'posted', draft: c.draft !== undefined ? c.draft : c.kind === 'waiting' && !c.under, check: !!c.check }; },
    box: (id) => { if (!boxes.has(id)) boxes.set(id, box(id)); return boxes.get(id); },
    sig: () => '', draft: nothing, check: nothing, refresh: nothing, reset: nothing, remove: nothing
  };
  const flags = () => ({ improve: list.some((c) => c.ai && c.ai.improve), ask: list.some((c) => c.ai && c.ai.ask) });
  PRR.ai = { box: () => null, flags: () => (at.improve != null ? { improve: true } : flags()), marked: () => at.improve, improveAll: nothing, open: nothing, openImprove: nothing, openAsk: nothing, refresh: nothing, reset: nothing };
  // at.preview: the Overview preview. A story's address is not a pull request's, so the product cannot tell the layout itself
  PRR.anchors.layout = at.preview ? { kind: () => 'preview' } : undefined;
  // at.unsent: the Conversation tab, with that many comments not submitted
  PRR.seen = at.unsent ? { pending: () => at.unsent } : null;
  PRR.block.reset();
  await PRR.block.apply({ owner: 'acme', repo: 'widgets', pr: '42', onFiles: !at.unsent, onConversation: !!at.unsent });
  root.dataset.storyDrawn = 'true';
}

export function screen(name, ...children) {
  const root = el('div', { class: 'gh-page prr-part', 'data-prr-screen': name }, el('div', { class: 'gh-column' }, ...children));
  if (!root.querySelector('.gh-comment, [data-story-top]')) return root;
  const start = () => (root.isConnected ? draw(root) : requestAnimationFrame(start));
  requestAnimationFrame(start);
  return root;
}

// An element anywhere in the story, inside the extension's shadow roots too. Waits for it to be drawn.
export const press = (...selectors) => async ({ canvasElement }) => {
  for (const selector of selectors) (await seen(canvasElement, selector)).click();
};
