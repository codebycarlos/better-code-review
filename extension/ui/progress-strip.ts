// Your pending comments, or every unresolved one, on Files changed: one row above the first file, which sticks under GitHub's bar.
// build({ set: 'pending' | 'unresolved', statuses: [null | 'improve' | 'ready', ...], at, counts: { pending, unresolved }, outdated,
//   outdatedHrefs, partial, copy }, { move(step), swap(), go(), copy?, copyFailed?, said? }) -> { root, update(the same fields) }.
// `partial`: not every comment could be read, so no "of N". The row never wraps: what does not fit goes into its one menu.
// update() changes the words and segments in place, so a focused button stays focused.
interface PrrStripData {
  set?: string | null;
  statuses: (string | null)[];
  at: number;
  counts?: { pending?: number; unresolved?: number } | null;
  outdated?: number;
  outdatedHrefs?: string[] | null;
  partial?: boolean;
  // only where GitHub's bar has no Copy prompt of its own: what its Copy prompt offers, as UI.copyPrompt.forAll takes it
  copy?: { waiting?: number; address?: number | null; mine?: number };
}
interface PrrStripOn { move(step: number): void; swap(): void; go(): void; copy?(kind: PrrCopyKind): unknown; copyFailed?(): void; said?(words: string): void }
interface PrrProgressStrip {
  build(data: PrrStripData, on: PrrStripOn): { root: HTMLElement; update(now: PrrStripData): void } | null;
}
interface PrrUi { progressStrip: PrrProgressStrip }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.progressStrip) return;
  const { el, plural } = UI.kit;

  // too many comments for segments to be seen: one line filled by share
  const MANY = 24;

  function segments(box: HTMLElement, data: PrrStripData, line: boolean) {
    const { statuses, at } = data;
    const one = line || statuses.length > MANY;
    box.className = 'prr-segments' + (one ? ' prr-segments-line' : '');
    const count = (status: string) => statuses.filter((s) => s === status).length;
    const shares: [string, number][] = one ? [['improve', count('improve')], ['ready', count('ready')]] : [];
    if (one) shares.push(['', statuses.length - shares[0]![1] - shares[1]![1]]);
    const n = one ? shares.length + (at < 0 ? 0 : 1) : statuses.length;
    while (box.children.length > n) box.lastChild!.remove();
    while (box.children.length < n) box.append(el('span'));
    (Array.from(box.children) as HTMLElement[]).forEach((part, i) => {
      const mark = one && i === shares.length;
      const status = one ? (mark ? '' : shares[i]![0]) : statuses[i];
      part.className = mark ? 'prr-segment-mark' : (one ? 'prr-fill' : 'prr-segment' + (i === at ? ' prr-segment-at' : '')) + (status ? ' prr-segment-' + status : '');
      part.style.flexGrow = one && !mark ? String(shares[i]![1]) : '';
      part.style.left = mark ? 'calc((100% - 4px) * ' + (statuses.length > 1 ? at / (statuses.length - 1) : 0) + ')' : '';
    });
  }

  const NAMES: Record<string, string> = { pending: 'Your pending comments', unresolved: 'Unresolved conversations' };
  const noun = (set: string, n: number) => (set === 'unresolved' ? (n === 1 ? 'conversation' : 'conversations') : (n === 1 ? 'comment' : 'comments'));
  const SETS = [
    { set: 'pending', short: 'Pending', label: 'Pending comments', help: null },
    { set: 'unresolved', short: 'Unresolved', label: 'Unresolved conversations', help: 'Posted conversations nobody has resolved.' }
  ];
  // what leaves a row too narrow for everything, the least needed first. The count is last: it stays in the accessible text.
  const GIVE = ['bar', 'marks', 'go', 'copy', 'noun', 'count'] as const;

  function build(data: PrrStripData, on: PrrStripOn) {
    if (!data.statuses || (!data.statuses.length && !data.outdated)) return null;
    let now = data;
    const step = (name: string, label: string, by: number) => {
      const [verb, word] = label.split(' ');
      // one span, so the button's own gap does not come between the two words
      const button = el('button', { type: 'button', class: 'prr-button prr-button-small ' + name, 'aria-label': label },
        el('span', {}, verb, el('span', { class: 'prr-step-noun' }, ' ' + word)));
      button.addEventListener('click', () => on.move(by));
      return button;
    };
    const count = el('span', { class: 'prr-strip-count' });
    const marks = el('span', { class: 'prr-strip-status' });
    const bar = el('div', { 'aria-hidden': 'true', class: 'prr-strip-bar' });
    const share = el('div', { 'aria-hidden': 'true' });
    bar.append(share);
    const goTo = el('button', { type: 'button', class: 'prr-button prr-button-small prr-strip-go' });
    goTo.addEventListener('click', () => on.go());
    const previous = step('prr-strip-previous', 'Previous comment', -1);
    const next = step('prr-strip-next', 'Next comment', 1);
    const copy = el('span', { class: 'prr-strip-copy' });
    const more = el('span', { class: 'prr-strip-more' });
    const made = el('section', { class: 'prr-strip' }, more, count, marks, bar,
      el('span', { class: 'prr-strip-end' }, copy, goTo, el('span', { class: 'prr-strip-buttons' }, previous, next)));

    // the same dropdown as beside GitHub's top buttons, drawn again when what it offers changes
    let offered = '', prompts: PrrCopyDropdown | null = null;
    function offer() {
      const key = JSON.stringify(on.copy && now.copy || null);
      if (key === offered || copy.querySelector('[aria-expanded="true"]')) return;
      offered = key;
      prompts = on.copy && now.copy ? UI.copyPrompt.forAll(now.copy, { copy: (kind) => on.copy!(kind), failed: on.copyFailed }) : null;
      if (prompts) prompts.menu.button.classList.add('prr-button-small');
      copy.hidden = !prompts;
      copy.replaceChildren(...(prompts ? [prompts.root] : []));
    }
    async function copied(kind: PrrCopyKind) {
      const done = await Promise.resolve(on.copy!(kind)).catch(() => false);
      if (done) { if (on.said) on.said('Copied'); } else if (on.copyFailed) on.copyFailed();
    }

    // One menu: which set Previous and Next step through, what the row had no room for, and the outdated conversations.
    let drawn = '';
    function menu(gone: Set<string>) {
      const counts: { pending?: number; unresolved?: number } = now.counts || {}, current = now.set || 'pending';
      const both = !!(counts.pending && counts.unresolved), total = now.statuses.length, outdated = now.outdated || 0;
      const hrefs = outdated ? now.outdatedHrefs || [] : [];
      const groups: PrrMenuGroup[] = [];
      if (both) groups.push({ title: 'Step through', items: SETS.map((s) => (
        { label: s.label, hint: s.help, count: counts[s.set as 'pending'] || 0, selected: s.set === current, onSelect: () => { if (s.set !== current) on.swap(); } })) });
      if (gone.has('go') && total) groups.push({ items: [{ label: goTo.textContent!, onSelect: () => on.go() }] });
      if (gone.has('copy') && prompts) prompts.groups.forEach((group) => groups.push({ title: group.title || 'Copy prompt', items: group.items.map(([kind, label, hint]) => ({ label, hint, onSelect: () => copied(kind) })) }));
      if (hrefs.length) groups.push({ title: plural(outdated, 'outdated conversation', 'outdated conversations') + ', skipped by Previous and Next',
        items: hrefs.map((href, i) => ({ label: 'See outdated conversation' + (hrefs.length > 1 ? ' ' + (i + 1) + ' of ' + hrefs.length : ''), onSelect: () => location.assign(href) })) });
      const key = JSON.stringify([current, counts.pending, counts.unresolved, groups.map((g) => [g.title, g.items.map((i) => i.label)]), hrefs]);
      if (key === drawn || more.querySelector('[aria-expanded="true"]')) return;
      drawn = key;
      more.hidden = !groups.length;
      if (!groups.length) { more.replaceChildren(); return; }
      const chosen = SETS.find((s) => s.set === current)!;
      const n = counts[current as 'pending'] || 0;
      const built = both ? UI.menu.build({ label: chosen.short + ' ' + n, menuName: 'Comment actions', groups })
        : UI.menu.build({ icon: 'kebab', kind: 'icon', name: 'More comment actions', groups });
      built.button.classList.add('prr-button-small');
      if (both) {
        built.button.classList.add('prr-strip-swap');
        // the row has no room for the long name, so it is in the accessible name
        built.button.setAttribute('aria-label', chosen.short + ' ' + n + ': ' + chosen.label.toLowerCase());
      }
      more.replaceChildren(built.root);
    }

    // Takes things out of the row, one at a time, until it fits on its one line.
    function fit() {
      const root = made.getRootNode() as Document | ShadowRoot;
      const active = root.activeElement as HTMLElement | null;
      const held = active && made.contains(active) ? active : null;
      const parts = { bar: [bar], marks: [marks], go: [goTo], copy: [copy], noun: Array.from(made.querySelectorAll('.prr-step-noun')), count: [count] };
      const gone = new Set<string>();
      GIVE.forEach((name) => parts[name].forEach((node) => node.classList.remove('prr-over')));
      menu(gone);
      for (const name of GIVE) {
        if (!made.clientWidth || made.scrollWidth <= made.clientWidth) break;
        parts[name].forEach((node) => node.classList.add('prr-over'));
        gone.add(name);
        menu(gone);
      }
      if (held && (!held.isConnected || !held.getClientRects().length || root.activeElement !== held)) {
        const to = held.isConnected && held.getClientRects().length ? held : more.querySelector<HTMLElement>('button[aria-haspopup]') || next;
        to.focus({ preventScroll: true });
      }
    }

    const update = (data: PrrStripData) => {
      now = data;
      const total = now.statuses.length, set = now.set || 'pending';
      made.setAttribute('aria-label', NAMES[set]!);
      const place = now.at < 0 ? '' : now.partial ? String(now.at + 1) : (now.at + 1) + ' of ' + total;
      count.textContent = place || (total ? total + ' ' + set + ' ' + noun(set, total) : plural(now.outdated || 0, 'outdated conversation', 'outdated conversations'));
      const mine = set === 'pending' && !!total;
      const of = (status: string) => now.statuses.filter((s) => s === status).length;
      const ready = of('ready'), improve = of('improve');
      marks.hidden = !mine;
      marks.textContent = mine ? ready + ' ready, ' + improve + (improve === 1 ? ' needs work' : ' need work') : '';
      bar.hidden = !mine || !(ready || improve);
      if (!bar.hidden) segments(share, now, false);
      offer();
      goTo.textContent = now.at < 0 ? 'Go to first comment' : 'Go to comment';
      goTo.hidden = !total;
      previous.hidden = total < 2;
      next.hidden = !total;
      fit();
    };
    update(data);
    new ResizeObserver(fit).observe(made);
    return { root: made, update };
  }

  UI.progressStrip = { build };
})(self);
