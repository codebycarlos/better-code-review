// Set status on your own pending comment. It is your tracking only: the handler stores it and nothing is sent to GitHub.
// build({ status: null | 'improve' | 'ready' | 'addressed', posted }, { set(status) })
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.setStatus) return;
  const { el, icon } = UI.kit;
  const WORDS = { improve: 'Needs work', ready: 'Ready', addressed: 'Addressed' };

  function build(data, on) {
    const offered = data.posted ? ['addressed'] : ['improve', 'ready'];
    const status = offered.includes(data.status) ? data.status : null;
    const set = (value) => () => on.set(value);
    // one choice needs no menu: the button sets it, and pressing again clears it
    if (data.posted) {
      const button = el('button', { type: 'button', class: 'prr-button prr-button-small', 'aria-label': status ? 'Addressed. Press to clear' : null },
        status ? icon('check') : null, el('span', {}, status ? 'Addressed' : 'Mark addressed'));
      button.setAttribute('data-act', 'status');
      button.addEventListener('click', set(status ? null : 'addressed'));
      return { root: button };
    }
    const hints = { improve: 'You want better wording', ready: 'You are happy to submit your review with it', addressed: 'You are happy with the change' };
    const groups = [{ items: offered.map((value) => ({ label: WORDS[value], hint: hints[value], selected: status === value, onSelect: set(value) })) }];
    if (status) groups.push({ items: [{ label: 'Clear status', onSelect: set(null) }] });
    const menu = UI.menu.build({ label: status ? 'Status: ' + WORDS[status] : 'Set status', dot: status, menuName: 'Set status', header: 'Not shown on GitHub.', groups });
    menu.button.classList.add('prr-button-small');
    menu.button.setAttribute('data-act', 'status');
    return { root: menu.root, menu };
  }

  UI.setStatus = { build };
})(self);
