// The one Copy prompt dropdown, under a comment and beside GitHub's top buttons. The handler copies and answers true or false.
// forComment({ yours, ownPullRequest }, { copy(kind) }); forAll({ waiting }, { copy(kind) })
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
      menu.face('Copied', 'check');
      said.say('Copied');
      clearTimeout(timer);
      timer = setTimeout(() => menu.face('Copy prompt', 'copy'), 1500);
    }
    return { root: el('span', { class: 'prr-copy' }, menu.root, said.node), failed, menu, run };
  }

  function forComment(data, on) {
    if (data.yours) {
      return dropdown([['check', 'Check this comment', 'Your session checks whether it is right'],
        ['improve', 'Improve this comment', 'Your session suggests better wording']], on);
    }
    const first = data.ownPullRequest
      ? ['address', 'Address this comment', 'Your session says if it is right, then waits for you']
      : ['check', 'Check this comment', 'Your session checks whether it is right'];
    return dropdown([first, ['reply', 'Reply to this comment', 'Your session drafts the reply']], on);
  }

  // Beside GitHub's top buttons on your own pull request, while any comment waits for you.
  function forAll(data, on) {
    const n = data.waiting;
    if (!n) return null;
    const all = n === 1 ? 'this comment' : 'all ' + plural(n, 'comment', 'comments');
    return dropdown([['address', 'Address ' + all, n === 1 ? 'Your session says if it is right, then waits for you' : 'Your session says which are right, then waits for you'],
      ['reply', 'Reply to ' + all, n === 1 ? 'Your session drafts the reply' : 'Your session drafts the replies']], on);
  }

  UI.copyPrompt = { forComment, forAll };
})(self);
