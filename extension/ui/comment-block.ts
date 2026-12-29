// What is added to one review comment: its number, the AI review label, the convention box, the buttons under it and the
// items behind GitHub's three dots. GitHub's own comment is left as it is.
// data: { kind: 'pending' | 'waiting' | 'posted' | 'quiet', aiReview, convention: { title, text, url, source }, conventionClosed, status,
//         ownPullRequest, file, editor }. 'quiet' is a resolved comment, one you spoke last on, or a status bot's.
interface PrrCommentData {
  replying?: boolean; improveName?: string; improveBusy?: boolean;
  kind: 'pending' | 'waiting' | 'posted' | 'quiet';
  aiReview?: unknown;
  /** from the helper, never worked out here; missing without it */
  number?: number;
  /** the comment's address on GitHub */
  link?: string;
  convention?: { title: string; url?: string; source?: string; text?: string | null } | null;
  conventionClosed?: unknown;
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
  check?: unknown;
  shut?: unknown;
  place?: string | null;
}
interface PrrCommentOn extends PrrCopyOn {
  draft(): unknown;
  improve(): unknown;
  check(): unknown;
  showCheck(): unknown;
  set(status: PrrStatusName | null): void;
  setReply?: PrrStatusOn['setReply'];
  resolve?: PrrStatusOn['resolve'];
  unresolve?: PrrStatusOn['unresolve'];
  conventionToggled?: ((closed: boolean) => void) | null;
}
interface PrrCommentBlock {
  label(data: PrrCommentData): HTMLSpanElement | null;
  convention(data: PrrCommentData, on?: { conventionToggled?: ((closed: boolean) => void) | null } | null): HTMLDivElement | null;
  footer(data: PrrCommentData, on: PrrCommentOn): { root: HTMLDivElement; copy: PrrCopyDropdown | null; status: ReturnType<PrrSetStatus['build']> | null } | null;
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

  // "Comment 2" rather than "#2", which GitHub reads as an issue. One node, so content/anchors places both labels together.
  function label(data: PrrCommentData) {
    const number = data.number ? el('span', { class: 'prr-label-number', title: 'Label: Comment #' + data.number }, 'Comment #' + data.number, data.link ? copyLink(data.link) : null) : null;
    const ai = data.aiReview && data.kind !== 'quiet' ? el('span', { class: 'prr-label-ai', title: 'Label: From AI review' }, icon('hubot'), 'From AI review') : null;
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
  // data.conventionClosed shuts it, on.conventionToggled(closed) hears each press.
  function convention(data: PrrCommentData, on?: { conventionToggled?: ((closed: boolean) => void) | null } | null) {
    const held = data.aiReview && data.kind !== 'quiet' ? data.convention : null;
    if (!held) return null;
    const text = explanation(held), link = UI.kit.from(held.url, held.source);
    const name = () => [icon('book'), UI.markdown.inline(el('strong', { class: 'prr-convention-name' }), held.title), el('span', { class: 'prr-convention-private' }, 'Only visible to you')];
    if (!text && !link) return el('div', { class: 'prr-convention' }, el('div', { class: 'prr-convention-head' }, ...name()));
    const closed = !!data.conventionClosed;
    const bodyId = id('prr-convention');
    const head = el('button', { type: 'button', class: 'prr-convention-head', 'aria-expanded': String(!closed), 'aria-controls': bodyId }, ...name(), icon('down'));
    if (data.place) head.setAttribute('aria-describedby', head.appendChild(el('span', { class: 'prr-sr', id: id('prr-convention-place') }, data.place)).id);
    const drawn = text ? UI.markdown(text) : null;
    const words = drawn ? el('div', { id: id('prr-convention-words') }, drawn) : null;
    const body = el('div', { class: 'prr-convention-body', id: bodyId, hidden: closed }, words, link);
    if (words) shorten(words, drawn!);
    head.addEventListener('click', () => {
      body.hidden = !body.hidden;
      head.setAttribute('aria-expanded', String(!body.hidden));
      if (on && on.conventionToggled) on.conventionToggled(body.hidden);
    });
    return el('div', { class: 'prr-convention' }, head, body);
  }

  // The buttons under the comment: Copy prompt then Set status on your pending one, Copy prompt then Draft reply with AI on a
  // waiting one, and Check changes with AI then the status on one you posted. A thread with a status always ends with it.
  function footer(data: PrrCommentData, on: PrrCommentOn) {
    const pending = data.kind === 'pending', waiting = data.kind === 'waiting';
    const tracked = !pending && !!(data.posted || data.submitted);
    if (!pending && !waiting && !tracked) return null;
    // a resolved thread keeps only its status
    if (tracked && data.resolved) data = { ...data, improve: null, check: null, shut: null, draft: null };
    // your own pull request: a conversation where you spoke last still has code to change
    const mine = !!data.ownPullRequest && data.kind === 'posted' && !!(data.submitted || (data.posted && data.aiReview));
    const copy = (pending || waiting || mine) && !(tracked && data.resolved) ? UI.copyPrompt.forComment({ yours: pending || mine, ownPullRequest: data.ownPullRequest, ai: data.aiReview, posted: mine, marked: pending && data.status === 'improve' }, on) : null;
    const ask = (label: string, name: string, run: () => unknown) => {
      const button = UI.kit.button(label, { 'data-act': name }, 'small');
      button.addEventListener('click', () => { if (button.getAttribute('aria-disabled') !== 'true') run(); });
      return button;
    };
    const status = pending || tracked ? UI.setStatus.build(pending && !data.reply ? { prefix: data.replying ? 'Reply' : undefined, status: data.status, resolved: data.resolved, canResolve: data.canResolve, failed: data.failed, busy: data.busy } : data, on) : null;
    // GitHub's own pills say "Label: Pending" on hover, so ours do the same
    if (status && status.menu) status.menu.button.title = status.menu.button.textContent!.trim();
    // the footer draws these two as their icons alone (styles.ts), so each says its name on hover too
    const improve = data.improve ? ask('', 'improve-comment', on.improve) : null;
    if (improve) {
      improve.append(UI.kit.icon('sparkle'), el('span', {}, data.improveName || 'Improve with AI'));
      // not disabled: that would drop the keyboard focus
      if (data.improveBusy) improve.setAttribute('aria-disabled', 'true');
      improve.classList.add('prr-short');
    }
    const copyName = copy ? copy.menu.button.textContent!.trim() : '';
    const row = el('div', { class: 'prr-actions' }, copy && UI.kit.tip(copy.root, copyName, true), waiting && data.draft ? ask(data.saved ? 'Show reply draft' : 'Draft reply with AI', 'draft', on.draft) : null,
      data.check ? ask('Check changes with AI', 'check', on.check) : null,
      data.shut ? ask('Show AI check', 'check-show', on.showCheck) : null, 
      // the tag says why the status is worth a look, so the two go to a new line together
      status && status.tag ? el('span', { class: 'prr-status-new' }, status.tag, status.root) : status && status.root,
      // after the status, which leads the row, so it sits on the right
      improve && UI.kit.tip(improve, data.improveName || 'Improve with AI', true));
    // every comment has the same buttons, so each name ends with its comment's place
    if (data.place) row.querySelectorAll('button:not([role^="menuitem"])').forEach((button) => {
      button.setAttribute('aria-label', (button.getAttribute('aria-label') || button.textContent || 'Copy prompt') + ', ' + data.place);
    });
    const foot = el('div', { class: 'prr-footer' }, copy && copy.failed, row);
    return { root: foot, copy, status };
  }

  UI.commentBlock = { label, convention, footer };
})(self);
