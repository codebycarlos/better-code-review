// The parts of replying and of coming back to a review. No state is kept here.
// draft(state, on), check(state, on), points(list, on). `on.send(event)` gets the press itself, so that only a real one sends.
interface PrrReplyProblem { tone?: string; text: string; unconfirmed?: boolean; url?: string | null; changed?: boolean; retry?: string | null }
interface PrrReplyAi { view: string; proof: { sha: string; path: string; start?: number | null; url?: string | null }[]; unchanged?: boolean; why?: string | null; note?: string | null }
interface PrrDraftState {
  running?: boolean;
  improving?: boolean;
  undo?: unknown;
  text?: string | null;
  ai?: PrrReplyAi | null;
  problem?: PrrReplyProblem | null;
  sending?: boolean;
  sent?: { message?: string | null; url?: string | null } | null;
  canDraft?: boolean;
  canImprove?: boolean;
  ran?: boolean;
  deleted?: boolean;
}
interface PrrDraftOn {
  dismiss(): void;
  cancel(): void;
  restore(): void;
  send(event: MouseEvent, button: HTMLButtonElement): void;
  text(value: string): void;
  remove(): void;
  improve(): void;
  again(): void;
  undo(): void;
}
interface PrrCheckState { running?: boolean; problem?: PrrReplyProblem | null; answer?: { answer: string; why?: string | null; sha: string; old?: boolean } | null; unchanged?: boolean; folded?: boolean }
interface PrrPoint { where: string; title: string }
interface PrrReplyPanel {
  draft(state: PrrDraftState, on: PrrDraftOn): HTMLDivElement;
  check(state: PrrCheckState, on: { dismiss(): void; cancel(): void; again(): void }): HTMLDivElement;
  points<P extends PrrPoint>(list: P[], on: { copy(point: P): boolean | Promise<boolean> }): HTMLDetailsElement;
}
interface PrrUi { replyPanel: PrrReplyPanel }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.replyPanel) return;
  const { el, icon, id, plural } = UI.kit;

  function button(label: string, at: string, run?: ((event: MouseEvent) => unknown) | null, kind?: string | null, more?: PrrAttrs) {
    const node = el('button', Object.assign({ type: 'button', class: 'prr-button prr-button-small' + (kind ? ' prr-button-' + kind : ''), 'data-at': at }, more || {}), label);
    if (run) node.addEventListener('click', run);
    return node;
  }
  const working = (words: string, on: { cancel(): void }) => el('div', { class: 'prr-working' }, el('span', { class: 'prr-spinner', 'aria-hidden': 'true' }), el('span', {}, words), button('Cancel', 'cancel', () => on.cancel()));
  function problem(held: PrrReplyProblem) {
    const root = UI.notice.build({ tone: held.tone, text: held.text }).root;
    if (UI.errors) UI.errors.link(root, held.text);
    return root;
  }
  const link = (href: string, text: string) => el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);

  const VIEWS: Record<string, string> = { agrees: 'AI agrees with this comment.', disagrees: 'AI disagrees with this comment.', unsure: 'AI is not sure about this comment.' };
  function proofLine(ai: PrrReplyAi) {
    const line = el('p', { class: 'prr-answer' }, ai.view === '' ? '' : VIEWS[ai.view] || VIEWS.unsure);
    if (ai.proof.length) {
      line.append(' See: ');
      ai.proof.forEach((p, i) => {
        if (i) line.append(', ');
        const words = p.sha.slice(0, 7) + ', ' + p.path + (p.start ? ' line ' + p.start : '');
        line.append(p.url ? link(p.url, words) : words);
      });
    } else if (ai.unchanged) line.append(' No commit has changed this code since the comment.');
    return line;
  }

  // `code` between backticks is drawn as code
  const coded = (text: string) => text.split(/`([^`\n]+)`/).map((piece, i) => (i % 2 ? el('code', {}, piece) : piece));

  // {running, improving, undo, text, ai: {view, proof, unchanged, why, note} | null, problem, sending, sent: {message, url} | null, canDraft}
  function draft(state: PrrDraftState, on: PrrDraftOn) {
    const titleId = id('prr-reply'), noteId = id('prr-reply');
    const box = el('div', { class: 'prr-note prr-ai prr-reply' + (state.sent ? ' prr-reply-sent' : ''), role: 'group', 'aria-labelledby': titleId });
    const close = el('button', { type: 'button', class: 'prr-button prr-button-icon prr-button-small prr-button-quiet', 'aria-label': state.sent ? 'Close' : 'Close draft', title: state.sent ? 'Close' : 'Close draft. Your draft is kept.', 'data-at': 'close' }, icon('x'));
    close.disabled = !!state.sending;
    close.addEventListener('click', () => on.dismiss());
    if (state.sent) {
      box.append(el('div', { class: 'prr-note-head' }, el('strong', { id: titleId }, 'Reply'), el('span', { class: 'prr-head-end' }, close)));
      box.append(el('p', { class: 'prr-answer' }, state.sent.message || 'Reply sent.', ' ', state.sent.url ? link(state.sent.url, 'See your reply') : null));
      return box;
    }
    box.append(el('div', { class: 'prr-note-head' }, el('span', { class: 'prr-head-words' }, el('strong', { id: titleId }, 'Draft reply'), el('span', { class: 'prr-muted', id: noteId }, 'Not sent until you press Reply')), el('span', { class: 'prr-head-end' }, close)));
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
    const unconfirmed = !!state.problem && !!state.problem.unconfirmed;
    if (state.problem) box.append(problem(state.problem));
    if (unconfirmed && state.problem!.url) box.append(el('p', { class: 'prr-help' }, link(state.problem!.url, 'See the thread')));
    const area = UI.textbox.build({ labelledby: titleId, describedby: noteId, placeholder: state.canDraft ? 'Write your reply, or notes for the AI.' : 'Write your reply', value: state.text || '' });
    area.field.dataset.at = 'text';
    const off = () => !!state.sending || !area.field.value.trim();
    const send = button(state.sending ? 'Sending' : unconfirmed ? 'Check and send' : state.problem && state.problem.changed ? 'Reply anyway' : 'Reply', 'send', (event) => on.send(event, send), 'primary');
    send.disabled = off();
    area.field.addEventListener('input', () => on.text(area.field.value));
    // on the box, so that it still works for a field kept from the last drawing
    box.addEventListener('input', (event) => { send.disabled = !!state.sending || !(event.target as HTMLTextAreaElement).value.trim(); });
    if (state.sending || state.improving || unconfirmed) area.field.readOnly = true;
    box.append(area.root);
    const idle = state.canDraft && !state.running;
    const busy = { disabled: !!state.sending };
    const changed = !!state.problem && !!state.problem.changed;
    const remove = !state.running && (state.text || state.ai) ? button('Delete draft', 'remove', () => on.remove(), null, Object.assign({}, busy)) : null;
    if (remove) remove.classList.add('prr-remove');
    const retry = state.problem && !changed ? state.problem.retry : null;
    const improve = idle && state.canImprove && !unconfirmed ? button(retry === 'improve' ? 'Try again' : 'Improve with AI', 'improve', () => on.improve(), null, { disabled: !!state.sending || !area.field.value.trim() }) : null;
    if (improve) box.addEventListener('input', (event) => { improve.disabled = !!state.sending || !(event.target as HTMLTextAreaElement).value.trim(); });
    const drafting = state.ran || unconfirmed ? 'Draft again with AI' : 'Draft with AI';
    const draftWords = (value: string) => (retry === 'draft' ? 'Try again' : drafting + (value.trim() && !unconfirmed ? ' (replaces text)' : ''));
    const again = idle ? button(draftWords(state.text || ''), 'again', () => on.again(), null, busy) : null;
    if (again) box.addEventListener('input', (event) => { again.textContent = draftWords((event.target as HTMLTextAreaElement).value); });
    box.append(el('div', { class: 'prr-actions' }, remove, state.undo != null && !state.running ? button('Undo', 'undo', () => on.undo(), null, busy) : null, improve, again, send));
    return box;
  }

  // {running, problem, answer: {answer, why, sha, old} | null, unchanged, folded}
  const ANSWERS: Record<string, string> = { addressed: 'Looks addressed.', partly: 'Partly addressed.', not_addressed: 'Not addressed yet.' };
  function check(state: PrrCheckState, on: { dismiss(): void; cancel(): void; again(): void }) {
    const box = el('div', { class: 'prr-note prr-check', role: 'group', 'aria-label': 'AI check of this comment' });
    const a = state.answer;
    const close = !state.running && (a || state.unchanged || state.problem)
      ? el('button', { type: 'button', class: 'prr-button prr-button-icon prr-button-small prr-button-quiet', 'aria-label': 'Close', title: 'Close', 'data-at': 'close' }, icon('x')) : null;
    if (close) close.addEventListener('click', () => on.dismiss());
    const title = a && a.old ? 'Earlier AI check' : 'AI check';
    let verdict = '', body: HTMLParagraphElement[] = [];
    if (state.running) box.append(working('AI is checking what changed', on));
    else if (state.unchanged) body = [el('p', {}, 'Nothing near this comment has changed since you wrote it, so the AI was not asked.')];
    else if (a) {
      verdict = ANSWERS[a.answer] || 'AI could not tell.';
      body = [el('p', { class: a.old ? 'prr-muted' : null }, verdict, ...coded(a.why ? ' ' + a.why : '')),
        el('p', { class: 'prr-muted prr-help' }, 'Checked commit ' + a.sha.slice(0, 7) + '.', a.old ? ' Commits were pushed since this check.' : '')];
    }
    if (a && body.length) body.push(el('p', { class: 'prr-muted prr-help' }, 'If you agree, mark it as addressed.'));
    const end = () => el('span', { class: 'prr-head-end' }, close);
    if (state.folded && verdict && !state.problem) box.append(el('div', { class: 'prr-note-head' }, el('details', {}, el('summary', {}, title + ': ' + verdict), ...body), end()));
    else if (close) box.append(el('div', { class: 'prr-note-head' }, el('div', {}, el('strong', {}, title), ...body), end()));
    if (state.problem) {
      box.append(problem(state.problem));
      if (!state.running) box.append(el('div', { class: 'prr-actions' }, button('Try again', 'retry', () => on.again())));
    }
    return box;
  }

  // [{ where, title }]; on.copy(point) answers true or false
  function points<P extends PrrPoint>(list: P[], on: { copy(point: P): boolean | Promise<boolean> }) {
    const failed = el('div', {});
    const items = list.map((point) => {
      const copy = button('Copy prompt', 'copy', null, null, { 'aria-label': 'Copy prompt for ' + point.where });
      copy.addEventListener('click', async () => {
        failed.replaceChildren();
        if (!(await on.copy(point))) { failed.append(UI.notice.build({ text: UI.notice.WORDS.copy }).root); return; }
        copy.textContent = 'Copied';
        copy.setAttribute('aria-label', 'Copied prompt for ' + point.where);
        said.say('Copied');
        setTimeout(() => { copy.textContent = 'Copy prompt'; copy.setAttribute('aria-label', 'Copy prompt for ' + point.where); }, 1500);
      });
      return el('li', { class: 'prr-point' }, el('div', { class: 'prr-point-words' }, el('code', {}, point.where), el('span', {}, point.title)), copy);
    });
    const said = UI.kit.announcer();
    return el('details', { class: 'prr-points' }, el('summary', {}, UI.kit.icon('closed'), plural(list.length, 'more point', 'more points') + ' folded inside this summary'), el('ul', {}, ...items), failed, said.node);
  }

  UI.replyPanel = { draft, check, points };
})(self);
