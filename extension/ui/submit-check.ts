// In GitHub's Submit review box: a line while pending comments aren't marked Ready. It does not block Submit.
interface PrrSubmitCheck {
  build(data: { pending?: number; ready?: number; improve?: number }): { root: HTMLParagraphElement } | null;
}
interface PrrUi { submitCheck: PrrSubmitCheck }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.submitCheck) return;
  const { el, icon } = UI.kit;

  // `pending` counts your pending comments, `ready` and `improve` those marked Ready and Needs rewording
  function build({ pending = 0, ready = 0, improve = 0 }: { pending?: number; ready?: number; improve?: number }) {
    const open = pending - ready;
    if (open <= 0) return null;
    const words = [open + ' of ' + UI.kit.plural(pending, 'pending comment', 'pending comments') + (open === 1 ? ' isn\u2019t' : ' aren\u2019t') + ' marked Ready.',
      improve ? improve + (improve === 1 ? ' needs rewording.' : ' need rewording.') : '', 'You can still submit.'].filter(Boolean).join(' ');
    return { root: el('p', { class: 'prr-submit-check', role: 'status' }, icon('alert'), el('span', {}, words)) };
  }

  UI.submitCheck = { build };
})(self);
