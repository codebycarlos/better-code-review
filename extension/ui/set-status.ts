// The one status dropdown of a thread. Your pending comment: Needs work, Ready. A submitted one: Open, Addressed, Resolved.
// The parts only draw: every choice goes to a handler, and Resolved is drawn only when the data says GitHub has it.
// build(data, on) -> { root, tag, menu }. tag is the "New reply" label that stands before root, or null. menu is missing when nothing can be chosen.
// data: { status, submitted (or posted), resolved, canResolve, newReply, busy }. Open is a submitted thread with no saved status (null).
// on.set(status) saves a private status, null to clear it. on.resolve() asks for GitHub's Resolve. on.unresolve(status) asks for
// GitHub's Unresolve, then the status to keep: null for Open, or 'addressed'. Without on.resolve or canResolve there is no Resolved choice.
// collapsed(data, on) is the one line a folded thread leaves: { root, button }. data: { status, newReply, open, controls, place }; on.toggle(open).
type PrrStatusName = 'improve' | 'ready' | 'addressed';
type PrrThreadStatus = PrrStatusName | 'open' | 'resolved';
interface PrrStatusData { status?: string | null; posted?: boolean; submitted?: boolean; resolved?: boolean; canResolve?: boolean; newReply?: boolean; busy?: boolean }
interface PrrStatusOn { set(status: PrrStatusName | null): void; resolve?: (() => void) | null; unresolve?: ((status: 'addressed' | null) => void) | null }
interface PrrCollapsedData { status: 'addressed' | 'resolved'; newReply?: boolean; open?: boolean; controls?: string | null; place?: string | null }
interface PrrSetStatus {
  WORDS: Record<PrrThreadStatus, string>;
  of(data: PrrStatusData): PrrThreadStatus | null;
  build(data: PrrStatusData, on: PrrStatusOn): { root: HTMLElement; tag: HTMLElement | null; menu?: PrrMenuHandle };
  collapsed(data: PrrCollapsedData, on: { toggle(open: boolean): void }): { root: HTMLElement; button: HTMLButtonElement };
}
interface PrrUi { setStatus: PrrSetStatus }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.setStatus) return;
  const { el, icon, id, button } = UI.kit;
  const WORDS: Record<PrrThreadStatus, string> = { improve: 'Needs work', ready: 'Ready', open: 'Open', addressed: 'Addressed', resolved: 'Resolved' };
  const HINTS: Record<PrrThreadStatus, string | null> = {
    improve: 'You want better wording', ready: 'You are happy to submit your review with it',
    open: null, addressed: 'Private to you', resolved: 'Everyone sees this on GitHub'
  };

  // GitHub's resolved wins over a saved status, and a status of the other kind of comment counts as none
  function of(data: PrrStatusData): PrrThreadStatus | null {
    if (data.submitted || data.posted) return data.resolved ? 'resolved' : data.status === 'addressed' ? 'addressed' : 'open';
    return data.status === 'improve' || data.status === 'ready' ? data.status : null;
  }

  const newReply = () => el('span', { class: 'prr-tag-new', id: id('prr-new') }, 'New reply');

  function build(data: PrrStatusData, on: PrrStatusOn) {
    const submitted = !!(data.submitted || data.posted);
    const status = of(data);
    const tag = data.newReply && status === 'addressed' ? newReply() : null;
    if (status === 'resolved' && !(data.canResolve && on.unresolve)) {
      return { root: el('span', { class: 'prr-state-done', 'data-status': status }, icon('check'), WORDS.resolved), tag };
    }
    const offered: PrrThreadStatus[] = submitted ? ['open', 'addressed'] : ['improve', 'ready'];
    if (status === 'resolved' || (submitted && data.canResolve && on.resolve)) offered.push('resolved');

    const choose = (to: PrrThreadStatus) => () => {
      if (!submitted) return on.set(to as PrrStatusName);
      if (to === status) return;
      if (to === 'resolved') return on.resolve!();
      const kept = to === 'addressed' ? to : null;
      if (status === 'resolved') on.unresolve!(kept); else on.set(kept);
    };
    const groups: PrrMenuGroup[] = [{ items: offered.map((value) => ({ label: WORDS[value], hint: HINTS[value], selected: status === value, disabled: !!data.busy, onSelect: choose(value) })) }];
    if (!submitted && status) groups.push({ items: [{ label: 'Clear status', onSelect: () => on.set(null) }] });
    const done = status === 'resolved';
    const menu = UI.menu.build({ label: status ? 'Status: ' + WORDS[status] : 'Set status', icon: done ? 'check' : null, dot: done ? null : status,
      menuName: 'Set status', header: data.busy ? 'Waiting for GitHub' : null, groups });
    menu.button.classList.add('prr-button-small');
    menu.button.setAttribute('data-act', 'status');
    if (status) menu.button.setAttribute('data-status', status);
    if (tag) menu.button.setAttribute('aria-describedby', tag.id);
    return { root: menu.root, tag, menu };
  }

  function collapsed(data: PrrCollapsedData, on: { toggle(open: boolean): void }) {
    const words = data.open ? 'Hide conversation' : 'Show conversation';
    const show = button(words, { 'data-act': 'collapse', 'aria-expanded': String(!!data.open), 'aria-controls': data.controls, 'aria-label': data.place ? words + ', ' + data.place : null }, 'small', 'quiet');
    show.addEventListener('click', () => on.toggle(!data.open));
    const line = el('div', { class: 'prr-collapsed', 'data-status': data.status }, el('span', { class: 'prr-state-done' }, icon('check'), WORDS[data.status]),
      data.newReply ? newReply() : null, show);
    return { root: line, button: show };
  }

  UI.setStatus = { WORDS, of, build, collapsed };
})(self);
