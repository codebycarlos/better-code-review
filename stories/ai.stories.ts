import '../extension/ui/result-box.js';
import { screen, comment, file, thread, el, press, top, seen } from './page.ts';

import { live, one, facts, finished, drawn, click, until, saidYes, HEAD } from './live.ts';
import type { Answer } from './page.ts';
export default { title: '5b/1 Edit', parameters: { ui: ['result-box', 'confirm'] } };

const UI = self.PRRUI;
const nothing = () => {};
const on = { stop: nothing, dismiss: nothing, undo: nothing };
const state = (made: object, body?: string) => () => screen('ai', file('src/cart/total.ts',
  comment({ ...(body ? { body } : {}), under: () => UI.resultBox.box(made as PrrResultState, on) })));
const running = (words: string, action: string, noStop?: boolean) => state({ running: true, words, action, noStop, started: Date.now() - 12000 });
const COMMIT = { hash: 'a'.repeat(40), title: 'Guard the empty cart', description: 'Return zero when the item has left the cart.', url: 'https://github.com/acme/widgets/commit/aaaaaaa' };

export const Editing = { render: running('Claude is editing this', 'Edit') };
export const Explaining = { render: running('Claude is explaining this', 'Explain') };
export const Addressing = { render: running('Claude is addressing this', 'Address') };
export const BulkRunning = { render: running('Claude is addressing this', 'Address', true) };
export const Edited = { render: state({ title: 'Edited', tone: 'done', undo: true }, '`find` can return nothing when the item has left the cart. Could you check for that before reading its price?') };
export const Explanation = { render: state({ title: 'Explanation', sub: 'only visible to you', text: 'The list can be empty here, so the next line would read a price from nothing.' }) };
export const Addressed = { render: state({ title: 'Addressed', tone: 'done', text: 'Guarded the empty cart.', commits: [COMMIT] }) };
export const CouldNotAddress = { render: state({ title: 'Couldn\u2019t address this', tone: 'bad', error: 'Address ended without a result.', details: 'exit status 1' }) };
export const NoCodeChanged = { render: state({ title: 'No code changed', text: 'This is a question, so a reply was drafted.' }) };
export const Stopped = { render: state({ title: 'Stopped. Nothing changed' }) };
export const Reverted = { render: state({ title: 'Reverted', tone: 'done' }) };
export const CommitKept = { render: state({ title: 'Stopped. The commit was kept', commits: [COMMIT] }) };
export const PendingReplyAlready = { render: state({ title: 'You already have a pending reply here.' }) };
export const NotAddressedYet = { render: state({ title: 'Claude check', verdict: 'Not addressed yet.', text: 'The price is still read without a check.', small: 'Checked commit bbbbbbb' }) };
export const StopAfterCommit = { render: () => {
  setTimeout(() => UI.confirm.ask({ title: 'Keep what Claude committed?', content: UI.resultBox.commits([COMMIT]), wide: true,
    lines: ['It was committed before you pressed Stop.', 'Revert makes a new commit that undoes it.'], confirmLabel: 'Revert', cancelLabel: 'Leave it', run: async () => true }), 100);
  return el('div', { style: 'min-height:420px' });
} };

export const CommentMenu = { render: () => screen('ai', file('src/cart/total.ts', comment())), play: press('[aria-label="Actions"]') };

export const SparkleMenu = { ...CommentMenu, play: press('.prr-agent-button') };

// drafting a reply to someone else's comment, as How it works shows it
const THEIRS = { kind: 'waiting', ownPullRequest: true, aiReview: false, convention: null, when: '2 hours ago' } as const;
const theirs = (under?: () => Element) => () => screen('comment-theirs', file('src/cart/total.ts', comment({ ...THEIRS, under })));
export const TheirSparkleMenu = { render: theirs(), play: press('.prr-agent-button') };
export const DraftingNeutral = { render: theirs(() => UI.resultBox.box({ running: true, words: 'Your agent is drafting a reply', action: 'Draft reply', started: Date.now() - 12000 }, on)) };
export const DraftedReply = { render: () => screen('comment-thread', file('src/cart/total.ts', thread([comment(THEIRS),
  comment({ aiReview: false, convention: null, body: 'Good catch. I will return early when the item is missing.' })]))) };

const onTop = (improve: any) => () => screen('top', top({ own: false, improve, more: ['ai', 'ai'] }), file('src/cart/total.ts', comment({ aiReview: false, convention: null })));
const openActions = press('.prr-page-actions .prr-agent-button');
export const ActionsWithImprove = { render: onTop(3), play: openActions };
export const ActionsNothingMarked = { render: onTop(0), play: openActions };

