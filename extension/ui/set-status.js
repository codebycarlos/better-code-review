// Set status on your own pending comment. It is your tracking only: the handler stores it and nothing is sent to GitHub.
// build({ status: null | 'improve' | 'ready' | 'addressed', posted }, { set(status) })
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.setStatus) return;
  const WORDS = { improve: 'Needs work', ready: 'Ready', addressed: 'Addressed' };

  function build(data, on) {
    const offered = data.posted ? ['addressed'] : ['improve', 'ready'];
    const status = offered.includes(data.status) ? data.status : null;
    const set = (value) => () => on.set(value);
    const hints = { improve: 'You want better wording', ready: 'You are happy to post it', addressed: 'You are happy with the change' };
    const groups = [{ items: offered.map((value) => ({ label: WORDS[value], hint: hints[value], onSelect: set(value) })) }];
    if (status) groups.push({ items: [{ label: 'Clear status', onSelect: set(null) }] });
    const menu = UI.menu.build({ label: status ? 'Status: ' + WORDS[status] : 'Set status', dot: status, menuName: 'Set status', header: 'Only you see this. GitHub is not changed.', groups });
    menu.button.classList.add('prr-button-small');
    return { root: menu.root, menu };
  }

  UI.setStatus = { build };
})(self);
