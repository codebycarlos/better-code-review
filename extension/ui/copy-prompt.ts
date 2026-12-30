// The one Copy prompt dropdown, under a comment and beside GitHub's top buttons. The handler copies and answers true or false.
// forComment({ yours, posted }, { copy(kind), failed?() }); forAll({ waiting, address, general, mine }, { copy(kind), failed?() })
type PrrCopyKind = 'address' | 'general' | 'reply' | 'ask' | 'improve' | 'mine' | 'mine-words';
type PrrCopyGroup = { title?: string; items: PrrCopyItem[]; actions?: PrrMenuItem[] };
type PrrCopyItem = [kind: PrrCopyKind, label: string, hint: string];
interface PrrCopyOn { copy(kind: PrrCopyKind): unknown; failed?: (() => void) | null }
interface PrrCopyMenu { root: HTMLElement; button: HTMLButtonElement; face(label: string, lead: string): void }
interface PrrCopyDropdown { name: string; root: HTMLSpanElement; failed: HTMLDivElement; menu: PrrCopyMenu; groups: PrrCopyGroup[]; run(kind: PrrCopyKind): Promise<void> }
interface PrrCopyPrompt {
  forComment(data: { yours?: unknown; posted?: unknown; ownPullRequest?: unknown; ai?: unknown; marked?: unknown }, on: PrrCopyOn): PrrCopyDropdown;
  forAll(data: { waiting?: number; address?: number | null; general?: number; mine?: number; marked?: number; improve?: PrrMenuItem; partial?: boolean; ai?: PrrMenuItem[] }, on: PrrCopyOn): PrrCopyDropdown | null;
  forPoint(on: PrrCopyOn): PrrCopyDropdown;
}
interface PrrUi { copyPrompt: PrrCopyPrompt }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.copyPrompt) return;
  const { el, announcer, plural } = UI.kit;

  function dropdown(groups: PrrCopyGroup[], on: PrrCopyOn, label = 'Copy prompt', more: PrrMenuItem[] = [], kind?: string) {
    const items = groups.flatMap((group) => group.items);
    const said = announcer();
    const failed = el('div', {});
    let timer: number | ReturnType<typeof setTimeout> = 0;
    // one component everywhere: the written-out button and its dropdown, also with one choice
    const menu: PrrCopyMenu = UI.menu.build({
      label, icon: 'copy', kind, name: kind ? label : undefined,
      groups: [...groups.map((group) => ({ title: group.title, items: [...group.items.map(([kind, label, hint]) => ({ label, hint, ...SHORT[kind], onSelect: () => run(kind) }) as PrrMenuItem), ...(group.actions || [])] })), { title: 'All at once', items: more }]
    });
    const rest = () => menu.face(label, 'copy');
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
    return { name: label, root: el('span', { class: 'prr-copy' }, menu.root, said.node), failed, menu, groups: groups.map((group) => ({ ...group, title: group.title || label })), run };
  }

  const SHORT: Partial<Record<PrrCopyKind, { short: string; icon: string }>> = { address: { short: 'Address', icon: 'code-review' }, reply: { short: 'Reply', icon: 'comment' }, improve: { short: 'Reword', icon: 'pencil' }, ask: { short: 'Ask', icon: 'info' } };

  const HINT = 'Copies text to paste into your AI coding tool, to fix the code';

  const REWORD = 'Copies text to paste into your AI coding tool, to reword';

  const ASK = 'Copies text to paste into your AI coding tool, to ask follow-up questions';

  function forComment(data: { yours?: unknown; posted?: unknown; marked?: unknown }, on: PrrCopyOn) {
    const items: PrrCopyItem[] = [['address', 'Prompt to address this comment', HINT]];
    if (!data.yours) items.push(['reply', 'Prompt to draft a reply', 'Copies text to paste into your AI coding tool, to draft a reply']);
    else if (!data.posted) items.push(['improve', 'Prompt to reword this comment', data.marked ? 'Copies text to paste into your AI coding tool, with what you said should change' : REWORD + ' the comment']);
    items.push(['ask', 'Prompt to ask about this comment', ASK]);
    return dropdown([{ items }], on, 'Copy prompt', [], 'bar');
  }

  // Beside GitHub's top buttons, and in the sticky row: your comments not marked Ready (`mine`), and on your own pull request
  // the comments still to address (`address`), or waiting for your reply (`waiting`).
  // `general`: how many of those to address are on no line, which the bar leaves out. They are listed on their own.
  // `partial`: only the comments on the page are known, so no number is given
  function forAll(data: { waiting?: number; address?: number | null; general?: number; mine?: number; marked?: number; improve?: PrrMenuItem; partial?: boolean; ai?: PrrMenuItem[] }, on: PrrCopyOn) {
    const n = data.waiting, general = data.partial ? 0 : data.general || 0, open = data.address == null ? n : data.address - general, mine = data.mine || 0;
    const items: PrrCopyItem[] = [];
    if (open) items.push(['address', 'Prompt to address ' + (data.partial ? 'the comments on this page' : open === 1 ? 'this comment' : plural(open!, 'comment', 'comments')), HINT]);
    if (n) items.push(['reply', 'Prompt to draft ' + (data.partial ? 'replies to the comments on this page' : n === 1 ? 'a reply' : plural(n!, 'reply', 'replies')), n === 1 ? 'Copies text to paste into your AI coding tool, to draft a reply' : 'Copies text to paste into your AI coding tool, to draft replies']);
    const groups: PrrCopyGroup[] = [];
    const marked = data.marked || 0, both = (n: number) => (data.partial ? 'pending comments and replies' : plural(n, 'comment or reply', 'comments and replies'));
    if (mine) groups.push({ title: 'My ' + (data.partial ? both(mine) : plural(mine, 'pending comment or reply', 'pending comments and replies')) + ' not marked Ready',
      items: [['mine', mine === 1 ? 'Prompt to address this comment' : 'Prompt to address these', HINT]] });
    // rewording is for what you marked Needs rewording, with what you said should change
    if (marked) groups.push({ title: 'My ' + both(marked) + ' marked Needs rewording',
      items: [['mine-words', marked === 1 ? 'Prompt to reword this comment' : 'Prompt to reword these', 'Copies text to paste into your AI coding tool, with what you said should change']],
      actions: data.improve ? [data.improve] : [] });
    if (items.length) groups.push({ title: open ? 'Comments to address' : 'Comments waiting for you', items });
    if (general) groups.push({ title: 'General comments', items: [['general', 'Prompt to address ' + (general === 1 ? 'this general comment' : plural(general, 'general comment', 'general comments')), HINT]] });
    return groups.length || data.ai?.length ? dropdown(groups, on, 'Copy prompt', data.ai) : null;
  }

  // a point folded inside a bot's summary
  const forPoint = (on: PrrCopyOn) => dropdown([{ items: [['address', 'Prompt to address this point', HINT], ['ask', 'Prompt to ask about this point', ASK]] }], on, 'Copy prompt', [], 'bar');

  UI.copyPrompt = { forComment, forAll, forPoint };
})(self);
