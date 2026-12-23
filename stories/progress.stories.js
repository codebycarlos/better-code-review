import { screen, comment, file, handlers } from './page.js';

export default { title: '5a/4 Progress strip' };
const UI = self.PRRUI;

const list = (ready, improve, none) => [].concat(Array(ready).fill('ready'), Array(improve).fill('improve'), Array(none).fill(null));
const at = (statuses) => () => {
  const strip = UI.progressStrip.build({ statuses }, handlers);
  return screen('progress', ...[strip && strip.root, file('src/cart/total.ts', comment({ conventionClosed: true, status: statuses[0] || null }))].filter(Boolean));
};

export const NoStatusYet = { render: at(list(0, 0, 12)) };
export const PartlyMarked = { render: at(list(3, 1, 8)) };
export const AllMarked = { render: at(list(10, 2, 0)) };
export const OneComment = { render: at(list(0, 0, 1)) };
export const AHundredComments = { render: at(list(30, 8, 62)) };
