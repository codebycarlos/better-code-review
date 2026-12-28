import { screen, el, extensionAlone } from './page.ts';

// GitHub's own buttons, drawn as the placeholder
const theirs = (label: string) => el('button', { type: 'button', class: 'btn btn-sm gh-btn gh-btn-small' }, label);

export default { title: '5a/5 Submit review', parameters: { ui: ['submit-check'] } };
const UI = self.PRRUI;

// GitHub's box is a stand-in; the help and the Improve line are the extension's own
const at = ({ improve = 0, ready = 0, pending = 20, own = false }) => () => {
  const check = UI.submitCheck.build({ pending, ready, improve });
  const box = el('section', { class: 'gh-dialog gh-box', 'aria-label': 'Finish your review' }, ...[
    el('h2', {}, 'Finish your review'),
    !extensionAlone() && UI.submitCheck.help({ own }).root,
    el('textarea', { class: 'prr-textarea', 'aria-label': 'Review summary', placeholder: 'Leave a comment' }),
    check && check.root,
    el('p', { class: 'prr-muted' }, pending + ' pending comments'),
    el('div', { class: 'gh-toolbar' }, theirs('Cancel'), theirs('Submit review'))
  ].filter(Boolean));
  return screen('submit', box);
};

export const NotAllReady = { render: at({ ready: 1, improve: 1 }) };
export const AllReady = { render: at({ ready: 20 }) };
export const YourOwnPullRequest = { render: at({ own: true, pending: 3 }) };
