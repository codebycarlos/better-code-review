// Set status on your own pending comment. It is your tracking only: the handler stores it and nothing is sent to GitHub.
// build({ status: null | 'improve' | 'ready' | 'addressed', posted }, { set(status) })
type PrrStatusName = 'improve' | 'ready' | 'addressed';
interface PrrSetStatus {
  build(data: { status?: string | null; posted?: boolean }, on: { set(status: PrrStatusName | null): void }): { root: HTMLElement; menu?: PrrMenuHandle };
}
interface PrrUi { setStatus: PrrSetStatus }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.setStatus) return;
  const { el, icon } = UI.kit;
  const WORDS: Record<PrrStatusName, string> = { improve: 'Needs work', ready: 'Ready', addressed: 'Addressed' };

  function build(data: { status?: string | null; posted?: boolean }, on: { set(status: PrrStatusName | null): void }) {
    const offered: PrrStatusName[] = data.posted ? ['addressed'] : ['improve', 'ready'];
    const status = offered.includes(data.status as PrrStatusName) ? data.status as PrrStatusName : null;
    const set = (value: PrrStatusName | null) => () => on.set(value);
    // one choice needs no menu: the button sets it, and pressing again clears it
    if (data.posted) {
      const button = el('button', { type: 'button', class: 'prr-button prr-button-small', 'aria-label': status ? 'Addressed. Press to clear' : null },
        status ? icon('check') : null, el('span', {}, status ? 'Addressed' : 'Mark addressed'));
      button.setAttribute('data-act', 'status');
      button.addEventListener('click', set(status ? null : 'addressed'));
      return { root: button };
    }
    const hints: Record<PrrStatusName, string> = { improve: 'You want better wording', ready: 'You are happy to submit your review with it', addressed: 'You are happy with the change' };
    const groups: PrrMenuGroup[] = [{ items: offered.map((value) => ({ label: WORDS[value], hint: hints[value], selected: status === value, onSelect: set(value) })) }];
    if (status) groups.push({ items: [{ label: 'Clear status', onSelect: set(null) }] });
    const menu = UI.menu.build({ label: status ? 'Status: ' + WORDS[status] : 'Set status', dot: status, menuName: 'Set status', header: 'Not shown on GitHub.', groups });
    menu.button.classList.add('prr-button-small');
    menu.button.setAttribute('data-act', 'status');
    return { root: menu.root, menu };
  }

  UI.setStatus = { build };
})(self);
