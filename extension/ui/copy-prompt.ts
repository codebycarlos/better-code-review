// The one Copy prompt dropdown, under a comment and beside GitHub's top buttons. The handler copies and answers true or false.
// forComment({ yours, posted }, { copy(kind), failed?() }); forAll({ waiting, address, pending }, { copy(kind), failed?() })
type PrrCopyKind = 'address' | 'reply' | 'improve' | 'mine';
type PrrCopyItem = [kind: PrrCopyKind, label: string, hint: string];
interface PrrCopyOn { copy(kind: PrrCopyKind): unknown; failed?: (() => void) | null }
interface PrrCopyMenu { root: HTMLElement; button: HTMLButtonElement; face(label: string, lead: string): void; compact?: boolean }
interface PrrCopyDropdown { root: HTMLSpanElement; failed: HTMLDivElement; menu: PrrCopyMenu; run(kind: PrrCopyKind): Promise<void> }
interface PrrCopyPrompt {
  forComment(data: { yours?: unknown; posted?: unknown; ownPullRequest?: unknown; ai?: unknown }, on: PrrCopyOn): PrrCopyDropdown;
  forAll(data: { waiting?: number; address?: number | null; pending?: number }, on: PrrCopyOn): PrrCopyDropdown | null;
}
interface PrrUi { copyPrompt: PrrCopyPrompt }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.copyPrompt) return;
  const { el, icon, announcer, plural } = UI.kit;
  const HEADER = 'Copies text to paste into your AI coding tool';

  function dropdown(items: PrrCopyItem[], on: PrrCopyOn) {
    const said = announcer();
    const failed = el('div', {});
    let timer: number | ReturnType<typeof setTimeout> = 0;
    // one choice needs no menu: the button copies at once
    const menu: PrrCopyMenu = items.length > 1 ? UI.menu.build({
      label: 'Copy prompt', icon: 'copy', header: HEADER,
      groups: [{ items: items.map(([kind, label, hint]) => ({ label, hint, onSelect: () => run(kind) })) }]
    }) : single(items[0]!);
    function single([kind, , hint]: PrrCopyItem) {
      const button = el('button', { type: 'button', class: 'prr-button', title: HEADER + '. ' + hint + '.' });
      const face = (label: string, lead: string) => button.replaceChildren(icon(lead), el('span', {}, label));
      face('Copy prompt', 'copy');
      button.addEventListener('click', (event) => { event.preventDefault(); run(kind); });
      return { root: button, button, face };
    }
    // `compact`: there is room for the icon only
    const rest = () => menu.face(menu.compact ? '' : 'Copy prompt', 'copy');
    async function run(kind: PrrCopyKind) {
      failed.replaceChildren();
      clearTimeout(timer);
      // the shorter word must not move the button beside it
      if (!menu.button.style.minWidth) menu.button.style.minWidth = menu.button.getBoundingClientRect().width + 'px';
      menu.face('Copying\u2026', 'copy');
      const done = await Promise.resolve(on.copy(kind)).catch(() => false);
      if (!done) {
        rest();
        menu.button.style.minWidth = '';
        if (on.failed) on.failed();
        else failed.append(UI.notice.build({ text: UI.notice.WORDS.copy }).root);
        return;
      }
      menu.face('Copied', 'check');
      said.say('Copied');
      timer = setTimeout(() => { rest(); menu.button.style.minWidth = ''; }, 1500);
    }
    return { root: el('span', { class: 'prr-copy' }, menu.root, said.node), failed, menu, run };
  }

  const HINT = 'Your AI coding tool changes the code, or says why it is not an issue';

  const IMPROVE = 'Prompt to improve the wording';

  function forComment(data: { yours?: unknown; posted?: unknown }, on: PrrCopyOn) {
    const items: PrrCopyItem[] = [['address', 'Prompt to address this comment', HINT]];
    if (!data.yours) items.push(['reply', 'Prompt to draft a reply', 'Your AI coding tool drafts the reply']);
    else if (!data.posted) items.push(['improve', IMPROVE, 'Your AI coding tool suggests better wording']);
    return dropdown(items, on);
  }

  // Beside GitHub's top buttons on your own pull request, while any comment waits for you or your AI review left one open.
  function forAll(data: { waiting?: number; address?: number | null; pending?: number }, on: PrrCopyOn) {
    const n = data.waiting, open = data.address == null ? n : data.address;
    const items: PrrCopyItem[] = [];
    if (open) items.push(['address', 'Prompt to address ' + (open === 1 ? 'this comment' : plural(open!, 'comment', 'comments')), open === 1 ? HINT : 'Your AI coding tool changes the code where they are right, and explains the rest']);
    if (n) items.push(['reply', 'Prompt to draft ' + (n === 1 ? 'a reply' : plural(n!, 'reply', 'replies')), n === 1 ? 'Your AI coding tool drafts the reply' : 'Your AI coding tool drafts the replies']);
    const mine = data.pending || 0;
    if (mine) items.push(['mine', 'Prompt for my ' + (mine === 1 ? 'pending comment' : mine + ' pending comments'), 'Your AI coding tool reads ' + (mine === 1 ? 'it' : 'them') + ' with gh and changes the code']);
    return items.length ? dropdown(items, on) : null;
  }

  UI.copyPrompt = { forComment, forAll };
})(self);
