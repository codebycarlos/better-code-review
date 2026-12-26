// Your pending comments, or every unresolved one, on Files changed: the strip above the first file, and the thin row under GitHub's sticky bar.
// build({ set: 'pending' | 'unresolved', statuses: [null | 'improve' | 'ready', ...], at, counts: { pending, unresolved }, outdated,
//   outdatedHrefs, partial, compact }, { move(step), swap(), go() }) -> { root, update(the same fields) }. `partial`: not every
// comment could be read, so no "of N". The switch shows when both
// counts are above 0; `outdated` counts the unresolved threads the buttons skip.
// update() changes the words and segments in place, so a focused button stays focused.
interface PrrStripData {
  set?: string | null;
  statuses: (string | null)[];
  at: number;
  counts?: { pending?: number; unresolved?: number } | null;
  outdated?: number;
  outdatedHrefs?: string[] | null;
  partial?: boolean;
  compact?: boolean;
  // the thin row only: what its Copy prompt offers, as UI.copyPrompt.forAll takes it
  copy?: { waiting?: number; address?: number | null; mine?: number };
}
interface PrrStripOn { move(step: number): void; swap(): void; go(): void; copy?(kind: PrrCopyKind): unknown; copyFailed?(): void }
interface PrrProgressStrip {
  build(data: PrrStripData, on: PrrStripOn): { root: HTMLElement; update(now: PrrStripData): void } | null;
  words(statuses: (string | null)[]): string;
}
interface PrrUi { progressStrip: PrrProgressStrip }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.progressStrip) return;
  const { el, id, plural } = UI.kit;

  function words(statuses: (string | null)[]) {
    const total = statuses.length;
    const improve = statuses.filter((s) => s === 'improve').length;
    const ready = statuses.filter((s) => s === 'ready').length;
    if (!improve && !ready) return plural(total, 'pending comment', 'pending comments');
    return (improve + ready) + ' of ' + total + ' pending comments have a status. ' + improve + (improve === 1 ? ' needs work, ' : ' need work, ') + ready + ' ready.';
  }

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
    { set: 'pending', short: 'Pending', label: 'Pending comments', help: '' },
    { set: 'unresolved', short: 'Unresolved', label: 'Unresolved conversations', help: 'Posted conversations nobody has resolved.' }
  ];

  // The two-part switch in the strip: which set Previous and Next step through, with one caption for the chosen one.
  function switcher(on: PrrStripOn) {
    let current = 'pending';
    const helpId = id('prr-strip-help');
    const help = el('p', { class: 'prr-strip-help prr-muted', id: helpId });
    const parts = SETS.map((s) => {
      const count = el('span', { class: 'prr-count' });
      const button = el('button', { type: 'button', class: 'prr-button prr-button-small prr-strip-swap', 'data-set': s.set, 'aria-describedby': s.help ? helpId : null }, el('span', {}, s.label), count);
      button.addEventListener('click', () => { if (s.set !== current) on.swap(); });
      return { button, count, s };
    });
    const node = el('ul', { class: 'prr-switch-parts', 'aria-label': 'Step through' }, ...parts.map((p) => el('li', {}, p.button)));
    const update = (now: PrrStripData) => {
      current = now.set || 'pending';
      const counts: { pending?: number; unresolved?: number } = now.counts || {};
      node.hidden = help.hidden = !(counts.pending && counts.unresolved);
      parts.forEach(({ button, count, s }) => {
        count.textContent = String(counts[s.set as 'pending' | 'unresolved'] || 0);
        if (s.set === current) button.setAttribute('aria-current', 'true');
        else button.removeAttribute('aria-current');
      });
      help.textContent = SETS.find((s) => s.set === current)!.help;
      if (!help.textContent) help.hidden = true;
    };
    return { node, help, update };
  }

  // The thin row has no room for two parts: a menu that names the current set and its count.
  function picker(on: PrrStripOn) {
    const node = el('span', { class: 'prr-strip-pick' });
    let drawn = '';
    const update = (now: PrrStripData) => {
      const counts: { pending?: number; unresolved?: number } = now.counts || {}, current = now.set || 'pending';
      node.hidden = !(counts.pending && counts.unresolved);
      const want = [current, counts.pending, counts.unresolved].join();
      if (want === drawn) return;
      drawn = want;
      const chosen = SETS.find((s) => s.set === current)!;
      const menu = UI.menu.build({ label: chosen.short + ' ' + (counts[current as 'pending'] || 0), menuName: 'Step through', groups: [{ items: SETS.map((s) => (
        { label: s.label, count: counts[s.set as 'pending'] || 0, selected: s.set === current, onSelect: () => { if (s.set !== current) on.swap(); } })) }] });
      menu.button.classList.add('prr-button-small', 'prr-strip-swap');
      // the row has no room for the long name, so it is in the accessible name
      menu.button.setAttribute('aria-label', chosen.short + ' ' + (counts[current as 'pending'] || 0) + ': ' + chosen.label.toLowerCase());
      const held = (node.getRootNode() as Document).activeElement;
      const focused = !!held && node.contains(held);
      node.replaceChildren(menu.root);
      if (focused) menu.button.focus({ preventScroll: true });
    };
    return { node, update };
  }

  function build(data: PrrStripData, on: PrrStripOn) {
    if (!data.statuses || (!data.statuses.length && !data.outdated)) return null;
    // below the strip's own width the second word goes (ui/styles.js); the name keeps it
    const step = (name: string, label: string, by: number) => {
      const [verb, word] = label.split(' ');
      // one span, so the button's own gap does not come between the two words
      const button = el('button', { type: 'button', class: 'prr-button prr-button-small ' + name, 'aria-label': label },
        el('span', {}, verb, el('span', { class: 'prr-step-noun' }, ' ' + word)));
      button.addEventListener('click', () => on.move(by));
      return button;
    };
    const goTo = el('button', { type: 'button', class: 'prr-button prr-button-small prr-strip-go' });
    goTo.addEventListener('click', () => on.go());
    const toward = (now: PrrStripData) => { goTo.textContent = now.at < 0 ? 'Go to first comment' : 'Go to comment'; };
    const place = (now: PrrStripData) => (now.at < 0 ? '' : now.partial ? String(now.at + 1) : (now.at + 1) + ' of ' + now.statuses.length);
    if (data.compact) {
      const count = el('span', { class: 'prr-nav-count' });
      const chosen = picker(on);
      const previous = step('prr-nav-previous', 'Previous comment', -1);
      const next = step('prr-nav-next', 'Next comment', 1);
      const marks = el('span', { class: 'prr-nav-status' });
      const bar = el('div', { 'aria-hidden': 'true', class: 'prr-nav-bar' });
      const share = el('div', { 'aria-hidden': 'true' });
      bar.append(share);
      // the same dropdown as beside GitHub's top buttons, drawn again when what it offers changes
      const copy = el('span', { class: 'prr-nav-copy' });
      let offered = '';
      const offer = (now: PrrStripData) => {
        const key = JSON.stringify(on.copy && now.copy || null);
        if (key === offered || copy.querySelector('[aria-expanded="true"]')) return;
        offered = key;
        const made = on.copy && now.copy ? UI.copyPrompt.forAll(now.copy, { copy: (kind) => on.copy!(kind), failed: on.copyFailed }) : null;
        if (made) made.menu.button.classList.add('prr-button-small');
        copy.hidden = !made;
        copy.replaceChildren(...(made ? [made.root] : []));
      };
      const made = el('div', { class: 'prr-nav', role: 'group' }, count, chosen.node, marks, bar, copy,
        el('span', { class: 'prr-strip-end' }, goTo, el('span', { class: 'prr-strip-buttons' }, previous, next)));
      const update = (now: PrrStripData) => {
        const total = now.statuses.length, set = now.set || 'pending';
        made.setAttribute('aria-label', NAMES[set]);
        count.textContent = place(now) || total + ' ' + set + ' ' + noun(set, total);
        const mine = set === 'pending' && !!total;
        const of = (status: string) => now.statuses.filter((s) => s === status).length;
        const ready = of('ready'), improve = of('improve');
        marks.hidden = !mine;
        marks.textContent = mine ? ready + ' ready, ' + improve + (improve === 1 ? ' needs work' : ' need work') : '';
        bar.hidden = !mine || !(ready || improve);
        if (!bar.hidden) segments(share, now, false);
        offer(now);
        toward(now);
        goTo.hidden = !total;
        previous.hidden = total < 2;
        next.hidden = !total;
        chosen.update(now);
        // between comments on a narrow row the switch already says the count, so the longer words give up their room
        count.classList.toggle('prr-nav-total', !place(now) && !chosen.node.hidden);
      };
      update(data);
      return { root: made, update };
    }
    const chosen = switcher(on);
    const bar = el('div', { 'aria-hidden': 'true' });
    const said = el('p');
    const older = el('span', { class: 'prr-strip-outdated' });
    const links = el('span', { class: 'prr-strip-first' });
    let linked = '';
    const previous = step('prr-strip-previous', 'Previous comment', -1);
    const buttons = el('span', { class: 'prr-strip-buttons' }, previous, step('prr-strip-next', 'Next comment', 1));
    const made = el('section', { class: 'prr-strip' }, bar, said, older, links, el('span', { class: 'prr-strip-end' }, goTo, buttons));
    made.prepend(chosen.node, chosen.help);
    const update = (now: PrrStripData) => {
      const total = now.statuses.length, set = now.set || 'pending', outdated = now.outdated || 0;
      made.setAttribute('aria-label', NAMES[set]);
      const unresolved = set === 'unresolved';
      // with no status yet an empty bar only looks switched off
      bar.hidden = unresolved || !now.statuses.some((s) => s === 'improve' || s === 'ready');
      const at = place(now);
      if (!unresolved) {
        segments(bar, now, false);
        const all = words(now.statuses);
        const marked = now.statuses.some((s) => s === 'improve' || s === 'ready');
        said.textContent = !at ? all : marked ? 'Comment ' + at + '. ' + all : at + ' pending ' + noun(set, total);
      } else if (!total) said.textContent = plural(outdated, 'unresolved conversation', 'unresolved conversations') + ', all outdated.';
      else said.textContent = (at || total) + ' unresolved ' + noun(set, total);
      older.hidden = !(outdated && total);
      older.textContent = older.hidden ? '' : plural(outdated, 'outdated conversation', 'outdated conversations') + ' too.';
      links.hidden = !outdated;
      const hrefs = outdated ? now.outdatedHrefs || ['#'] : [];
      if (linked !== hrefs.join()) {
        linked = hrefs.join();
        const one = hrefs.length === 1;
        links.replaceChildren(...(one ? [] : [el('span', {}, 'See outdated:')]), ...hrefs.map((href, i) => {
            const a = el('a', one ? {} : { 'aria-label': 'See outdated conversation ' + (i + 1) + ' of ' + hrefs.length }, one ? 'See the outdated conversation' : String(i + 1));
            a.href = href;
            return a;
          }));
      }
      buttons.hidden = !total;
      previous.hidden = total < 2;
      toward(now);
      goTo.hidden = !total;
      chosen.update(now);
    };
    update(data);
    return { root: made, update };
  }

  UI.progressStrip = { build, words };
})(self);
