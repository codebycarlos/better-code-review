// The one status dropdown of a thread. Your pending comment: Draft, Needs rewording, Ready. A submitted one: To address, Addressed, and To reply on someone else's thread. Resolved ends a submitted one.
// A pending one shows it only once GitHub says it is resolved, so it can be unresolved.
// The parts only draw: every choice goes to a handler, and Resolved is disabled, with why, when it cannot be chosen.
// build(data, on) -> { root, tag, menu }. tag is the "New reply" label that stands before root, or null. menu is missing when nothing can be chosen.
// data: { status, submitted (or posted), resolved, canResolve, newReply, busy, reply }. reply is your pending reply in a submitted
// conversation: its Draft, Needs rewording and Ready are a second group, and on.setReply(status) saves them. 'open' (To address) is a submitted thread with no saved status (null).
// others: someone else opened the thread.
// on.set(status) saves a private status; null is Draft on a pending comment and To address on a submitted one. on.resolve() asks for GitHub's Resolve. on.unresolve(status) asks for
// GitHub's Unresolve, then the status to keep: null for To address, 'reply' or 'addressed'. Without on.resolve or canResolve Resolved is disabled.
type PrrStatusName = 'improve' | 'ready' | 'addressed' | 'reply';
type PrrThreadStatus = PrrStatusName | 'draft' | 'open' | 'resolved';
interface PrrStatusData { status?: string | null; posted?: boolean; submitted?: boolean; resolved?: boolean; canResolve?: boolean; failed?: boolean; newReply?: boolean; others?: boolean; point?: boolean; busy?: boolean; prefix?: string; reply?: { status?: string | null } }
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
  const WORDS: Record<PrrThreadStatus, string> = { draft: 'Draft', improve: 'Needs rewording', ready: 'Ready', open: 'To address', reply: 'To reply', addressed: 'Addressed', resolved: 'Resolved' };
  const HINTS: Record<PrrThreadStatus, string | null> = {
    draft: null, improve: 'You want better wording', ready: 'You are happy to submit your review with it',
    open: null, reply: 'Private to you', addressed: 'Private to you', resolved: 'Everyone sees this on GitHub'
  };

  // GitHub's resolved wins over a saved status, and a status of the other kind of comment counts as none
  function of(data: PrrStatusData): PrrThreadStatus | null {
    if (data.resolved) return 'resolved';
    if (data.submitted || data.posted) return data.status === 'addressed' || data.status === 'reply' ? data.status : 'open';
    return data.status === 'improve' || data.status === 'ready' ? data.status : 'draft';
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
    const offered: PrrThreadStatus[] = submitted ? (data.others || status === 'reply' ? ['open', 'reply', 'addressed'] : ['open', 'addressed']) : ['draft', 'improve', 'ready'];
    // a pending comment is not up for resolving: GitHub's own button stays in view there (content/block.ts)
    if ((submitted && !data.point) || status === 'resolved') offered.push('resolved');     // a summary point has no conversation
    const pressable = !!data.canResolve && !!on.resolve;
    const refusal = pressable ? null : 'GitHub doesn’t let you resolve this thread';
    const why = (value: PrrThreadStatus) => (value === 'resolved' && submitted ? refusal : null);

    const choose = (to: PrrThreadStatus) => () => {
      if (!submitted) {
        if (to === status) return;
        if (to === 'resolved') return on.resolve!();
        const saved = to === 'draft' ? null : to as PrrStatusName;
        return status === 'resolved' ? on.unresolve!(saved) : on.set(saved);
      }
      // chosen again, Addressed also counts the reply that came since
      if (to === status && !(to === 'addressed' && data.newReply)) return;
      if (to === 'resolved') return on.resolve!();
      const kept = to === 'addressed' || to === 'reply' ? to : null;
      if (status === 'resolved') on.unresolve!(kept); else on.set(kept);
    };
    // on a resolved thread either of the others presses GitHub's Unresolve, which everyone sees: the hint says so
    const hint = (value: PrrThreadStatus) => (status !== 'resolved' ? HINTS[value] : value === 'open' ? 'Unresolves this on GitHub' : value === 'addressed' || value === 'reply' ? 'Unresolves on GitHub. Private to you' : HINTS[value]);
    const groups: PrrMenuGroup[] = fixed ? [] : [{ title: reply ? 'This conversation' : undefined, items: offered.map((value) => ({ label: WORDS[value], hint: why(value) || (!submitted && value === 'resolved' ? null : hint(value)), selected: status === value, disabled: !!data.busy || !!why(value), onSelect: choose(value) })) }];
    if (reply) {
      const drafted: PrrThreadStatus[] = ['draft', 'improve', 'ready'], chosen = of({ status: reply.status });
      groups.push({ title: 'Your pending reply', items: drafted.map((value) => ({ label: WORDS[value], hint: HINTS[value], selected: chosen === value, onSelect: () => on.setReply!(value === 'draft' ? null : value as PrrStatusName) })) });
    }
    const done = status === 'resolved';
    const menu = UI.menu.build({ label: status ? (data.prefix || 'Status') + ': ' + WORDS[status] : 'Set status', icon: done ? 'check' : null, dot: done ? null : status,
      menuName: 'Set status', header: data.busy ? 'Waiting for GitHub' : null, groups });
    menu.button.classList.add('prr-button-small');
    menu.button.setAttribute('data-act', 'status');
    if (status) menu.button.setAttribute('data-status', status);
    if (tag) menu.button.setAttribute('aria-describedby', tag.id);
    return { root: menu.root, tag, menu };
  }

  UI.setStatus = { WORDS, of, build };
})(self);
