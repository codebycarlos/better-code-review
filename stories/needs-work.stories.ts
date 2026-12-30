// Annotations on your own pending comments: highlighted words, or all of them, and what should change.
import '../extension/ui/result-box.js';
import { screen, comment, file, thread, top, press, seen, BODY } from './page.ts';
import type { CommentOptions } from './page.ts';

export default { title: '5a/3 Annotations', parameters: { ui: ['annotate', 'markdown', 'comment-block', 'result-box', 'copy-prompt'] } };

const whole = (text: string) => '- ' + JSON.stringify(text.replaceAll('`', '').replaceAll('\n\n', '\n')) + ': Say what the reader should do first, then why.';
const WANTED = whole(BODY), LONG = BODY + '\n\nCheck `item` first. Then add a test.';
const AI = { improve: true };
const needs = (options: CommentOptions = {}) => comment({ status: 'improve', ai: AI, ...options });
const one = (options: CommentOptions = {}) => () => screen('change', file('src/cart/total.ts', needs(options)));

// Cmd+A or Enter on the comment's own text
const on = (key: string, meta = false) => async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  const body = await seen(canvasElement, '[data-prr-annotatable]') as HTMLElement;
  body.focus();
  body.dispatchEvent(new KeyboardEvent('keydown', { key, metaKey: meta, bubbles: true }));
};
const narrow = { globals: { viewport: { value: 'narrow' } } };
const dark = { globals: { theme: 'dark' } };

export const None = { render: one() };
export const Highlighted = { render: one({ request: '- "the next line reads its price": Say which line, and what to check first.' }) };
export const HighlightEditor = { ...Highlighted, play: press('mark[data-prr-ann]') };
export const WholeComment = { render: one({ body: LONG, request: whole(LONG), reactions: [], react: true }) };
export const Editing = { render: one(), play: on('a', true) };
export const PickingSentences = { render: one(), play: on('Enter') };
export const SaveFailed = { render: one({ saveFails: true }), play: async (context: { canvasElement: HTMLElement }) => {
  await on('a', true)(context);
  const field = await seen(context.canvasElement, '.prr-ann-editor textarea') as HTMLTextAreaElement;
  field.value = 'Shorter.';
  field.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
} };
export const WithoutAi = { render: one({ request: WANTED, ai: undefined }) };
export const PendingReply = { render: () => screen('change', file('src/cart/total.ts', thread([
  comment({ kind: 'posted', when: 'yesterday', convention: null }), needs({ aiReview: false, convention: null, body: 'Still happens on an empty cart.', request: whole('Still happens on an empty cart.') })],
  { reply: true, resolve: true }))) };
export const BulkMenu = { render: () => screen('change', top({ own: false, improve: true, more: ['improve', 'improve'] }), file('src/cart/total.ts', needs({ request: WANTED }))),
  play: async (context: { canvasElement: HTMLElement }) => {
    await seen(context.canvasElement, '.prr-agent-button[aria-label$=" actions"], .prr-agent-button[aria-label="Copy prompt"]');
    await new Promise((done) => setTimeout(done, 500));   // the bar is drawn once more when the saved review arrives
    await press('.prr-agent-button[aria-label$=" actions"], .prr-agent-button[aria-label="Copy prompt"]')(context);
  } };
export const BulkMenuWithAgent = { ...BulkMenu, render: () => screen('change', top({ own: false, improve: true, more: ['improve', 'improve'] }), file('src/cart/total.ts', needs({ request: WANTED, agent: 'Claude' }))) };
export const Narrow = { ...narrow, render: one({ request: WANTED }) };
export const Dark = { ...dark, render: one({ request: WANTED }) };
