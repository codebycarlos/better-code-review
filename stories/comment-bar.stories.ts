// GitHub's own bar on both Files changed pages, over real code: one row with the tracker and Copy prompt in it.
// Narrow the window to see what gives way: GitHub's view controls go into the gear, then ours gets smaller.
import '../extension/ui/result-box.js';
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
const page = (comments: (CommentOptions | CommentOptions[])[], options: TopOptions = {}, gap?: number | number[]) => (args: unknown, { globals }: { globals: Record<string, string> }) =>
  screen('comment-bar', filesChanged(filesLayout(globals), { files: FILES, ...options }, comments, gap));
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
// the README's first picture: a mistake in your own comment, marked, with what to change being typed
const WRONG = { status: 'improve', ai: { improve: true }, body: '`find` returns nothing when the item has left the cart, so the total comes out as zero.', request: '- "the total comes out as zero": Wrong, it throws. The next line reads price from undefined.' } as const;
const ASKED: CommentOptions = { kind: 'waiting', aiReview: false, convention: null, agent: 'Claude', author: 'alex', when: '2 hours ago', body: 'Should an empty cart total zero, or is that an error?' };
export const NewPendingHero = { render: page([[ASKED], WRONG, { status: 'ready' }], {}, [4, 6]), ...react };
// the README's picture: an agent review's comment, edited in place
const edited = () => self.PRRUI.resultBox.box({ title: 'Edited', tone: 'done', undo: true }, { undo: () => {} });
export const NewPendingAi = { render: page([{ under: edited }, { status: 'ready' }, { status: 'improve' }]), ...react };
export const NewToAddress = { render: page(TO_ADDRESS, { own: true }), ...react };
export const NewFiles = { render: page(PENDING, { track: 'files' }), ...react };
