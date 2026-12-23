// A message about something that did not work: what happened, what to do next, and at most one button.
// build({ tone: 'error' | 'warning', text, action: { label, onSelect } })
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.notice) return;
  const { el, icon } = UI.kit;

  const WORDS = {
    unreachable: 'GitHub could not be reached. Your text is kept.',
    gone: 'This comment is no longer on GitHub. Your text is kept.',
    submitted: 'You have already submitted this review, so this change was not saved.',
    copy: 'Could not copy. Try again.',
    note: 'Could not save the note. Your text is kept. Try again.',
    newer: 'This review was saved by a newer version. Update the extension to see it.'
  };

  function build(data) {
    const tone = data.tone === 'warning' ? 'warning' : 'error';
    const action = data.action
      ? el('button', { type: 'button', class: 'prr-button prr-button-small' }, data.action.label)
      : null;
    if (action) action.addEventListener('click', () => data.action.onSelect());
    return { root: el('div', { class: 'prr-notice-box prr-' + tone, role: 'alert' }, icon('alert'), el('p', {}, data.text), action) };
  }

  UI.notice = { build, WORDS };
})(self);
