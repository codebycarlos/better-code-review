// The tracker in GitHub's own bar on both Files changed pages, over real code: how far you are, and the arrows to the next comment.
import { screen, seen } from './page.ts';
import { filesChanged, filesLayout } from './github-page.ts';
import type { CommentOptions } from './page.ts';

export default { title: 'New features/Next and previous comment', parameters: { ui: ['tracker', 'pr-actions'] } };

const PENDING = [{ status: 'ready' }, { status: 'improve' }, {}];
const POSTED = Array(3).fill({ kind: 'waiting', draft: false, aiReview: false, convention: null });
const page = (comments: CommentOptions[]) => (args: unknown, { globals }: { globals: Record<string, string> }) => screen('comment-bar', filesChanged(filesLayout(globals), {}, comments));
// two presses of Next: the second comment
const moved = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  for (let i = 0; i < 2; i++) ((await seen(canvasElement, '.prr-track-arrows .prr-tip-anchor:last-child button')) as HTMLElement).click();
  await seen(canvasElement, '.prr-track-cell[aria-current]');
};

const classic = { globals: { files: 'classic' } }, react = { globals: { files: 'new' } };
export const ClassicPending = { render: page(PENDING), ...classic };
export const ClassicPendingScrolled = { render: page(PENDING), play: moved, ...classic };
export const ClassicUnresolved = { render: page(POSTED), ...classic };
export const NewPending = { render: page(PENDING), ...react };
export const NewPendingScrolled = { render: page(PENDING), play: moved, ...react };
export const NewUnresolved = { render: page(POSTED), ...react };
