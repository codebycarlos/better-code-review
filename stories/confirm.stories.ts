import { screen, comment, file } from './page.ts';

export default { title: '5a/6 Confirm dialog', parameters: { ui: ['confirm'] } };
const UI = self.PRRUI;

const under = () => screen('confirm', file('src/cart/total.ts', comment({ convention: null })));
const ask = () => ({ title: 'Delete all data?', lines: ['You cannot undo this.'], confirmLabel: 'Delete all data', danger: true });

export const Danger = { render: under, play: () => { UI.confirm.ask(ask()); } };
export const NeedsAnAi = { render: under, play: async () => { await import('../extension/ui/reviewer-state.js' as string); UI.startReview({ ai: 'none', connect: () => {}, call: () => Promise.resolve({ ok: true }) }); } };
export const RunAiReview = { render: under, play: async () => { await import('../extension/ui/reviewer-state.js' as string); UI.startReview({ using: { name: 'Claude Code' } as any, call: () => Promise.resolve({ ok: true }) }); } };
// the dialog takes a press only from a person, so the story hands its own listener one
export const Running = {
  render: under,
  play: () => {
    const add = EventTarget.prototype.addEventListener;
    let press: (() => void) | undefined;
    EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, listener: any, options?: boolean | AddEventListenerOptions) {
      if (type === 'click' && (this as HTMLElement).classList?.contains('go')) press = () => listener({ isTrusted: true });
      return add.call(this, type, listener, options);
    };
    UI.confirm.ask({ ...ask(), runningLabel: 'Deleting\u2026', run: () => new Promise(() => {}) });
    EventTarget.prototype.addEventListener = add;
    press!();
  }
};
// words shown while a dialog is open are in the dialog, since the page behind it cannot be reached
const said = (words: string, tone: 'success' | 'error') => ({
  render: under,
  play: () => {
    UI.confirm.ask({ ...ask(), content: UI.kit.button('Copy first') });
    UI.confirm.say(words, tone);
  }
});
export const SaidInTheDialog = said('Copied.', 'success');
export const FailedInTheDialog = said('Could not save. Try again.', 'error');
export const LineBreaksKept = {
  render: under,
  play: () => { UI.confirm.ask({ title: 'Use the AI review prompt in this file?', lines: ['Cancel keeps your prompt.', 'Review the change.\n\n1. Read the tests.\n2. Read the code.\n   Start with the largest file.'], confirmLabel: 'Use this prompt' }); }
};
