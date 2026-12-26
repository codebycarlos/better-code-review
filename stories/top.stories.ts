import { screen, comment, file, top, press, seen, el } from './page.ts';
import type { TopOptions } from './page.ts';

export default { title: '5a/2 Top of the pull request', parameters: { ui: ['pr-actions', 'menu'] } };

const many = (n: number, kind: string) => Array(n).fill(kind);
// the sample comment is someone's turn only while something waits on an open pull request
const at = ({ waiting = 0, ...options }) => () => screen('top', top({ own: true, more: many(Math.max(0, waiting - 1), 'waiting'), ...options }),
  file('src/cart/total.ts', comment({ kind: waiting && options.state !== 'merged' ? 'waiting' : 'quiet', author: 'sam-k', when: '2 hours ago' })));
const review = (options: Omit<TopOptions, 'improve'> & { improve?: boolean | number }) => () => screen('top', top({ own: false, ...options } as TopOptions), file('src/cart/total.ts', comment({})));
const COPY = '.gh-header-actions .prr-copy button';
const actions = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  const host = await seen(canvasElement, '.prr-page-actions');
  [...host.shadowRoot!.querySelectorAll<HTMLElement>('button[aria-haspopup]')].find((b) => b.textContent!.trim() === 'Review tools')!.click();
};

export const YourPullRequestThreeWaiting = { render: at({ waiting: 3 }) };
export const CopyPromptForAllComments = { render: at({ waiting: 3 }), play: press(COPY) };
export const CopyPromptForOneComment = { render: at({ waiting: 1 }), play: press(COPY) };
export const CopyPromptForMyPendingComments = { render: review({ unsent: 2, more: many(2, null as unknown as string) }), play: press('.prr-page-actions .prr-copy button') };
export const NothingWaiting = { render: at({ waiting: 0 }) };
export const Merged = { render: at({ waiting: 3, state: 'merged' }) };
export const ActionsWithAiComments = { render: review({ more: many(16, 'ai') }), play: actions };
export const ActionsNeverReviewed = { render: review({ reviewed: false }), play: actions };
export const ImproveAllBesideActions = { render: review({ improve: 3 }) };
export const FinishYourReviewOneComment = { render: review({ unsent: 1 }) };
export const FinishYourReviewTwelveComments = { render: review({ unsent: 12, more: many(11, null as unknown as string) }) };
export const FinishYourReviewPhoneWidth = { render: () => el('div', { style: 'width: 400px' }, review({ unsent: 3, more: many(2, null as unknown as string) })()) };
