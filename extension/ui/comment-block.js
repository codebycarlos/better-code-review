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
    const head = el('button', { type: 'button', class: 'prr-convention-head', 'aria-expanded': String(!closed), 'aria-controls': bodyId },
      icon(closed ? 'closed' : 'open'), el('span', { class: 'prr-muted' }, 'Convention'), el('strong', {}, held.title));
    const body = el('div', { class: 'prr-convention-body', id: bodyId, hidden: closed },
      el('p', {}, held.text), held.code ? el('pre', {}, el('code', {}, held.code)) : null);
    head.addEventListener('click', () => {
      body.hidden = !body.hidden;
      head.setAttribute('aria-expanded', String(!body.hidden));
      head.firstChild.replaceWith(icon(body.hidden ? 'closed' : 'open'));
    });
    return el('div', { class: 'prr-convention' }, head, body);
  }

  // The buttons under the comment: Copy prompt then Set status on your pending one, Copy prompt alone on a waiting one.
  function footer(data, on) {
    const pending = data.kind === 'pending';
    if (!pending && data.kind !== 'waiting') return null;
    const copy = UI.copyPrompt.forComment({ yours: pending, ownPullRequest: data.ownPullRequest }, on);
    const status = pending ? UI.setStatus.build(data, on) : null;
    const row = el('div', { class: 'prr-actions' }, copy.root, status ? status.root : null);
    return { root: el('div', { class: 'prr-footer' }, copy.failed, row), copy, status };
  }

  // Added after GitHub's own items in the three-dot menu.
  function privateItems(data, on) {
    const items = [{ label: 'Add private note', onSelect: () => on.note() }];
    if (data.file) items.push({ label: 'Open in ' + (data.editor || 'editor'), onSelect: () => on.openInEditor() });
    return { title: 'Only you see these', items };
  }

  UI.commentBlock = { label, convention, footer, privateItems };
})(self);
