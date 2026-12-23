// In GitHub's Submit review box: a line while comments are still marked Improve. It never blocks Submit.
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.submitCheck) return;
  const { el, icon } = UI.kit;

  function build(data) {
    const n = data.improve;
    if (!n) return null;
    const words = n === 1 ? '1 comment is still marked Improve.' : n + ' comments are still marked Improve.';
    return { root: el('p', { class: 'prr-submit-check', role: 'status' }, icon('alert'), el('span', {}, words)) };
  }

  UI.submitCheck = { build };
})(self);
