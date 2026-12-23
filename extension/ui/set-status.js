// Set status on your own pending comment. It is your tracking only: the handler stores it and nothing is sent to GitHub.
// build({ status: null | 'improve' | 'ready' }, { set(status) })
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.setStatus) return;
  const WORDS = { improve: 'Improve', ready: 'Ready' };

  function build(data, on) {
    const status = WORDS[data.status] ? data.status : null;
    const set = (value) => () => on.set(value);
    const groups = [{ items: [
      { label: WORDS.improve, hint: 'You want better wording', onSelect: set('improve') },
      { label: WORDS.ready, hint: 'You are happy to post it', onSelect: set('ready') }
    ] }];
    if (status) groups.push({ items: [{ label: 'Clear status', onSelect: set(null) }] });
    const menu = UI.menu.build({ label: status ? 'Status: ' + WORDS[status] : 'Set status', dot: status, header: 'Your own tracking, only you see it', groups });
    return { root: menu.root, menu };
  }

  UI.setStatus = { build };
})(self);