// what goes wrong, reached through content/agent.js itself
type Play = { canvasElement: HTMLElement };
const starts = (kind: string) => async ({ canvasElement }: Play) => { const node = await drawn(canvasElement); await self.PRR.agent.start(kind, [node]); };
const failing = (kind: 'reword' | 'explain', answer: Answer) => ({ render: one(kind === 'reword' ? { kind: 'pending' } : { kind: 'waiting' }, answer), play: starts(kind) });
const stopped: Answer = (message, rows) => {
  if (message.op === 'reply_facts') return facts(message, rows);
  if (message.type === 'ai.improve' || message.type === 'ai.explain') return { ok: false, state: 'host-error', detail: 'The agent stopped before it answered.' };
  return undefined;
};

export const CouldNotReadComment = failing('explain', (message, rows) => (message.op === 'reply_facts' ? facts(message, rows, 'This comment was deleted on GitHub.') : undefined));
export const CouldNotEdit = failing('reword', stopped);
export const CouldNotExplain = failing('explain', stopped);

// the review was submitted, or the words removed, after the page was drawn
const changed = (change: object) => {
  let now = false;
  return {
    render: one({ kind: 'pending' }, (message, rows) => (message.op === 'pr_comments' && now
      ? { ok: true, viewer: 'you', author: 'sam-k', state: 'open', data: {}, ai: 'on', comments: rows.map((r) => ({ ...r, ...change })) } : undefined)),
    play: async ({ canvasElement }: Play) => { const node = await drawn(canvasElement); now = true; await self.PRR.agent.start('reword', [node]); now = false; }
  };
};
export const EditNoLongerPending = changed({ pending: false });
export const EditCommentEmpty = changed({ body: '' });

const AFTER = '`find` can return nothing here. Could you check for that before reading the price?';
export const CouldNotUndo = {
  render: one({ kind: 'pending' }, (message, rows) => {
    const node = rows[0]!.node_id;
    if (message.type === 'ai.improve') return { ok: true, job: 'j1', state: 'queued' };
    if (message.type === 'ai.job') return finished([{ key: node, text: AFTER }], { [node]: { ok: true, updated: true, body: AFTER } });
    if (message.op === 'comment_update') return { ok: false, message: 'The comment has changed on GitHub since it was edited.' };
    return undefined;
  }),
  play: async ({ canvasElement }: Play) => { await starts('reword')({ canvasElement }); await click(canvasElement, '[data-act="undo-result"]'); }
};

// the agent is told to stop and carries on
const stillRunning = { id: 'run1', state: 'running', results: [], commits: [] };
let sent = false;
export const CouldNotStop = {
  loaders: [async () => { sent = false; return {}; }],
  render: () => live('stop', (message, rows) => {
    if (message.op === 'reply_facts') return facts(message, rows);
    if (message.type === 'ai.address') { sent = true; return { ok: true, output: { id: 'run1' } }; }
    if (message.type === 'ai.addresses') return { ok: true, output: { runs: sent ? [stillRunning] : [] } };
    if (message.type === 'ai.stop') return { ok: true };
    return undefined;
  }, top({ own: true }), file('src/cart/total.ts', comment({ kind: 'waiting', ownPullRequest: true, convention: null }))),
  play: async ({ canvasElement }: Play) => {
    await drawn(canvasElement);
    await click(await seen(canvasElement, '.gh-header-actions') as HTMLElement, '.prr-agent-button');
    await click(canvasElement, '[data-item="marked"]');
    // once the run has started: stopping before then only calls it off
    await until(() => sent);
    await new Promise((next) => setTimeout(next, 100));
    await click(canvasElement, 'button[aria-label="Stop Claude"]');
  }
};

// Stop after a commit, then a revert that does not apply
let asked = false;
export const CouldNotRevert = {
  loaders: [async () => { asked = false; return {}; }],
  render: one({ kind: 'waiting', ownPullRequest: true }, (message, rows) => {
    if (message.op === 'reply_facts') return facts(message, rows);
    if (message.type === 'ai.address') return { ok: true, output: { id: 'run2' } };
    if (message.type === 'ai.stop') { asked = true; return { ok: true }; }
    if (message.type === 'ai.addresses') return { ok: true, output: { runs: asked ? [{ id: 'run2', state: 'stopped', results: [], commits: [{ ...COMMIT, hash: HEAD }], folder: '/home/you/code/widgets' }] : [] } };
    if (message.op === 'revert') return { ok: false, message: 'A later commit changed the same lines, so it cannot be reverted by itself.' };
    return undefined;
  }),
  play: async ({ canvasElement }: Play) => {
    const node = await drawn(canvasElement);
    await self.PRR.agent.address([node]);
    await saidYes((self as unknown as { PRRUI: { confirm: Parameters<typeof saidYes>[0] } }).PRRUI.confirm, () => click(canvasElement, '[data-act="stop-agent"]'));
  }
};
