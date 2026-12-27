// The one Copy prompt dropdown, under a comment and beside GitHub's top buttons. The handler copies and answers true or false.
// forComment({ yours, posted }, { copy(kind), failed?() }); forAll({ waiting, address, mine }, { copy(kind), failed?() })
type PrrCopyKind = 'address' | 'reply' | 'improve' | 'mine' | 'mine-words';
type PrrCopyGroup = { title?: string; items: PrrCopyItem[] };
type PrrCopyItem = [kind: PrrCopyKind, label: string, hint: string];
interface PrrCopyOn { copy(kind: PrrCopyKind): unknown; failed?: (() => void) | null }
interface PrrCopyMenu { root: HTMLElement; button: HTMLButtonElement; face(label: string, lead: string): void; compact?: boolean }
interface PrrCopyDropdown { root: HTMLSpanElement; failed: HTMLDivElement; menu: PrrCopyMenu; groups: PrrCopyGroup[]; run(kind: PrrCopyKind): Promise<void> }
interface PrrCopyPrompt {
  forComment(data: { yours?: unknown; posted?: unknown; ownPullRequest?: unknown; ai?: unknown }, on: PrrCopyOn): PrrCopyDropdown;
  forAll(data: { waiting?: number; address?: number | null; mine?: number }, on: PrrCopyOn): PrrCopyDropdown | null;
}
interface PrrUi { copyPrompt: PrrCopyPrompt }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.copyPrompt) return;
  const { el, icon, announcer, plural } = UI.kit;
  const HEADER = 'Copies text to paste into your AI coding tool';

  function dropdown(groups: PrrCopyGroup[], on: PrrCopyOn, label = 'Copy prompt') {
    const items = groups.flatMap((group) => group.items);
    const said = announcer();
    const failed = el('div', {});
    let timer: number | ReturnType<typeof setTimeout> = 0;
    // one choice needs no menu: the button copies at once
    const menu: PrrCopyMenu = items.length > 1 ? UI.menu.build({
      label, icon: 'copy', header: HEADER,
      groups: groups.map((group) => ({ title: group.title, items: group.items.map(([kind, label, hint]) => ({ label, hint, onSelect: () => run(kind) })) }))
    }) : single(items[0]!);
    function single([kind, , hint]: PrrCopyItem) {
      const button = el('button', { type: 'button', class: 'prr-button', title: HEADER + '. ' + hint + '.' });
      const face = (label: string, lead: string) => button.replaceChildren(icon(lead), el('span', {}, label));
      face(label, 'copy');
      button.addEventListener('click', (event) => { event.preventDefault(); run(kind); });
      return { root: button, button, face };
    }
    // `compact`: there is room for the icon only
    const rest = () => menu.face(menu.compact ? '' : label, 'copy');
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
    return { root: el('span', { class: 'prr-copy' }, menu.root, said.node), failed, menu, groups, run };
  }

  const HINT = 'Your AI coding tool changes the code, or says why it is not an issue';

  const IMPROVE = 'Prompt to improve the wording';

  function forComment(data: { yours?: unknown; posted?: unknown }, on: PrrCopyOn) {
    const items: PrrCopyItem[] = [['address', 'Prompt to address this comment', HINT]];
    if (!data.yours) items.push(['reply', 'Prompt to draft a reply', 'Your AI coding tool drafts the reply']);
    else if (!data.posted) items.push(['improve', IMPROVE, 'Your AI coding tool suggests better wording']);
    return dropdown([{ items }], on);
  }

  // Beside GitHub's top buttons, and in the sticky row: your comments not marked Ready (`mine`), and on your own pull request
  // the comments waiting for you or left open by your AI review.
  function forAll(data: { waiting?: number; address?: number | null; mine?: number }, on: PrrCopyOn) {
    const n = data.waiting, open = data.address == null ? n : data.address, mine = data.mine || 0;
    const items: PrrCopyItem[] = [];
    if (open) items.push(['address', 'Prompt to address ' + (open === 1 ? 'this comment' : plural(open!, 'comment', 'comments')), open === 1 ? HINT : 'Your AI coding tool changes the code where they are right, and explains the rest']);
    if (n) items.push(['reply', 'Prompt to draft ' + (n === 1 ? 'a reply' : plural(n!, 'reply', 'replies')), n === 1 ? 'Your AI coding tool drafts the reply' : 'Your AI coding tool drafts the replies']);
    const groups: PrrCopyGroup[] = [];
    if (mine) groups.push({ title: 'My ' + plural(mine, 'pending comment', 'pending comments') + ' not marked Ready', items: [
      ['mine', mine === 1 ? 'Prompt to address this comment' : 'Prompt to address these comments', HINT],
      ['mine-words', IMPROVE, 'Your AI coding tool suggests better wording']] });
    if (items.length) groups.push({ title: 'Comments waiting for you', items });
    return groups.length ? dropdown(groups, on) : null;
  }

  UI.copyPrompt = { forComment, forAll };
})(self);
