import { screen, comment, file } from './page.ts';

export default { title: '5a/6 Delete all AI comments', parameters: { ui: ['confirm'] } };
const UI = self.PRRUI;

const ask = (title: string, lines: string[], confirmLabel: string) => ({
  render: () => screen('delete', file('src/cart/total.ts', comment({ convention: null }))),
  play: () => { UI.confirm.ask({ title, lines, confirmLabel, danger: true }); }
});
const partly = () => {
  const notice = UI.notice.build({ text: '15 deleted. 2 could not be deleted.', action: { label: 'Try again', onSelect: () => {} } });
  return screen('delete-partly', notice.root, file('src/cart/total.ts', comment({ convention: null })));
};

export const ConfirmWithEditedOnesKept = ask('Delete 17 AI comments?', ['The 17 AI comments you have not edited will be deleted.', 'Comments you wrote or edited stay, including 3 AI comments that were edited or whose review is no longer saved.', 'You cannot undo this.'], 'Delete 17 comments');
export const ConfirmNoneEdited = ask('Delete 20 AI comments?', ['The 20 AI comments you have not edited will be deleted.', 'Comments you wrote or edited stay.', 'You cannot undo this.'], 'Delete 20 comments');
// the dialog takes a press only from a person, so the story hands its own listener one
export const DeleteInProgress = {
  render: ConfirmNoneEdited.render,
  play: () => {
    const add = EventTarget.prototype.addEventListener;
    let press: (() => void) | undefined;
    EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, listener: any, options?: boolean | AddEventListenerOptions) {
      if (type === 'click' && (this as HTMLElement).classList?.contains('go')) press = () => listener({ isTrusted: true });
      return add.call(this, type, listener, options);
    };
    UI.confirm.ask({ title: 'Delete 20 AI comments?', lines: ['The 20 AI comments you have not edited will be deleted.', 'Comments you wrote or edited stay.', 'You cannot undo this.'],
      confirmLabel: 'Delete 20 comments', danger: true, runningLabel: 'Deleting 20 comments\u2026', run: () => new Promise(() => {}) });
    EventTarget.prototype.addEventListener = add;
    press!();
  }
};
// words shown while a dialog is open are in the dialog, since the page behind it cannot be reached
const said = (words: string, tone: 'success' | 'error') => ({
  render: ConfirmNoneEdited.render,
  play: () => {
    UI.confirm.ask({ title: 'Delete all data?', lines: ['You cannot undo this.'], content: UI.kit.button('Export first'), confirmLabel: 'Delete all data', danger: true });
    UI.confirm.say(words, tone);
  }
});
export const SaidInTheDialog = said('Exported.', 'success');
export const FailedInTheDialog = said('Could not export your data. Try again.', 'error');
export const LineBreaksKept = {
  render: ConfirmNoneEdited.render,
  play: () => { UI.confirm.ask({ title: 'Use the AI review prompt in this file?', lines: ['Cancel keeps your prompt.', 'Review the change.\n\n1. Read the tests.\n2. Read the code.\n   Start with the largest file.'], confirmLabel: 'Use this prompt' }); }
};
export const SomeNotDeleted = { render: partly };
