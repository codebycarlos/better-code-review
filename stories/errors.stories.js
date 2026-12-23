import { screen, comment, file, el, icon } from './page.js';

export default { title: '5a/7 Empty and error states' };
const UI = self.PRRUI;
const W = UI.notice.WORDS;

const at = (words, tone, action) => () => screen('error',
  UI.notice.build({ text: words, tone, action: action && { label: action, onSelect: () => {} } }).root,
  file('src/cart/total.ts', comment({ conventionClosed: true })));

export const GitHubUnreachable = { render: at(W.unreachable, 'error', 'Try again') };
export const CommentGone = { render: at(W.gone, 'warning', 'Copy') };
export const ReviewSubmitted = { render: at(W.submitted, 'warning', 'Copy') };
export const NewerSavedReview = { render: at(W.newer, 'warning') };
export const NoCommentsAtAll = { render: () => {
  const actions = UI.prActions.build({ aiPending: 0, reviewed: false }, { deleteAll() {}, runReview() {} });
  return screen('empty', el('div', { class: 'gh-toolbar' }, el('h1', {}, 'Send the event only after the guard passes #42'), actions.root),
    el('p', { class: 'prr-muted' }, 'No comments yet: no strip, no bulk button and nothing under the files.'));
} };
