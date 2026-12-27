import { screen, comment, file, top, el, seen, press } from './page.ts';
import type { TopOptions } from './page.ts';

export default { title: '5a/4 Progress strip', parameters: { ui: ['progress-strip'] } };

const list = (ready: number, improve: number, none: number): NonNullable<TopOptions['more']> => ([] as (string | null)[]).concat(Array(ready).fill('ready'), Array(improve).fill('improve'), Array(none).fill(null));
const at = (statuses: NonNullable<TopOptions['more']>, tall?: boolean) => () => screen('progress', top({ sticky: true, own: false, more: statuses.slice(1) }),
  file('src/cart/total.ts', comment({ status: statuses[0] as string | null | undefined })), ...(tall ? [el('div', { class: 'gh-tall' })] : []));
const scrolled = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  await seen(canvasElement, '.prr-strip');
  window.scrollTo(0, document.body.scrollHeight);
  await seen(canvasElement, '.prr-strip-host[data-prr-stuck]');
};

export const NoStatusYet = { render: at(list(0, 0, 12)) };
export const PartlyMarked = { render: at(list(3, 1, 8)) };
export const AllMarked = { render: at(list(10, 2, 0)) };
export const OneComment = { render: at(list(0, 0, 1)) };
export const AHundredComments = { render: at(list(30, 8, 62)) };
export const StickyBar = { render: at(list(3, 1, 8), true), play: scrolled };
export const StickyBarWithAHundredComments = { render: at(list(30, 8, 62), true), play: scrolled };

export const PartialCommentData = { render: () => screen('progress', top({ sticky: true, own: false, unread: true }),
  file('src/cart/total.ts', comment({}), comment({}))) };

const posted = (n: number, more?: object) => Array.from({ length: n }, () => ({ posted: true as const, ...more }));
const unresolved = (pending: number, open: number, outdated: number, tall?: boolean) => () => screen('progress',
  top({ sticky: true, own: false, more: [...list(0, 0, Math.max(0, pending - 1)), ...posted(open - (pending ? 0 : 1)), ...posted(outdated, { outdated: true })] }),
  ...(open || pending ? [file('src/cart/total.ts', comment(pending ? {} : { kind: 'waiting', draft: false }))] : [file('src/cart/total.ts')]),
  ...(tall ? [el('div', { class: 'gh-tall' })] : []));

export const Unresolved = { render: unresolved(0, 12, 0) };
export const PendingAndUnresolved = { render: unresolved(5, 12, 0) };
export const SwappedToUnresolved = { render: unresolved(5, 12, 0), play: press('.prr-strip-swap', '.prr-strip-more [role="menuitemradio"][aria-checked="false"]') };
export const UnresolvedWithOutdated = { render: unresolved(0, 8, 4) };
export const UnresolvedWithOneOutdated = { render: unresolved(0, 8, 1) };
export const OnlyOutdated = { render: () => screen('progress', top({ sticky: true, own: false, more: posted(4, { outdated: true }) }), file('src/cart/total.ts')) };
export const StickyBarUnresolved = { render: unresolved(0, 12, 0, true), play: async (story: { canvasElement: HTMLElement }) => {
  ((await seen(story.canvasElement, '.prr-strip-next')) as HTMLElement).click();
  await scrolled(story);
} };
export const StickyBarNarrow = { render: () => el('div', { style: 'width: 320px' }, unresolved(5, 12, 0, true)()), play: scrolled };
