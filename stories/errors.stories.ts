import { screen, comment, file, el, top, icon } from './page.ts';

export default { title: '5a/7 Empty and error states', parameters: { ui: ['notice'] } };
const UI = self.PRRUI;
const W = UI.notice.WORDS;

const at = (words: any, tone: string, action?: string) => () => screen('error',
  UI.notice.build({ text: words, tone, action: action ? { label: action, onSelect: () => {} } : null }).root,
  file('src/cart/total.ts', comment({ convention: null })));

export const GitHubUnreachable = { render: at(W.unreachable, 'error', 'Try again') };
export const CommentGone = { render: at(W.gone, 'warning', 'Copy') };
export const ReviewSubmitted = { render: at(W.submitted, 'warning', 'Copy') };
export const CouldNotCopy = { render: at(W.copy, 'error') };
export const NoteNotSaved = { render: at(W.note, 'error', 'Try again') };
export const NewerSavedReview = { render: at(W.newer, 'warning') };
export const NoCommentsAtAll = { render: () => screen('empty', top({ own: false, reviewed: false }),
  el('p', { class: 'prr-muted' }, 'No comments yet: no strip, no bulk button and nothing under the files.')) };
