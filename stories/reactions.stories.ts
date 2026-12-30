// A comment with GitHub's emoji reaction row. content/block.js decides where the buttons go, as on github.com.
import { screen, comment, file, el } from './page.ts';
import type { CommentOptions } from './page.ts';

export default { title: '5a/1 Comment block/Beside reactions', parameters: { ui: ['comment-block', 'set-status'] } };

const FEW = [['👍', 2], ['🎉', 1]] as NonNullable<CommentOptions['reactions']>;
const MANY = [['👍', 12], ['👎', 1], ['😄', 3], ['🎉', 4], ['😕', 2], ['❤️', 8], ['🚀', 5], ['👀', 6]] as NonNullable<CommentOptions['reactions']>;
const on = (reactions: CommentOptions['reactions'], more: object = {}) => () => screen('reactions', file('src/cart/total.ts', comment({ reactions, ...more })));
const narrow = (reactions: CommentOptions['reactions'], more?: object) => () => el('div', { class: 'gh-narrow' }, on(reactions, more)());

export const NoReactions = { render: on([]) };
export const AFew = { render: on(FEW) };
export const Many = { render: on(MANY) };
export const NarrowCard = { render: narrow(MANY) };
export const NewPageAFew = { render: on(FEW, { react: true }) };
export const NewPageNarrowCard = { render: narrow(MANY, { react: true }) };
// all eight in a card barely wider than the comment's header: the three buttons stay beside GitHub's own
export const EightReactionsNarrowest = { render: () => el('div', { class: 'gh-narrow', style: 'max-width: 340px' }, on(MANY)()) };
