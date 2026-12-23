// What is added to one review comment: the AI review label, the convention box, the buttons under it and the
// items behind GitHub's three dots. GitHub's own comment is left as it is.
// data: { kind: 'pending' | 'waiting' | 'posted' | 'quiet', aiReview, convention: { title, text, code }, status,
//         ownPullRequest, file, editor }. 'quiet' is a resolved comment, one you spoke last on, or a status bot's.
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.commentBlock) return;
  const { el, icon, id } = UI.kit;

  const label = (data) => (data.aiReview && data.kind !== 'quiet' ? el('span', { class: 'prr-label-ai' }, 'AI review') : null);

  function convention(data, closed) {
    const held = data.aiReview && data.kind !== 'quiet' ? data.convention : null;
    if (!held) return null;
    const bodyId = id('prr-convention');
    const title = el('strong', {}, held.title);
    title.style.cssText = 'min-width: 0; overflow-wrap: anywhere';
    const head = el('button', { type: 'button', class: 'prr-convention-head', 'aria-expanded': String(!closed), 'aria-controls': bodyId },
      icon(closed ? 'closed' : 'open'), el('span', { class: 'prr-muted' }, 'Convention'), title);
    const body = el('div', { class: 'prr-convention-body', id: bodyId, hidden: closed },
      el('p', {}, held.text), held.code ? el('pre', {}, el('code', {}, held.code)) : null);
    head.addEventListener('click', () => {
      body.hidden = !body.hidden;
      head.setAttribute('aria-expanded', String(!body.hidden));
      head.firstChild.replaceWith(icon(body.hidden ? 'closed' : 'open'));
    });
    return el('div', { class: 'prr-convention' }, head, body);
  }

  // The buttons under the comment: Copy prompt then Set status on your pending one, Copy prompt then Draft reply with AI on a
  // waiting one, and Check with AI then Set status on one you posted.
  function footer(data, on) {
    const pending = data.kind === 'pending', waiting = data.kind === 'waiting';
    if (!pending && !waiting && !data.posted) return null;
    const mine = !!data.posted && data.ownPullRequest && data.aiReview;
    const copy = pending || waiting || mine ? UI.copyPrompt.forComment({ yours: pending || mine, ownPullRequest: data.ownPullRequest, ai: data.aiReview, posted: mine }, on) : null;
    const ask = (label, name, run) => {
      const button = el('button', { type: 'button', class: 'prr-button', 'data-act': name }, label);
      button.addEventListener('click', run);
      return button;
    };
    const status = pending || data.posted ? UI.setStatus.build(data, on) : null;
    const row = el('div', { class: 'prr-actions' }, copy && copy.root, waiting && data.draft ? ask('Draft reply with AI', 'draft', on.draft) : null,
      data.check ? ask('Check with AI', 'check', on.check) : null, status ? status.root : null);
    return { root: el('div', { class: 'prr-footer' }, copy && copy.failed, row), copy, status };
  }

  // Added after GitHub's own items in the three-dot menu.
  function privateItems(data, on) {
    const items = [];
    if (data.improve) items.push({ label: 'Improve with AI', hint: 'Suggests better wording', onSelect: () => on.improve() });
    if (data.ask) items.push({ label: 'Ask AI about this comment', hint: 'Your comment does not change', onSelect: () => on.ask() });
    items.push({ label: 'Add private note', onSelect: () => on.note() });
    if (data.file) items.push({ label: 'Open in ' + (data.editor || 'editor'), onSelect: () => on.openInEditor() });
    return { title: 'Only you see these', items };
  }

  UI.commentBlock = { label, convention, footer, privateItems };
})(self);
