import '../extension/ui/reply-panel.js';
import { screen, comment, file, el, handlers, press, top, seen } from './page.ts';
import type { TopOptions } from './page.ts';

export default { title: '6 and 7/Replies and coming back', parameters: { ui: ['reply-panel'] } };

const UI = self.PRRUI;
const on = Object.fromEntries(['text', 'again', 'cancel', 'dismiss', 'send'].map((n) => [n, () => {}])) as Record<'text' | 'again' | 'cancel' | 'dismiss' | 'send', () => void>;
const HEAD = '4f9c2e7'.padEnd(40, '0');
const REPLY = 'Good catch. It now returns early when the item has left the cart.';

const under = (node: () => HTMLElement, mine?: boolean) => () => {
  const box = () => { const part = node(); return el('div', { class: 'prr-ai-box' }, el('div', { 'data-kind': part.classList.contains('prr-check') ? 'check' : 'draft' }, part)); };
  const card = comment(mine ? { kind: 'posted', under: box } : { kind: 'waiting', aiReview: false, convention: null, author: 'sam-k', under: box });
  return screen('ai', file('src/cart/total.ts', card));
};
const draft = (state: object) => under(() => UI.replyPanel.draft({ canDraft: true, ran: true, text: '', ...state }, on as unknown as PrrDraftOn));
const proof = [{ sha: HEAD, path: 'src/cart/total.ts', start: 12, url: 'https://github.com/acme/widgets/blob/' + HEAD + '/src/cart/total.ts#L12' }];
const agrees = { view: 'agrees', proof, unchanged: false, why: '' };

export const DraftWaiting = { render: draft({ running: true }) };
export const Draft = { render: draft({ text: REPLY, ai: agrees }) };
export const Disagrees = { render: draft({ text: 'The caller already checks this.', ai: { view: 'disagrees', proof: [], unchanged: true, why: '' } }) };
export const NothingFound = { render: draft({ ai: { view: 'unsure', proof: [], unchanged: true, why: 'AI found no change for this comment, so it wrote nothing. Write your reply, or notes for the AI.' } }) };
export const Sending = { render: draft({ text: REPLY, sending: true }) };
export const Sent = { render: draft({ sent: { message: 'Reply sent.', url: 'https://github.com/acme/widgets/pull/42' } }) };
export const PendingReview = { render: draft({ text: REPLY, problem: { tone: 'warning', text: 'You have a pending review, so nothing was sent.' } }) };
export const Changed = { render: draft({ text: REPLY, problem: { tone: 'warning', text: 'sam-dev replied after this draft.' } }) };
export const NotConfirmed = { render: draft({ text: REPLY, problem: { tone: 'error', text: 'We could not confirm it was sent. Check the thread before you try again.' } }) };
export const TookTooLong = { render: draft({ problem: { tone: 'error', text: 'The AI took too long. Try again.', retry: 'draft' } }) };
export const SavedBySession = { render: draft({ text: REPLY, ran: false }) };

const check = (state: object) => under(() => UI.replyPanel.check(state, on), true);
const said = (answer: string, why: string, old?: boolean) => ({ answer: { answer, why, sha: HEAD, old } });
export const CheckWaiting = { render: check({ running: true }) };
export const LooksAddressed = { render: check(said('addressed', 'The guard now runs first.')) };
export const PartlyAddressed = { render: check(said('partly', 'One of the two callers is guarded.')) };
export const NotAddressed = { render: check(said('not_addressed', 'The price is still read before the check.')) };
export const CouldNotTell = { render: check(said('unsure', 'The file moved.')) };
export const OutOfDate = { render: check(said('addressed', 'The guard now runs first.', true)) };
export const NothingNearChanged = { render: check({ unchanged: true }) };

export const WaitingForYou = { render: () => screen('ai', file('src/cart/total.ts', comment({ kind: 'waiting', aiReview: false, convention: null, author: 'sam-k', draft: true }))) };
const posted = (status: string | null) => () => screen('ai', file('src/cart/total.ts', comment({ kind: 'posted', check: true, status })));
export const PostedComment = { render: posted(null) };
export const PostedAddressed = { render: posted('addressed') };
export const PostedStatusMenu = { render: posted('addressed'), play: press('.prr-actions > .prr-anchor:last-child button') };

const onTop = (options: TopOptions) => () => screen('top', top(options), file('src/cart/total.ts', comment({ kind: 'quiet', convention: null })));
const openActions = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  const host = await seen(canvasElement, '.prr-page-actions');
  [...host.shadowRoot!.querySelectorAll<HTMLElement>('button[aria-haspopup]')].find((b) => b.textContent!.trim() === 'Review tools')!.click();
};
const drafts = { own: true, offers: { drafts: 3, pushedSinceComments: true } };
const back = { own: false, offers: { checks: 2, moved: true, newCommits: { count: 3 } } };
export const DraftAllBesideActions = { render: onTop(drafts) };
export const ActionsWithDrafts = { render: onTop(drafts), play: openActions };
export const ActionsComingBack = { render: onTop(back), play: openActions };
export const ActionsAfterForcePush = { render: onTop({ own: false, offers: { newCommits: { count: 0, forced: true } } }), play: openActions };

export const HiddenPoints = { render: () => screen('ai', el('div', { class: 'prr-ai-box' }, UI.replyPanel.points([
  { where: 'src/cart/total.ts:12', title: 'Check the item exists before reading its price.' },
  { where: 'src/cart/discount.ts:40', title: 'This branch can never run.' }] as unknown as PrrPoint[], { copy: () => Promise.resolve(true) }))),
  play: ({ canvasElement }: { canvasElement: HTMLElement }) => { canvasElement.querySelector('details')!.open = true; } };
