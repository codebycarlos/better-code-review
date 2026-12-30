// What is added to one review comment: its number, the AI review label, the convention box, the buttons under it and the
// items behind GitHub's three dots. GitHub's own comment is left as it is.
// data: { kind: 'pending' | 'waiting' | 'posted' | 'quiet', aiReview, convention: { title, text, url, source }, status,
//         ownPullRequest, file, editor }. 'quiet' is a resolved comment, one you spoke last on, or a status bot's.
interface PrrCommentData { others?: boolean; agent?: string;
  replying?: boolean; improveName?: string; agentBusy?: boolean;
  kind: 'pending' | 'waiting' | 'posted' | 'quiet';
  aiReview?: unknown;
  /** from the helper, never worked out here; missing without it */
  number?: number;
  /** the comment's address on GitHub */
  link?: string;
  convention?: { title: string; url?: string; source?: string; text?: string | null } | null;
  status?: string | null;
  ownPullRequest?: unknown;
  file?: unknown;
  editor?: unknown;
  posted?: boolean;
  /** the thread has a status: Open, Addressed or Resolved, whoever wrote it */
  submitted?: boolean;
  resolved?: boolean;
  canResolve?: boolean;
  failed?: boolean;
  newReply?: boolean;
  /** your pending reply in a submitted conversation; `status` is then the conversation's */
  reply?: PrrStatusData['reply'];
  busy?: boolean;
  draft?: unknown;
  saved?: unknown;
  improve?: unknown;
  canAgent?: unknown;
  addressing?: unknown;
  check?: unknown;
  shut?: unknown;
  place?: string | null;
}
interface PrrCommentOn extends PrrCopyOn {
  setup?: (() => void) | null;
  draft(): unknown;
  improve(): unknown;
  check(): unknown;
  explain?: () => unknown;
  address?: () => unknown;
  showCheck(): unknown;
  set(status: PrrStatusName | null): void;
  setReply?: PrrStatusOn['setReply'];
  resolve?: PrrStatusOn['resolve'];
  unresolve?: PrrStatusOn['unresolve'];
}
interface PrrCommentBlock {
  /** the dark tooltip on a pill in GitHub's page, ours or GitHub's own */
  pillTip(pill: Element, words: string): void;
  label(data: PrrCommentData): HTMLSpanElement | null;
  convention(data: PrrCommentData): HTMLDivElement | null;
  footer(data: PrrCommentData, on: PrrCommentOn): { root: HTMLDivElement; menu: PrrAgentMenu | null; status: ReturnType<PrrSetStatus['build']> | null; pops: HTMLElement | null } | null;
}
interface PrrUi { commentBlock: PrrCommentBlock }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.commentBlock) return;
  const { el, icon, id, button, tip, announcer } = UI.kit;

  // A press on GitHub's own icon: a check mark for a moment, and the words said out loud
  function copyLink(link: string) {
    const NAME = 'Copy link', said = announcer();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const press = button(icon('copy'), { 'aria-label': NAME }, 'icon', 'quiet');
    const box = tip(press, NAME, true), words = box.querySelector('.prr-tip')!;
    press.addEventListener('click', async () => {
      const done = await navigator.clipboard.writeText(link).then(() => true, () => false);
      clearTimeout(timer);
      words.textContent = done ? 'Copied' : 'Could not copy the link';
      press.replaceChildren(icon(done ? 'check' : 'copy'));
      press.toggleAttribute('data-done', done);
      said.say(words.textContent);
      timer = setTimeout(() => { words.textContent = NAME; press.replaceChildren(icon('copy')); press.removeAttribute('data-done'); }, 2000);
    });
    return UI.shadow('span', 'prr-copy-link', box, said.node).host;
  }

  // One tooltip for every pill, drawn like GitHub's own on the Overview page. The pills sit in GitHub's page and not in a
  // shadow root, so kit.tip cannot reach them.
  const TIPPED = '[data-prr-tip]';
  let shown: { pill: Element; box: HTMLElement } | null = null;
  function hideTip() {
    if (!shown) return;
    shown.pill.removeAttribute('aria-describedby');
    shown.box.remove();
    shown = null;
    UI.kit.tipOut();
  }
  function showTip(event: Event) {
    const from = event.target instanceof Element ? event.target : null;
    if (from && shown && shown.box.contains(from)) return;
    // the copy button inside the number pill has a tooltip of its own
    const pill = from && !from.closest('.prr-copy-link') ? from.closest(TIPPED) : null;
    if (!pill) { if (from && shown) hideTip(); return; }
    if (shown && shown.pill === pill) return;
    hideTip();
    const box = el('div', { class: 'prr-pill-tip', role: 'tooltip', id: id('prr-pill-tip') }, pill.getAttribute('data-prr-tip')!);
    box.popover = 'manual';
    if (UI.kit.tipIn(100, box)) box.style.animation = 'none';
    document.body.append(box);
    box.showPopover();
    const at = pill.getBoundingClientRect();
    const left = Math.max(4, Math.min(at.left + (at.width - box.offsetWidth) / 2, document.documentElement.clientWidth - box.offsetWidth - 4));
    const above = at.top - box.offsetHeight - 4;
    Object.assign(box.style, { left: left + 'px', top: (above < 4 ? at.bottom + 4 : above) + 'px' });
    pill.setAttribute('aria-describedby', box.id);
    shown = { pill, box };
  }
  function leaveTip(event: Event) {
    const to = (event as MouseEvent).relatedTarget;
    if (shown && !(to instanceof Node && (shown.pill.contains(to) || shown.box.contains(to)))) hideTip();
  }
  document.addEventListener('pointerover', showTip);
  document.addEventListener('focusin', showTip);
  document.addEventListener('pointerout', leaveTip);
  document.addEventListener('focusout', leaveTip);
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape') hideTip(); }, true);
  window.addEventListener('scroll', hideTip, { capture: true, passive: true });

  function pillTip(pill: Element, words: string) {
    pill.setAttribute('data-prr-tip', words);
    pill.setAttribute('tabindex', '0');
  }

  // "Comment 2" rather than "#2", which GitHub reads as an issue. One node, so content/anchors places both labels together.
  function label(data: PrrCommentData) {
    const number = data.number ? el('span', { class: 'prr-label-number' }, 'Comment #' + data.number, data.link ? copyLink(data.link) : null) : null;
    const ai = data.aiReview && data.kind !== 'quiet' ? el('span', { class: 'prr-label-ai' }, icon('hubot'), 'From agent review') : null;
    if (number) pillTip(number, 'Your agent knows this comment as #' + data.number);
    if (ai) pillTip(ai, 'This comment came from an agent review');
    return number || ai ? el('span', { class: 'prr-label' }, number, number && ai ? ' ' : null, ai) : null;
  }

  // two texts that differ only in backticks, case or the closing full stop say the same thing
  const bare = (words: string) => words.replace(/[`*]/g, '').trim().replace(/[.:;]+$/, '').toLowerCase();
  const same = (a: string, b: string) => bare(a) === bare(b);

  // the explanation without a first line that only repeats the title
  function explanation(held: { title: string; text?: string | null }) {
    const lines = String(held.text || '').trim().split('\n');
    if (same(lines[0]!, held.title)) lines.shift();
    return lines.join('\n').trim();
  }

  const SHOWN = 6;
  // Over six blocks (a list counts each of its items), five show and the rest wait behind a button. Whole blocks are
  // hidden, so no line is cut in half and no hidden link takes the focus.
  function shorten(body: HTMLElement, text: HTMLElement) {
    const lists = (Array.from(text.children) as HTMLElement[]).filter((node) => node.matches('ul, ol'));
    const blocks = (Array.from(text.children) as HTMLElement[]).flatMap((node) => (lists.includes(node) ? Array.from(node.children) as HTMLElement[] : [node]));
    if (blocks.length <= SHOWN) return;
    const rest = blocks.slice(SHOWN - 1);
    const more = el('button', { type: 'button', class: 'prr-more', 'aria-controls': body.id });
    const show = (all: boolean) => {
      rest.forEach((node) => { node.hidden = !all; });
      lists.forEach((list) => { list.hidden = (Array.from(list.children) as HTMLElement[]).every((item) => item.hidden); });
      more.setAttribute('aria-expanded', String(all));
      more.textContent = all ? 'Show less' : 'Show ' + rest.length + ' more';
    };
    more.addEventListener('click', () => show(more.getAttribute('aria-expanded') !== 'true'));
    show(false);
    body.append(more);
  }

  // The convention an AI comment is about: its short title, then the explanation when there is one.
  // It always starts closed.
  function convention(data: PrrCommentData) {
    const held = data.aiReview && data.kind !== 'quiet' ? data.convention : null;
    if (!held) return null;
    const text = explanation(held), link = UI.kit.from(held.url, held.source);
    const name = () => [icon('book'), UI.markdown.inline(el('strong', { class: 'prr-convention-name' }), held.title), el('span', { class: 'prr-convention-private' }, 'Only visible to you')];
    if (!text && !link) return el('div', { class: 'prr-convention' }, el('div', { class: 'prr-convention-head' }, ...name()));
    const bodyId = id('prr-convention');
    const head = el('button', { type: 'button', class: 'prr-convention-head', 'aria-expanded': 'false', 'aria-controls': bodyId }, ...name(), icon('down'));
    if (data.place) head.setAttribute('aria-describedby', head.appendChild(el('span', { class: 'prr-sr', id: id('prr-convention-place') }, data.place)).id);
    const drawn = text ? UI.markdown(text) : null;
    const words = drawn ? el('div', { id: id('prr-convention-words') }, drawn) : null;
    const body = el('div', { class: 'prr-convention-body', id: bodyId, hidden: true }, words, link);
    if (words) shorten(words, drawn!);
    head.addEventListener('click', () => {
      body.hidden = !body.hidden;
      head.setAttribute('aria-expanded', String(!body.hidden));
    });
    return el('div', { class: 'prr-convention' }, head, body);
  }

  // The buttons under the comment: Copy prompt then Set status on your pending one, Copy prompt then Draft reply with AI on a
  // waiting one, and Check changes with AI then the status on one you posted. A thread with a status always ends with it.
  function footer(data: PrrCommentData, on: PrrCommentOn) {
    const pending = data.kind === 'pending', waiting = data.kind === 'waiting';
    const tracked = !pending && !!(data.posted || data.submitted);
    if (!pending && !waiting && !tracked && !data.draft) return null;
    // a resolved thread keeps only its status
    if (tracked && data.resolved) data = { ...data, improve: null, check: null, shut: null, draft: null };
    // a conversation where you spoke last still has code to change; on someone else's pull request, only one you started
    const mine = data.kind === 'posted' && (data.ownPullRequest ? !!(data.submitted || (data.posted && data.aiReview)) : !data.others && !!(data.submitted || data.posted));
    const ask = (label: string, name: string, run: () => unknown) => {
      const button = UI.kit.button(label, { 'data-act': name }, 'small');
      button.addEventListener('click', () => { if (button.getAttribute('aria-disabled') !== 'true') run(); });
      return button;
    };
    const status = pending || tracked ? UI.setStatus.build(pending && !data.reply ? { prefix: data.replying ? 'Reply' : undefined, status: data.status, resolved: data.resolved, canResolve: data.canResolve, failed: data.failed, busy: data.busy } : data, on) : null;
    // the status button names itself on hover
    if (status && status.menu) status.menu.button.title = status.menu.button.textContent!.trim();
    // every action on this comment, behind the one button: run it with the agent, or copy its prompt
    const offered = (pending || waiting || mine) && !(tracked && data.resolved);
    const agent = data.agent || '';
    // while the agent works on this comment, or addresses another, its run is off; copying the prompt still works
    const row1 = (id: string, label: string, icon: string, kind: PrrCopyKind, run?: (() => void) | null, taken?: boolean): PrrAgentRow => {
      const off = !!agent && !!(data.agentBusy || taken);
      return { id, label, icon, run: run || null, disabled: off, why: off ? agent + ' is already running' : null, copy: () => on.copy(kind) };
    };
    const rows: PrrAgentRow[] = [];
    // Edit is for your own pending comment; the rest are for a posted one, or someone else's
    if (offered && pending) rows.push(row1('improve-comment', 'Edit', 'pencil', 'reword', data.improve ? () => on.improve() : null));
    else if (offered) {
      rows.push(row1('explain', 'Explain', 'book', 'explain', data.canAgent && on.explain ? () => on.explain!() : null),
        row1('address', 'Address', 'check', 'address', data.canAgent && on.address ? () => on.address!() : null, !!data.addressing),
        row1('check', 'Check changes', 'code-review', 'check', data.check ? () => on.check() : null));
      if (!mine) rows.push(row1('draft', data.saved ? 'Show draft' : 'Draft reply', 'comment', 'draft-reply', data.draft ? () => on.draft() : null));
    }
    const menu = rows.length ? UI.agentMenu.build({ agent, rows, start: true, setup: on.setup ? () => on.setup!() : null, failed: on.failed }) : null;
    // where the focus goes back to after what a row opened is closed
    menu?.button.classList.add('prr-react');
    if (menu) menu.button.setAttribute('data-acts', rows.map((r) => r.id).join(' '));
    const row = el('div', { class: 'prr-actions' }, data.shut ? ask('Show agent check', 'check-show', on.showCheck) : null,
      // the tag says why the status is worth a look, so the two go to a new line together
      status && status.tag ? el('span', { class: 'prr-status-new' }, status.tag, status.root) : status && status.root);
    // the agent button stands beside GitHub's reaction button: content/block.ts places it
    const pops = menu ? UI.shadow('div', 'prr-pops', menu.root) : null;
    // every comment has the same buttons, so each name ends with its comment's place
    if (data.place) {
      row.querySelectorAll('button:not([role^="menuitem"])').forEach((button) => {
        button.setAttribute('aria-label', (button.getAttribute('aria-label') || button.textContent || '') + ', ' + data.place);
      });
      menu?.button.setAttribute('aria-label', menu.name + ', ' + data.place);
    }
    const foot = el('div', { class: 'prr-footer' }, menu && menu.failed, row);
    return { root: foot, menu, status, pops: pops && pops.host };
  }

  UI.commentBlock = { label, convention, footer, pillTip };
})(self);
