import { screen, el, button } from './page.js';

export default { title: '5a/5 Submit review' };
const UI = self.PRRUI;

const at = ({ improve = 0, pending = 20, own = false }) => () => {
  const check = UI.submitCheck.build({ improve });
  const box = el('section', { class: 'gh-dialog gh-box', 'aria-label': 'Finish your review' }, ...[
    el('h2', {}, 'Finish your review'),
    el('div', { class: 'gh-toolbar' }, button('Insert AI summary', 'small'), el('span', { class: 'prr-muted' }, 'You can edit it before you submit')),
    el('textarea', { class: 'prr-textarea', 'aria-label': 'Review summary', placeholder: 'Leave a comment' }),
    check && check.root,
    own ? el('p', { class: 'prr-muted' }, 'This is your pull request, so GitHub only allows Comment.') : null,
    el('p', { class: 'prr-muted' }, pending + ' pending comments'),
    el('div', { class: 'gh-toolbar' }, button('Cancel'), button('Submit review', 'primary'))
  ].filter(Boolean));
  return screen('submit', box);
};

export const StillMarkedImprove = { render: at({ improve: 2 }) };
export const NothingMarkedImprove = { render: at({}) };
export const YourOwnPullRequest = { render: at({ own: true, pending: 3 }) };
