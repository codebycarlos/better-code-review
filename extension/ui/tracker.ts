// The progress tracker in GitHub's Files changed bar: a label over a bar of cells, the [files | comments] switch (native radios) and the two arrows.
// build({ mode, files, comments, size }, { go(index, how), mode(mode) }) -> { root, update(the same fields), size(name), close() }.
// A side is null when its whole list is not known: nothing is guessed, so its option of the switch, its cells and arrows are not drawn.
// Lists are in the order the arrows follow. The caller moves the page and remembers the mode, then calls update().
// There are never more than 24 cells: past that a cell stands for several items. update() changes them in place and reads no layout.
type PrrTrackerMode = 'files' | 'comments';
type PrrTrackerSize = 'full' | 'close' | 'mid' | 'small' | 'tight' | 'mini' | 'bare';
// `additions` and `deletions` are missing from an older helper; `comments` is how many are on the file
interface PrrTrackerFile { path: string; state: 'viewed' | 'unviewed' | 'changed'; additions?: number; deletions?: number; comments?: number }
// `created` is GitHub's time, shown as its age. `when` is words to show as they are
interface PrrTrackerComment { author?: string; when?: string; created?: string; text: string; path?: string; line?: number | null; status?: PrrTrackStatus | null; newReply?: boolean }
interface PrrTrackerSet { set: PrrTrackSet; label: string; count: number; selected: boolean }
interface PrrTrackerData {
  mode: PrrTrackerMode;
  files: { items: PrrTrackerFile[]; at: number } | null;
  // the sets and statuses are lib/tracking.ts's
  comments: { set: PrrTrackSet; items: PrrTrackerComment[]; at: number; sets?: PrrTrackerSet[] } | null;
  size?: PrrTrackerSize;
}
// `by` is the way the arrow goes, 0 for a cell
interface PrrTrackerHow { mode: PrrTrackerMode; from: 'arrow' | 'cell'; by: 1 | -1 | 0; wrapped: boolean }
interface PrrTrackerOn { go(index: number, how: PrrTrackerHow): void; mode(mode: PrrTrackerMode): void; set?(set: PrrTrackSet): void }
interface PrrTrackerHandle { root: HTMLElement; update(now: PrrTrackerData): void; size(name: PrrTrackerSize): void; close(): void }
interface PrrTracker { SIZES: PrrTrackerSize[]; build(data: PrrTrackerData, on: PrrTrackerOn): PrrTrackerHandle }
interface PrrUi { tracker: PrrTracker }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.tracker) return;
  const { el, icon, button } = UI.kit;

  // widest first: the most cells, and the width they take together (0: 14px or 10px each)
  const PLANS: Record<PrrTrackerSize, [cells: number, width: number, each: number]> = {
    full: [24, 136, 14], close: [24, 136, 10], mid: [12, 136, 0], small: [8, 80, 0], tight: [5, 48, 0], mini: [5, 32, 0], bare: [5, 32, 0]
  };
  const SIZES = Object.keys(PLANS) as PrrTrackerSize[];
  const SETS = {
    pending: { name: 'Pending comments', label: 'comments ready', short: 'ready', done: 'ready', none: 'no pending comments', one: 'comment', many: 'comments', step: 'pending comment' },
    address: { name: 'Submitted conversations', label: 'conversations addressed', short: 'addressed', done: 'addressed', none: 'no submitted conversations', one: 'conversation', many: 'conversations', step: 'conversation to address' },
    look: { name: 'Conversations that need another look', label: 'conversations that need another look', short: 'to look at', done: 'addressed', none: 'no conversations', one: 'conversation', many: 'conversations', step: 'conversation' }
  };
  const FILES = { name: 'Files', label: 'files viewed', short: 'viewed', done: 'viewed', none: 'no files', one: 'file', many: 'files', step: 'unviewed file' };
  const STATES: Record<string, [word: string, sentence: string]> = {
    improve: ['Needs work', 'needs work'], ready: ['Ready', 'is ready'], open: ['Open', 'is open'], addressed: ['Addressed', 'is addressed'], resolved: ['Resolved', 'is resolved'], replied: ['Replied', 'has your reply'],
    viewed: ['Viewed', 'is viewed'], unviewed: ['Not viewed', 'is not viewed'], changed: ['Changed since you viewed it', 'has changed since you viewed it']
  };
  const DONE = ['ready', 'addressed', 'replied', 'resolved', 'viewed'];
  const capital = (word: string) => word[0]!.toUpperCase() + word.slice(1);

  // one shape for a file and a comment
  interface Item { state: string; where: string; comment?: PrrTrackerComment; file?: PrrTrackerFile }
  interface Side { mode: PrrTrackerMode; words: typeof FILES; items: Item[]; at: number; done: number }

  function side(data: PrrTrackerData, mode: PrrTrackerMode): Side | null {
    const from = data[mode];
    if (!from) return null;
    const items: Item[] = mode === 'files' ? data.files!.items.map((file) => ({ state: file.state, where: file.path, file }))
      : data.comments!.items.map((comment) => ({ state: comment.status || '', where: comment.path ? comment.path.split('/').pop() + (comment.line ? ', line ' + comment.line : '') : '', comment }));
    return { mode, words: mode === 'files' ? FILES : SETS[data.comments!.set], items, at: from.at, done: items.filter((item) => DONE.includes(item.state)).length };
  }

  const left = (item: Item) => !DONE.includes(item.state) || !!item.comment?.newReply;
  // files not viewed and comments still to address come first; the arrows go through all of them once none is left
  const skips = (of: Side) => (of.mode === 'files' || of.words === SETS.address) && of.items.some(left);

  const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  function age(created?: string) {
    const seconds = created ? (Date.now() - Date.parse(created)) / 1000 : NaN;
    if (Number.isNaN(seconds)) return '';
    const unit = UNITS.find(([, size]) => seconds >= size);
    return unit ? new Intl.RelativeTimeFormat('en-GB', { numeric: 'auto' }).format(-Math.floor(seconds / unit[1]), unit[0]) : 'just now';
  }

  // the size of a file's change, as GitHub draws it: the two numbers and five squares
  function change({ additions, deletions }: PrrTrackerFile) {
    if (additions == null || deletions == null) return null;
    const total = additions + deletions, share = (n: number) => (total > 5 ? Math.floor(5 * n / total) : n);
    const squares = Array.from({ length: 5 }, (_, i) => (i < share(additions) ? 'done' : i < share(additions) + share(deletions) ? 'gone' : 'none'));
    return el('span', { class: 'prr-track-change' }, el('span', { class: 'prr-track-added' }, '+' + additions), el('span', { class: 'prr-track-gone' }, '\u2212' + deletions),
      el('span', { class: 'prr-track-squares', 'aria-hidden': 'true' }, ...squares.map((kind) => el('span', { 'data-kind': kind }))));
  }

  let ids = 0;

  function build(data: PrrTrackerData, on: PrrTrackerOn): PrrTrackerHandle {
    const about = 'prr-track-about-' + (ids += 1);
    let now = data, size: PrrTrackerSize = data.size || 'full', shown: Side | null = null, per = 1, drawn = '';

    const label = el('span', { class: 'prr-track-label', 'aria-hidden': 'true' });
    const cells = el('div', { class: 'prr-track-cells', role: 'toolbar' });
    const pop = el('div', { class: 'prr-track-pop', popover: 'manual', role: 'dialog' });
    const track = el('div', { class: 'prr-track', role: 'group' }, label, cells, pop);
    // from the button's own right edge: near the window's, a centred one would make the page scroll sideways
    const underTip = () => el('span', { class: 'prr-tip', 'aria-hidden': 'true', style: 'left: auto; right: 0; translate: none' });
    const toggles = (['files', 'comments'] as const).map((mode) => {
      const count = el('span');
      // a native radio, clear over its label: Tab reaches the chosen one and the arrow keys switch
      const input = el('input', { type: 'radio', name: about + '-mode', class: 'prr-track-radio' });
      const made = el('label', { class: 'prr-button prr-button-small prr-track-mode' }, input, icon(mode === 'files' ? 'file' : 'comment'), count), tip = underTip();
      input.addEventListener('change', () => { if (now.mode !== mode) { close(); on.mode(mode); } });
      return { mode, input, count, tip, anchor: el('span', { class: 'prr-tip-anchor prr-tip-below' }, made, tip) };
    });
    const toggle = el('div', { class: 'prr-track-toggle', role: 'radiogroup', 'aria-label': 'What to track' }, ...toggles.map((one) => one.anchor));
    const arrows = ([['Previous', -1, 'arrow-up'], ['Next', 1, 'arrow-down']] as const).map(([word, by, glyph]) => {
      const made = button(icon(glyph), {}, 'small', 'icon'), tip = underTip();
      made.addEventListener('click', () => step(by));
      return { word, made, tip, anchor: el('span', { class: 'prr-tip-anchor prr-tip-below' }, made, tip) };
    });
    const nav = el('div', { class: 'prr-track-arrows' }, ...arrows.map((one) => one.anchor));
    // the arrow beside the counter: which comments it counts
    const pick = el('span', { class: 'prr-tip-anchor prr-tip-below prr-track-sets' });
    let picks = '', pickMenu: PrrMenuHandle | null = null;
    function drawSets() {
      const sets = now.comments?.sets || [], key = JSON.stringify(sets);
      if (key === picks || pickMenu?.button.getAttribute('aria-expanded') === 'true') return;
      picks = key;
      const held = !!pickMenu && active() === pickMenu.button;
      pickMenu = sets.length ? UI.menu.build({ kind: 'icon', icon: 'down', menuName: 'Comments to track', groups: [{ title: 'Comments to track',
        items: sets.map(({ set, label, count, selected }) => ({ label, count, selected, onSelect: () => on.set?.(set) })) }] }) : null;
      pick.hidden = !pickMenu;
      if (!pickMenu) return void pick.replaceChildren();
      pickMenu.button.classList.add('prr-button-small');
      pickMenu.button.setAttribute('aria-label', 'Comments to track');
      const tip = underTip();
      tip.textContent = 'Comments to track';
      pick.replaceChildren(pickMenu.root, tip);
      UI.kit.hushTip(pick, () => pickMenu?.button.getAttribute('aria-expanded') === 'true');
      if (held) pickMenu.button.focus({ preventScroll: true });
    }
    const all = el('div', { class: 'prr-tracker' }, track, toggle, pick, nav);

    const go = (index: number, by: PrrTrackerHow['by'] = 0, wrapped = false) => { const mode = shown!.mode; close(); on.go(index, { mode, from: by ? 'arrow' : 'cell', by, wrapped }); };

    // each in turn, or the next one left
    function step(by: 1 | -1) {
      if (!shown || !shown.items.length) return;
      const { items, at } = shown, n = items.length, skip = skips(shown);
      let to = at < 0 && by < 0 ? n : at;
      for (let tries = 0; tries < n; tries += 1) {
        to = (to + by + n) % n;
        if (!skip || left(items[to]!)) break;
      }
      go(to, by, at >= 0 && (by > 0 ? to <= at : to >= at));
    }

    // ---- the preview, drawn only when a cell is hovered or focused

    let opener: HTMLElement | null = null, timer = 0, hushed = false;
    const active = () => (all.getRootNode() as Document | ShadowRoot).activeElement as HTMLElement | null;
    const range = (cell: Element) => { const from = Array.prototype.indexOf.call(cells.children, cell) * per; return [from, Math.min(from + per, shown!.items.length)] as const; };
    const later = (ms: number, run: () => void) => { clearTimeout(timer); timer = window.setTimeout(run, ms); };

    function close() {
      clearTimeout(timer);
      if (!opener) return;
      const from = opener, inside = pop.contains(active());
      opener = null;
      if (inside) { hushed = true; UI.kit.returnFocus(from); hushed = false; }
      pop.hidePopover();
      pop.replaceChildren();
      from.removeAttribute('aria-describedby');
      from.removeAttribute('data-prr-on');
      if (from.hasAttribute('aria-expanded')) from.setAttribute('aria-expanded', 'false');
      removeEventListener('scroll', scrolled, true);
      removeEventListener('resize', close);
      document.removeEventListener('keydown', escape, true);
      document.removeEventListener('pointerdown', outside, true);
    }
    const scrolled = (event: Event) => { if (!event.composedPath().includes(pop)) place(); };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') { event.stopPropagation(); close(); } };
    const outside = (event: Event) => { if (!event.composedPath().includes(track)) close(); };

    function place() {
      const at = track.getBoundingClientRect(), box = pop.getBoundingClientRect();
      const up = at.bottom + box.height > innerHeight && at.top >= box.height;
      pop.toggleAttribute('data-prr-up', up);
      pop.style.top = (up ? at.top - box.height : at.bottom) + 'px';
      const middle = at.left + at.width / 2, left = Math.max(8, Math.min(middle - box.width / 2, innerWidth - box.width - 8));
      pop.style.left = left + 'px';
      // the card is kept inside the window; its name stays under the bar, as far as the card goes
      const tip = pop.firstElementChild as HTMLElement | null, room = tip ? (box.width - tip.offsetWidth) / 2 : 0;
      if (tip) tip.style.translate = Math.max(-room, Math.min(middle - left - box.width / 2, room)) + 'px';
    }

    const state = (item: Item) => (item.state ? el('span', { class: 'prr-track-state' }, el('span', { class: 'prr-dot prr-track-' + tone([item]), 'aria-hidden': 'true' }), STATES[item.state]![0]) : null);
    // its number never goes to a line without the word
    const where = (item: Item) => (item.where ? el('span', { class: 'prr-track-where' }, item.where.replace(/, line (?=\d+$)/, ', line\u00a0')) : null);
    const who = ({ comment }: Item) => (comment!.author || comment!.when || comment!.created || comment!.newReply ? el('span', { class: 'prr-track-who' }, comment!.author ? el('strong', {}, comment!.author) : null,
      comment!.when || comment!.created ? el('span', { class: 'prr-muted' }, comment!.when || age(comment!.created)) : null, comment!.newReply ? el('span', { class: 'prr-tag-new' }, 'New reply') : null) : null);

    function row(item: Item, index: number) {
      const made = button(null, { class: 'prr-track-row', 'aria-current': index === shown!.at ? 'true' : null }, 'quiet');
      made.append(...[item.comment ? who(item) : null, item.comment ? el('span', { class: 'prr-track-text' }, item.comment.text) : null,
        el('span', { class: 'prr-track-foot prr-muted' }, state(item), where(item))].filter((part) => part !== null));
      made.addEventListener('click', () => go(index));
      return made;
    }

    function show(cell: HTMLElement) {
      clearTimeout(timer);
      if (opener === cell || !cell.isConnected || !shown) return;
      close();
      const { items, words } = shown, [from, to] = range(cell), item = items[from]!;
      const name = to - from > 1 ? capital(words.many) + ' ' + (from + 1) + ' to ' + to : capital(words.one) + ' ' + (from + 1) + ' of ' + items.length;
      const card = el('div', { class: 'prr-track-card' });
      if (to - from > 1) card.append(el('div', { class: 'prr-track-list' }, ...items.slice(from, to).map((one, i) => row(one, from + i))));
      else {
        const press = button('Go to ' + words.one, {}, 'small');
        press.addEventListener('click', () => go(from));
        card.append(el('div', { id: about }, item.comment ? who(item) : null, item.comment ? el('span', { class: 'prr-track-text' }, item.comment.text) : null,
          item.comment ? null : el('span', { class: 'prr-track-who' }, el('strong', { class: 'prr-track-path' }, item.where), change(item.file!))),
        el('div', { class: 'prr-track-foot prr-muted' }, item.comment ? where(item) : state(item),
          item.file?.comments ? el('span', {}, UI.kit.plural(item.file.comments, 'comment', 'comments')) : null, press));
        cell.setAttribute('aria-describedby', about);
      }
      pop.setAttribute('aria-label', name);
      pop.replaceChildren(el('div', { class: 'prr-track-tip', 'aria-hidden': 'true' }, name + (to - from === 1 && item.state ? ' ' + STATES[item.state]![1] : '')), card);
      opener = cell;
      cell.setAttribute('data-prr-on', '');
      if (cell.hasAttribute('aria-expanded')) cell.setAttribute('aria-expanded', 'true');
      pop.showPopover();
      place();
      addEventListener('scroll', scrolled, { capture: true, passive: true });
      addEventListener('resize', close);
      document.addEventListener('keydown', escape, true);
      document.addEventListener('pointerdown', outside, true);
    }

    // one set of listeners for every cell
    const cellOf = (event: Event) => (event.target as Element).closest<HTMLElement>('.prr-track-cell');
    cells.addEventListener('pointerover', (event) => { const cell = cellOf(event); if (cell && event.pointerType !== 'touch') later(150, () => show(cell)); });
    cells.addEventListener('focusin', (event) => { const cell = cellOf(event); if (cell && !hushed && cell.matches(':focus-visible')) show(cell); });
    cells.addEventListener('click', (event) => {
      const cell = cellOf(event);
      if (!cell) return;
      const [from, to] = range(cell);
      if (to - from === 1 && (event as PointerEvent).pointerType !== 'touch') return go(from);
      show(cell);
      if (to - from > 1) (pop.querySelector<HTMLElement>('[aria-current]') || pop.querySelector<HTMLElement>('.prr-track-row'))!.focus({ preventScroll: true });
    });
    const KEYS: Record<string, (i: number, n: number) => number> = { ArrowRight: (i, n) => Math.min(i + 1, n - 1), ArrowLeft: (i) => Math.max(i - 1, 0), Home: () => 0, End: (_i, n) => n - 1 };
    cells.addEventListener('keydown', (event) => {
      const cell = cellOf(event), to = KEYS[event.key];
      if (!cell || !to) return;
      event.preventDefault();
      const next = cells.children[to(Array.prototype.indexOf.call(cells.children, cell), cells.children.length)] as HTMLElement;
      cell.tabIndex = -1;
      next.tabIndex = 0;
      next.focus({ preventScroll: true });
    });
    pop.addEventListener('keydown', (event) => {
      const rows = Array.from(pop.querySelectorAll<HTMLElement>('.prr-track-row')), i = rows.indexOf(active()!), by = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
      if (i < 0 || !by) return;
      event.preventDefault();
      rows[Math.max(0, Math.min(i + by, rows.length - 1))]!.focus();
    });
    track.addEventListener('pointerleave', () => later(300, () => { if (!pop.contains(active()) && !(opener && opener.matches(':focus-visible'))) close(); }));
    pop.addEventListener('pointerenter', () => clearTimeout(timer));
    pop.addEventListener('pointerover', () => clearTimeout(timer));
    track.addEventListener('focusout', (event) => { if (opener && event.relatedTarget && !track.contains(event.relatedTarget as Node)) close(); });
    [...toggles, ...arrows].forEach(({ anchor }) => UI.kit.hushTip(anchor));

    // ---- drawing

    const tone = (items: Item[]) => (items.some((item) => item.state === 'improve') ? 'work' : items.every((item) => item.state === 'addressed') ? 'done prr-track-addressed' : items.every((item) => DONE.includes(item.state)) ? 'done' : 'none');

    function draw() {
      const key = JSON.stringify([now, size]);
      if (key === drawn) return;
      drawn = key;
      close();
      const focused = active();
      const both = { files: side(now, 'files'), comments: side(now, 'comments') };
      shown = both[now.mode] || both.files || both.comments;
      all.hidden = !shown;
      all.dataset.size = size;
      const [max, width, each] = PLANS[size], n = shown ? shown.items.length : 0;
      per = Math.max(1, Math.ceil(n / max));
      const count = shown ? Math.ceil(n / per) : max, words = shown ? shown.words : FILES;
      track.style.minWidth = Math.max(width, count * each) + 'px';
      const short = !['full', 'close', 'mid'].includes(size);
      label.textContent = size === 'bare' && n ? (words === SETS.look ? String(n) : shown!.done + '/' + n) : !n ? (short && words === SETS.pending ? 'none pending' : words.none) : short ? words.short : words.label;
      track.setAttribute('aria-label', capital(n ? words.label : words.none));
      cells.setAttribute('aria-label', capital(words.many));
      cells.toggleAttribute('data-prr-empty', !n);

      const want = n ? count : 0, at = shown ? shown.at : -1, tab = at < 0 ? 0 : Math.floor(at / per);
      const held = Array.prototype.indexOf.call(cells.children, active());
      while (cells.children.length > want) cells.lastChild!.remove();
      while (cells.children.length < want) cells.append(button(null, { class: 'prr-track-cell' }, 'quiet'));
      for (let i = 0; i < want; i += 1) {
        const cell = cells.children[i] as HTMLElement, from = i * per, part = shown!.items.slice(from, from + per), one = part.length === 1, item = part[0]!;
        cell.className = 'prr-button prr-button-quiet prr-track-cell prr-track-' + tone(part);
        cell.tabIndex = i === tab ? 0 : -1;
        cell.setAttribute('aria-label', one ? [capital(words.one) + ' ' + (from + 1) + ' of ' + n, item.state && STATES[item.state]![0].toLowerCase(), item.comment?.newReply && 'new reply', item.where].filter(Boolean).join(', ')
          : capital(words.many) + ' ' + (from + 1) + ' to ' + (from + part.length));
        if (one) { cell.removeAttribute('aria-haspopup'); cell.removeAttribute('aria-expanded'); } else { cell.setAttribute('aria-haspopup', 'dialog'); cell.setAttribute('aria-expanded', 'false'); }
        if (at >= from && at < from + part.length) cell.setAttribute('aria-current', 'true'); else cell.removeAttribute('aria-current');
      }
      if (held >= 0 && want) {
        const to = cells.children[Math.min(held, want - 1)] as HTMLElement;
        if (active() !== to) { hushed = true; to.focus({ preventScroll: true }); hushed = false; }
      }

      // with one side known its button stays, for the count on it
      toggle.hidden = !shown;
      toggles.forEach(({ mode, input, count, tip, anchor }) => {
        const of = both[mode];
        anchor.hidden = !of;
        if (!of) { input.checked = false; return; }
        // these leave the list once looked at, so there is no share of them to show
        const looks = of.words === SETS.look, total = of.items.length;
        count.textContent = looks ? String(total) : of.done + '/' + total;
        input.checked = shown === of;
        tip.textContent = of.words.name + ', ' + (looks ? total + ' ' + of.words.short : of.done + ' of ' + total + ' ' + of.words.done);
        input.setAttribute('aria-label', tip.textContent);
      });
      nav.hidden = !n;
      arrows.forEach(({ word, made, tip }) => {
        const name = word + ' ' + (shown && !skips(shown) && (words === FILES || words === SETS.address) ? words.one : words.step);
        made.setAttribute('aria-label', name);
        tip.textContent = name;
      });
      // what had the focus has gone: to the toggle, then the cells. With neither, the caller finds it a place
      if (focused && all.contains(focused) && focused.closest('[hidden]') || (held >= 0 && !want)) {
        const to = all.hidden ? null : !toggle.hidden ? toggles.find(({ input }) => input.checked)!.input : want ? cells.children[tab] as HTMLElement : null;
        hushed = true;
        if (to) to.focus({ preventScroll: true }); else focused?.blur();
        hushed = false;
      }
    }
    draw();
    drawSets();
    return { root: all, update: (next) => { now = next; if (next.size) size = next.size; draw(); drawSets(); }, size: (name) => { size = name; draw(); }, close };
  }

  UI.tracker = { SIZES, build };
})(self);
