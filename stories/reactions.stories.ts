// A comment with GitHub's emoji reaction row. content/block.js decides where the buttons go, as on github.com.
import { screen, comment, file, el } from './page.ts';

export default { title: '5a/1 Comment block/Beside reactions', parameters: { ui: ['comment-block', 'set-status'] } };

const FEW = [['👍', 2], ['🎉', 1]];
const MANY = [['👍', 12], ['👎', 1], ['😄', 3], ['🎉', 4], ['😕', 2], ['❤️', 8], ['🚀', 5], ['👀', 6]];
const on = (reactions, more = {}) => () => screen('reactions', file('src/cart/total.ts', comment({ reactions, ...more })));
const narrow = (reactions, more) => () => el('div', { class: 'gh-narrow' }, on(reactions, more)());

export const NoReactions = { render: on([]) };
export const AFew = { render: on(FEW) };
export const Many = { render: on(MANY) };
export const NarrowCard = { render: narrow(MANY) };
export const NewPageAFew = { render: on(FEW, { react: true }) };
export const NewPageNarrowCard = { render: narrow(MANY, { react: true }) };
