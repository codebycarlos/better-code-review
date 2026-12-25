import { screen, comment, file, top, el, seen } from './page.js';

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
