import '../extension/ui/reply-panel.js';
import { screen, comment, file, el, press, top, seen } from './page.ts';
import type { TopOptions } from './page.ts';

import { one, facts, finished, drawn, click, type, until } from './live.ts';
import type { Answer, Sent as Message } from './page.ts';
export default { title: '6 and 7/Replies and coming back', parameters: { ui: ['reply-panel'] } };

const UI = self.PRRUI;
const on = Object.fromEntries(['text', 'again', 'cancel', 'dismiss', 'send'].map((n) => [n, () => {}])) as Record<'text' | 'again' | 'cancel' | 'dismiss' | 'send', () => void>;
const HEAD = '4f9c2e7'.padEnd(40, '0');
const REPLY = 'Good catch. It now returns early when the item has left the cart.';

const under = (node: () => HTMLElement, mine?: boolean) => () => {
  const box = () => { const part = node(); return el('div', { class: 'prr-ai-box' }, el('div', { 'data-kind': part.classList.contains('prr-check') ? 'check' : 'draft' }, part)); };
  const card = comment(mine ? { kind: 'posted', under: box } : { kind: 'waiting', aiReview: false, convention: null, author: 'sam-k', draft: true, ownPullRequest: true, under: box });
  return screen('ai', file('src/cart/total.ts', card));
};
const draft = (state: object) => under(() => UI.replyPanel.draft({ canDraft: true, ran: true, text: '', ...state }, on as unknown as PrrDraftOn));
export const DraftWaiting = { render: draft({ running: true }) };
export const Draft = { render: draft({ text: REPLY }) };
export const NothingFound = { render: draft({ ai: { why: 'The agent found no change for this comment, so it wrote nothing. Write your reply, or notes for the agent.' } }) };
export const Sending = { render: draft({ text: REPLY, sending: true }) };
export const Sent = { render: draft({ sent: { message: 'Reply sent.', url: 'https://github.com/acme/widgets/pull/42' } }) };
export const PendingReview = { render: draft({ text: REPLY, problem: { tone: 'warning', text: 'You have a pending review, so nothing was sent.' } }) };
export const TookTooLong = { render: draft({ problem: { tone: 'error', text: 'The agent took too long. Try again.', retry: 'draft' } }) };
export const SavedBySession = { render: draft({ text: REPLY, ran: false }) };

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
const theirs = { kind: 'waiting' as const, draft: true };
const open = async (canvas: HTMLElement) => { const node = await drawn(canvas); self.PRR.reply.draft(node); };

const saving = (answer: () => object) => ({
  render: one(theirs, (message) => (message.op === 'reply_draft_save' ? answer() : undefined)),
  play: async ({ canvasElement }: Play) => { await open(canvasElement); await type(canvasElement, 'Good catch. I will check for that.'); }
});
let conflicts = 0;
export const DraftChangedInAnotherTab = saving(() => (conflicts++ % 2 ? { ok: true } : { ok: true, conflict: 'I can add a test for the empty cart too.' }));
export const DraftNotSaved = saving(() => ({ ok: false, state: 'host-error' }));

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

// the thread is resolved on GitHub after the box was opened
let resolved = false;
export const ThreadCanNoLongerBeRepliedTo = {
  render: one(theirs, (message, rows) => {
    if (message.op !== 'pr_comments') return undefined;
    return { ok: true, viewer: 'you', author: 'sam-k', state: 'open', data: {}, ai: 'on', comments: rows.map((r) => ({ ...r, resolved })) };
  }),
  loaders: [async () => { resolved = false; return {}; }],
  play: async ({ canvasElement }: Play) => { await open(canvasElement); resolved = true; await click(canvasElement, '[data-at="again"]'); }
};

const GONE = 'This comment was deleted on GitHub.';
const unread: Answer = (message: Message, rows) => (message.op === 'reply_facts' ? facts(message, rows, GONE) : undefined);
export const CommentUnreadWhenDrafting = {
  render: one(theirs, unread),
  play: async ({ canvasElement }: Play) => { await open(canvasElement); await click(canvasElement, '[data-at="again"]'); }
};
export const CommentUnreadWhenRewording = {
  render: one(theirs, unread),
  play: async ({ canvasElement }: Play) => {
    await open(canvasElement);
    await type(canvasElement, 'good catch will fix');
    await until(() => self.PRR.reply.flags().improve);
    await click(canvasElement, '[data-at="improve"]');
  }
};
export const CommentUnreadWhenChecking = {
  render: one({ kind: 'posted' }, unread),
  play: async ({ canvasElement }: Play) => { const node = await drawn(canvasElement); await self.PRR.reply.check(node); }
};
