import { screen, comment, file, el, button, handlers } from './page.js';

export default { title: '5a/2 Top of the pull request' };
const UI = self.PRRUI;

function top({ waiting = 0, aiPending = 0, reviewed = true, own = true, open = true } = {}) {
  const copy = own && open ? UI.copyPrompt.forAll({ waiting }, handlers) : null;
  const words = !waiting ? 'No comments waiting for you' : UI.kit.plural(waiting, 'comment', 'comments') + ' waiting for you';
  const bar = el('div', { class: 'gh-toolbar' }, el('h1', {}, 'Send the event only after the guard passes #42'),
    own ? el('span', { class: 'prr-muted' }, open ? words : 'Merged') : null,
    copy ? copy.root : null, UI.prActions.build({ aiPending, reviewed }, handlers).root, own ? button('Code') : button('Submit review', 'primary'));
  return copy ? [bar, copy.failed] : [bar];
}
// the sample comment is someone's turn only while something waits on an open pull request
const at = (options) => () => screen('top', ...top(options), file('src/cart/total.ts',
  comment({ kind: options.waiting && options.open !== false ? 'waiting' : 'quiet', ownPullRequest: true, author: 'sam-k', when: '2 hours ago' })));
const click = (selector) => ({ canvasElement }) => canvasElement.querySelector(selector).click();
const actions = ({ canvasElement }) => [...canvasElement.querySelectorAll('.gh-toolbar button[aria-haspopup]')].find((b) => b.textContent === 'Actions').click();

export const YourPullRequestThreeWaiting = { render: at({ waiting: 3 }) };
export const CopyPromptForAllComments = { render: at({ waiting: 3 }), play: click('.gh-toolbar .prr-copy button') };
export const CopyPromptForOneComment = { render: at({ waiting: 1 }), play: click('.gh-toolbar .prr-copy button') };
export const NothingWaiting = { render: at({ waiting: 0 }) };
export const Merged = { render: at({ waiting: 3, open: false }) };
export const ActionsWithAiComments = { render: at({ own: false, waiting: 1, aiPending: 17 }), play: actions };
export const ActionsNeverReviewed = { render: at({ own: false, waiting: 1, reviewed: false }), play: actions };
