import { screen, comment, file } from './page.js';

export default { title: '5a/6 Delete all AI comments', parameters: { ui: ['confirm'] } };
const UI = self.PRRUI;

const ask = (title, lines, confirmLabel) => ({
  render: () => screen('delete', file('src/cart/total.ts', comment({ convention: null }))),
  play: () => { UI.confirm.ask({ title, lines, confirmLabel, danger: true }); }
});
const partly = () => {
  const notice = UI.notice.build({ text: '15 deleted. 2 could not be deleted.', action: { label: 'Try again', onSelect: () => {} } });
  return screen('delete-partly', notice.root, file('src/cart/total.ts', comment({ convention: null })));
};

export const ConfirmWithEditedOnesKept = ask('Delete 17 AI comments?', ['The 17 AI comments you have not edited will be deleted.', 'Comments you wrote or edited stay, including 3 AI comments that were edited or whose review is no longer saved.', 'You cannot undo this.'], 'Delete 17 comments');
export const ConfirmNoneEdited = ask('Delete 20 AI comments?', ['The 20 AI comments you have not edited will be deleted.', 'Comments you wrote or edited stay.', 'You cannot undo this.'], 'Delete 20 comments');
export const SomeNotDeleted = { render: partly };
