import '../extension/ui/reply-panel.js';
import { screen, comment, file, el, press, top, seen } from './page.ts';
import type { TopOptions } from './page.ts';

import { one, facts, finished, drawn } from './live.ts';
import type { Answer, Sent as Message } from './page.ts';
export default { title: '6 and 7/Replies and coming back', parameters: { ui: ['reply-panel'] } };

const UI = self.PRRUI;
const on = Object.fromEntries(['again', 'cancel', 'dismiss'].map((n) => [n, () => {}])) as Record<'again' | 'cancel' | 'dismiss', () => void>;
const HEAD = '4f9c2e7'.padEnd(40, '0');

const under = (node: () => HTMLElement, mine?: boolean) => () => {
  const box = () => { const part = node(); return el('div', { class: 'prr-ai-box' }, el('div', { 'data-kind': 'check' }, part)); };
  const card = comment(mine ? { kind: 'posted', under: box } : { kind: 'waiting', aiReview: false, convention: null, author: 'sam-k', draft: true, ownPullRequest: true, under: box });
  return screen('ai', file('src/cart/total.ts', card));
};
const check = (state: object) => under(() => UI.replyPanel.check(state, on), true);
const said = (answer: string, why: string, old?: boolean) => ({ answer: { answer, why, sha: HEAD, old, title: 'Return early when the item has gone', url: 'https://github.com/acme/widgets/commit/' + HEAD } });
export const CheckWaiting = { render: check({ running: true }) };
export const LooksAddressed = { render: check(said('addressed', 'The guard now runs first.')) };
export const PartlyAddressed = { render: check(said('partly', 'One of the two callers is guarded.')) };
export const NotAddressed = { render: check(said('not_addressed', 'The price is still read before the check.')) };
export const CouldNotTell = { render: check(said('unsure', 'The file moved.')) };
export const OutOfDate = { render: check(said('addressed', 'The guard now runs first.', true)) };

export const WaitingForYou = { render: () => screen('ai', file('src/cart/total.ts', comment({ kind: 'waiting', aiReview: false, convention: null, author: 'sam-k', draft: true }))) };
const posted = (status: string | null) => () => screen('ai', file('src/cart/total.ts', comment({ kind: 'posted', check: true, status })));
export const PostedComment = { render: posted(null) };
export const PostedAddressed = { render: posted('addressed') };
export const PostedStatusMenu = { render: posted('addressed'), play: press('.prr-actions > .prr-anchor:last-child button') };

const onTop = (options: TopOptions) => () => screen('top', top(options), file('src/cart/total.ts', comment({ kind: 'quiet', convention: null })));
const openActions = press('.prr-agent-button[aria-label$=" actions"], .prr-agent-button[aria-label="Copy prompt"]');
const drafts = { own: true, offers: { drafts: 3, pushedSinceComments: true } };
const back = { own: false, offers: { checks: 2, moved: true, newCommits: { count: 3 } } };
export const ActionsWithDrafts = { render: onTop(drafts), play: openActions };
export const ActionsComingBack = { render: () => screen('top', top(back), file('src/cart/total.ts', ...[1, 2].map(() => comment({ kind: 'posted', convention: null })))), play: openActions };

export const HiddenPoints = { render: () => screen('ai', el('div', { class: 'prr-ai-box' }, UI.replyPanel.points([
  { where: 'src/cart/total.ts:6', title: 'Check the item exists before reading its price.' },
  { where: 'src/cart/discount.ts:40', title: 'This branch can never run.' }] as unknown as PrrPoint[], { copy: () => Promise.resolve(true), status: (point) => (point.where.endsWith(':40') ? 'addressed' : null), set: () => Promise.resolve(true) }))),
  play: ({ canvasElement }: { canvasElement: HTMLElement }) => { canvasElement.querySelector('details')!.open = true; } };

// what goes wrong, reached through content/reply.js itself
type Play = { canvasElement: HTMLElement };
export const AnswerNotSaved = {
  render: one({ kind: 'posted' }, (message, rows) => {
    if (message.op === 'reply_facts') return facts(message, rows);
    if (message.type === 'ai.check') return { ok: true, job: 'j1', state: 'queued' };
    if (message.type === 'ai.job') return finished([{ key: rows[0]!.node_id, answer: 'yes', text: 'The empty cart is now checked.' }]);
    if (message.op === 'comment_save') return { ok: false, state: 'host-error' };
    return undefined;
  }),
  play: async ({ canvasElement }: Play) => { const node = await drawn(canvasElement); await self.PRR.reply.check(node); }
};
const GONE = 'This comment was deleted on GitHub.';
const unread: Answer = (message: Message, rows) => (message.op === 'reply_facts' ? facts(message, rows, GONE) : undefined);
export const CommentUnreadWhenChecking = {
  render: one({ kind: 'posted' }, unread),
  play: async ({ canvasElement }: Play) => { const node = await drawn(canvasElement); await self.PRR.reply.check(node); }
};
