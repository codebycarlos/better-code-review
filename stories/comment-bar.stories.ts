// GitHub's own bar on both Files changed pages, over real code: one row with the tracker and Copy prompt in it.
// Narrow the window to see what gives way: GitHub's view controls go into the gear, then ours gets smaller.
import '../extension/ui/ai-panel.js';
import { screen, seen, press, el } from './page.ts';
import { filesChanged, filesLayout } from './github-page.ts';
import type { CommentOptions, TopOptions } from './page.ts';

export default { title: 'New features/Next and previous comment', parameters: { ui: ['tracker', ] } };

const FILES: PrrTrackerFile[] = (['viewed', 'viewed', 'changed', 'unviewed', 'unviewed'] as const).map((state, i) => ({ path: ['src/cart/total.ts', 'src/basket.ts', 'src/delivery.ts', 'src/voucher.ts', 'README.md'][i]!, state }));
const PENDING: CommentOptions[] = [{ status: 'ready' }, { status: 'improve' }, {}];
const said: CommentOptions = { kind: 'waiting', aiReview: false, convention: null };
const TO_ADDRESS: CommentOptions[] = [{ ...said, status: 'addressed' }, said, said].map((one) => ({ ...one, ownPullRequest: true }));
// conversations you started, answered by the author
const TO_LOOK = Array.from({ length: 2 }, (): CommentOptions[] => [{ kind: 'posted', aiReview: false, convention: null, when: 'yesterday' }, { ...said, body: 'Done in the last commit.' }]);
const page = (comments: (CommentOptions | CommentOptions[])[], options: TopOptions = {}) => (args: unknown, { globals }: { globals: Record<string, string> }) =>
  screen('comment-bar', filesChanged(filesLayout(globals), { files: FILES, ...options }, comments));
// two presses of Next: the second one
const moved = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  for (let i = 0; i < 2; i++) ((await seen(canvasElement, '.prr-track-arrows .prr-tip-anchor:last-child button')) as HTMLElement).click();
  await seen(canvasElement, '.prr-track-cell[aria-current]');
};

const classic = { globals: { files: 'classic' } }, react = { globals: { files: 'new' } };
const dark = { theme: 'dark' }, narrow = { viewport: { value: 'narrow' } };
export const ClassicPending = { render: page(PENDING), ...classic };
export const ClassicPendingScrolled = { render: page(PENDING), play: moved, ...classic };
export const ClassicPendingDark = { render: page(PENDING), globals: { files: 'classic', ...dark } };
export const ClassicPendingNarrow = { render: page(PENDING), globals: { files: 'classic', ...narrow } };
export const ClassicToAddress = { render: page(TO_ADDRESS, { own: true }), ...classic };
export const ClassicOthersConversations = { render: page(TO_LOOK), ...classic };
// your own, with pending comments too: both are counted
export const ClassicBothKinds = { render: page([...TO_ADDRESS, { status: 'ready' }], { own: true }), ...classic };
export const ClassicFiles = { render: page(PENDING, { track: 'files' }), ...classic };
export const ClassicFilesNotKnown = { render: page(PENDING, { files: undefined }), ...classic };
export const ClassicNothingKnown = { render: page([said], { files: undefined, unread: true }), ...classic };
export const NewPending = { render: page(PENDING), ...react };
export const NewPendingScrolled = { render: page(PENDING), play: moved, ...react };
export const NewPendingDark = { render: page(PENDING), globals: { files: 'new', ...dark } };
export const NewPendingNarrow = { render: page(PENDING), globals: { files: 'new', ...narrow } };
export const NewPendingHero = { render: page([{ status: 'improve', ai: { improve: true }, request: '- "the next line reads its price": Say which line, and what to check first.' }, { status: 'ready' }, {}]), ...react };
// the README's picture: an AI review's comment, with a better wording offered under it
const SUGGESTION = '`find` can return nothing when the item has left the cart. Could you check for that before reading its price?';
const noop = Object.fromEntries(['instruction', 'text', 'start', 'retry', 'improve', 'cancel', 'update', 'dismiss', 'close', 'useFresh'].map((n) => [n, () => {}]));
const suggestion = () => el('div', { class: 'prr-ai-box' }, el('div', { 'data-kind': 'improve' },
  self.PRRUI.aiPanel.improve({ text: SUGGESTION, instruction: '' } as any, noop as unknown as PrrAiImproveOn)));
export const NewPendingAi = { render: page([{ under: suggestion }, { status: 'ready' }, { status: 'improve' }]), ...react };
export const NewToAddress = { render: page(TO_ADDRESS, { own: true }), ...react };
export const NewFiles = { render: page(PENDING, { track: 'files' }), ...react };
