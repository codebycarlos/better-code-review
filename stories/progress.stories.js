import { screen, comment, file, top, el, seen, press } from './page.js';

export default { title: '5a/4 Progress strip', parameters: { ui: ['progress-strip'] } };

const list = (ready, improve, none) => [].concat(Array(ready).fill('ready'), Array(improve).fill('improve'), Array(none).fill(null));
const at = (statuses, tall) => () => screen('progress', top({ sticky: true, own: false, more: statuses.slice(1) }),
  file('src/cart/total.ts', comment({ status: statuses[0] })), ...(tall ? [el('div', { class: 'gh-tall' })] : []));
const scrolled = async ({ canvasElement }) => {
  await seen(canvasElement, '.prr-strip');
  window.scrollTo(0, document.body.scrollHeight);
  await seen(canvasElement, '.prr-nav');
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

const posted = (n, more) => Array.from({ length: n }, () => ({ posted: true, ...more }));
const unresolved = (pending, open, outdated, tall) => () => screen('progress',
  top({ sticky: true, own: false, more: [...list(0, 0, Math.max(0, pending - 1)), ...posted(open - (pending ? 0 : 1)), ...posted(outdated, { outdated: true })] }),
  ...(open || pending ? [file('src/cart/total.ts', comment(pending ? {} : { kind: 'waiting', draft: false }))] : [file('src/cart/total.ts')]),
  ...(tall ? [el('div', { class: 'gh-tall' })] : []));

export const Unresolved = { render: unresolved(0, 12, 0) };
export const PendingAndUnresolved = { render: unresolved(5, 12, 0) };
export const SwappedToUnresolved = { render: unresolved(5, 12, 0), play: press('.prr-strip-swap[data-set="unresolved"]') };
export const UnresolvedWithOutdated = { render: unresolved(0, 8, 4) };
export const UnresolvedWithOneOutdated = { render: unresolved(0, 8, 1) };
export const OnlyOutdated = { render: () => screen('progress', top({ sticky: true, own: false, more: posted(4, { outdated: true }) }), file('src/cart/total.ts')) };
export const StickyBarUnresolved = { render: unresolved(0, 12, 0, true), play: async (story) => {
  (await seen(story.canvasElement, '.prr-strip-next')).click();
  await scrolled(story);
} };
export const StickyBarNarrow = { render: () => el('div', { style: 'width: 360px' }, unresolved(5, 12, 0, true)()), play: scrolled };
