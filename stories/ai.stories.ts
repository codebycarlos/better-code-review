import '../extension/ui/result-box.js';
import { screen, comment, file, el, press, top } from './page.ts';

export default { title: '5b/1 Improve with AI', parameters: { ui: ['result-box', 'confirm'] } };

const UI = self.PRRUI;
const nothing = () => {};
const on = { stop: nothing, dismiss: nothing, undo: nothing };
const state = (made: object, body?: string) => () => screen('ai', file('src/cart/total.ts',
  comment({ ...(body ? { body } : {}), under: () => UI.resultBox.box(made as PrrResultState, on) })));
const running = (words: string, action: string, noStop?: boolean) => state({ running: true, words, action, noStop, started: Date.now() - 12000 });
const COMMIT = { hash: 'a'.repeat(40), title: 'Guard the empty cart', description: 'Return zero when the item has left the cart.', url: 'https://github.com/acme/widgets/commit/aaaaaaa' };

export const Rewording = { render: running('Claude is rewording this', 'Reword') };
export const Explaining = { render: running('Claude is explaining this', 'Explain') };
export const Addressing = { render: running('Claude is addressing this', 'Address') };
export const BulkRunning = { render: running('Claude is addressing this', 'Address', true) };
export const Reworded = { render: state({ title: 'Reworded', tone: 'done', undo: true }, '`find` can return nothing when the item has left the cart. Could you check for that before reading its price?') };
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

const onTop = (improve: any) => () => screen('top', top({ own: false, improve, more: ['ai', 'ai'] }), file('src/cart/total.ts', comment({ aiReview: false, convention: null })));
const openActions = press('.prr-page-actions .prr-copy button');
export const ActionsWithImprove = { render: onTop(3), play: openActions };
export const ActionsNothingMarked = { render: onTop(0), play: openActions };
