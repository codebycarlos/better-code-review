// The one agent button and its popover: a row per action, which runs it with the connected agent, and beside each a button
// that copies its prompt. With no agent the button is a copy icon and a row copies. A dialog, not a menu: each row has two buttons.
// Arrow keys, Home, End and Escape work, and Tab goes from an action to its copy button.
// build({ agent, rows, bulk?, start?, badge?, setup?, failed?, off? }); agent is set when an adapter is connected, '' when none is.
// off says why there is nothing to do: the button is disabled and its tooltip says so.
type PrrCopyKind = 'address' | 'general' | 'draft-reply' | 'explain' | 'check' | 'reword' | 'mine' | 'mine-words' | 'bulk-marked' | 'bulk-check';
interface PrrCopyOn { copy(kind: PrrCopyKind): unknown; failed?: (() => void) | null }
interface PrrAgentRow {
  id: string; label: string; icon?: string; count?: number | null; sub?: string | null; tip?: string;
  disabled?: boolean; copyOff?: boolean; why?: string | null;
  run?: (() => void) | null;
  copy(): unknown;
}
interface PrrAgentData { agent: string; rows: PrrAgentRow[]; bulk?: boolean; start?: boolean; badge?: number; setup?: (() => void) | null; failed?: (() => void) | null; off?: string | null }
interface PrrAgentMenu {
  name: string; root: HTMLSpanElement; button: HTMLButtonElement; failed: HTMLDivElement; list: HTMLDivElement;
  open(at?: number): void; close(returnFocus?: boolean): void;
}
interface PrrUi { agentMenu: { build(data: PrrAgentData): PrrAgentMenu } }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.agentMenu) return;
  const { el, icon, id, announcer } = UI.kit;

  function build(data: PrrAgentData): PrrAgentMenu {
    const { agent, bulk, off } = data;
    const name = agent ? 'Agent actions' : 'Copy prompt';
    const listId = id('prr-agent');
    const said = announcer();
    const failed = el('div', {});
    const button = UI.kit.button(null, { 'aria-haspopup': 'dialog', 'aria-expanded': 'false', 'aria-controls': listId,
      'aria-label': name + (data.badge ? ', ' + data.badge + ' failed' : '') + (off ? '. ' + off : ''), 'aria-disabled': off ? 'true' : null }, 'icon');
    button.classList.add('prr-agent-button');
    const face = (done?: boolean) => {
      button.toggleAttribute('data-done', !!done);
      button.replaceChildren(...[icon(done ? 'check' : agent ? 'sparkle' : 'copy'), bulk && done ? el('span', {}, 'Copied') : null,
        !done && data.badge ? el('span', { class: 'prr-count' }, String(data.badge)) : null, bulk && !done ? icon('down') : null].filter(Boolean) as Node[]);
    };
    face();
    const list = el('div', { class: 'prr-menu prr-agent' + (agent ? '' : ' prr-agent-none'), id: listId, role: 'dialog', tabindex: '-1', 'aria-label': name, popover: 'auto' });
    if (!off) button.popoverTargetElement = list;

    let timer: ReturnType<typeof setTimeout> | undefined;
    async function copy(row: PrrAgentRow) {
      close(true);
      failed.replaceChildren();
      clearTimeout(timer);
      const done = await Promise.resolve(row.copy()).catch(() => false);
      face(!!done);
      said.say(done ? 'Copied' : 'Couldn\u2019t copy');
      if (done) timer = setTimeout(() => face(), 1500);
      else if (data.failed) data.failed();
      else failed.append(UI.notice.build({ text: UI.notice.WORDS.copy }).root);
    }

    const pairs: { run: HTMLButtonElement; copy: HTMLButtonElement | null }[] = [];
    const rows = data.rows.map((row) => {
      const subId = row.sub ? id('prr-agent-sub') : null;
      const run = el('button', { type: 'button', class: 'prr-agent-run', 'data-item': row.id, title: row.why || (agent && row.tip) || (!agent && row.tip ? 'Copy prompt' : null),
        'aria-disabled': row.disabled ? 'true' : null, 'aria-describedby': subId },
        row.icon ? icon(row.icon) : null,
        el('span', { class: 'prr-agent-words' }, el('span', { class: 'prr-agent-label' }, row.label, row.count != null ? el('span', { class: 'prr-count' }, String(row.count)) : null),
          row.sub ? el('span', { class: 'prr-menu-hint', id: subId }, row.sub) : null));
      run.addEventListener('click', () => {
        if (row.disabled) return;
        if (agent && row.run) { close(true); row.run(); } else copy(row);
      });
      let second: HTMLButtonElement | null = null;
      // with no agent the row itself copies
      if (agent) {
        second = UI.kit.button(null, { class: 'prr-agent-copy', 'aria-label': 'Copy prompt: ' + row.label, title: 'Copy prompt', 'aria-disabled': row.copyOff ? 'true' : null }, 'icon');
        second.append(icon('copy'));
        second.addEventListener('click', () => { if (!row.copyOff) copy(row); });
      }
      pairs.push({ run, copy: second });
      return el('li', { class: 'prr-agent-row' }, run, second);
    });
    list.append(el('ul', {}, ...rows));
    if (!agent && data.setup) {
      const link = el('button', { type: 'button', class: 'prr-agent-link' }, 'Connect an agent to run these here');
      link.addEventListener('click', () => { close(true); data.setup!(); });
      list.append(el('p', { class: 'prr-agent-setup' }, link));
    }

    const tipped = UI.kit.tip(button, off || name, true);
    // below on Files changed and for the bulk button, above elsewhere, as GitHub's reaction button has it
    if (!bulk) tipped.classList.toggle('prr-tip-above', !/\/pull\/\d+\/(files|changes)/.test(location.pathname));
    const wrap = el('span', { class: 'prr-anchor prr-agent-anchor' }, tipped, list, said.node);
    const isOpen = () => list.matches(':popover-open');

    function place() {
      const from = button.getBoundingClientRect();
      const page = document.documentElement;
      list.style.maxHeight = '';
      const width = list.offsetWidth;
      let height = list.offsetHeight;
      const room = { under: page.clientHeight - 12 - from.bottom, above: from.top - 12 };
      const above = bulk ? height > room.under && room.above > room.under : height <= room.above || room.above > room.under;
      const most = Math.max(96, above ? room.above : room.under);
      if (height > most) { list.style.maxHeight = most + 'px'; height = most; }
      // a comment's footer menu starts at its button; the others end at theirs
      list.style.left = Math.max(8, Math.min(data.start ? from.left : from.right - width, page.clientWidth - 8 - width)) + 'px';
      list.style.top = (above ? from.top - 4 - height : from.bottom + 4) + 'px';
    }
    const follow = (on: boolean) => ['scroll', 'resize'].forEach((type) => window[on ? 'addEventListener' : 'removeEventListener'](type, place, true));
    // -1 focuses the popover itself (a pointer press lights no row)
    function open(at = 0) {
      if (!isOpen()) list.showPopover();
      button.setAttribute('aria-expanded', 'true');
      place();
      follow(true);
      if (at === -1) list.focus({ preventScroll: true });
      else pairs.at(at === -2 ? -1 : at)?.run.focus();
    }
    function close(returnFocus?: boolean) {
      if (!isOpen()) return;
      list.hidePopover();
      if (returnFocus) button.focus();
    }
    list.addEventListener('beforetoggle', (event) => {
      if ((event as ToggleEvent).newState !== 'closed') return;
      button.setAttribute('aria-expanded', 'false');
      follow(false);
    });
    list.addEventListener('focusout', (event) => {
      const to = event.relatedTarget as Node | null;
      if (to && !list.contains(to) && to !== button) close(false);
    });
    button.addEventListener('click', (event) => { event.preventDefault(); if (off) return; if (isOpen()) close(true); else open(event.detail ? -1 : 0); });
    button.addEventListener('keydown', (event) => {
      if (off || (event.key !== 'ArrowDown' && event.key !== 'ArrowUp')) return;
      event.preventDefault();
      open(event.key === 'ArrowUp' ? -2 : 0);
    });
    list.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(true); return; }
      const at = pairs.findIndex((pair) => pair.run === event.target || pair.copy === event.target);
      const column = at >= 0 && pairs[at]!.copy === event.target ? 'copy' : 'run';
      const to = (next: number) => { const pair = pairs[(next + pairs.length) % pairs.length]!; (pair[column] || pair.run).focus(); };
      const moves: Record<string, () => void> = {
        ArrowDown: () => to(at + 1), ArrowUp: () => to(at < 0 ? pairs.length - 1 : at - 1), Home: () => to(0), End: () => to(pairs.length - 1),
        ArrowRight: () => pairs[at]?.copy?.focus(), ArrowLeft: () => pairs[at]?.run.focus(),
      };
      if (event.key in moves) { event.preventDefault(); moves[event.key]!(); }
    });

    return { name, root: wrap, button, failed, list, open, close };
  }

  UI.agentMenu = { build };
})(self);
