import '../extension/ui/ai-panel.js';
import { screen, comment, file, el, handlers } from './page.js';

export default { title: '5b/1 Improve and Ask AI' };

const UI = self.PRRUI;
const SUGGESTION = '`find` can return nothing when the item has left the cart. Could you check for that before reading its price?';
const HEAD = 'a'.repeat(40);
const ANSWER = 'Yes. The lookup can return nothing, and the next line reads `price` from it: src/cart/total.ts:12.';
const PARTS = ['Yes. The lookup can return nothing, and the next line reads `price` from it: ',
  { text: 'src/cart/total.ts:12', href: 'https://github.com/acme/widgets/blob/' + HEAD + '/src/cart/total.ts#L12' }, '.'];
const ANSWERED = { question: 'Is this right?', answer: ANSWER, parts: PARTS };

const on = Object.fromEntries(['instruction', 'text', 'start', 'retry', 'improve', 'cancel', 'update', 'undo', 'dismiss', 'close', 'useFresh', 'question', 'ask'].map((n) => [n, () => {}]));
on.copy = () => Promise.resolve(true);

const under = (kind, state, options) => () => {
  const node = comment(options);
  node.append(el('div', { class: 'prr-ai-box' }, UI.aiPanel[kind](state, on)));
  return screen('ai', file('src/cart/total.ts', node));
};
const improve = (state) => under('improve', state);
const ask = (state) => under('ask', state);
const failed = (tone, text, button, more) => improve({ problem: { tone, text, button }, text: null, ...more });
const suggested = { text: SUGGESTION, instruction: '' };

export const ImproveInstruction = { render: improve({ text: null, instruction: '' }) };
export const ImproveWaiting = { render: improve({ running: true, text: null }) };
export const Suggestion = { render: improve(suggested) };
export const SuggestionAskingAgain = { render: improve({ ...suggested, running: true, instruction: 'shorter' }) };
export const SecondSuggestionBesideYourEdit = { render: improve({ text: 'My own wording of it.', fresh: SUGGESTION }) };
export const Updated = { render: improve({ updated: { undo: {} } }) };
export const UpdatedAsYouSubmitted = { render: improve({ updated: { message: 'Your review was submitted at the same moment, so this edit is public.' } }) };
export const TookTooLong = { render: failed('error', 'The AI took too long. Your comment has not changed.', 'retry') };
export const AnswerCouldNotBeUsed = { render: failed('error', 'The AI\u2019s answer could not be used. Your comment has not changed.', 'retry') };
export const NotSignedIn = { render: failed('error', 'The AI is not signed in. Open a terminal and sign in to your AI command.', null) };
export const PlanRanOut = { render: failed('warning', 'Your AI plan has run out for now. Your text is kept.', 'retry') };
export const GitHubNotReached = { render: failed('error', 'GitHub could not be reached. Your text is kept.', 'update', suggested) };
export const CommentChangedSince = { render: failed('warning', 'Your comment changed after this suggestion. Nothing was written.', 'improve', suggested) };
export const ReviewSubmitted = { render: failed('warning', 'Your review was submitted. Nothing was written.', 'copy', suggested) };
export const CommentGone = { render: failed('warning', 'This comment is no longer on GitHub. Your text is kept.', 'copy', suggested) };
export const AskQuestion = { render: ask({ question: '', answers: [] }) };
export const AskWaiting = { render: ask({ question: '', asked: 'Is this right?', running: true, answers: [] }) };
export const AskAnswer = { render: ask({ question: '', answers: [ANSWERED] }) };
export const AskFurtherQuestion = { render: ask({ question: '', asked: 'What would settle it?', running: true, answers: [ANSWERED] }) };
export const AskFailed = { render: ask({ question: 'Is this right?', answers: [], problem: { tone: 'error', text: 'The AI took too long. Your comment has not changed.', button: 'retry' } }) };

export const ThreeDotsWithAi = { render: () => screen('ai', file('src/cart/total.ts', comment({ improve: true, ask: true }))), play: ({ canvasElement }) => canvasElement.querySelector('[aria-label="Comment actions"]').click() };

const top = (improveCount) => () => {
  const actions = UI.prActions.build({ aiPending: 2, reviewed: true, improve: improveCount }, handlers);
  const all = improveCount ? el('button', { type: 'button', class: 'prr-button' }, UI.prActions.improveWords(improveCount)) : null;
  return screen('top', el('div', { class: 'prr-page-actions' }, all, actions.root));
};
const openActions = ({ canvasElement }) => canvasElement.querySelector('.prr-page-actions .prr-anchor button').click();
export const ImproveAllBesideActions = { render: top(3) };
export const ActionsWithImprove = { render: top(3), play: openActions };
export const ActionsNothingMarked = { render: top(0), play: openActions };
