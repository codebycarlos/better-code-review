// The one status dropdown of a thread. Your pending comment: Needs work, Ready. A submitted one: Open, Addressed. Resolved ends both, and before you submit
// is offered where GitHub lets you resolve the thread.
// The parts only draw: every choice goes to a handler, and Resolved is disabled, with why, when it cannot be chosen.
// build(data, on) -> { root, tag, menu }. tag is the "New reply" label that stands before root, or null. menu is missing when nothing can be chosen.
// data: { status, submitted (or posted), resolved, canResolve, newReply, busy, reply }. reply is your pending reply in a submitted
// conversation: its Needs work and Ready are a second group, and on.setReply(status) saves them. Open is a submitted thread with no saved status (null).
// on.set(status) saves a private status, null to clear it. on.resolve() asks for GitHub's Resolve. on.unresolve(status) asks for
// GitHub's Unresolve, then the status to keep: null for Open, or 'addressed'. Without on.resolve or canResolve Resolved is disabled.
type PrrStatusName = 'improve' | 'ready' | 'addressed';
type PrrThreadStatus = PrrStatusName | 'open' | 'resolved';
interface PrrStatusData { status?: string | null; posted?: boolean; submitted?: boolean; resolved?: boolean; canResolve?: boolean; failed?: boolean; newReply?: boolean; busy?: boolean; reply?: { status?: string | null } }
interface PrrStatusOn { set(status: PrrStatusName | null): void; setReply?: ((status: PrrStatusName | null) => void) | null; resolve?: (() => void) | null; unresolve?: ((status: PrrStatusName | null) => void) | null }
interface PrrSetStatus {
  WORDS: Record<PrrThreadStatus, string>;
  of(data: PrrStatusData): PrrThreadStatus | null;
  build(data: PrrStatusData, on: PrrStatusOn): { root: HTMLElement; tag: HTMLElement | null; menu?: PrrMenuHandle };
}
interface PrrUi { setStatus: PrrSetStatus }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.setStatus) return;
  const { el, icon, id } = UI.kit;
  const WORDS: Record<PrrThreadStatus, string> = { improve: 'Needs work', ready: 'Ready', open: 'Open', addressed: 'Addressed', resolved: 'Resolved' };
  const HINTS: Record<PrrThreadStatus, string | null> = {
    improve: 'You want better wording', ready: 'You are happy to submit your review with it',
    open: null, addressed: 'Private to you', resolved: 'Everyone sees this on GitHub'
  };

  // GitHub's resolved wins over a saved status, and a status of the other kind of comment counts as none
  function of(data: PrrStatusData): PrrThreadStatus | null {
    if (data.resolved) return 'resolved';
    if (data.submitted || data.posted) return data.status === 'addressed' ? 'addressed' : 'open';
    return data.status === 'improve' || data.status === 'ready' ? data.status : null;
  }

  const newReply = () => el('span', { class: 'prr-tag-new', id: id('prr-new') }, 'New reply');

  function build(data: PrrStatusData, on: PrrStatusOn) {
    const submitted = !!(data.submitted || data.posted);
    const status = of(data);
    const tag = data.newReply && status === 'addressed' ? newReply() : null;
    const fixed = status === 'resolved' && !(data.canResolve && on.unresolve), reply = data.reply && on.setReply ? data.reply : null;
    if (fixed && !reply) {
      return { root: el('span', { class: 'prr-state-done', 'data-status': status }, icon('check'), WORDS.resolved), tag };
    }
    const offered: PrrThreadStatus[] = submitted ? ['open', 'addressed'] : ['improve', 'ready'];
    offered.push('resolved');
    const pressable = !!data.canResolve && !!on.resolve;
    const refusal = pressable ? null : 'GitHub doesn’t let you resolve this thread';
    // GitHub offers its button on some threads before you submit: ours stands in for it there too
    const blocked = submitted ? refusal : pressable ? null : 'Available after you submit your review';
    const why = (value: PrrThreadStatus) => (value === 'resolved' ? blocked : null);
    const retry = 'GitHub didn’t resolve it. Try again';

    const choose = (to: PrrThreadStatus) => () => {
      if (!submitted) {
        if (to === status) return;
        if (to === 'resolved') return on.resolve!();
        return status === 'resolved' ? on.unresolve!(to as PrrStatusName) : on.set(to as PrrStatusName);
      }
      // chosen again, Addressed also counts the reply that came since
      if (to === status && !(to === 'addressed' && data.newReply)) return;
      if (to === 'resolved') return on.resolve!();
      const kept = to === 'addressed' ? to : null;
      if (status === 'resolved') on.unresolve!(kept); else on.set(kept);
    };
    // on a resolved thread either of the others presses GitHub's Unresolve, which everyone sees: the hint says so
    const hint = (value: PrrThreadStatus) => (status !== 'resolved' ? HINTS[value] : value === 'open' ? 'Unresolves this on GitHub' : value === 'addressed' ? 'Unresolves on GitHub. Private to you' : HINTS[value]);
    const groups: PrrMenuGroup[] = fixed ? [] : [{ title: reply ? 'This conversation' : undefined, items: offered.map((value) => ({ label: WORDS[value], hint: why(value) || (value === 'resolved' && data.failed && status !== 'resolved' ? retry : hint(value)), selected: status === value, disabled: !!data.busy || !!why(value), onSelect: choose(value) })) }];
    if (!submitted && status && status !== 'resolved') groups.push({ items: [{ label: 'Clear status', onSelect: () => on.set(null) }] });
    if (reply) {
      const drafted: PrrThreadStatus[] = ['improve', 'ready'], chosen = of({ status: reply.status });
      groups.push({ title: 'Your pending reply', items: drafted.map((value) => ({ label: WORDS[value], hint: HINTS[value], selected: chosen === value, onSelect: () => on.setReply!(value as PrrStatusName) })) });
      if (chosen) groups.push({ items: [{ label: 'Clear status', onSelect: () => on.setReply!(null) }] });
    }
    const done = status === 'resolved';
    const menu = UI.menu.build({ label: status ? 'Status: ' + WORDS[status] : 'Set status', icon: done ? 'check' : null, dot: done ? null : status,
      menuName: 'Set status', header: data.busy ? 'Waiting for GitHub' : null, groups });
    menu.button.classList.add('prr-button-small');
    menu.button.setAttribute('data-act', 'status');
    if (status) menu.button.setAttribute('data-status', status);
    if (tag) menu.button.setAttribute('aria-describedby', tag.id);
    return { root: menu.root, tag, menu };
  }

  UI.setStatus = { WORDS, of, build };
})(self);
