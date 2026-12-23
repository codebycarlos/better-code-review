// The one Copy prompt dropdown, under a comment and beside GitHub's top buttons. The handler copies and answers true or false.
// forComment({ yours, ownPullRequest, ai, posted }, { copy(kind) }); forAll({ waiting, address }, { copy(kind) })
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.copyPrompt) return;
  const { el, announcer, plural } = UI.kit;
  const HEADER = 'Paste into your coding session';

  function dropdown(items, on) {
    const said = announcer();
    const failed = el('div', {});
    let timer = 0;
    const menu = UI.menu.build({
      label: 'Copy prompt', icon: 'copy', header: HEADER,
      groups: [{ items: items.map(([kind, label, hint]) => ({ label, hint, onSelect: () => run(kind) })) }]
    });
    async function run(kind) {
      failed.replaceChildren();
      const done = await Promise.resolve(on.copy(kind)).catch(() => false);
      if (!done) { failed.append(UI.notice.build({ text: UI.notice.WORDS.copy }).root); return; }
      // the shorter word must not move the button beside it
      menu.button.style.minWidth = menu.button.getBoundingClientRect().width + 'px';
      menu.face('Copied', 'check');
      said.say('Copied');
      clearTimeout(timer);
      timer = setTimeout(() => { menu.face('Copy prompt', 'copy'); menu.button.style.minWidth = ''; }, 1500);
    }
    return { root: el('span', { class: 'prr-copy' }, menu.root, said.node), failed, menu, run };
  }

  function forComment(data, on) {
    const address = ['address', 'Address this comment', 'Your session says if it is right, then waits for you'];
    const check = ['check', 'Check this comment', 'Your session checks whether it is right'];
    if (data.yours) {
      const items = data.ownPullRequest && data.ai ? [address, check] : [check];
      if (!data.posted) items.push(['improve', 'Improve this comment', 'Your session suggests better wording']);
      return dropdown(items, on);
    }
    return dropdown([data.ownPullRequest ? address : check, ['reply', 'Reply to this comment', 'Your session drafts the reply']], on);
  }

  // Beside GitHub's top buttons on your own pull request, while any comment waits for you or your AI review left one open.
  function forAll(data, on) {
    const n = data.waiting, open = data.address == null ? n : data.address;
    const all = (count) => (count === 1 ? 'this comment' : 'all ' + plural(count, 'comment', 'comments'));
    const items = [];
    if (open) items.push(['address', 'Address ' + all(open), open === 1 ? 'Your session says if it is right, then waits for you' : 'Your session says which are right, then waits for you']);
    if (n) items.push(['reply', 'Reply to ' + all(n), n === 1 ? 'Your session drafts the reply' : 'Your session drafts the replies']);
    return items.length ? dropdown(items, on) : null;
  }

  UI.copyPrompt = { forComment, forAll };
})(self);
