// What the extension changes on GitHub's own controls. The Copilot controls are stand-ins: content/tidy-github.css decides what goes.
import { screen, el } from './page.ts';
import '../extension/content/tidy-github.css';

export default { title: '5a/8 GitHub buttons', parameters: { ui: ['pr-actions', 'menu'] } };
const UI = self.PRRUI;

const theirs = (label: string, more: Record<string, string> = {}) => el('button', { type: 'button', class: 'btn btn-sm gh-btn gh-btn-small', ...more }, label);
const toolbar = (show: boolean) => () => {
  document.documentElement.toggleAttribute('data-prr-show-copilot', show);
  return screen('tidy', el('div', { class: 'gh-toolbar' }, theirs('Ask Copilot', { 'aria-label': 'Ask Copilot' }), theirs('Review changes')));
};

export const CopilotHidden = { render: toolbar(false) };
export const CopilotShown = { render: toolbar(true) };

const none = () => {};
export const CodespaceInReviewTools = {
  render: () => screen('tidy', UI.prActions.build({ codespace: true, unsent: 2, aiPending: 3 }, { codespace: none, runReview: none, preferences: none, deleteAll: none, improve: none, draftAll: none, checkAll: none, reviewNew: none, finish: none }).root),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => { canvasElement.querySelector('button')?.click(); }
};
