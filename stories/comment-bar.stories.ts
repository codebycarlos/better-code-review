// Next and Previous comment on both Files changed pages: the strip above the files, and the thin row under GitHub's sticky bar.
import { screen, seen } from './page.ts';
import { filesChanged, filesLayout } from './github-page.ts';
import type { CommentOptions } from './page.ts';

export default { title: 'New features/Next and previous comment', parameters: { ui: ['progress-strip'] } };

const PENDING = [{ status: 'ready' }, { status: 'improve' }, {}];
const POSTED = Array(3).fill({ kind: 'waiting', draft: false, aiReview: false, convention: null });
const page = (comments: CommentOptions[]) => (args: unknown, { globals }: { globals: Record<string, string> }) => screen('comment-bar', filesChanged(filesLayout(globals), {}, comments));
// two presses of Next: the second comment, with the strip gone and the thin row showing
const moved = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  ((await seen(canvasElement, '.prr-strip-next')) as HTMLElement).click();
  ((await seen(canvasElement, '.prr-strip-next')) as HTMLElement).click();
  await seen(canvasElement, '.prr-nav');
};

const classic = { globals: { files: 'classic' } }, react = { globals: { files: 'new' } };
export const ClassicPending = { render: page(PENDING), ...classic };
export const ClassicPendingScrolled = { render: page(PENDING), play: moved, ...classic };
export const ClassicUnresolved = { render: page(POSTED), ...classic };
export const NewPending = { render: page(PENDING), ...react };
export const NewPendingScrolled = { render: page(PENDING), play: moved, ...react };
export const NewUnresolved = { render: page(POSTED), ...react };
