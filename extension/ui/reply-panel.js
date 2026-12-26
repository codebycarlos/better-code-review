// The parts of replying and of coming back to a review. No state is kept here.
// draft(state, on), check(state, on), points(list, on). `on.send(event)` gets the press itself, so that only a real one sends.
(function (root) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.replyPanel) return;
  const { el, icon, id, plural } = UI.kit;

  function button(label, at, run, kind, more) {
    const node = el('button', Object.assign({ type: 'button', class: 'prr-button prr-button-small' + (kind ? ' prr-button-' + kind : ''), 'data-at': at }, more || {}), label);
    if (run) node.addEventListener('click', run);
    return node;
  }
  const working = (words, on) => el('div', { class: 'prr-working' }, el('span', { class: 'prr-spinner', 'aria-hidden': 'true' }), el('span', {}, words), button('Cancel', 'cancel', () => on.cancel()));
  function problem(held) {
    const root = UI.notice.build({ tone: held.tone, text: held.text }).root;
    if (UI.errors) UI.errors.link(root, held.text);
    return root;
  }
  const link = (href, text) => el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);

  const VIEWS = { agrees: 'AI agrees with this comment.', disagrees: 'AI disagrees with this comment.', unsure: 'AI is not sure about this comment.' };
  function proofLine(ai) {
    const line = el('p', { class: 'prr-answer' }, ai.view === '' ? '' : VIEWS[ai.view] || VIEWS.unsure);
    if (ai.proof.length) {
      line.append(' Proof: ');
      ai.proof.forEach((p, i) => {
        if (i) line.append(', ');
        const words = p.sha.slice(0, 7) + ', ' + p.path + (p.start ? ' line ' + p.start : '');
        line.append(p.url ? link(p.url, words) : words);
      });
    } else if (ai.unchanged) line.append(' Nothing changed in the code.');
    return line;
  }

  // `code` between backticks is drawn as code
  const coded = (text) => text.split(/`([^`\n]+)`/).map((piece, i) => (i % 2 ? el('code', {}, piece) : piece));

  // {running, improving, undo, text, ai: {view, proof, unchanged, why, note} | null, problem, sending, sent: {message, url} | null, canDraft}
  function draft(state, on) {
    const titleId = id('prr-reply'), noteId = id('prr-reply');
    const box = el('div', { class: 'prr-note prr-ai prr-reply' + (state.sent ? ' prr-reply-sent' : ''), role: 'group', 'aria-labelledby': titleId });
    const close = el('button', { type: 'button', class: 'prr-button prr-button-icon prr-button-small prr-button-quiet', 'aria-label': state.sent ? 'Close' : 'Dismiss', title: state.sent ? 'Close' : 'Dismiss', 'data-at': 'close' }, icon('x'));
    close.disabled = !!state.sending;
    close.addEventListener('click', () => on.dismiss());
    if (state.sent) {
      box.append(el('div', { class: 'prr-note-head' }, el('strong', { id: titleId }, 'Reply'), el('span', { class: 'prr-head-end' }, close)));
      box.append(el('p', { class: 'prr-answer' }, state.sent.message || 'Reply sent.', ' ', state.sent.url ? link(state.sent.url, 'See your reply') : null));
      return box;
    }
    box.append(el('div', { class: 'prr-note-head' }, el('strong', { id: titleId }, 'Draft reply'), el('span', { class: 'prr-muted prr-head-words', id: noteId }, 'Not sent until you press Reply'), el('span', { class: 'prr-head-end' }, close)));
    if (state.deleted) {
      box.append(el('div', { class: 'prr-working' }, el('span', {}, 'Draft deleted.'), button('Undo', 'restore', () => on.restore())));
      return box;
    }
    if (state.running) {
      box.append(working(state.improving ? 'AI is improving your reply' : 'AI is drafting a reply', on));
      if (!state.text) return box;
    }
    if (state.ai) {
      if (state.ai.view !== '' || state.ai.proof.length || state.ai.unchanged) box.append(proofLine(state.ai));
      if (state.ai.why) box.append(el('p', { class: 'prr-muted' }, ...coded(state.ai.why)));
      if (state.ai.note && state.ai.note !== state.ai.why) box.append(el('p', { class: 'prr-muted' }, ...coded('Note from AI: ' + state.ai.note)));
    }
    if (state.problem) box.append(problem(state.problem));
    const area = UI.textbox.build({ labelledby: titleId, describedby: noteId, placeholder: state.canDraft ? 'Write your reply, or notes for the AI.' : 'Write your reply', value: state.text || '' });
    area.field.dataset.at = 'text';
    const off = () => !!state.sending || !area.field.value.trim();
    const send = button(state.sending ? 'Sending' : state.problem && state.problem.changed ? 'Reply anyway' : 'Reply', 'send', (event) => on.send(event, send), 'primary');
    send.disabled = off();
    area.field.addEventListener('input', () => on.text(area.field.value));
    // on the box, so that it still works for a field kept from the last drawing
    box.addEventListener('input', (event) => { send.disabled = !!state.sending || !event.target.value.trim(); });
    if (state.sending || state.improving) area.field.readOnly = true;
    box.append(area.root);
    const idle = state.canDraft && !state.running;
    const busy = { disabled: !!state.sending };
    const changed = !!state.problem && !!state.problem.changed;
    const remove = !state.running && (state.text || state.ai) ? button('Delete draft', 'remove', () => on.remove(), null, Object.assign({}, busy)) : null;
    if (remove) remove.classList.add('prr-remove');
    const retry = state.problem && !changed ? state.problem.retry : null;
    const improve = idle && state.canImprove ? button(retry === 'improve' ? 'Try again' : 'Improve with AI', 'improve', () => on.improve(), null, { disabled: !!state.sending || !area.field.value.trim() }) : null;
    if (improve) box.addEventListener('input', (event) => { improve.disabled = !!state.sending || !event.target.value.trim(); });
    box.append(el('div', { class: 'prr-actions' }, remove, state.undo != null && !state.running ? button('Undo', 'undo', () => on.undo(), null, busy) : null, improve,
      idle ? button(retry === 'draft' ? 'Try again' : state.ran ? 'Draft again with AI' : 'Draft with AI', 'again', () => on.again(), null, busy) : null, send));
    return box;
  }

  // {running, problem, answer: {answer, why, sha, old} | null, unchanged, folded}
  const ANSWERS = { addressed: ['looks addressed', true], partly: ['partly addressed', true], not_addressed: ['not addressed yet', false] };
  function check(state, on) {
    const box = el('div', { class: 'prr-note prr-check', role: 'group', 'aria-label': 'AI check of this comment' });
    const a = state.answer;
    const close = !state.running && (a || state.unchanged)
      ? el('button', { type: 'button', class: 'prr-button prr-button-icon prr-button-small prr-button-quiet', 'aria-label': 'Close', 'data-at': 'close' }, icon('x')) : null;
    if (close) close.addEventListener('click', () => on.dismiss());
    let title = '', body = [];
    if (state.running) box.append(working('AI is checking what changed', on));
    else if (state.unchanged) body = [el('p', {}, 'Nothing near this comment has changed since you wrote it, so the AI was not asked.')];
    else if (a) {
      const known = ANSWERS[a.answer];
      const says = a.old ? 'Earlier AI check: ' : 'AI check: ';
      title = known ? says + known[0] + (known[1] ? ' at ' + a.sha.slice(0, 7) : '') + '.' : 'AI check could not tell.';
      body = [el('p', { class: a.old ? 'prr-muted' : null }, title, ...coded(a.why ? ' ' + a.why : ''), a.old ? ' Commits were pushed since this check.' : '')];
    }
    if (body.length) body.push(el('p', { class: 'prr-muted prr-help' }, 'Your status does not change.'));
    if (state.folded && title && !state.problem) box.append(el('div', { class: 'prr-note-head' }, el('details', {}, el('summary', {}, title), ...body), el('span', { class: 'prr-head-end' }, close)));
    else if (close) box.append(el('div', { class: 'prr-note-head' }, el('div', {}, ...body), el('span', { class: 'prr-head-end' }, close)));
    if (state.problem) box.append(problem(state.problem));
    return box;
  }

  // [{ where, title }]; on.copy(point) answers true or false
  function points(list, on) {
    const failed = el('div', {});
    const items = list.map((point) => {
      const copy = button('Copy prompt', 'copy', null, null, { 'aria-label': 'Copy prompt for ' + point.where });
      copy.addEventListener('click', async () => {
        failed.replaceChildren();
        if (!(await on.copy(point))) { failed.append(UI.notice.build({ text: UI.notice.WORDS.copy }).root); return; }
        copy.textContent = 'Copied';
        said.say('Copied');
        setTimeout(() => { copy.textContent = 'Copy prompt'; }, 1500);
      });
      return el('li', { class: 'prr-point' }, el('div', { class: 'prr-point-words' }, el('code', {}, point.where), el('span', {}, point.title)), copy);
    });
    const said = UI.kit.announcer();
    return el('details', { class: 'prr-points' }, el('summary', {}, UI.kit.icon('closed'), plural(list.length, 'more point', 'more points') + ' in this summary'), el('ul', {}, ...items), failed, said.node);
  }

  UI.replyPanel = { draft, check, points };
})(self);
