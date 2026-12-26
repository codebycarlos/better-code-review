// In GitHub's Submit review box: the summary button above the text box, and a line while comments are still marked Needs work.
// Neither blocks Submit.
interface PrrSubmitHelp { root: HTMLDivElement; press: HTMLButtonElement; hint: HTMLSpanElement; copy: HTMLButtonElement; status: HTMLSpanElement; note: HTMLParagraphElement | null }
interface PrrSubmitCheck {
  build(data: { improve?: number | null }): { root: HTMLParagraphElement } | null;
  help(options?: { own?: unknown }): PrrSubmitHelp;
}
interface PrrUi { submitCheck: PrrSubmitCheck }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.submitCheck) return;
  const { el, icon } = UI.kit;

  function build(data: { improve?: number | null }) {
    const n = data.improve;
    if (!n) return null;
    const words = n === 1 ? '1 comment is still marked Needs work.' : n + ' comments are still marked Needs work.';
    return { root: el('p', { class: 'prr-submit-check', role: 'status' }, icon('alert'), el('span', {}, words + ' You can still submit.')) };
  }

  function button(label: string, extra: string) {
    return el('button', { type: 'button', class: 'prr-button prr-button-small ' + extra }, label);
  }

  // The caller decides what shows: press and hint while there is a summary and the box is empty, copy when filling failed.
  function help({ own }: { own?: unknown } = {}) {
    const press = button('Insert AI summary', 'prr-submit-press');
    const hint = el('span', { class: 'prr-submit-about prr-muted' }, 'You can edit it before you submit');
    const copy = button('Copy summary', 'prr-submit-copy');
    copy.hidden = true;
    const status = el('span', { class: 'prr-submit-status', role: 'status', 'aria-live': 'polite' });
    const note = own ? el('p', { class: 'prr-submit-own prr-muted' }, 'This is your pull request, so GitHub only allows Comment.') : null;
    return { root: el('div', { class: 'prr-submit-row' }, press, hint, copy, status, note), press, hint, copy, status, note };
  }

  UI.submitCheck = { build, help };
})(self);
