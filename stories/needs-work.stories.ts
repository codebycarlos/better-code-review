// The "What should change?" field on your own pending comments and replies marked Needs work.
import '../extension/ui/ai-panel.js';
import { screen, comment, file, thread, top, el, press, seen } from './page.ts';
import type { CommentOptions } from './page.ts';

export default { title: '5a/3 What should change', parameters: { ui: ['change-box', 'textbox', 'markdown', 'comment-block', 'ai-panel', 'copy-prompt'] } };

const UI = self.PRRUI;
const WANTED = 'Say what the reader should do first, then why. Keep it to two sentences.';
const AI = { improve: true };
const needs = (options: CommentOptions = {}) => comment({ status: 'improve', ai: AI, ...options });
const one = (options: CommentOptions = {}) => () => screen('change', file('src/cart/total.ts', needs(options)));
const pair = (first: CommentOptions, second: CommentOptions) => () => screen('change', file('src/cart/total.ts',
  thread([needs(first), needs({ convention: null, aiReview: false, body: 'Same for the discount lookup.', ...second })], { reply: true, resolve: true })));

const type = (words: string) => async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  const field = await seen(canvasElement, '.prr-change textarea') as HTMLTextAreaElement;
  field.focus();
  field.value = words;
  field.dispatchEvent(new Event('input', { bubbles: true }));
};
const narrow = { globals: { viewport: { value: 'narrow' } } };
const dark = { globals: { theme: 'dark' } };
const suggestion = () => el('div', { class: 'prr-ai-box' }, el('div', { 'data-kind': 'improve' }, UI.aiPanel.improve(
  { text: '`find` can return nothing here. Check for that before reading the price.', instruction: '' } as any,
  Object.fromEntries(['instruction', 'text', 'start', 'retry', 'improve', 'cancel', 'update', 'dismiss', 'close', 'useFresh'].map((n) => [n, () => {}])) as any)));

export const Empty = { render: one() };
export const Filled = { render: one({ request: WANTED }) };
export const Typing = { render: one(), play: type(WANTED) };
export const Preview = { render: one({ request: 'Name `find`, and say what happens when it finds nothing.' }), play: press('.prr-change [role="tab"]:last-of-type') };
export const SaveFailed = { render: one({ saveFails: true }), play: async (context: { canvasElement: HTMLElement }) => {
  await type(WANTED)(context);
  (await seen(context.canvasElement, '.prr-change textarea') as HTMLTextAreaElement).blur();
} };
export const AiRewriteSuggested = { render: one({ request: WANTED, rewrite: 'suggested', under: suggestion }) };
export const WithoutAi = { render: one({ request: WANTED, ai: undefined }) };
export const NewThread = { render: () => screen('change', file('src/cart/total.ts', thread([needs({ request: WANTED })], { reply: true }))) };
export const PendingReply = { render: () => screen('change', file('src/cart/total.ts', thread([
  comment({ kind: 'posted', when: 'yesterday', convention: null }), needs({ aiReview: false, convention: null, body: 'Still happens on an empty cart.', request: WANTED })],
  { reply: true, resolve: true }))) };
export const TwoPendingInOneThread = { render: pair({ request: WANTED }, {}) };
export const CopyMenu = { render: one({ request: WANTED }), play: press('.prr-copy button') };
export const BulkMenu = { render: () => screen('change', top({ own: false, improve: true, more: ['improve', 'improve'] }), file('src/cart/total.ts', needs({ request: WANTED }))),
  play: async (context: { canvasElement: HTMLElement }) => {
    await seen(context.canvasElement, '.prr-page-actions .prr-copy button');
    await new Promise((done) => setTimeout(done, 500));   // the bar is drawn once more when the saved review arrives
    await press('.prr-page-actions .prr-copy button')(context);
  } };
export const Narrow = { ...narrow, render: one({ request: WANTED }) };
export const Dark = { ...dark, render: one({ request: WANTED }) };
export const DarkSaveFailed = { ...dark, ...SaveFailed };
