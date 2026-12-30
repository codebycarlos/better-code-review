import '../extension/ui/ai-panel.js';
import { screen, comment, file, el, press, top, seen } from './page.ts';

export default { title: '5b/1 Improve with AI', parameters: { ui: ['ai-panel', 'textbox'] } };

const UI = self.PRRUI;
const SUGGESTION = '`find` can return nothing when the item has left the cart. Could you check for that before reading its price?';

const on = Object.fromEntries(['retry', 'improve', 'cancel', 'close', 'prefs'].map((n) => [n, () => {}]));
on.copy = () => Promise.resolve(true);

const improve = (state: object) => () => screen('ai', file('src/cart/total.ts',
  comment({ under: () => el('div', { class: 'prr-ai-box' }, el('div', { 'data-kind': 'improve' }, UI.aiPanel.improve(state as any, on as unknown as PrrAiImproveOn))) })));
const failed = (tone: string, text: string, button?: string, more?: object) => improve({ problem: { tone, text, button }, text: null, ...more });
const suggested = { text: SUGGESTION };

export const ImproveNotStarted = { render: improve({ text: null }) };
export const ImproveWaiting = { render: improve({ running: true, text: null }) };
export const Suggestion = { render: improve(suggested) };
export const SuggestionAskingAgain = { render: improve({ ...suggested, running: true }) };
export const TookTooLong = { render: failed('error', 'The AI took too long. Your comment has not changed.', 'retry') };
export const AnswerCouldNotBeUsed = { render: failed('error', 'The AI\u2019s answer could not be used. Your comment has not changed.', 'retry') };
export const NotSignedIn = { render: failed('error', 'The AI is not signed in. Open a terminal and sign in to your AI command.', 'retry') };
export const PlanRanOut = { render: failed('warning', 'Your AI plan has run out for now. Your text is kept.', 'retry') };

export const CommentMenu = { render: () => screen('ai', file('src/cart/total.ts', comment())), play: press('[aria-label="Actions"]') };

const onTop = (improve: any) => () => screen('top', top({ own: false, improve, more: ['ai', 'ai'] }), file('src/cart/total.ts', comment({ aiReview: false, convention: null })));
const openActions = press('.prr-page-actions .prr-copy button');
export const ActionsWithImprove = { render: onTop(3), play: openActions };
export const ActionsNothingMarked = { render: onTop(0), play: openActions };
