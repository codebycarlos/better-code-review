import { screen, comment, file, el } from './page.js';

export default { title: '5a/1 Comment blocks' };

const one = (options, path = 'src/cart/total.ts') => () => screen('comment', file(path, comment(options)));
const click = (selector) => ({ canvasElement }) => canvasElement.querySelector(selector).click();
const DOTS = '[aria-label="Comment actions"]';
const COPY = '.prr-copy button';
const STATUS = '.prr-actions > .prr-anchor button';

export const YourPendingAiComment = { render: one({}) };
export const Nitpick = { render: one({ nitpick: true }) };
export const ConventionClosed = { render: one({ conventionClosed: true }) };
export const YourTypedComment = { render: one({ aiReview: false, body: 'Could this use the helper we already have?' }) };
export const CopyPromptOnYourComment = { render: one({}), play: click(COPY) };
export const Copied = { render: one({}), play: async ({ canvasElement }) => { canvasElement.querySelector(COPY).click(); canvasElement.querySelector('.prr-copy [role="menuitem"]').click(); } };
export const CopyFailed = { render: one({ on: { copy: () => Promise.resolve(false) } }), play: async ({ canvasElement }) => { canvasElement.querySelector(COPY).click(); canvasElement.querySelector('.prr-copy [role="menuitem"]').click(); } };
export const SetStatusMenu = { render: one({}), play: click(STATUS) };
export const StatusImprove = { render: one({ status: 'improve' }) };
export const StatusReady = { render: one({ status: 'ready' }) };
export const SetStatusMenuWithClear = { render: one({ status: 'ready' }), play: click(STATUS) };
export const ThreeDots = { render: one({}), play: click(DOTS) };
export const CommentOnNoFile = { render: one({ file: false, convention: null }, ''), play: click(DOTS) };
export const WaitingOnYourPullRequest = { render: one({ kind: 'waiting', ownPullRequest: true, when: '2 hours ago' }) };
export const WaitingOnYourPullRequestCopyPrompt = { render: one({ kind: 'waiting', ownPullRequest: true, when: '2 hours ago' }), play: click(COPY) };
export const WaitingOnColleaguesPullRequest = { render: one({ kind: 'waiting', aiReview: false, when: '2 hours ago', body: 'I kept this as it was, the caller checks it.' }), play: click(COPY) };
export const ThreeDotsOnSomeoneElses = { render: one({ kind: 'waiting', ownPullRequest: true }), play: click(DOTS) };
export const YourPostedComment = { render: one({ kind: 'posted', when: 'yesterday' }) };
export const NothingAdded = { render: () => screen('comment-quiet',
  el('p', { class: 'prr-muted' }, 'Resolved, or you spoke last'), file('src/cart/total.ts', comment({ kind: 'quiet', author: 'sam-k' }), comment({ kind: 'quiet', author: 'you', aiReview: false, body: 'Done in the last commit.' })),
  el('p', { class: 'prr-muted' }, 'A status bot'), file('', comment({ kind: 'quiet', author: 'ci-status', aiReview: false, body: 'All checks have passed.' }))) };
