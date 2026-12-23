import '../extension/ui/reply-panel.js';
import { screen, comment, file, el, handlers } from './page.js';

export default { title: '6 and 7/Replies and coming back' };

const UI = self.PRRUI;
const on = Object.fromEntries(['text', 'again', 'cancel', 'dismiss', 'send'].map((n) => [n, () => {}]));
const HEAD = 'a'.repeat(40);
const REPLY = 'Good catch. It now returns early when the item has left the cart.';

const under = (node, mine) => () => {
  const card = comment(mine ? { kind: 'posted', posted: true } : { kind: 'waiting', aiReview: false, author: 'sam-k' });
  card.append(el('div', { class: 'prr-ai-box' }, node()));
  return screen('ai', file('src/cart/total.ts', card));
};
const draft = (state) => under(() => UI.replyPanel.draft({ canDraft: true, ran: true, text: '', ...state }, on));
const proof = [{ sha: HEAD, path: 'src/cart/total.ts', start: 12, url: 'https://github.com/acme/widgets/blob/' + HEAD + '/src/cart/total.ts#L12' }];
const agrees = { view: 'agrees', proof, unchanged: false, why: 'It was addressed in aaaaaaa.' };

export const DraftWaiting = { render: draft({ running: true }) };
export const Draft = { render: draft({ text: REPLY, ai: agrees }) };
export const Disagrees = { render: draft({ text: 'The caller already checks this.', ai: { view: 'disagrees', proof: [], unchanged: true, why: '' } }) };
export const NothingFound = { render: draft({ ai: { view: 'unsure', proof: [], unchanged: true, why: 'AI found no change for this comment, so it wrote nothing. Write your reply, or notes for the AI.' } }) };
export const Sending = { render: draft({ text: REPLY, sending: true }) };
export const Sent = { render: draft({ sent: { message: 'Reply sent.', url: 'https://github.com/acme/widgets/pull/42' } }) };
export const PendingReview = { render: draft({ text: REPLY, problem: { tone: 'warning', text: 'Submit your pending review first, then press Reply.' } }) };
export const Changed = { render: draft({ text: REPLY, problem: { tone: 'warning', text: 'sam-dev replied after this draft.' } }) };
export const NotConfirmed = { render: draft({ text: REPLY, problem: { tone: 'error', text: 'We could not confirm it was sent. Check the thread before you try again.' } }) };
export const TookTooLong = { render: draft({ problem: { tone: 'error', text: 'The AI took too long.' } }) };
export const SavedBySession = { render: draft({ text: REPLY, ran: false }) };

const check = (state) => under(() => UI.replyPanel.check(state, on), true);
const said = (answer, why, old) => ({ answer: { answer, why, sha: HEAD, old } });
export const CheckWaiting = { render: check({ running: true }) };
export const LooksAddressed = { render: check(said('addressed', 'The guard now runs first.')) };
export const PartlyAddressed = { render: check(said('partly', 'One of the two callers is guarded.')) };
export const NotAddressed = { render: check(said('not_addressed', 'The price is still read before the check.')) };
export const CouldNotTell = { render: check(said('unsure', 'The file moved.')) };
export const OutOfDate = { render: check(said('addressed', 'The guard now runs first.', true)) };
export const NothingNearChanged = { render: check({ unchanged: true }) };

export const WaitingForYou = { render: () => screen('ai', file('src/cart/total.ts', comment({ kind: 'waiting', aiReview: false, author: 'sam-k', draft: true }))) };
const posted = (status) => () => screen('ai', file('src/cart/total.ts', comment({ kind: 'posted', posted: true, check: true, status })));
export const PostedComment = { render: posted(null) };
export const PostedAddressed = { render: posted('addressed') };
export const PostedStatusMenu = { render: posted('addressed'), play: ({ canvasElement }) => canvasElement.querySelector('.prr-footer .prr-anchor button').click() };

const top = (data, beside) => () => screen('top', el('div', { class: 'prr-page-actions' }, beside ? el('button', { type: 'button', class: 'prr-button' }, beside) : null, UI.prActions.build(data, handlers).root));
const openActions = ({ canvasElement }) => canvasElement.querySelector('.prr-page-actions > .prr-anchor button').click();
export const DraftAllBesideActions = { render: top({ aiPending: 0, drafts: 3 }, UI.prActions.draftWords(3)) };
export const ActionsWithDrafts = { render: top({ aiPending: 0, drafts: 3, reviewed: true }), play: openActions };
export const ActionsComingBack = { render: top({ aiPending: 0, checks: 2, reviewed: true, newCommits: { count: 3 } }, UI.prActions.CHECK), play: openActions };
export const ActionsAfterForcePush = { render: top({ aiPending: 0, reviewed: true, newCommits: { count: 0, forced: true } }), play: openActions };

export const HiddenPoints = { render: () => screen('ai', el('div', { class: 'prr-ai-box' }, UI.replyPanel.points([
  { where: 'src/cart/total.ts:12', title: 'Check the item exists before reading its price.' },
  { where: 'src/cart/discount.ts:40', title: 'This branch can never run.' }], { copy: () => Promise.resolve(true) }))),
  play: ({ canvasElement }) => { canvasElement.querySelector('details').open = true; } };
